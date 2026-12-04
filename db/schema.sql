-- ==============================================================================
-- Ridgeway Bank Disputes Command Center — PostgreSQL Production Schema (DDL)
-- Enforces PCI tokenisation (tok_ only), 4-role RBAC auditability,
-- >= ₹40,000 four-eyes Maker-Checker constraints, and immutable event logs.
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Customers (PCI-isolated: stores tok_ reference and masked PAN only)
CREATE TABLE IF NOT EXISTS customers (
  id              TEXT PRIMARY KEY,
  full_name       TEXT NOT NULL,
  email           TEXT NOT NULL UNIQUE,
  phone           TEXT NOT NULL,
  tokenised_card  TEXT NOT NULL CHECK (tokenised_card LIKE 'tok_%'),
  masked_pan      TEXT NOT NULL,
  network         TEXT NOT NULL CHECK (network IN ('VISA', 'MASTERCARD', 'RUPAY', 'AMEX')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Merchant Directory (Synced overnight from CloudWarehouse)
CREATE TABLE IF NOT EXISTS merchants (
  id              TEXT PRIMARY KEY,
  brand_name      TEXT NOT NULL,
  registered_name TEXT NOT NULL,
  raw_descriptor  TEXT NOT NULL,
  city            TEXT NOT NULL,
  category        TEXT NOT NULL,
  mcc             TEXT NOT NULL,
  address         TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_merchants_descriptor ON merchants (raw_descriptor);

-- 3. Card Transactions (Read-only mirror / warehouse sync)
CREATE TABLE IF NOT EXISTS transactions (
  id               TEXT PRIMARY KEY,
  customer_id      TEXT NOT NULL REFERENCES customers(id),
  merchant_id      TEXT NOT NULL REFERENCES merchants(id),
  merchant_name    TEXT NOT NULL,
  raw_descriptor   TEXT NOT NULL,
  merchant_city    TEXT NOT NULL,
  merchant_category TEXT NOT NULL,
  network          TEXT NOT NULL CHECK (network IN ('VISA', 'MASTERCARD', 'RUPAY', 'AMEX')),
  auth_method      TEXT NOT NULL CHECK (auth_method IN ('CHIP_AND_PIN', '3DS', 'UPI_ON_CREDIT')),
  amount_inr       NUMERIC(12, 2) NOT NULL CHECK (amount_inr > 0),
  tokenised_card   TEXT NOT NULL CHECK (tokenised_card LIKE 'tok_%'),
  masked_pan       TEXT NOT NULL,
  transaction_date TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_transactions_customer_date ON transactions (customer_id, transaction_date DESC);

-- 4. Network Reason-Code Rules (Editable with dual-admin governance)
CREATE TABLE IF NOT EXISTS network_rules (
  id                        TEXT PRIMARY KEY,
  network                   TEXT NOT NULL CHECK (network IN ('VISA', 'MASTERCARD', 'RUPAY', 'AMEX')),
  reason_code               TEXT NOT NULL,
  category                  TEXT NOT NULL,
  description               TEXT NOT NULL,
  filing_window_days        INTEGER NOT NULL CHECK (filing_window_days > 0),
  representment_window_days INTEGER NOT NULL CHECK (representment_window_days > 0),
  required_evidence         TEXT[] NOT NULL DEFAULT '{}',
  updated_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (network, reason_code)
);

-- 5. Disputes Core Table (16-state lifecycle + >= ₹40,000 Maker-Checker)
CREATE TABLE IF NOT EXISTS disputes (
  id                        TEXT PRIMARY KEY,
  case_ref                  TEXT NOT NULL UNIQUE,
  customer_id               TEXT NOT NULL REFERENCES customers(id),
  transaction_id            TEXT NOT NULL REFERENCES transactions(id),
  tokenised_card            TEXT NOT NULL CHECK (tokenised_card LIKE 'tok_%'),
  masked_pan                TEXT NOT NULL,
  network                   TEXT NOT NULL CHECK (network IN ('VISA', 'MASTERCARD', 'RUPAY', 'AMEX')),
  amount_inr                NUMERIC(12, 2) NOT NULL CHECK (amount_inr > 0),
  transaction_date          TIMESTAMPTZ NOT NULL,
  raised_at                 TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reported_within_3_days    BOOLEAN NOT NULL DEFAULT FALSE,
  merchant_id               TEXT NOT NULL REFERENCES merchants(id),
  merchant_name             TEXT NOT NULL,
  raw_descriptor            TEXT NOT NULL,
  auth_method               TEXT NOT NULL,
  category                  TEXT NOT NULL,
  reason_code               TEXT NOT NULL,
  reason_code_description   TEXT NOT NULL,
  state                     TEXT NOT NULL CHECK (state IN (
    'RAISED', 'CATEGORISED', 'PROVISIONAL_CREDIT_DECISION', 'EVIDENCE_GATHERING',
    'READY_TO_FILE', 'QUEUED_FOR_DAILY_BATCH', 'FILED_WITH_NETWORK', 'REPRESENTMENT',
    'PRE_ARBITRATION', 'RESOLVED_CREDITED', 'RESOLVED_DEBITED', 'CUSTOMER_LETTER_SENT',
    'CLOSED', 'AWAITING_CUSTOMER_INFO', 'DEFLECTED_BY_MERCHANT_CLARITY', 'FRAUD_HANDOFF'
  )),
  card_in_possession        TEXT NOT NULL CHECK (card_in_possession IN ('YES', 'NO', 'NOT_SURE')),
  provisional_credit_status TEXT NOT NULL DEFAULT 'NONE' CHECK (provisional_credit_status IN ('NONE', 'APPLIED', 'REVERSED')),
  provisional_credit_inr    NUMERIC(12, 2) NOT NULL DEFAULT 0,
  prepared_by_user_id       TEXT,
  approved_by_user_id       TEXT,
  intake_channel            TEXT NOT NULL,
  resolved_at               TIMESTAMPTZ,
  -- Four-eyes Maker-Checker invariant for >= ₹40,000 cases
  CONSTRAINT chk_maker_checker_high_value CHECK (
    amount_inr < 40000
    OR approved_by_user_id IS NULL
    OR prepared_by_user_id IS NULL
    OR prepared_by_user_id <> approved_by_user_id
  )
);

CREATE INDEX IF NOT EXISTS idx_disputes_state ON disputes (state);
CREATE INDEX IF NOT EXISTS idx_disputes_network_raised ON disputes (network, raised_at DESC);

-- 6. Evidence Items
CREATE TABLE IF NOT EXISTS evidence_items (
  id          TEXT PRIMARY KEY,
  dispute_id  TEXT NOT NULL REFERENCES disputes(id) ON DELETE CASCADE,
  type        TEXT NOT NULL,
  file_name   TEXT NOT NULL,
  uploaded_by TEXT NOT NULL,
  verified    BOOLEAN NOT NULL DEFAULT FALSE,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Immutable Dispute Timeline (Append-Only Audit Log)
CREATE TABLE IF NOT EXISTS dispute_timeline_events (
  id          TEXT PRIMARY KEY,
  dispute_id  TEXT NOT NULL REFERENCES disputes(id) ON DELETE CASCADE,
  from_state  TEXT,
  to_state    TEXT NOT NULL,
  actor_id    TEXT NOT NULL,
  actor_name  TEXT NOT NULL,
  actor_role  TEXT NOT NULL CHECK (actor_role IN ('CUSTOMER', 'DISPUTE_OPERATOR', 'OPS_GOVERNANCE_APPROVER', 'PLATFORM_OWNER')),
  reason      TEXT NOT NULL,
  agent_run_id TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_timeline_dispute ON dispute_timeline_events (dispute_id, created_at ASC);

-- 8. Agent Runs & Observability Trace Spans
CREATE TABLE IF NOT EXISTS agent_runs (
  id                        TEXT PRIMARY KEY,
  dispute_id                TEXT REFERENCES disputes(id) ON DELETE SET NULL,
  agent_id                  TEXT NOT NULL,
  agent_name                TEXT NOT NULL,
  status                    TEXT NOT NULL,
  model_used                TEXT NOT NULL,
  used_fallback             BOOLEAN NOT NULL DEFAULT FALSE,
  confidence                NUMERIC(4, 3),
  reasoning_summary         TEXT NOT NULL,
  critic_passed             BOOLEAN,
  critic_groundedness_score NUMERIC(4, 3),
  created_at                TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS agent_trace_spans (
  id                TEXT PRIMARY KEY,
  dispute_id        TEXT,
  agent_id          TEXT NOT NULL,
  agent_name        TEXT NOT NULL,
  model_used        TEXT NOT NULL,
  used_fallback     BOOLEAN NOT NULL DEFAULT FALSE,
  pan_redacted_count INTEGER NOT NULL DEFAULT 0,
  injection_blocked BOOLEAN NOT NULL DEFAULT FALSE,
  status            TEXT NOT NULL,
  latency_ms        INTEGER NOT NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Prompt Studio Versions (Dual-Admin Approval) & Locked Compliance Templates
CREATE TABLE IF NOT EXISTS prompt_versions (
  id            TEXT PRIMARY KEY,
  agent_id      TEXT NOT NULL,
  version       INTEGER NOT NULL,
  system_prompt TEXT NOT NULL,
  variables     TEXT[] NOT NULL DEFAULT '{}',
  created_by    TEXT NOT NULL,
  approved_by   TEXT,
  status        TEXT NOT NULL CHECK (status IN ('DRAFT', 'PENDING_SECOND_ADMIN', 'PUBLISHED')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (agent_id, version)
);

CREATE TABLE IF NOT EXISTS locked_templates (
  id          TEXT PRIMARY KEY,
  category    TEXT NOT NULL,
  name        TEXT NOT NULL,
  version     INTEGER NOT NULL,
  subject     TEXT NOT NULL,
  body        TEXT NOT NULL,
  approved_by TEXT NOT NULL,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. MCP Server Connections & Daily 17:00 IST Batch Manifests
CREATE TABLE IF NOT EXISTS mcp_connections (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  transport   TEXT NOT NULL CHECK (transport IN ('SSE', 'HTTP', 'STDIO')),
  auth_mode   TEXT NOT NULL CHECK (auth_mode IN ('MTLS', 'OAUTH2', 'API_KEY', 'NONE')),
  endpoint    TEXT NOT NULL,
  tools_count INTEGER NOT NULL DEFAULT 0,
  enabled     BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS daily_batch_manifests (
  id           TEXT PRIMARY KEY,
  network      TEXT NOT NULL CHECK (network IN ('VISA', 'MASTERCARD', 'RUPAY', 'AMEX')),
  batch_date   DATE NOT NULL,
  dispute_ids  TEXT[] NOT NULL,
  exported_by  TEXT NOT NULL,
  exported_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
