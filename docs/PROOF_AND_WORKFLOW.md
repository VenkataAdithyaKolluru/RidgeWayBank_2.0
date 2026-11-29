# Ridgeway Bank Card Disputes Command Center — Proof & End-to-End Walkthrough

**Verification Run:**
- `npm install`: exited `0` (`up to date in 1s`).
- `npm test --silent`: exited `0` — **8 test files passed, 17 tests passed, 0 failed**.
- `npm run dev`: running on `http://localhost:5173/` (Vite v5.4.21, HMR active).
- **Method:** Vitest unit tests + source-code tracing across `src/domain`, `src/services`, `src/data`, and `src/features`.

---

## 1. Summary Table (Problems 1–17)

| # | Problem | Status | Stage(s) | Screen (Route & Role) | Proof Reference |
|---|---|---|---|---|---|
| 1 | Missed network deadlines (9% write-off) | **Proved** | `READY_TO_FILE` → `QUEUED_FOR_DAILY_BATCH` → `FILED_WITH_NETWORK` | `/home` (`OPS_SUPERVISOR`, `DISPUTE_ANALYST`), `/batch` (`OPS_SUPERVISOR`) | `deadlines.test.ts` (3 tests); `deadlines.ts#L61-L119`; `stateMachine.ts#L109-L118`; `batchExporter.ts#L4-L54` |
| 2 | Wrong reason codes (22% representment losses) | **Proved** | `RAISED` → `CATEGORISED`, `EVIDENCE_GATHERING` | `/queue` (`DISPUTE_ANALYST`, `OPS_SUPERVISOR`), `/backtest` (`OPS_SUPERVISOR`, `ADMINISTRATOR`) | `reasonCodes.test.ts` (1 test); `reasonCodes.ts#L19-L160`; `BacktestPage.tsx#L38-L118` |
| 3 | "I don't recognise this" disputes (31%) | **Proved** | `RAISED` / `CATEGORISED` → `DEFLECTED_BY_MERCHANT_CLARITY` | `/customer` (`CUSTOMER`), `/dashboard` (`OPS_SUPERVISOR`, `ADMINISTRATOR`) | `useAppStore.ts#L305-L368`; `CustomerPortalPage.tsx#L192-L241`; `BusinessDashboardPage.tsx#L123-L130` |
| 4 | Median resolution 34 days & 3.4 touches | **Proved** | All active stages → `RESOLVED_CREDITED` / `RESOLVED_DEBITED` | `/dashboard` (`OPS_SUPERVISOR`, `COMPLIANCE_REVIEWER`, `ADMINISTRATOR`) | `BusinessDashboardPage.tsx#L31-L44`, `#L112-L139`; `useAppStore.ts#L435-L441`; `disputeService.ts#L113`, `#L167` |
| 5 | RBI ombudsman exposure (+40%/yr, ~1,900/qtr) | **Proved** | All active stages (`T+8`, `T+10`, `T+75`, `T+90`) | `/home`, `/queue`, `/dashboard` | `deadlines.test.ts#L46-L71`; `deadlines.ts#L121-L172`; `DualClockCard.tsx`; `OperationsHomePage.tsx#L153-L259` |
| 6 | Incomplete email disputes (40%) | **Proved** | `CATEGORISED` / `EVIDENCE_GATHERING` ↔ `AWAITING_CUSTOMER_INFO` | `/intake` (`CONTACT_CENTRE`, `BRANCH_STAFF`), `/queue` (`DISPUTE_ANALYST`, `OPS_SUPERVISOR`) | `StaffIntakePage.tsx#L118-L204`; `DisputesQueuePage.tsx#L314-L345`, `#L372-L393` |
| 7 | Conduct policy (no freeform AI chat; locked templates) | **Proved** | `RAISED`, `AWAITING_CUSTOMER_INFO`, `CUSTOMER_LETTER_SENT` | `/customer` (`CUSTOMER`), `/compliance` (`COMPLIANCE_REVIEWER`), `/admin` (`ADMINISTRATOR`) | `CustomerPortalPage.tsx#L150-L159`; `disputeService.ts#L35-L54`; `AdminPanelPage.tsx#L368-L371` |
| 8 | Fraud disputes (`FRAUD_HANDOFF`) | **Proved** | `RAISED`..`EVIDENCE_GATHERING` → `FRAUD_HANDOFF` | `/queue` (`DISPUTE_ANALYST`, `OPS_SUPERVISOR`), `/fraud` (`FRAUD_RISK_ANALYST`) | `FraudHandoffPage.tsx#L8-L86`; `DisputesQueuePage.tsx#L1073-L1095`; `README.md#L56` |
| 9 | PCI DSS (no raw PAN; Vault + Guardrail) | **Proved** | All LLM agent invocations | `/intake`, `/queue`, `/admin` (Tracing tab) | `pciRedaction.test.ts` (3 tests incl. 5 adversarial emails); `cardPlatform.ts#L8-L26`; `pciRedaction.ts` |
| 10 | Prompt injection blocking & tracing | **Proved** | Email Intake & AI Gateway pre-call | `/intake` (`CONTACT_CENTRE`, `BRANCH_STAFF`), `/admin` (Tracing tab) | `pciRedaction.test.ts#L15-L33`; `aiGateway.ts#L43-L88`; `AdminPanelPage.tsx#L635-L820` |
| 11 | Rate limit 10 req/s & warehouse split | **Proved** | Transaction & history lookup | Header telemetry (`DISPUTE_ANALYST`, `OPS_SUPERVISOR`, `ADMINISTRATOR`) | `rateLimiter.test.ts` (1 test); `rateLimiter.ts`; `cardPlatform.ts#L37-L86` |
| 12 | AI gateway & tool allowlists | **Proved** | Every LLM agent call | `/admin` (Agent Registry & Tracing tabs) | `aiGateway.test.ts` (1 test); `aiGateway.ts#L90-L133`; `registry.ts#L43-L115` |
| 13 | Human confirmation & maker-checker | **Proved** | `CATEGORISED` → `PROVISIONAL_CREDIT_DECISION` | `/queue` (`DISPUTE_ANALYST`, `OPS_SUPERVISOR`) | `permissions.test.ts#L33-L38`; `disputeService.test.ts` (1 test); `AgentRecommendationCard.tsx` |
| 14 | Risk tiers (₹5,000) & PC before evidence | **Proved** | `CATEGORISED` → `PROVISIONAL_CREDIT_DECISION` → `EVIDENCE_GATHERING` | `/queue` (`DISPUTE_ANALYST`, `OPS_SUPERVISOR`) | `permissions.test.ts#L19-L31`; `stateMachine.test.ts#L49-L104`; `permissions.ts#L70-L99` |
| 15 | Provisional credit reversal on debit | **Proved** | `REPRESENTMENT` / `FILED_WITH_NETWORK` → `RESOLVED_DEBITED` → `CUSTOMER_LETTER_SENT` | `/queue` (`DISPUTE_ANALYST`, `OPS_SUPERVISOR`) | `stateMachine.test.ts#L106-L132`; `stateMachine.ts#L126-L141`; `DisputesQueuePage.tsx#L395-L414` |
| 16 | Fallback model switch recorded in trace | **Proved** | Any LLM agent invocation when primary fails | `/admin` (Settings & Tracing tabs), Header `Fallback active` pill | `aiGateway.ts#L151-L182`; `AppShell.tsx#L258-L262`; `AdminPanelPage.tsx#L360-L367` |
| 17 | Cost per dispute (52k/mo) & business baselines | **Proved** | Governance & Operations reporting | `/admin` (Cost Dashboard tab), `/dashboard` (`OPS_SUPERVISOR`, `ADMINISTRATOR`) | `cost.ts#L21-L63`; `AdminPanelPage.tsx#L455-L600`; `BusinessDashboardPage.tsx#L89-L145` |

---

## 2. Proof Detail (Problems 1–17)

### 1. Missed Network Deadlines (9% write-off)
- **Stage:** `READY_TO_FILE` → `QUEUED_FOR_DAILY_BATCH` → `FILED_WITH_NETWORK` (or blocked if overdue without a recorded missed-deadline event).
- **Screen:** Operations Home (`/home`, `OPS_SUPERVISOR` / `DISPUTE_ANALYST`), Disputes Queue (`/queue`), and Daily Batch Exporter (`/batch`, `OPS_SUPERVISOR`).
- **Proof:**
  - Tests: `deadlines.test.ts` — `"computes 17:00 IST cut-off and triggers Amber at 72h and Red at 24h"` and `"blocks filing after missed cut-off unless a missed-deadline event is recorded"`.
  - Code: `computeEffectiveCutoffIso` and `evaluateDualClocks` (`src/domain/deadlines.ts#L61-L119`), `transitionDispute` (`src/domain/stateMachine.ts#L109-L118`), `applyDeadlineSweep` (`src/state/useAppStore.ts#L136-L173`), and `exportNetworkBatch` (`src/services/batchExporter.ts#L4-L54`).
  - Action: Advancing simulated time (`+24h` / `+72h` in `AppShell.tsx`) triggers Amber/Red alerts and records a missed-deadline timeline event + write-off exposure; clicking **Generate & Upload Daily Bulk File (.CSV)** on `/batch` exports CSV and moves queued disputes to `FILED_WITH_NETWORK`.
- **Baseline:** `₹19 Cr (9%)` annual write-off baseline displayed on `/dashboard` (`BusinessDashboardPage.tsx#L93-L98`).

### 2. Wrong Reason Codes (22% representment losses)
- **Stage:** `RAISED` → `CATEGORISED` (and `EVIDENCE_GATHERING` checklist).
- **Screen:** Disputes Queue (`/queue`, `DISPUTE_ANALYST` / `OPS_SUPERVISOR`) and Backtest Runner (`/backtest`, `OPS_SUPERVISOR` / `ADMINISTRATOR`).
- **Proof:**
  - Test: `reasonCodes.test.ts` — `"suggests matching reason code and computes backtest lift"`.
  - Code: `suggestReasonCodeForDispute` and `scoreBacktest` (`src/domain/reasonCodes.ts#L19-L160`), `AgentRecommendationCard.tsx` (Accept / Edit Override / Reject).
  - Action: Clicking **Suggest Reason Code** runs `reason_code_agent` and keeps `dispute.reasonCode` as `'PENDING'` until human Accept/Override; clicking **Run Backtest (60 Historical Cases)** on `/backtest` compares human vs. agent win rates and lists prevented losses.
- **Baseline:** `~78%` synthetic human baseline (from ~22% loss rate) explicitly labelled in `reasonCodes.ts#L156-L157` and shown on `/backtest` (`BacktestPage.tsx#L44-L58`) and `/dashboard` (`BusinessDashboardPage.tsx#L101-L108`).

### 3. "I don't recognise this" Disputes (31%)
- **Stage:** `RAISED` / `CATEGORISED` → `DEFLECTED_BY_MERCHANT_CLARITY` (terminal).
- **Screen:** Customer Portal (`/customer`, `CUSTOMER`), Business Dashboard (`/dashboard`).
- **Proof:**
  - Code: `deflectByMerchantClarity` (`src/state/useAppStore.ts#L305-L368`) and Merchant Clarity Gate modal (`CustomerPortalPage.tsx#L192-L241`) displaying fictional `merchantName`, `merchantCategory`, `merchantCity`, `rawDescriptor`, and `authMethod`.
  - Action: Clicking **I don't recognise this** → **I recognise this now** logs `DEFLECTED_BY_MERCHANT_CLARITY` and increments `deflectionCount`.
- **Baseline:** `Targets 31% unrecognised` displayed on `/dashboard` (`BusinessDashboardPage.tsx#L123-L130`).

### 4. Median Resolution (34 days) & Human Touches (3.4)
- **Stage:** Measured across active lifecycle transitions into `RESOLVED_CREDITED` / `RESOLVED_DEBITED`.
- **Screen:** Business Dashboard (`/dashboard`, `OPS_SUPERVISOR` / `COMPLIANCE_REVIEWER` / `ADMINISTRATOR`).
- **Proof:**
  - Code: `BusinessDashboardPage.tsx#L31-L44` computes `avgHumanTouches` from `disputes.reduce((s, d) => s + d.humanTouches, 0) / disputes.length` and `liveMedianResolutionDays` from resolved disputes (`d.resolvedAt - d.raisedAt`); `humanTouches` is incremented in `disputeService.ts#L113`, `#L167` and `useAppStore.ts#L435-L441`.
- **Baseline:** `vs 34d baseline` and `vs 3.4 baseline` displayed in the KPI cards (`BusinessDashboardPage.tsx#L112-L139`).

### 5. RBI Ombudsman Exposure (+40%/yr, ~1,900/qtr)
- **Stage:** Monitored across all non-terminal states (`T+8`, `T+10`, `T+75`, `T+90`).
- **Screen:** Operations Home (`/home`), Disputes Queue (`/queue`), Business Dashboard (`/dashboard`).
- **Proof:**
  - Test: `deadlines.test.ts` — `"flags RBI T+8 watchlist, T+10 breach, T+75 watchlist, and T+90 compensation"`.
  - Code: `evaluateDualClocks` & `isOnRbiBreachWatchlist` (`src/domain/deadlines.ts#L121-L172`), `DualClockCard.tsx#L61-L128`, `OperationsHomePage.tsx#L213-L259`.
- **Baseline:** `~1,900/qtr, +40%/yr Baseline` displayed on the Ombudsman trend chart (`BusinessDashboardPage.tsx#L176-L178`) and seeded in `seed.ts#L553-L559`.

### 6. Incomplete Email Disputes (40%)
- **Stage:** `CATEGORISED` / `EVIDENCE_GATHERING` ↔ `AWAITING_CUSTOMER_INFO`.
- **Screen:** Staff Guided Intake (`/intake`, `CONTACT_CENTRE` / `BRANCH_STAFF`) and Disputes Queue (`/queue`, `DISPUTE_ANALYST` / `OPS_SUPERVISOR`).
- **Proof:**
  - Code: `StaffIntakePage.tsx#L118-L204` (`getMissingEvidence` moves incomplete disputes to `AWAITING_CUSTOMER_INFO` and offers **Send Approved Missing-Info Checklist**); `DisputesQueuePage.tsx#L314-L345` (`handleSimulateCustomerReply` runs `evidence_agent`, attaches the missing document, and transitions back to `EVIDENCE_GATHERING`) and `#L372-L393` (`handleSendMissingInfoChecklist`).
- **Baseline:** Mapped from the 40% incomplete email problem in `README.md#L23`.

### 7. Conduct Policy (No Freeform AI Chat; Locked Templates)
- **Stage:** `RAISED`, `AWAITING_CUSTOMER_INFO`, `CUSTOMER_LETTER_SENT`.
- **Screen:** Customer Portal (`/customer`), Locked Templates (`/compliance`, `COMPLIANCE_REVIEWER`), Admin Settings (`/admin`, `ADMINISTRATOR`).
- **Proof:**
  - Code: Policy banner in `CustomerPortalPage.tsx#L150-L159`; disabled policy lock checkbox in `AdminPanelPage.tsx#L368-L371`; `renderLockedTemplate` Zod-slot validation in `disputeService.ts#L35-L54`; no agent can send customer messages or transition state autonomously (`agentRunner.ts#L153` sets `WAITING_FOR_HUMAN`).
- **Baseline:** 2025 Legal & Conduct policy precedent enforced across UI and services.

### 8. Fraud Disputes (`FRAUD_HANDOFF`)
- **Stage:** `RAISED` / `CATEGORISED` / `PROVISIONAL_CREDIT_DECISION` / `EVIDENCE_GATHERING` → `FRAUD_HANDOFF`.
- **Screen:** Disputes Queue (`/queue`) and Fraud Handoff (`/fraud`, `FRAUD_RISK_ANALYST`).
- **Proof:**
  - Code: `FraudHandoffPage.tsx#L8-L86` filters `d.state === 'FRAUD_HANDOFF'` with read-only access; `DisputesQueuePage.tsx#L1073-L1095` triggers `fraud_triage_router` or **Fraud Handoff**; `README.md#L56` documents live Fraud Risk integration as deferred.
- **Baseline:** Out-of-scope integration boundary recorded in `README.md#L56`.

### 9. PCI DSS (Vault + Guardrail Redaction)
- **Stage:** All LLM calls and card lookups.
- **Screen:** Staff Intake (`/intake`), Disputes Queue (`/queue`), Admin Tracing (`/admin`).
- **Proof:**
  - Test: `pciRedaction.test.ts` — `"redacts raw 16-digit PANs and CVVs"` and `"redacts PANs and blocks injections across all 5 seeded adversarial emails"`.
  - Code: `CardPlatformVault` (`src/services/cardPlatform.ts#L8-L26`) only resolves `tok_` IDs to masked PANs (`•••• 4821`); `runGuardrailCheck` (`src/domain/pciRedaction.ts`) redacts PANs/CVVs before `bankAIGateway` invokes any model.
- **Baseline:** Zero raw PAN exposure in app state, traces, or UI.

### 10. Prompt Injection Blocking & Tracing
- **Stage:** Pre-inference guardrail inside `bankAIGateway.invoke`.
- **Screen:** Staff Intake (`/intake` — 5 adversarial email samples) and Admin Tracing (`/admin`).
- **Proof:**
  - Test: `pciRedaction.test.ts` — `"blocks prompt-injection payloads"` and `"redacts PANs and blocks injections across all 5 seeded adversarial emails"`.
  - Code: `bankAIGateway.ts#L43-L88` blocks injection patterns, logs a `BLOCKED` trace to `tracingService`, and returns `ok: false` so `StaffIntakePage.tsx#L159-L165` aborts before creating or mutating any dispute.
- **Baseline:** 100% block rate on seeded adversarial payloads.

### 11. Rate Limit (10 req/s) & Warehouse Split
- **Stage:** Card platform authorisation lookup vs. 18-month historical reads.
- **Screen:** Header telemetry bar (`DISPUTE_ANALYST`, `OPS_SUPERVISOR`, `ADMINISTRATOR`).
- **Proof:**
  - Test: `rateLimiter.test.ts` — `"allows 10 req/s and routes excess burst to warehouse cache without errors"` (10 live + 15 cache fallback for a 25 req/s burst).
  - Code: `TokenBucketRateLimiter` (`src/services/rateLimiter.ts`), `cardPlatformService.simulateBurst` and `cloudWarehouseService.queryHistoricalTransactions` (`src/services/cardPlatform.ts#L37-L86`).
- **Baseline:** `10 req/s` live card-platform limit.

### 12. AI Gateway & Tool Allowlists
- **Stage:** Every LLM agent invocation.
- **Screen:** Admin Command (`/admin` — Agent Registry & Tracing tabs).
- **Proof:**
  - Test: `aiGateway.test.ts` — `"blocks Intake Agent from calling queue_network_batch and logs a BLOCKED trace"`.
  - Code: `bankAIGateway.ts#L90-L133` validates `requestedTools` against `agent.toolAllowlist` (`src/agents/registry.ts#L43-L115`) and logs `TOOL_ALLOWLIST_BLOCKED`.
- **Baseline:** Zero unauthorised tool executions.

### 13. Human Confirmation & Maker-Checker
- **Stage:** `RAISED` → `CATEGORISED` → `PROVISIONAL_CREDIT_DECISION`.
- **Screen:** Disputes Queue (`/queue`, `DISPUTE_ANALYST`, `OPS_SUPERVISOR`).
- **Proof:**
  - Tests: `permissions.test.ts` (`"blocks self-approval via maker-checker rule"`) and `disputeService.test.ts` (`"rejects self-approval when preparedByUserId equals actorId"`).
  - Code: `validateMakerChecker` (`src/domain/permissions.ts#L104-L115`), `disputeService.applyProvisionalCreditDecision` (`src/services/disputeService.ts#L99-L102`), and `AgentRecommendationCard.tsx`.
- **Baseline:** Strict separation (`preparedByUserId !== approvedByUserId`) enforced in service layer.

### 14. Risk Tiers (₹5,000) & Provisional Credit Before Evidence
- **Stage:** `CATEGORISED` → `PROVISIONAL_CREDIT_DECISION` → `EVIDENCE_GATHERING` → `READY_TO_FILE`.
- **Screen:** Disputes Queue (`/queue`).
- **Proof:**
  - Tests: `permissions.test.ts` (`"requires Supervisor for >= ₹5,000, overrides, or RBI breaches"`) and `stateMachine.test.ts` (`"allows provisional credit decision before evidence is complete"`, `"blocks READY_TO_FILE when mandatory evidence is missing"`).
  - Code: `evaluateProvisionalCreditTier` (`src/domain/permissions.ts#L70-L99`), `transitionDispute` (`src/domain/stateMachine.ts#L102-L107`).
- **Baseline:** `₹5,000` threshold, override, `<78%` confidence, or RBI breach triggers Supervisor tier.

### 15. Provisional Credit Reversal on `RESOLVED_DEBITED`
- **Stage:** `REPRESENTMENT` / `FILED_WITH_NETWORK` → `RESOLVED_DEBITED` → `CUSTOMER_LETTER_SENT`.
- **Screen:** Disputes Queue (`/queue`).
- **Proof:**
  - Test: `stateMachine.test.ts` — `"reverses provisional credit and records metadata when resolving as RESOLVED_DEBITED"`.
  - Code: `transitionDispute` (`src/domain/stateMachine.ts#L126-L141`) flips `provisionalCredit.status` to `'REVERSED'` with `reversedAt` and `metadata.provisionalCreditReversedInr`; `DisputesQueuePage.tsx#L395-L414` renders the `RESOLUTION_DEBIT_REVERSAL` locked template with `reversal_amount_inr`.
- **Baseline:** 100% of debited cases with prior PC record a timeline reversal event and locked letter.

### 16. Fallback Model Switch Recorded in Trace
- **Stage:** Model invocation inside `bankAIGateway.invoke`.
- **Screen:** Admin Command (`/admin` — Settings & Tracing tabs) and Header `Fallback active` pill (`AppShell.tsx#L258-L262`).
- **Proof:**
  - Code: `bankAIGateway.ts#L151-L182` records an `ERROR` span on the primary model, switches to `settings.fallbackModel`, adds a `FALLBACK` span, and sets `trace.status = 'FALLBACK'` and `usedFallback = true`.
- **Baseline:** Automatic single-retry + fallback continuity on primary model failure.

### 17. Cost per Dispute (52k/mo) & Business Baselines
- **Stage:** Gateway cost telemetry & executive reporting.
- **Screen:** Admin Cost Dashboard (`/admin` Cost tab) and Business Dashboard (`/dashboard`).
- **Proof:**
  - Code: `computeCostSummary` (`src/services/cost.ts#L21-L63`) calculates `avgCostPerDisputeInr` and `projectedMonthlyCostAt52kInr` (`avgCostPerDisputeInr * 52_000`); `AdminPanelPage.tsx#L455-L600` renders budget cap utilization and per-agent spend; `BusinessDashboardPage.tsx#L89-L145` compares all KPIs against case-brief baselines.
- **Baseline:** `52,000 disputes/month` projection, `dailyBudgetCapInr`, `₹19 Cr` write-off, `78%` win rate, `34d` resolution, `3.4` touches, `~1,900/qtr` Ombudsman.

---

## 3. End-to-End Dispute Walkthroughs

### Walkthrough A: High-Value Case (≥ ₹5,000 — Ops Supervisor Maker-Checker & `RESOLVED_DEBITED` Reversal)
Example path using a high-value Visa Goods-Not-Received dispute (e.g. **₹8,200** at **Lakeside Grocers**):

| Stage | State | Role & Screen | System Action (Agents / Tools / Rules) | Human Confirmation | Timeline & Audit Log | Customer Sees |
|---|---|---|---|---|---|---|
| 1. Raise | `RAISED` | `CUSTOMER` (`/customer`) or `CONTACT_CENTRE` (`/intake`) | Clarity Gate shows trading name, city, auth method. On submit, `IntakeSchema` validates fields; `reasonCode` starts as `'PENDING'`. | Customer clicks **Still don't recognise, raise dispute** and submits intake. | `tl_...`: `null -> RAISED` by Customer/Agent. | Dispute `caseRef` in **My Disputes** with `PC: Not Applied`. |
| 2. Categorise | `CATEGORISED` | `DISPUTE_ANALYST` (`/queue`) | Analyst runs **Suggest Reason Code** (`reason_code_agent` via `BankAIGateway`; tools: `read_dispute`, `read_network_rules`). | Analyst clicks **Accept** on recommendation (`13.1`, `89%` conf) and **Move to CATEGORISED**. | `preparedByUserId` set; `humanTouches` incremented; `RAISED -> CATEGORISED` logged. | Status updated to `CATEGORISED`. |
| 3. Provisional Credit | `PROVISIONAL_CREDIT_DECISION` → `EVIDENCE_GATHERING` | `OPS_SUPERVISOR` (`/queue`) | `evaluateProvisionalCreditTier` flags `>= ₹5,000` (requires Supervisor). `validateMakerChecker` enforces `preparedByUserId !== actorId`. | Supervisor (`usr_sup_1`) clicks **Approve & Apply Provisional Credit (₹8,200)**. | `provisionalCredit.status = 'APPLIED'`; two events logged (`CATEGORISED -> PROVISIONAL_CREDIT_DECISION -> EVIDENCE_GATHERING`); RBI T+10 clock stops. | Timeline shows **Applied: ₹8,200**. |
| 4. Evidence & Missing-Info Loop | `EVIDENCE_GATHERING` → `AWAITING_CUSTOMER_INFO` → `EVIDENCE_GATHERING` | `DISPUTE_ANALYST` (`/queue`) | `evidence_agent` flags missing `RECEIPT`, `DELIVERY_PROOF`, `EMAIL_THREAD`. Analyst sends locked `MISSING_INFO` template; **Simulate Customer Email Reply** runs `guardrail_agent` + `evidence_agent`. | Analyst clicks **Send Locked Missing-Info Checklist**, then **Simulate Customer Email Reply**, then attaches remaining synthetic docs. | `EVIDENCE_GATHERING -> AWAITING_CUSTOMER_INFO -> EVIDENCE_GATHERING` with `agentRunId`. | Receives locked missing-info checklist; sees status return to `EVIDENCE_GATHERING`. |
| 5. Ready to File | `READY_TO_FILE` | `DISPUTE_ANALYST` (`/queue`) | `isEvidenceComplete` verifies all mandatory evidence for `13.1` is present before allowing transition. | Analyst clicks **Confirm READY TO FILE**. | `EVIDENCE_GATHERING -> READY_TO_FILE` recorded. | Status shows `READY TO FILE`. |
| 6. Daily Batch & Filed | `QUEUED_FOR_DAILY_BATCH` → `FILED_WITH_NETWORK` | `DISPUTE_ANALYST` (`/queue`) → `OPS_SUPERVISOR` (`/batch`) | `transitionDispute` verifies not overdue without missed-deadline event. `exportNetworkBatch` generates `.CSV` and transitions to `FILED_WITH_NETWORK`, stopping Network Filing Clock. | Analyst queues for batch; Supervisor clicks **Generate & Upload Daily Bulk File (.CSV)**. | `READY_TO_FILE -> QUEUED_FOR_DAILY_BATCH -> FILED_WITH_NETWORK` recorded. | Status shows `FILED WITH NETWORK`. |
| 7. Representment | `REPRESENTMENT` | `DISPUTE_ANALYST` (`/queue`) | Analyst runs **Draft Representment** (`representment_drafter`; tools: `read_dispute`, `read_evidence`). | Analyst clicks **Move to REPRESENTMENT** and edits/saves the rebuttal draft. | `FILED_WITH_NETWORK -> REPRESENTMENT` recorded. | Status shows `REPRESENTMENT`. |
| 8. Resolution (Debited + Reversal) | `RESOLVED_DEBITED` | `OPS_SUPERVISOR` (`/queue`) | `transitionDispute` automatically sets `provisionalCredit.status = 'REVERSED'`, `reversedAt = nowIso`, and records `provisionalCreditReversedInr: 8200`. | Supervisor clicks **Resolve Debited (Reverse PC)**. | `REPRESENTMENT -> RESOLVED_DEBITED` with PC reversal metadata. | Timeline banner shows **Reversed: ₹8,200**. |
| 9. Customer Letter | `CUSTOMER_LETTER_SENT` | `DISPUTE_ANALYST` (`/queue`) | `renderLockedTemplate` fills locked `RESOLUTION_DEBIT_REVERSAL` template with `reversal_amount_inr` and `decision_date`. | Analyst clicks **Send Locked Customer Letter**. | `RESOLVED_DEBITED -> CUSTOMER_LETTER_SENT` recorded. | Receives locked reversal letter stating ₹8,200 and reversal date. |
| 10. Closure | `CLOSED` | `DISPUTE_ANALYST` (`/queue`) | Terminal transition; all SLA clocks stopped. | Analyst clicks **Close Dispute**. | `CUSTOMER_LETTER_SENT -> CLOSED` recorded. | Status shows `CLOSED` (Provisional Credit `REVERSED`). |

**Walkthrough A Closure Statement:** Dispute closed in state **`CLOSED`** with final outcome **Debited (₹8,200 provisional credit reversed)**, approved by **Vikram Rao (`OPS_SUPERVISOR`, `usr_sup_1`)**, recorded by timeline event **`CUSTOMER_LETTER_SENT -> CLOSED`**, with **Network Filing Clock stopped** (`FILED_WITH_NETWORK`) and **RBI T+10 & T+90 clocks stopped** (`RESOLVED_DEBITED` / `CLOSED`).

---

### Walkthrough B: Low-Value Case (< ₹5,000 — Analyst-Only Path & `RESOLVED_CREDITED`)
Example path using a low-value RuPay/Visa dispute (e.g. **₹2,450** at **Deccan Roasters**):

| Stage | State | Role & Screen | System Action | Human Confirmation | Timeline & Audit Log | Customer Sees |
|---|---|---|---|---|---|---|
| 1. Raise | `RAISED` | `CUSTOMER` (`/customer`) | Clarity Gate shows descriptor; customer still disputes; `reasonCode` starts `'PENDING'`. | Customer submits guided Zod-validated form. | `null -> RAISED` logged. | `RW-2026-...` in `RAISED`. |
| 2. Categorise | `CATEGORISED` | `DISPUTE_ANALYST` (`/queue`) | `reason_code_agent` suggests reason code + missing evidence. | Analyst clicks **Accept** and **Move to CATEGORISED**. | `RAISED -> CATEGORISED` logged. | `CATEGORISED`. |
| 3. Provisional Credit | `PROVISIONAL_CREDIT_DECISION` → `EVIDENCE_GATHERING` | `DISPUTE_ANALYST` (`/queue`) | `evaluateProvisionalCreditTier` returns `requiresSupervisor: false` (`< ₹5,000`); single analyst confirmation allowed. | Analyst (`usr_analyst_1`) clicks **Approve & Apply Provisional Credit (₹2,450)**. | `provisionalCredit.status = 'APPLIED'`; T+10 clock stops. | **Applied: ₹2,450**. |
| 4. Evidence & Missing-Info Loop | `EVIDENCE_GATHERING` ↔ `AWAITING_CUSTOMER_INFO` | `DISPUTE_ANALYST` (`/queue`) | Locked `MISSING_INFO` checklist sent; simulated customer reply runs `evidence_agent` and attaches missing file. | Analyst sends checklist, simulates reply, attaches remaining synthetic evidence. | `EVIDENCE_GATHERING -> AWAITING_CUSTOMER_INFO -> EVIDENCE_GATHERING`. | Sees checklist & updated evidence status. |
| 5. Ready & Batch | `READY_TO_FILE` → `QUEUED_FOR_DAILY_BATCH` → `FILED_WITH_NETWORK` | `DISPUTE_ANALYST` (`/queue`) → `OPS_SUPERVISOR` (`/batch`) | Evidence completeness verified; 17:00 IST CSV batch exported. | Analyst confirms `READY_TO_FILE` & queues; Supervisor exports `.CSV`. | `READY_TO_FILE -> QUEUED_FOR_DAILY_BATCH -> FILED_WITH_NETWORK`. | `FILED WITH NETWORK`. |
| 6. Representment & Win | `REPRESENTMENT` → `RESOLVED_CREDITED` | `DISPUTE_ANALYST` (`/queue`) | Acquirer/representment resolved in customer's favour; provisional credit remains permanently `APPLIED`. | Analyst clicks **Resolve Credited**. | `REPRESENTMENT -> RESOLVED_CREDITED` logged. | `RESOLVED CREDITED` (₹2,450 retained). |
| 7. Letter & Closure | `CUSTOMER_LETTER_SENT` → `CLOSED` | `DISPUTE_ANALYST` (`/queue`) | `renderLockedTemplate` renders `RESOLUTION_CREDIT` template; final closure stops all clocks. | Analyst clicks **Send Locked Customer Letter**, then **Close Dispute**. | `RESOLVED_CREDITED -> CUSTOMER_LETTER_SENT -> CLOSED`. | Receives locked credit confirmation letter; sees `CLOSED`. |

**Walkthrough B Closure Statement:** Dispute closed in state **`CLOSED`** with final amount **₹2,450 credited (permanent credit)**, confirmed by **Priya Nair (`DISPUTE_ANALYST`, `usr_analyst_1`)**, recorded by timeline event **`CUSTOMER_LETTER_SENT -> CLOSED`**, with **Network Filing Clock stopped** and **RBI T+10 & T+90 clocks stopped**.

---

## 4. Test Results (`npm test`)

Ran `npm test --silent`: **8 test files passed, 17 tests passed, 0 failed** (Duration: `2.54s`):
- `src/domain/stateMachine.test.ts` — **4 passed** (PC before evidence, missing-evidence block before `READY_TO_FILE`, `RESOLVED_DEBITED` PC reversal, illegal transition rejection)
- `src/domain/deadlines.test.ts` — **3 passed** (17:00 IST cut-off + 72h Amber / 24h Red alerts, RBI T+8/T+10/T+75/T+90 clocks, post-cutoff filing rejection without missed-deadline event)
- `src/domain/reasonCodes.test.ts` — **1 passed** (reason-code suggestion & 60-case backtest lift)
- `src/domain/permissions.test.ts` — **3 passed** (role boundaries, ₹5,000 tiering, maker-checker self-approval block)
- `src/domain/pciRedaction.test.ts` — **3 passed** (PAN/CVV redaction, injection blocking, all 5 seeded `ADVERSARIAL_EMAIL_SAMPLES`)
- `src/services/disputeService.test.ts` — **1 passed** (service-layer maker-checker rejection on `applyProvisionalCreditDecision`)
- `src/services/rateLimiter.test.ts` — **1 passed** (10 req/s token bucket + 25 req/s burst cache fallback)
- `src/services/aiGateway.test.ts` — **1 passed** (`intake_agent` blocked from `queue_network_batch` + `BLOCKED` trace)

---

## 5. Known Gaps & What Is Not Demonstrated

1. **`PRE_ARBITRATION` UI Transition:** `ALLOWED_TRANSITIONS` (`src/domain/stateMachine.ts#L27-L37`) and `DisputesQueuePage.tsx#L1003` support `PRE_ARBITRATION`, but there is no UI button to transition from `REPRESENTMENT` into `PRE_ARBITRATION` (only `RESOLVED_CREDITED`, `RESOLVED_DEBITED`, and `EVIDENCE_GATHERING` loop-back buttons are rendered).
2. **Offline Model Adapters:** `bankAIGateway` (`src/services/aiGateway.ts#L31-L34`) runs deterministic mock inference offline (`offline://mock-bank-ai-gateway`) rather than calling a live external LLM endpoint.
3. **Browser E2E Automation:** Verification was performed via Vitest unit tests, TypeScript/Vite compilation, and code tracing with `npm run dev` running on port `5173`; automated Playwright/headless browser UI clicks were not executed in this pass.
4. **External Integrations (Deferred by Design):** Real card-network SFTP/batch upload, live central CRM sync, and live Fraud Risk case-management integration are simulated in-memory.
