import json
import os
import re
import boto3
from botocore.exceptions import ClientError
from config import settings




SCHEMA_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "schemas")


PII_PATTERNS = {
    "EMAIL": r"[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+",
    "API_KEY": r"(sk_live_|sk_test_|ghp_|xoxb-)[a-zA-Z0-9_-]+",
    "PHONE": r"\b\d{3}[-.\s]?\d{3}[-.\s]?\d{4}\b",
}




def _load_schema(app_name: str) -> dict:
    path = os.path.join(SCHEMA_DIR, f"{app_name.lower()}.json")
    if os.path.exists(path):
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    return {}




def _local_redact_pii(prompt: str):
    redacted_items = []
    sanitized = prompt
    for label, pattern in PII_PATTERNS.items():
        matches = re.findall(pattern, sanitized)
        if matches:
            redacted_items.append(f"{label} ({len(matches)})")
            sanitized = re.sub(pattern, f"[{label}_REDACTED]", sanitized)
    return sanitized, redacted_items




def _local_intent_fallback(
    sanitized_prompt: str,
    local_redactions: list,
    tenant_id: str,
    reason: str = "Local Simulation",
) -> dict:
    lower_prompt = sanitized_prompt.lower()
    channel_match = re.search(r"#[a-zA-Z0-9_-]+", sanitized_prompt)
    target_channel = channel_match.group(0) if channel_match else "#ops-alerts"


    if "github" in lower_prompt:
        intent = {
            "source_app": "github",
            "trigger_event": "issues.opened",
            "target_app": "slack",
            "target_channel": target_channel,
            "condition": "action == 'opened'",
            "fields_to_extract": ["repository", "issue_title", "html_url"],
        }
    else:
        amount_match = re.search(r"\$(\d+)", sanitized_prompt)
        amount_cents = int(amount_match.group(1)) * 100 if amount_match else 5000
        intent = {
            "source_app": "stripe",
            "trigger_event": "invoice.payment_failed",
            "target_app": "slack",
            "target_channel": target_channel,
            "condition": f"amount_due >= {amount_cents}",
            "fields_to_extract": ["customer_email", "amount_due", "hosted_invoice_url"],
        }


    guardrail_status = (
        f"ACTIVE ({reason})"
        if not local_redactions
        else f"PII Masked ({reason}): {', '.join(local_redactions)}"
    )


    return {
        "tenant_id": tenant_id,
        "sanitized_prompt": sanitized_prompt,
        "guardrail_status": guardrail_status,
        "redactions": local_redactions,
        "intent": intent,
        "schemas": {
            "source": _load_schema(intent["source_app"]),
            "target": _load_schema(intent["target_app"]),
        },
    }




def resolve_intent(prompt: str, tenant_id: str) -> dict:
    sanitized_prompt, local_redactions = _local_redact_pii(prompt)


    if settings.DEMO_MODE:
        return _local_intent_fallback(sanitized_prompt, local_redactions, tenant_id)


    # Live Amazon Bedrock + Amazon Bedrock Guardrails (falls back if account-locked)
    try:
        client = boto3.client("bedrock-runtime", region_name=settings.AWS_REGION)
        system_prompt = (
            "You are an enterprise API integration architect. Extract the integration intent "
            "from the user prompt and return ONLY valid JSON with keys: "
            "source_app (stripe|github), trigger_event, target_app (slack), target_channel, "
            "condition, fields_to_extract (array of strings)."
        )


        kwargs = {
            "modelId": settings.BEDROCK_LITE_MODEL_ID,
            "system": [{"text": system_prompt}],
            "messages": [{"role": "user", "content": [{"text": sanitized_prompt}]}],
            "inferenceConfig": {"temperature": 0.0, "maxTokens": 512},
        }
        if settings.BEDROCK_GUARDRAIL_ID:
            kwargs["guardrailConfig"] = {
                "guardrailIdentifier": settings.BEDROCK_GUARDRAIL_ID,
                "guardrailVersion": settings.BEDROCK_GUARDRAIL_VERSION,
            }


        response = client.converse(**kwargs)
        raw_text = response["output"]["message"]["content"][0]["text"].strip()
        cleaned = re.sub(r"^(?:json)?\s*|\s*$", "", raw_text, flags=re.DOTALL).strip()
        json_match = re.search(r"\{.*\}", cleaned, flags=re.DOTALL)
        intent = json.loads(json_match.group(0) if json_match else cleaned)


        guardrail_action = (
            response.get("trace", {}).get("guardrail", {}).get("action", "NONE")
        )
        guardrail_status = (
            f"Bedrock Guardrails Active ({guardrail_action})"
            if settings.BEDROCK_GUARDRAIL_ID
            else (
                "ACTIVE (Local PII Masking)"
                if not local_redactions
                else f"PII Masked: {', '.join(local_redactions)}"
            )
        )


        return {
            "tenant_id": tenant_id,
            "sanitized_prompt": sanitized_prompt,
            "guardrail_status": guardrail_status,
            "redactions": local_redactions,
            "intent": intent,
            "schemas": {
                "source": _load_schema(intent.get("source_app", "stripe")),
                "target": _load_schema(intent.get("target_app", "slack")),
            },
        }
    except ClientError as exc:
        if "Operation not allowed" in str(exc):
            print(f"[intent_resolver] Bedrock account hold ({exc}); using local fallback.")
            return _local_intent_fallback(
                sanitized_prompt,
                local_redactions,
                tenant_id,
                reason="Bedrock Account Hold Fallback",
            )
        raise