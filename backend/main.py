import time
import uuid
import httpx
from fastapi import FastAPI, Header, HTTPException, Response
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from config import settings
from services.intent_resolver import resolve_intent
from services.build_agent import generate_and_verify_connector
from services.deployer import deploy_tenant_stack
from services.guardian_agent import heal_auth_401, heal_schema_drift
from services.metering import record_usage, get_billing_summary, export_billing_csv

app = FastAPI(title="MSP Autonomous Integration Platform")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Runtime state store for demo/dashboard tracking
CONNECTORS = {}
MOCK_SLACK_INBOX = []
ACTIVE_SAAS_TOKEN = {"token": "valid-token-v1", "version": 1}


class PromptRequest(BaseModel):
    tenant_id: str = "acme"
    connector_id: str = "stripe-slack-01"
    prompt: str


class DeployRequest(BaseModel):
    tenant_id: str
    connector_id: str
    resolved_spec: dict


class WebhookTestRequest(BaseModel):
    tenant_id: str
    connector_id: str
    simulate_schema_drift: bool = False


@app.get("/api/health")
def health():
    return {"status": "ok", "demo_mode": settings.DEMO_MODE, "region": settings.AWS_REGION}


@app.get("/api/state")
def get_state():
    return {
        "connectors": list(CONNECTORS.values()),
        "active_token_version": ACTIVE_SAAS_TOKEN["version"],
        "slack_messages": MOCK_SLACK_INBOX,
    }


@app.get("/api/usage")
def get_usage():
    return get_billing_summary()


# --- STEP 1: INTENT & GUARDRAILS ---
@app.post("/api/resolve-intent")
def api_resolve_intent(req: PromptRequest):
    return resolve_intent(req.prompt, req.tenant_id)


# --- STEP 2 & 3: BUILD (STRANDS + NOVA ACT) & DEPLOY (CLOUDFORMATION) ---
@app.post("/api/build-and-deploy")
def api_build_and_deploy(req: DeployRequest):
    build_res = generate_and_verify_connector(req.resolved_spec)
    record_usage(req.tenant_id, req.connector_id, "NOVA_ACT_VERIFY")

    deploy_res = deploy_tenant_stack(req.tenant_id, req.connector_id, build_res["zip_path"])
    record_usage(req.tenant_id, req.connector_id, "LAMBDA_DEPLOY")

    key = f"{req.tenant_id}:{req.connector_id}"
    CONNECTORS[key] = {
        **deploy_res,
        "tenant_id": req.tenant_id,
        "connector_id": req.connector_id,
        "health": "HEALTHY",
        "code": build_res["code"],
        "token_version": ACTIVE_SAAS_TOKEN["version"],
        "dlq_messages": [],
        "healing_history": [],
        "build_logs": build_res["build_logs"],
        "verification": build_res["verification"],
    }
    return CONNECTORS[key]


@app.get("/api/connectors")
def list_connectors():
    return {"connectors": list(CONNECTORS.values()), "active_token_version": ACTIVE_SAAS_TOKEN["version"]}


# --- TEST WEBHOOK / SIMULATE FAILURES ---
@app.post("/api/trigger-webhook")
async def trigger_webhook(req: WebhookTestRequest):
    key = f"{req.tenant_id}:{req.connector_id}"
    conn = CONNECTORS.get(key)
    if not conn:
        raise HTTPException(status_code=404, detail="Deploy a connector first.")

    event_id = f"evt_{str(uuid.uuid4())[:6]}"
    if req.simulate_schema_drift:
        payload = {
            "id": event_id,
            "type": "invoice.payment_failed",
            "data": {
                "object": {
                    "customer_email": "cfo@enterprise.io",
                    "billing_total_cents": 49900,  # Renamed field causes KeyError!
                    "hosted_invoice_url": "https://invoice.stripe.com/i/drifted_99",
                }
            },
        }
    else:
        payload = {
            "id": event_id,
            "type": "invoice.payment_failed",
            "data": {
                "object": {
                    "customer_email": "finance@acme.com",
                    "amount_due": 24500,
                    "hosted_invoice_url": "https://invoice.stripe.com/i/live_42",
                }
            },
        }

    record_usage(req.tenant_id, req.connector_id, "API_EXECUTION")

    # Live AWS Mode: forward straight to deployed API Gateway -> SQS -> Lambda
    if not settings.DEMO_MODE and conn["mode"] == "LIVE_AWS":
        async with httpx.AsyncClient() as client:
            res = await client.post(conn["webhook_url"], json=payload, timeout=10)
        return {"dispatched": True, "mode": "LIVE_AWS", "status_code": res.status_code, "payload": payload}

    # Demo Mode simulation of SQS -> Lambda execution
    return _execute_demo_pipeline(conn, payload)


def _execute_demo_pipeline(conn: dict, payload: dict):
    # 1. Check token validity (simulates 401 Unauthorized)
    if conn["token_version"] != ACTIVE_SAAS_TOKEN["version"]:
        conn["health"] = "DEGRADED (401 Unauthorized)"
        conn["dlq_messages"].append({"payload": payload, "error": "HTTP 401 Unauthorized - Expired SaaS Token"})
        return {"status": "MOVED_TO_DLQ", "error": "401 Unauthorized", "dlq_depth": len(conn["dlq_messages"])}

    # 2. Check schema parsing (simulates KeyError unless already patched)
    invoice = payload["data"]["object"]
    has_patch = 'invoice.get("billing_total_cents"' in conn["code"]
    if "amount_due" not in invoice and not has_patch:
        conn["health"] = "DEGRADED (KeyError: 'amount_due')"
        conn["dlq_messages"].append({"payload": payload, "error": "KeyError: 'amount_due' (API Schema Drift)"})
        return {"status": "MOVED_TO_DLQ", "error": "KeyError: 'amount_due'", "dlq_depth": len(conn["dlq_messages"])}

    cents = invoice.get("amount_due") or invoice.get("billing_total_cents", 0)
    MOCK_SLACK_INBOX.insert(0, {
        "id": payload["id"],
        "channel": "#ops-alerts",
        "text": f"[Stripe Alert] Payment failed for {invoice['customer_email']} (${cents / 100:.2f}). Invoice: {invoice['hosted_invoice_url']}",
        "timestamp": time.strftime("%H:%M:%S"),
        "tenant_id": conn["tenant_id"],
    })
    conn["health"] = "HEALTHY"
    return {"status": "DELIVERED", "event_id": payload["id"]}


@app.post("/api/simulate-token-expiry")
def simulate_token_expiry():
    """Invalidates the current token on the Target SaaS so the next webhook hits 401."""
    ACTIVE_SAAS_TOKEN["version"] += 1
    ACTIVE_SAAS_TOKEN["token"] = f"valid-token-v{ACTIVE_SAAS_TOKEN['version']}"
    return {"message": "Target SaaS rotated its API key. Connectors with old secrets will now receive 401.", "new_version": ACTIVE_SAAS_TOKEN["version"]}


# --- STEP 4: GUARDIAN AUTONOMOUS SELF-HEALING ---
@app.post("/api/guardian/heal/{tenant_id}/{connector_id}")
def trigger_guardian_heal(tenant_id: str, connector_id: str):
    key = f"{tenant_id}:{connector_id}"
    conn = CONNECTORS.get(key)
    if not conn:
        raise HTTPException(status_code=404, detail="Connector not found.")

    if not conn["dlq_messages"] and conn["token_version"] == ACTIVE_SAAS_TOKEN["version"]:
        return {"healed": False, "message": "Connector is healthy; no DLQ messages to heal."}

    last_err = conn["dlq_messages"][-1]["error"] if conn["dlq_messages"] else "HTTP 401 Unauthorized"

    if "401" in last_err or conn["token_version"] != ACTIVE_SAAS_TOKEN["version"]:
        result = heal_auth_401(conn, ACTIVE_SAAS_TOKEN["token"])
        conn["token_version"] = ACTIVE_SAAS_TOKEN["version"]
        record_usage(tenant_id, connector_id, "SELF_HEAL_AUTH")
    else:
        failed_payload = conn["dlq_messages"][-1]["payload"]
        result = heal_schema_drift(conn, conn["code"], failed_payload, last_err)
        conn["code"] = result["patched_code"]
        record_usage(tenant_id, connector_id, "SELF_HEAL_CODE_PATCH")

    # Replay all held DLQ messages (Zero Data Loss!)
    replayed = 0
    if settings.DEMO_MODE:
        held = list(conn["dlq_messages"])
        conn["dlq_messages"].clear()
        for item in held:
            _execute_demo_pipeline(conn, item["payload"])
            replayed += 1
        if replayed:
            record_usage(tenant_id, connector_id, "SQS_DLQ_REDRIVE", units=replayed)

    conn["health"] = "HEALTHY"
    entry = {"timestamp": time.strftime("%H:%M:%S"), "replayed": replayed, **result}
    conn["healing_history"].insert(0, entry)
    return entry


# --- STEP 5: USAGE METERING & BILLING ---
@app.get("/api/billing/summary")
def api_billing_summary():
    return get_billing_summary()


@app.get("/api/billing/export")
def api_billing_export():
    csv_data = export_billing_csv()
    return Response(
        content=csv_data,
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=aws-billing-conductor-proforma.csv"},
    )


# --- MOCK TARGET SAAS (SLACK RECEIVER FOR LIVE & NOVA ACT VERIFICATION) ---
@app.post("/mock-saas/slack")
def mock_slack_receive(payload: dict, authorization: str = Header(default="")):
    expected = f"Bearer {ACTIVE_SAAS_TOKEN['token']}"
    if authorization != expected:
        raise HTTPException(status_code=401, detail="Unauthorized: Expired or invalid API token")
    MOCK_SLACK_INBOX.insert(0, {
        "id": payload.get("event_id", str(uuid.uuid4())[:6]),
        "channel": payload.get("channel", "#ops-alerts"),
        "text": payload.get("text", ""),
        "timestamp": time.strftime("%H:%M:%S"),
        "tenant_id": "live-aws",
    })
    return {"ok": True}


@app.get("/mock-saas/slack/messages")
def get_mock_slack_messages():
    return {"messages": MOCK_SLACK_INBOX}