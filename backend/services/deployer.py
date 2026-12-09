import os
import boto3
from config import settings


TEMPLATE_PATH = os.path.join(
    os.path.dirname(os.path.dirname(os.path.dirname(__file__))),
    "infra",
    "tenant-connector.yaml",
)


def deploy_tenant_stack(tenant_id: str, connector_id: str, zip_path: str) -> dict:
    stack_name = f"msp-{tenant_id}-{connector_id}"
    target_url = f"{settings.MOCK_TARGET_BASE_URL}/mock-saas/slack"


    if settings.DEMO_MODE:
        return {
            "stack_name": stack_name,
            "status": "CREATE_COMPLETE",
            "webhook_url": f"{settings.MOCK_TARGET_BASE_URL}/api/demo-webhook/{tenant_id}/{connector_id}",
            "queue_url": f"https://sqs.{settings.AWS_REGION}.amazonaws.com/000000000000/{stack_name}-queue",
            "dlq_url": f"https://sqs.{settings.AWS_REGION}.amazonaws.com/000000000000/{stack_name}-dlq",
            "lambda_name": f"{stack_name}-fn",
            "secret_arn": f"arn:aws:secretsmanager:{settings.AWS_REGION}:000000000000:secret:msp/{tenant_id}/{connector_id}/credentials",
            "mode": "DEMO_MODE",
        }


    # 1. Upload verified Lambda zip to S3
    s3 = boto3.client("s3", region_name=settings.AWS_REGION)
    s3_key = f"artifacts/{tenant_id}/{connector_id}/connector.zip"
    s3.upload_file(zip_path, settings.ARTIFACT_S3_BUCKET, s3_key)


    # 2. Deploy isolated CloudFormation Stack (StackSet-ready template)
    cfn = boto3.client("cloudformation", region_name=settings.AWS_REGION)
    with open(TEMPLATE_PATH, "r", encoding="utf-8") as f:
        template_body = f.read()


    params = [
        {"ParameterKey": "TenantId", "ParameterValue": tenant_id},
        {"ParameterKey": "ConnectorId", "ParameterValue": connector_id},
        {"ParameterKey": "ArtifactBucket", "ParameterValue": settings.ARTIFACT_S3_BUCKET},
        {"ParameterKey": "ArtifactKey", "ParameterValue": s3_key},
        {"ParameterKey": "TargetEndpointUrl", "ParameterValue": target_url},
        {"ParameterKey": "InitialApiToken", "ParameterValue": "valid-token-v1"},
    ]


    try:
        cfn.create_stack(
            StackName=stack_name,
            TemplateBody=template_body,
            Parameters=params,
            Capabilities=["CAPABILITY_IAM"],
            Tags=[
                {"Key": "TenantID", "Value": tenant_id},
                {"Key": "ConnectorID", "Value": connector_id},
            ],
        )
        waiter = cfn.get_waiter("stack_create_complete")
        waiter.wait(StackName=stack_name)
    except cfn.exceptions.AlreadyExistsException:
        cfn.update_stack(
            StackName=stack_name,
            TemplateBody=template_body,
            Parameters=params,
            Capabilities=["CAPABILITY_IAM"],
        )
        waiter = cfn.get_waiter("stack_update_complete")
        waiter.wait(StackName=stack_name)


    stack_info = cfn.describe_stacks(StackName=stack_name)["Stacks"][0]
    outputs = {o["OutputKey"]: o["OutputValue"] for o in stack_info.get("Outputs", [])}


    return {
        "stack_name": stack_name,
        "status": stack_info["StackStatus"],
        "webhook_url": outputs.get("WebhookUrl", ""),
        "queue_url": outputs.get("QueueUrl", ""),
        "queue_arn": outputs.get("QueueArn", ""),
        "dlq_url": outputs.get("DlqUrl", ""),
        "dlq_arn": outputs.get("DlqArn", ""),
        "lambda_name": outputs.get("LambdaName", ""),
        "secret_arn": outputs.get("SecretArn", ""),
        "mode": "LIVE_AWS",
    }
