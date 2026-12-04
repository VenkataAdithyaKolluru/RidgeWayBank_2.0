# Ridgeway Bank — Card Disputes Command Center

An enterprise-grade, TypeScript-strict **Card Disputes Command Center** implementing a 4-role RBAC workflow, Clarity AI Assistant (14 intents), Critic-verified dispute orchestration (`< ₹40,000` auto-batch vs. `≥ ₹40,000` Maker-Checker), dual-clock statutory RBI & network SLA tracking, and a backend/database-ready architecture.

**Live Cloud Run URL:** https://ridgeway-disputes-command-center-lo4v42zqvq-el.a.run.app

---

## Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables for agents, MCP servers & PostgreSQL
cp .env.example .env

# 3. Run all 11 Vitest suites (32 tests)
npm test

# 4. Run frontend dev server & backend API server
npm run dev
npm run start:server

# 5. Production build
npm run build
```

---

## Architecture, Backend & Database Readiness

| Layer | Location | Details |
| :--- | :--- | :--- |
| **Frontend SPA (React 18 + TypeScript)** | `src/` | 4-role RBAC UI (`CUSTOMER`, `DISPUTE_OPERATOR`, `OPS_GOVERNANCE_APPROVER`, `PLATFORM_OWNER`), Clarity AI Assistant, Live Architecture visualizer, and Governance Dashboard. |
| **Backend API & Agent Gateway** | `server/` | `server/index.ts`, `server/routes.ts`, `server/config.ts`, `server/aiGatewayClient.ts`, `server/mcpClient.ts`, and `server/db/client.ts` (`DisputeRepository`). |
| **PostgreSQL Schema (DDL)** | `db/schema.sql` | 12 normalized tables (`customers`, `merchants`, `transactions`, `disputes`, `evidence_items`, `dispute_timeline_events`, `agent_runs`, `agent_trace_spans`, `prompt_versions`, `locked_templates`, `network_rules`, `mcp_connections`, `daily_batch_manifests`) with `tok_` PCI check constraints and `>= ₹40,000` Maker-Checker SQL constraints. |
| **Environment Template** | `.env.example` | Configures `BANK_AI_GATEWAY_URL`, `gemini3.5-flash-lite` / `gpt-4o-mini` / `gemini-2.5-pro-critic-gw`, 3 MCP servers (`SSE/mTLS`, `HTTP/OAuth2`, `STDIO`), `DATABASE_URL`, `REDIS_URL`, `CARD_PLATFORM_RATE_LIMIT_RPS=10`, and `OIDC_ISSUER_URL`. |

### Backend REST Endpoints (`server/routes.ts`)
- `GET /api/health` — Readiness check reporting AI models, 3 MCP servers, rate limit, and database driver status.
- `GET /api/disputes` & `GET /api/disputes/:id` — Dispute portfolio and single-case lookup.
- `POST /api/disputes/:id/agent-run` — Invokes agents through `invokeBankAIGateway` (tool allowlist + PCI redaction + prompt-injection blocking + Phase-2 Critic routing).
- `POST /api/disputes/:id/provisional-credit` — Enforces four-eyes Maker-Checker on `≥ ₹40,000` disputes.
- `GET /api/card-platform/status` — Demonstrates the `10 req/s` `TokenBucketRateLimiter` with `CLOUD_WAREHOUSE_CACHE` fallback.
- `GET /api/governance/metrics` — Computes live RBI `T+10` / `T+90` SLA metrics.

---

## 4-Role RBAC Model

1. **Customer (`CUSTOMER`)** — `/customer`: Merchant Clarity Gate (`DEFLECTED_BY_MERCHANT_CLARITY`), 14-intent Clarity AI Assistant with persistent draft recovery, evidence upload, and dispute tracking (zero freeform refund promises).
2. **Dispute Operator (`DISPUTE_OPERATOR`)** — `/home`, `/clarity-agent`, `/intake`, `/email-queue`, `/queue`: Guardrail-protected intake, 4-stage Critic-orchestrated verification pipeline, and reason-code Accept/Edit/Reject workbench.
3. **Ops Governance Approver (`OPS_GOVERNANCE_APPROVER`)** — `/home`, `/queue`, `/batch`, `/governance`, `/compliance`, `/fraud`: Four-eyes Maker-Checker (`≥ ₹40,000`), Daily `17:00 IST` Network Batch CSV Exporter, Zod-locked compliance templates, Auto-Closure Agent, and read-only `FRAUD_HANDOFF` queue.
4. **Platform Owner (`PLATFORM_OWNER`)** — `/home`, `/dashboard`, `/architecture`, `/admin`, `/backtest`: Live Architecture visualizer, Agent Registry (9 agents), Prompt Studio (3-sentence dual-admin prompts), 3 MCP servers, tracing, 52k/mo cost projections, and 60-case backtest runner.

---

## Implemented vs. Simulated Boundaries

| Capability | Prototype Status | Production Target |
| :--- | :--- | :--- |
| **State Machine, RBAC, Maker-Checker & Dual Clocks** | **Implemented** | Same TypeScript domain engine (`src/domain/`) |
| **PCI Redaction, Injection Blocking & 10 req/s Limiter** | **Implemented** | Enforced server-side in `server/aiGatewayClient.ts` & Redis |
| **Database Layer** | **Schema & Repository Ready** (`db/schema.sql`, `server/db/client.ts`) | PostgreSQL (`Cloud SQL`) via `DATABASE_URL` |
| **AI Gateway & 3 MCP Servers** | **Adapter & Env Ready** (`.env.example`, `server/mcpClient.ts`) | Vertex AI (`gemini3.5-flash-lite`) + `gpt-4o-mini` + mTLS/OAuth2 MCP |
