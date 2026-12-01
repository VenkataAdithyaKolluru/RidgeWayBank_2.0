# Ridgeway Bank — Card Disputes Command Center

An interactive, TypeScript-strict prototype of **Ridgeway Bank Card Disputes Command Center**: an agentic enterprise web application for cardholder transaction clarity, statutory RBI SLAs, Critic-verified dispute workflows, and network chargeback lifecycles.

## Running & Testing

```bash
npm install
npm run dev
npm test
npm run build
```

## Simulated vs. Implemented Boundaries

| Capability | Status in Prototype | Notes |
|---|---|---|
| **Dispute State Machine, RBAC & Maker-Checker** | **Implemented** | Enforced in `src/domain/stateMachine.ts`, `src/domain/permissions.ts`, and `src/services/disputeService.ts` with Vitest unit tests. |
| **Dual-Clock SLA Engine (`17:00 IST` & RBI T+10/T+90)** | **Implemented (Simulated Clock)** | Deterministic cut-off and breach calculations with `+24h` / `+72h` / `Reset` simulated clock controls. |
| **PCI Guardrail & Prompt-Injection Blocking** | **Implemented** | Regex PAN/CVV redaction and adversarial prompt blocking in `src/domain/pciRedaction.ts` & `src/services/aiGateway.ts`. |
| **Customer, Transaction & Merchant Data** | **Simulated (Synthetic Seed)** | Deterministic seed (`20261129`): 300 disputes, 40 fictional merchants, 80 tokenised customers (`tok_`), 1,500 transactions. |
| **LLM Gateway (`BankAIGateway`)** | **Simulated (Mock Adapter)** | Runs deterministically offline with simulated latency and primary/fallback toggles (`VITE_BANK_AI_GATEWAY_URL` stub). |
| **Card Network Filing & Batch Transport** | **Simulated (CSV Export Preview)** | Generates downloadable `.CSV` batch previews locally instead of calling live Visa/Mastercard/RuPay/Amex APIs or SFTP. |
| **CRM & Fraud Risk Case Management** | **Simulated** | `FRAUD_HANDOFF` workflow and CRM customer/email intake run locally without external CRM or fraud-system APIs. |

## Mapping Case-Brief Problems to Features

| Case-Brief Problem | Command Center Feature |
|---|---|
| **~9% missed network deadlines (₹19 Cr/yr write-offs)** | Deterministic **Deadline Agent** (`17:00 IST` cut-off), 72h Amber & 24h Red alerts, simulated clock controls, and **Daily Network Batch Exporter** (`.CSV` preview per network). |
| **~22% representment losses from wrong reason codes** | **Reason-Code & Evidence Agent** + **Synthetic 24-Case Deterministic Evaluation** (accuracy, macro precision/recall, and failure examples) + **60-Case Rule Benchmark**. |
| **~31% "I don't recognise this transaction" disputes** | **Customer Portal Clarity Gate** + **Clarity Agent Hub** mapping raw descriptors (e.g. `BNDL TECH PVT LTD BLR`) to trading name, category, city, and auth method with live deflection tracking. |
| **34-day median resolution & 3.4 human touches** | **Risk-Tiered Maker-Checker** (`< ₹5,000` high confidence = 1 analyst; `>= ₹5,000`/override/RBI breach = Operations Supervisor) + Agent-Assist Sidecar. |
| **RBI Ombudsman complaints (+40%/yr)** | **Dual-Clock SLA Engine** tracking T+10 provisional credit, T+90 final resolution, T+8 / T+75 automatic Breach Watchlist escalation, and 3-working-day zero-liability flag. |
| **~40% incomplete email disputes** | **Branch Staff Auto-Intake** + Critic confidence routing + mandatory evidence check -> `AWAITING_CUSTOMER_INFO`. |

## Dispute Workflow State Machine

`RAISED` → `CATEGORISED` → `PROVISIONAL_CREDIT_DECISION` → `EVIDENCE_GATHERING` → `READY_TO_FILE` → `QUEUED_FOR_DAILY_BATCH` → `FILED_WITH_NETWORK` → `REPRESENTMENT` → `PRE_ARBITRATION` (optional) → `RESOLVED_CREDITED` or `RESOLVED_DEBITED` → `CUSTOMER_LETTER_SENT` → `CLOSED`.

- **Provisional Credit Before Evidence**: A dispute can be provisionally credited before evidence is complete; mandatory evidence completeness is enforced before `READY_TO_FILE`.
- **Provisional Credit Reversal**: Resolving as `RESOLVED_DEBITED` automatically reverses any applied provisional credit, records the reversal event on the timeline, and uses the locked reversal letter template.
- **Side States**: `AWAITING_CUSTOMER_INFO`, `DEFLECTED_BY_MERCHANT_CLARITY` (terminal), `FRAUD_HANDOFF`, and loopback from `REPRESENTMENT`/`PRE_ARBITRATION` to `EVIDENCE_GATHERING`.

## Roles & Governance Ownership (Enforced in UI & `src/services`)

1. **Customer (`CUSTOMER`)**: Mobile-width Customer Portal with proactive Clarity Agent notifications, guided intake, timeline with provisional credit status, and **no freeform AI chat** (Legal & Conduct policy).
2. **Branch Staff (`BRANCH_STAFF`)**: **Clarity Agent Hub** (live customer re-verification tracking), **Manual Entry**, and **Auto-Intake** (Critic-scored queue).
3. **Dispute Analyst (`DISPUTE_ANALYST`)**: **Operations Home** & **Disputes Queue** workbench (4-stage dynamic agent verification, low-value `< ₹5,000` PC confirmation, evidence gathering, forwarding to Operations Supervisor).
4. **Operations Supervisor (`OPS_SUPERVISOR`)**: High-value (`>= ₹5,000`), override, and RBI-breach approvals with strict **maker-checker** (`preparedByUserId !== approvedByUserId`), and **Daily Batch Exporter** (`.CSV` preview).
5. **Conduct & Compliance Reviewer (`COMPLIANCE_REVIEWER`)**: **Governance Dashboard** (including the **Decision & Ownership Matrix**) and **Locked Templates** owner; not in the per-ticket loop.
6. **Fraud Risk Analyst (`FRAUD_RISK_ANALYST`)**: Dedicated **Fraud Handoff** view for `FRAUD_HANDOFF` cases and adversarial/blocked emails.
7. **Executive (`EXECUTIVE`)**: **Business Dashboard** and **Live Architecture** metrics.
8. **Administrator (`ADMINISTRATOR`)**: **Admin Command** (Agent Registry, Prompt Studio, Models & Settings, Cost Dashboard, Tracing Panel, Versioned Network Rules with reviewer approval & open-case impact, MCP Connections, Synthetic Data Controls) + **Backtest & Synthetic Deterministic Evaluation**.
