import csv
import io
import time
import uuid
import boto3
from config import settings


# Unit pricing in USD (aligned with AWS API Gateway, Lambda, SQS, Bedrock)
EVENT_RATES_USD = {
    "API_EXECUTION": 0.00045,
    "LAMBDA_DEPLOY": 0.01200,
    "NOVA_ACT_VERIFY": 0.03500,
    "SELF_HEAL_AUTH": 0.01500,
    "SELF_HEAL_CODE_PATCH": 0.04500,
    "SQS_DLQ_REDRIVE": 0.00080,
}
MSP_MARKUP_RATE = 0.30  # 30% Managed Service Margin (Billing Conductor style)


# In-memory ledger (mirrors DynamoDB for instant UI reads)
_LOCAL_LEDGER = []


def record_usage(tenant_id: str, connector_id: str, event_type: str, units: int = 1) -> dict:
    raw_cost = round(EVENT_RATES_USD.get(event_type, 0.001) * units, 6)
    msp_margin = round(raw_cost * MSP_MARKUP_RATE, 6)
    billable = round(raw_cost + msp_margin, 6)


    entry = {
        "record_id": str(uuid.uuid4())[:8],
        "timestamp": int(time.time()),
        "tenant_id": tenant_id,
        "connector_id": connector_id,
        "event_type": event_type,
        "units": units,
        "raw_aws_cost_usd": raw_cost,
        "msp_margin_usd": msp_margin,
        "billable_amount_usd": billable,
    }
    _LOCAL_LEDGER.append(entry)


    if not settings.DEMO_MODE and settings.USAGE_DYNAMODB_TABLE:
        try:
            ddb = boto3.resource("dynamodb", region_name=settings.AWS_REGION)
            table = ddb.Table(settings.USAGE_DYNAMODB_TABLE)
            table.put_item(Item={k: str(v) for k, v in entry.items()})
        except Exception as e:
            print(f"DynamoDB metering write warning: {e}")


    return entry


def get_billing_summary() -> dict:
    by_tenant = {}
    for row in _LOCAL_LEDGER:
        t = row["tenant_id"]
        if t not in by_tenant:
            by_tenant[t] = {
                "tenant_id": t,
                "executions": 0,
                "self_heals": 0,
                "raw_aws_cost_usd": 0.0,
                "msp_margin_usd": 0.0,
                "billable_amount_usd": 0.0,
            }
        if row["event_type"] == "API_EXECUTION":
            by_tenant[t]["executions"] += row["units"]
        if "SELF_HEAL" in row["event_type"]:
            by_tenant[t]["self_heals"] += row["units"]
        by_tenant[t]["raw_aws_cost_usd"] = round(by_tenant[t]["raw_aws_cost_usd"] + row["raw_aws_cost_usd"], 5)
        by_tenant[t]["msp_margin_usd"] = round(by_tenant[t]["msp_margin_usd"] + row["msp_margin_usd"], 5)
        by_tenant[t]["billable_amount_usd"] = round(by_tenant[t]["billable_amount_usd"] + row["billable_amount_usd"], 5)


    return {
        "markup_percent": int(MSP_MARKUP_RATE * 100),
        "tenants": list(by_tenant.values()),
        "recent_events": list(reversed(_LOCAL_LEDGER[-20:])),
    }


def export_billing_csv() -> str:
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow([
        "BillingGroup(TenantID)", "ConnectorID", "UsageType", "Units",
        "RawAWSCostUSD", "MSPMarginUSD", "ProFormaBillableUSD"
    ])
    for row in _LOCAL_LEDGER:
        writer.writerow([
            row["tenant_id"], row["connector_id"], row["event_type"], row["units"],
            row["raw_aws_cost_usd"], row["msp_margin_usd"], row["billable_amount_usd"]
        ])
    return output.getvalue()