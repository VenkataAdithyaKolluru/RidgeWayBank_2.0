# Ridgeway Bank — Card Disputes Command Center

An interactive, TypeScript-strict prototype of **Ridgeway Bank Card Disputes Command Center**: an agentic enterprise web application for card disputes, statutory RBI SLAs, and network chargeback lifecycles.

## Running & Testing

```bash
npm install
npm run dev
npm test
npm run build
```

## Mapping Case-Brief Problems to Features

| Case-Brief Problem | Command Center Feature |
|---|---|
| **~9% missed network deadlines (₹19 Cr/yr write-offs)** | Deterministic **Deadline Agent** (`17:00 IST` cut-off), 72h Amber & 24h Red alerts, simulated clock controls, and **Daily Network Batch Exporter** (`.CSV` per network). |
| **~22% representment losses from wrong reason codes** | **Reason-Code & Evidence Agent** + **60-Case Backtest Runner** demonstrating lift over the ~78% human baseline, with Accept / Edit (justified override) / Reject controls. |
| **~31% "I don't recognise this transaction" disputes** | **Customer Merchant Clarity Gate** mapping raw descriptors (e.g. `BNDL TECH PVT LTD BLR`) to trading name, category, city, and auth method (`Chip & PIN`, `3DS`, `UPI on credit`) with live deflection tracking. |
| **34-day median resolution & 3.4 human touches** | **Risk-Tiered Maker-Checker** (`< ₹5,000` high confidence = 1 analyst; `>= ₹5,000`/override/RBI breach = Supervisor) + Agent-Assist Sidecar. |
| **RBI Ombudsman complaints (+40%/yr)** | **Dual-Clock SLA Engine** tracking T+10 shadow provisional credit, T+90 final resolution, T+8 / T+75 automatic Breach Watchlist escalation, and 3-working-day zero-liability flag. |
| **~40% incomplete email disputes** | **Intake Agent** + mandatory evidence check -> `AWAITING_CUSTOMER_INFO` + one-click **Approved Missing-Info Checklist** & customer reply simulation. |

## Dispute Workflow State Machine

`RAISED` → `CATEGORISED` → `PROVISIONAL_CREDIT_DECISION` → `EVIDENCE_GATHERING` → `READY_TO_FILE` → `QUEUED_FOR_DAILY_BATCH` → `FILED_WITH_NETWORK` → `REPRESENTMENT` → `PRE_ARBITRATION` (optional) → `RESOLVED_CREDITED` or `RESOLVED_DEBITED` → `CUSTOMER_LETTER_SENT` → `CLOSED`.

- **Provisional Credit Before Evidence**: A dispute can be provisionally credited before evidence is complete; mandatory evidence completeness is enforced only before `READY_TO_FILE`.
- **Provisional Credit Reversal**: Resolving as `RESOLVED_DEBITED` automatically reverses any applied provisional credit, records the reversal event on the timeline, and uses the locked reversal letter template.
- **Side States**: `AWAITING_CUSTOMER_INFO`, `DEFLECTED_BY_MERCHANT_CLARITY` (terminal), `FRAUD_HANDOFF` (read-only), and loopback from `REPRESENTMENT`/`PRE_ARBITRATION` to `EVIDENCE_GATHERING`.

## Roles (Enforced in UI & `src/services`)

1. **Customer**: Mobile-width portal with Merchant Clarity Gate, guided Zod-validated intake, timeline with provisional credit status, and **no freeform AI chat** (2025 Legal & Conduct policy).
2. **Contact Centre Agent**: Guided intake for customers, unstructured email intake & guardrail testing, agent-assist suggestions, dual clocks.
3. **Branch Staff**: In-person intake with branch notes and synthetic document upload.
4. **Dispute Analyst**: Queue workbench, Accept/Edit/Reject recommendations, low-value PC confirmation, evidence gathering, locked template sending.
5. **Operations Supervisor**: High-value (`>= ₹5,000`), override, and RBI-breach approvals with strict **maker-checker** (`preparedByUserId !== approvedByUserId`), Daily Batch Exporter, and Backtest Runner.
6. **Conduct & Compliance Reviewer**: Owns and approves the locked template library; not in the per-ticket loop.
7. **Fraud Risk Analyst**: Read-only view of `FRAUD_HANDOFF` cases only.
8. **Administrator**: Agent Registry, Prompt Studio (with diff & 2nd-admin approval), Models & Settings (with fallback simulation), Cost Dashboard, Tracing Panel, Network Rules & Changelog, Architecture & Rollout tab, and Synthetic Data Controls.

## Agent Catalogue

- **Deterministic**: `deadline_agent` (17:00 IST cut-offs, Amber/Red alerts, RBI clocks), `guardrail_agent` (PCI PAN/CVV redaction + prompt-injection blocking), `batch_export_agent` (daily bulk CSV).
- **LLM (via `BankAIGateway` with explicit tool allowlists)**: `intake_agent`, `reason_code_agent`, `evidence_agent`, `merchant_clarity_agent`, `representment_drafter`, `fraud_triage_router`.

## Solution Shaping (First Slice vs. Supervised Lifecycle)

- **First Slice (Highlighted Core)**:
  1. **Deadline Tracking & Daily Batch Cut-Off** (`17:00 IST` network clock, 72h Amber / 24h Red alerts, RBI T+8/T+10/T+75/T+90 dual-clock SLA).
  2. **Reason-Code & Evidence Assistant** (with 60-case backtest lift over the ~78% human baseline).
  3. **Customer Merchant Clarity Gate** (resolving ~31% unrecognised descriptor disputes before intake).
- **Supervised Later-Lifecycle Slices**: Risk-tiered maker-checker provisional credit (`< ₹5,000` vs `>= ₹5,000`), evidence gathering, representment drafting, locked compliance resolution letters, and `RESOLVED_DEBITED` provisional credit reversal.
- **Deferred Items**: Real card network APIs/SFTP batch transport, real central CRM integration, and live Fraud Risk case-management integration (`FRAUD_HANDOFF` is read-only).

## Synthetic Data & Assumptions

- Fixed deterministic seed (`20261129`): 300 disputes, 40 fictional merchants, 80 customers with `tok_` references, 1,500 transactions, 4 network rule tables, 60 historical backtest cases (~78.3% human win baseline derived from the brief's ~22% reason-code loss rate), 5 adversarial emails with raw 16-digit PANs and prompt injections, and 8 months of historical/Ombudsman metrics (~1,900/quarter baseline).
- **Outcome Metric Assumption**: Primary success is measured by **missed-deadline write-offs avoided (₹ Cr/yr)**, **representment win-rate lift (%)**, **merchant clarity deflection count**, and **median resolution days / human touches per dispute** against the case-brief baselines (₹19 Cr, 78%, 34 days, 3.4 touches).
- **Platform Assumptions**: Simulated 120ms async latency for service calls; INR currency formatting; primary/fallback LLM adapters run deterministically offline with an env-configurable gateway stub (`VITE_BANK_AI_GATEWAY_URL`).
