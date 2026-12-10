# AegisMSP Autonomous iPaaS

![AWS](https://img.shields.io/badge/AWS-Bedrock%20%7C%20CloudFormation%20%7C%20Lambda-FF9900?style=flat-square&logo=amazonaws&logoColor=white)
![Python](https://img.shields.io/badge/Python-3.12%2B-3776AB?style=flat-square&logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-Control%20Plane-009688?style=flat-square&logo=fastapi&logoColor=white)
![React](https://img.shields.io/badge/React-18%20%2B%20TailwindCSS-61DAFB?style=flat-square&logo=react&logoColor=black)
![Status](https://img.shields.io/badge/Zero%20Data%20Loss-SQS%20DLQ%20Self--Healing-10B981?style=flat-square)

> **Turn plain English into isolated, self-healing AWS integrations for every client—built, visually verified, and auto-repaired with zero data loss.**

---

## Table of Contents

1. [Overview & Problem Statement](#1-overview--problem-statement)
2. [Key Capabilities](#2-key-capabilities)
3. [High-Level System Architecture](#3-high-level-system-architecture)
4. [Dashboard Walkthrough](#4-dashboard-walkthrough)
5. [End-to-End Lifecycle (Day-1 Build & Deploy)](#5-end-to-end-lifecycle-day-1-build--deploy)
6. [Autonomous Self-Healing (Day-2 Operations)](#6-autonomous-self-healing-day-2-operations)
7. [Multi-Tenant Governance & FinOps Metering](#7-multi-tenant-governance--finops-metering)
8. [Complete Technology & AWS Service Reference](#8-complete-technology--aws-service-reference)
9. [Project File Structure](#9-project-file-structure)
10. [Quick Start (Run Locally in 2 Minutes)](#10-quick-start-run-locally-in-2-minutes)
11. [Switching to Live AWS Mode](#11-switching-to-live-aws-mode)
12. [Control Plane API Reference](#12-control-plane-api-reference)
13. [Roadmap](#13-roadmap)

---

## 1. Overview & Problem Statement

Managed Service Providers (MSPs) manage cloud environments for dozens of client companies simultaneously, and every client expects their SaaS tools—such as **Stripe**, **GitHub**, and **Slack**—to stay seamlessly connected. Traditionally, building and maintaining these integrations is slow, error-prone, and expensive:

* **Repetitive Manual Glue Code:** Engineers spend hours reading API docs, writing webhook handlers, and provisioning separate cloud resources for each client.
* **Accidental Secret & PII Exposure:** Clients and operators routinely paste customer emails or live API keys (`sk_live_...`, `ghp_...`) directly into setup requests.
* **Silent Day-2 Failures:** When an OAuth token expires (`401 Unauthorized`) or an upstream vendor silently renames a webhook field, integrations crash and critical business alerts are permanently dropped.

**AegisMSP Autonomous iPaaS** solves this by turning a single plain-English sentence into a dedicated, visually verified, self-healing AWS serverless microservice for each client—automating both Day-1 deployment and Day-2 incident recovery with **0% data loss**.

---

## 2. Key Capabilities

* **Security-First Intent Resolution:** Automatically redacts PII and raw API keys (`[EMAIL_REDACTED]`, `[API_KEY_REDACTED]`) before any prompt reaches an LLM, paired with **Amazon Bedrock Guardrails** and **Amazon Bedrock (Nova Lite)** deterministic JSON extraction.
* **Autonomous Code Generation & Visual QA:** Dispatches a **Strands Agents SDK** coding agent (**Amazon Bedrock Nova Pro**) to write zero-dependency Python 3.12 AWS Lambda code, then uses **Amazon Nova Act** in a headless browser to visually verify live alert rendering before production deployment.
* **Hard Multi-Tenant Isolation:** Provisions a dedicated **AWS CloudFormation** stack (`msp-{tenant_id}-{connector_id}`) per client connector—including its own API Gateway webhook, SQS queue + DLQ, Lambda function, DynamoDB idempotency table, and Secrets Manager vault.
* **Zero-Data-Loss Self-Healing:** Automatically recovers from `401 Unauthorized` token expirations (via **AWS Secrets Manager** rotation) and upstream API schema drift (via **Bedrock Nova Pro** code hot-patching), followed by **Amazon SQS DLQ Redrive** to replay every trapped event.
* **Built-In FinOps Attribution:** Meters API Gateway, Lambda, SQS, and Bedrock consumption per `(TenantID, ConnectorID)` in **Amazon DynamoDB** (`msp-usage-ledger`).

---

## 3. High-Level System Architecture

The platform is structured into three decoupled layers:

```text
[ MSP Dashboard (React + TailwindCSS Web UI) ]
                     │
                     ▼
[ Control Plane Backend (Python & FastAPI) ]
  ├── 1. Intent Resolver  ──► PII Redaction + Amazon Bedrock (Nova Lite & Guardrails)
  ├── 2. Build Agent      ──► Strands Agents (Nova Pro) + Amazon Nova Act Visual Test
  ├── 3. Deployer         ──► Amazon S3 + AWS CloudFormation (Per-Tenant Stack)
  ├── 4. Guardian Agent   ──► AWS Secrets Manager + Bedrock Patching + SQS Redrive
  └── 5. Metering Engine  ──► Amazon DynamoDB Usage Ledger (Per-Client Billing)
                     │
                     ▼
[ Isolated Client Cloud Pipeline (Deployed on AWS) ]
Stripe Webhook ──► Amazon SQS + DLQ ──► AWS Lambda ──► Slack API
                                           │   │
                        AWS Secrets Manager┘   └Amazon DynamoDB (Idempotency Check)
```

---

## 4. Dashboard Walkthrough

The **MSP Admin Portal** organizes the full integration lifecycle into four interactive tabs:

1. **Connector Studio:**
   * Enter a `Tenant ID` (e.g., `acme`), `Connector ID` (e.g., `stripe-slack-01`), and a plain-English integration rule.
   * Click **Sanitize & Resolve Schema** to mask PII/secrets and extract a verified JSON contract.
   * Click **Build, Verify (Nova Act) & Deploy** to generate the Python 3.12 Lambda handler, visually verify staging delivery, and provision the isolated CloudFormation stack.
   * Inspect live pipeline topology, build logs, CloudFormation outputs, and the generated Lambda source code.
2. **Guardian & Self-Healing:**
   * Simulate normal webhook deliveries, duplicate events (DynamoDB idempotency), `401 Unauthorized` token expirations, and upstream API schema drift (`amount_due` $\rightarrow$ `billing_total_cents`).
   * Inspect trapped payloads inside the **SQS Dead-Letter Queue** and trigger autonomous **Credential Rotation** or **Bedrock Hot-Patching** with live before/after code diffs and audit logs.
3. **Usage & Billing:**
   * View real-time multi-tenant FinOps rollups across active tenants, Lambda executions, Bedrock agent calls, and per-connector USD spend.
4. **Mock Slack Inbox:**
   * Acts as the live destination SaaS workspace (`/mock-saas/slack`) enforcing `Authorization: Bearer <token>` validation, displaying delivered alerts with severity tags and unread badge counters, and serving as the live visual target for **Amazon Nova Act**.

---

## 5. End-to-End Lifecycle (Day-1 Build & Deploy)

1. **PII Scrubbing & Intent Parsing (`intent_resolver.py`):** Regex pre-filters mask emails, phone numbers, and API keys (`sk_live_`, `ghp_`, `xoxb-`) before invoking **Amazon Bedrock (Nova Lite)** with **Bedrock Guardrails** at `temperature=0.0` to extract a strict JSON contract bound to verified schemas in `backend/schemas/`.
2. **Autonomous Build (`build_agent.py`):** A **Strands Agents SDK** engineer powered by **Amazon Bedrock (Nova Pro)** uses `@tool`-decorated functions (`save_and_package_lambda`, `deploy_and_verify_staging`) to generate a stdlib-only + `boto3` Python 3.12 Lambda handler and package `connector.zip`.
3. **Staging & Visual Verification (`build_agent.py`):** Uploads `connector.zip` to `msp-staging-verifier` and invokes **Amazon Nova Act SDK** (`BOOL_SCHEMA`) in headless Chromium to visually assert that the expected alert rendered on the destination dashboard.
4. **Isolated Cloud Provisioning (`deployer.py` & `infra/tenant-connector.yaml`):** Uploads `connector.zip` to **Amazon S3** (`artifacts/{tenant_id}/{connector_id}/connector.zip`) and executes the StackSet-ready **AWS CloudFormation** template with `CAPABILITY_IAM` and `TenantID`/`ConnectorID` billing tags.

---

## 6. Autonomous Self-Healing (Day-2 Operations)

Every deployed Lambda fetches credentials dynamically from **AWS Secrets Manager**, deduplicates events by `event_id` in **Amazon DynamoDB**, and propagates `4xx`/`5xx` errors so **Amazon SQS** traps failed events in the DLQ rather than dropping them.

| Incident Scenario | Root Cause | Autonomous Guardian Recovery (`guardian_agent.py`) | Result |
| :--- | :--- | :--- | :--- |
| **Auth Failure (`401 Unauthorized`)** | Target SaaS API token expires or is revoked. | 1. Detects `401` spike & trapped DLQ messages.<br>2. Fetches fresh OAuth credential.<br>3. Rotates secret in **AWS Secrets Manager** (`put_secret_value`).<br>4. Runs **SQS DLQ Redrive** (`start_message_move_task`). | Restored to `HEALTHY` with **0% data loss**. |
| **API Schema Drift (`KeyError`)** | Upstream SaaS renames a webhook field (e.g., `amount_due` $\rightarrow$ `billing_total_cents`). | 1. Inspects trapped JSON payload in SQS DLQ.<br>2. Prompts **Amazon Bedrock (Nova Pro)** to generate a backward-compatible patch.<br>3. Displays before/after code diff.<br>4. Hot-patches **AWS Lambda** (`update_function_code`) & redrives SQS DLQ. | Patched & replayed with **0% data loss**. |

---

## 7. Multi-Tenant Governance & FinOps Metering

Per-tenant infrastructure spend is tracked in **Amazon DynamoDB** (`msp-usage-ledger`) and calculated across AWS serverless and AI primitives:

$$
\text{Cost}_{t} = \sum_{c \in \mathcal{C}_{t}} \left( N_{\text{api}} \cdot r_{\text{api}} + N_{\lambda} \cdot r_{\lambda} + N_{\text{sqs}} \cdot r_{\text{sqs}} + N_{\text{bedrock}} \cdot r_{\text{bedrock}} \right)
$$

where $\mathcal{C}_{t}$ is the set of active connectors tagged to tenant $t$, and $N$ and $r$ denote metered execution counts and unit rates across **AWS API Gateway**, **AWS Lambda**, **Amazon SQS**, and **Amazon Bedrock**.

---

## 8. Complete Technology & AWS Service Reference

| Component / AWS Service | Role in AegisMSP |
| :--- | :--- |
| **Amazon Bedrock (Nova Lite)** | Extracts deterministic JSON integration contracts from sanitized English prompts. |
| **Amazon Bedrock Guardrails** | Enforces cloud-level PII protection and AI safety policies during prompt processing. |
| **Amazon Bedrock (Nova Pro)** | Powers autonomous Lambda code generation and backward-compatible schema-drift patching. |
| **Strands Agents SDK** | Agentic framework enabling Nova Pro to autonomously call Python build & verification tools. |
| **Amazon Nova Act SDK** | Headless browser AI agent that visually confirms alerts render on the target UI before production. |
| **Amazon S3** | Stores versioned `connector.zip` deployment artifacts organized by tenant and connector. |
| **AWS CloudFormation** | Provisions isolated per-tenant serverless stacks from `infra/tenant-connector.yaml`. |
| **AWS Lambda (Python 3.12)** | Executes zero-dependency integration handlers for staging verification and live production traffic. |
| **Amazon SQS & DLQ** | Buffers webhook spikes and safely holds failed events in a Dead-Letter Queue for zero-loss replay. |
| **AWS Secrets Manager** | Stores encrypted client API tokens separately from code and enables zero-downtime rotation. |
| **Amazon DynamoDB** | Powers per-connector idempotency (`STATE_TABLE`) and central FinOps billing (`msp-usage-ledger`). |
| **Python FastAPI + React** | Powers the control plane REST API and the interactive multi-tab MSP Admin Portal. |

---

## 9. Project File Structure

```text
msp-integration-platform/
├── README.md
├── .gitignore
├── infra/
│   └── tenant-connector.yaml       # StackSet-ready CloudFormation blueprint per client
├── backend/
│   ├── .env.example                # Environment variable template (defaults to DEMO_MODE=true)
│   ├── requirements.txt            # Python dependencies
│   ├── config.py                   # Centralized settings loader
│   ├── main.py                     # FastAPI control plane & mock SaaS webhook endpoints
│   ├── schemas/
│   │   ├── stripe.json             # Verified Stripe webhook schema
│   │   ├── github.json             # Verified GitHub webhook schema
│   │   └── slack.json              # Verified Slack target API schema
│   └── services/
│       ├── intent_resolver.py      # PII scrubbing + Bedrock Guardrails + Nova Lite parsing
│       ├── build_agent.py          # Strands Agents (Nova Pro) + zip packaging + Nova Act QA
│       ├── deployer.py             # S3 artifact upload + CloudFormation stack orchestration
│       ├── guardian_agent.py       # 401 Secrets Manager rotation + Bedrock patching + SQS redrive
│       └── metering.py             # Per-tenant AWS usage & USD cost tracking in DynamoDB
└── frontend/
    ├── package.json
    ├── vite.config.js
    ├── tailwind.config.js
    ├── index.html
    └── src/
        ├── main.jsx
        ├── index.css
        └── App.jsx                 # Multi-tab MSP Admin Portal UI
```

---

## 10. Quick Start (Run Locally in 2 Minutes)

By default, `backend/config.py` runs in **`DEMO_MODE=true`**, enabling the entire dashboard, PII sanitization, real `.zip` packaging, self-healing simulations, Mock Slack Inbox, and FinOps ledger with **zero AWS credentials required**.

### Prerequisites
* **Python 3.12+** (recommended: Python 3.12)
* **Node.js 18+** & `npm`

### macOS / Linux

**Terminal 1 — FastAPI Backend:**
```zsh
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --host 127.0.0.1 --port 8000
```
*(Note: If you are on Python 3.15+ and `pydantic-core` fails to build from source, run `pip install --upgrade pip && pip install fastapi uvicorn pydantic python-dotenv boto3 httpx` instead.)*

**Terminal 2 — React Frontend:**
```zsh
cd frontend
npm install
npm run dev
```

### Windows (PowerShell)

**Terminal 1 — FastAPI Backend:**
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\activate
pip install -r requirements.txt
uvicorn main:app --host 127.0.0.1 --port 8000
```

**Terminal 2 — React Frontend:**
```powershell
cd frontend
npm install
npm run dev
```

Open **`http://localhost:5173`** in your browser.

---

## 11. Switching to Live AWS Mode

To provision real AWS CloudFormation stacks, invoke live Amazon Bedrock models, and run headless Chromium verification with Amazon Nova Act:

1. Copy `backend/.env.example` to `backend/.env`.
2. Configure your live AWS settings:
   ```env
   DEMO_MODE=false
   AWS_REGION=us-east-1
   ARTIFACT_S3_BUCKET=your-s3-artifact-bucket
   BEDROCK_GUARDRAIL_ID=your-guardrail-id
   NOVA_ACT_API_KEY=your-nova-act-key
   MOCK_TARGET_BASE_URL=https://your-public-tunnel-url.trycloudflare.com
   ```
3. Install optional live agent packages (`pip install strands-agents nova-act`) and ensure your AWS CLI credentials (`aws configure`) have permissions for Bedrock, S3, CloudFormation, Lambda, SQS, Secrets Manager, and DynamoDB.
4. Restart `uvicorn`.

---

## 12. Control Plane API Reference

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/health` | Health check returning server status, active mode, and AWS region. |
| `GET` | `/api/state` | Returns deployed connectors, SQS DLQ messages, Slack inbox, and healing logs. |
| `POST` | `/api/intent/resolve` | Redacts PII/secrets and extracts a structured JSON integration contract. |
| `POST` | `/api/connectors/deploy` | Generates Lambda code, packages `connector.zip`, verifies via Nova Act, and deploys stack. |
| `POST` | `/api/simulate/send-event` | Sends `normal`, `duplicate`, `auth_401`, or `schema_drift` test webhooks to a connector. |
| `POST` | `/api/guardian/heal-auth` | Rotates expired API token in Secrets Manager and redrives trapped SQS DLQ events. |
| `POST` | `/api/guardian/heal-schema` | Hot-patches Lambda code for schema drift via Bedrock and redrives trapped SQS DLQ events. |
| `GET` | `/api/usage` | Returns per-tenant and per-connector FinOps cost attribution. |
| `POST` | `/mock-saas/slack` | Mock Slack webhook receiver enforcing `Authorization: Bearer <token>`. |

---

## 13. Roadmap

* **Expanded SaaS Catalog:** Native schemas and OAuth flows for Jira, ServiceNow, HubSpot, Salesforce, PagerDuty, and Microsoft Teams.
* **Cross-Account CloudFormation StackSets:** Deploy tenant connectors directly into isolated client AWS accounts across regions via AWS Organizations.
* **Proactive CloudWatch & EventBridge Triggers:** Automatically invoke Guardian self-healing the moment error spikes hit CloudWatch Logs.
* **GitOps Approval Gates:** Optional automated pull-request review workflows before hot-patching mission-critical client connectors.
