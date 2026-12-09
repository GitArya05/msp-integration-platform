import os
from dotenv import load_dotenv


load_dotenv()


class Settings:
    DEMO_MODE: bool = os.getenv("DEMO_MODE", "true").lower() == "true"
    AWS_REGION: str = os.getenv("AWS_REGION", "us-east-1")
    BEDROCK_LITE_MODEL_ID: str = os.getenv("BEDROCK_LITE_MODEL_ID", "us.amazon.nova-lite-v1:0")
    BEDROCK_PRO_MODEL_ID: str = os.getenv("BEDROCK_PRO_MODEL_ID", "us.amazon.nova-pro-v1:0")
    BEDROCK_GUARDRAIL_ID: str = os.getenv("BEDROCK_GUARDRAIL_ID", "")
    BEDROCK_GUARDRAIL_VERSION: str = os.getenv("BEDROCK_GUARDRAIL_VERSION", "1")
    ARTIFACT_S3_BUCKET: str = os.getenv("ARTIFACT_S3_BUCKET", "")
    STAGING_LAMBDA_NAME: str = os.getenv("STAGING_LAMBDA_NAME", "msp-staging-verifier")
    USAGE_DYNAMODB_TABLE: str = os.getenv("USAGE_DYNAMODB_TABLE", "msp-usage-ledger")
    NOVA_ACT_API_KEY: str = os.getenv("NOVA_ACT_API_KEY", "")
    MOCK_TARGET_BASE_URL: str = os.getenv("MOCK_TARGET_BASE_URL", "http://localhost:8000")
    FRONTEND_BASE_URL: str = os.getenv("FRONTEND_BASE_URL", "http://localhost:5173")


settings = Settings()