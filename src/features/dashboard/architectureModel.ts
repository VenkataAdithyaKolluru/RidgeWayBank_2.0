import type { AgentRun, Dispute, TraceRecord } from '../../domain/types';
import { evaluateDualClocks } from '../../domain/deadlines';

export type ArchLayerId =
  | 'INTERFACE'
  | 'AUTH_API'
  | 'ORCHESTRATION'
  | 'AGENTS'
  | 'LLM_MCP_TOOLS'
  | 'SERVICES'
  | 'DATABASE'
  | 'HUMAN_APPROVAL'
  | 'SECURITY_OBS';

export type NodeExecStatus = 'COMPLETED' | 'EXECUTING' | 'PENDING' | 'BLOCKED' | 'INACTIVE';

export interface ArchLayerMeta {
  id: ArchLayerId;
  title: string;
  subtitle: string;
  overviewSummary: string;
}

export interface ArchNodeMeta {
  id: string;
  layer: ArchLayerId;
  title: string;
  shortRole: string;
  responsibility: string;
  technologies: string[];
  connectedTo: string[];
  inputs: string[];
  outputs: string[];
  agentId?: string;
  registeredTools?: string[];
  routingConditions?: string;
  apiOrMcp?: string[];
  dbInteractions?: string[];
  mcpFlow?: string[];
  securityBoundary: string;
  overviewVisible?: boolean;
}

export interface WorkflowScenarioStep {
  stepNumber: number;
  title: string;
  description: string;
  activeNodeIds: string[];
  completedNodeIds: string[];
  dataPayload: string;
  branchNote?: string;
}

export interface WorkflowScenario {
  id: string;
  label: string;
  summary: string;
  steps: WorkflowScenarioStep[];
}

export const ARCH_LAYERS: ArchLayerMeta[] = [
  {
    id: 'INTERFACE',
    title: '1. Customer & Application Interface Layer',
    subtitle: 'Role-scoped React views for Cardholders, Dispute Operators, Ops Governance & Platform Owners',
    overviewSummary: 'Customer Portal + Clarity AI Assistant, Auto-Intake, Disputes Queue, Ops Home',
  },
  {
    id: 'AUTH_API',
    title: '2. Authentication & API / Rate-Limit Layer',
    subtitle: 'RBAC permissions, session login/logout, and 10 req/s Card Platform token bucket',
    overviewSummary: 'RoleGuard RBAC, Token-Bucket Rate Limiter (10 req/s)',
  },
  {
    id: 'ORCHESTRATION',
    title: '3. Agentic AI Orchestration Layer',
    subtitle: '14-Intent Customer Supervisor, Critic-Orchestrated 4-Stage Pipeline & Auto-Closure Agent',
    overviewSummary: 'Customer Supervisor, Phase-2 Critic Orchestrator, Auto-Closure Agent',
  },
  {
    id: 'AGENTS',
    title: '4. Specialized Agents Layer',
    subtitle: '9 registered deterministic & LLM agents in INITIAL_AGENTS plus Fraud Trade-Off Agent',
    overviewSummary: 'Clarity, Intake, Evidence, Reason-Code, Deadline, Guardrail, Critic, Batch, Fraud',
  },
  {
    id: 'LLM_MCP_TOOLS',
    title: '5. LLM, MCP & Tool Execution Layer',
    subtitle: 'BankAIGateway (gemini3.5-flash-lite → gpt-4o-mini fallback) & 3 enterprise MCP servers',
    overviewSummary: 'BankAIGateway + Vault MCP, RBI Compliance MCP, Network Rules MCP',
  },
  {
    id: 'SERVICES',
    title: '6. Business Services & Integration Layer',
    subtitle: 'Dispute lifecycle service, CardPlatform Vault, Cloud Warehouse fallback & CSV Batch Exporter',
    overviewSummary: 'DisputeService, CardPlatformService, CloudWarehouse, BatchExporter',
  },
  {
    id: 'DATABASE',
    title: '7. Database & State Management Layer',
    subtitle: 'Zustand live store, deterministic synthetic cohort, Clarity session memory & Audit Timeline',
    overviewSummary: 'Zustand Store, Seeded Cohort, Clarity Session Memory, Audit Log',
  },
  {
    id: 'HUMAN_APPROVAL',
    title: '8. Human Approval & Dispute Processing Layer',
    subtitle: 'Maker-Checker enforcement, Stage-4 Ops Governance Approver, Fraud Risk & 17:00 IST Batch',
    overviewSummary: 'Operator Review Queue, Ops Governance Approver, Fraud Risk, Daily Batch',
  },
  {
    id: 'SECURITY_OBS',
    title: '9. Security, Governance & Observability Layer',
    subtitle: 'Luhn PCI redaction, prompt-injection blocking, Zod Locked Templates & TracingService',
    overviewSummary: 'PCI Redaction, Injection Blocker, Zod Locked Templates, TracingService',
  },
];

export const ARCH_NODES: ArchNodeMeta[] = [
  // Layer 1: Interface
  {
    id: 'customer_portal',
    layer: 'INTERFACE',
    title: 'Customer Portal & Clarity AI',
    shortRole: '/customer (CustomerPortalPage)',
    responsibility: 'Displays transaction history, My Disputes (with Withdraw), and hosts Clarity AI Assistant.',
    technologies: ['React 18', 'TypeScript', 'Tailwind CSS'],
    connectedTo: ['customer_supervisor', 'role_guard', 'clarity_hub'],
    inputs: ['Customer natural-language query', 'Uploaded evidence files', 'Withdraw confirmation'],
    outputs: ['Transaction selection', 'Merchant clarity decision', 'Dispute submission / withdrawal'],
    securityBoundary: 'Customer-scoped view (customerId isolation); freeform AI refund promises blocked.',
    overviewVisible: true,
  },
  {
    id: 'auto_intake_ui',
    layer: 'INTERFACE',
    title: 'Auto-Intake & Email Queue',
    shortRole: '/email-queue & /intake',
    responsibility: 'Ingests unstructured emails & branch/manual disputes; auto-approves ≥90% Critic cases.',
    technologies: ['React 18', 'IntakeSchema'],
    connectedTo: ['guardrail_agent', 'intake_agent', 'critic_agent'],
    inputs: ['Incoming email body', 'Walk-in/call dispute form'],
    outputs: ['AUTO_RAISED disputes', 'NEEDS_REVIEW exceptions', 'Missing-info checklists'],
    securityBoundary: 'Blocks adversarial/prompt-injection emails before intake.',
  },
  {
    id: 'clarity_hub',
    layer: 'INTERFACE',
    title: 'Clarity Agent Hub',
    shortRole: '/clarity-agent',
    responsibility: 'Receives customer Clarity packets, merchant recognition decisions, and attached proofs.',
    technologies: ['React 18', 'Zustand'],
    connectedTo: ['disputes_queue_ui', 'zustand_store'],
    inputs: ['ClarityPacket from Customer Portal'],
    outputs: ['Verified merchant context & customer evidence'],
    securityBoundary: 'Read/triage restricted to DISPUTE_OPERATOR.',
  },
  {
    id: 'disputes_queue_ui',
    layer: 'INTERFACE',
    title: 'Disputes Queue Workbench',
    shortRole: '/queue (DisputesQueuePage)',
    responsibility: 'Hosts Phase-2 Critic-Orchestrated 4-Stage Pipeline (Operator) and Stage-4 Approval (Gov Approver).',
    technologies: ['React 18', 'AnalystSequentialPipeline', 'SupervisorWorkbench'],
    connectedTo: ['phase2_critic_orch', 'ops_gov_approver', 'dispute_service'],
    inputs: ['RAISED / CATEGORISED / PROVISIONAL_CREDIT_DECISION disputes'],
    outputs: ['Auto-batched cases', 'Stage-4 approvals', 'Review escalations'],
    securityBoundary: 'RBAC enforces Operator vs Ops Governance Approver actions.',
    overviewVisible: true,
  },
  {
    id: 'ops_home_ui',
    layer: 'INTERFACE',
    title: 'Operations Home & Closure',
    shortRole: '/home (OperationsHomePage)',
    responsibility: 'Role-tailored SLA command home with 17:00 IST clocks and Autonomous Closure Panel.',
    technologies: ['React 18', 'GovernanceClosurePanel'],
    connectedTo: ['auto_closure_agent', 'deadline_agent'],
    inputs: ['Dual clocks', 'Post-filing disputes'],
    outputs: ['Auto-resolved & closed cases'],
    securityBoundary: 'Closure pipeline restricted to OPS_GOVERNANCE_APPROVER.',
  },

  // Layer 2: Auth & API
  {
    id: 'role_guard',
    layer: 'AUTH_API',
    title: 'RBAC & Maker-Checker Guard',
    shortRole: 'permissions.ts & RoleGuard',
    responsibility: 'Enforces 4-role access control, state transition permissions, and Maker-Checker separation.',
    technologies: ['TypeScript', 'canTransitionState', 'validateMakerChecker'],
    connectedTo: ['dispute_service', 'ops_gov_approver'],
    inputs: ['Role', 'Target DisputeState', 'preparedByUserId', 'approvedByUserId'],
    outputs: ['Allow / Deny authorization decision'],
    securityBoundary: 'Prevents self-approval (preparedByUserId !== approvedByUserId) and unauthorized transitions.',
    overviewVisible: true,
  },
  {
    id: 'rate_limiter',
    layer: 'AUTH_API',
    title: 'Card Platform Rate Limiter',
    shortRole: 'rateLimiter.ts (10 req/s)',
    responsibility: 'Enforces 10 requests/sec vendor card platform limit and falls back to Cloud Warehouse cache on bursts.',
    technologies: ['Token Bucket Algorithm', 'TypeScript'],
    connectedTo: ['card_platform_svc', 'cloud_warehouse'],
    inputs: ['Authorisation lookup requests'],
    outputs: ['Live pass-through OR warehouse cache fallback'],
    apiOrMcp: ['CardPlatform Lookup API (10 req/s cap)'],
    securityBoundary: 'Protects vendor card platform SLA without dropping customer queries.',
    overviewVisible: true,
  },

  // Layer 3: Orchestration
  {
    id: 'orchestrator_agent',
    layer: 'ORCHESTRATION',
    title: 'Orchestrator Agent',
    shortRole: 'Master Agentic Coordinator',
    responsibility: 'Coordinates Supervisor, Phase-2 Critic, Fraud Risk & Auto-Closure agents across the dispute lifecycle.',
    technologies: ['Agentic Supervisor', 'Conditional Router'],
    connectedTo: ['customer_supervisor', 'phase2_critic_orch', 'auto_closure_agent', 'bank_ai_gateway'],
    inputs: ['Dispute state', 'Agent confidence', 'SLA clocks'],
    outputs: ['Next agent dispatch', 'Routing decision'],
    routingConditions: 'Dispatches specialized agents and enforces human-in-the-loop gates.',
    securityBoundary: 'Routes all LLM calls through BankAIGateway.',
  },
  {
    id: 'customer_supervisor',
    layer: 'ORCHESTRATION',
    title: 'Customer AI Supervisor',
    shortRole: 'customerAgentWorkflow.ts',
    responsibility: '14-intent natural language supervisor with negation handling, tool selection, and phase memory.',
    technologies: ['TypeScript', '14-Intent Classifier', 'Tool Registry'],
    connectedTo: ['merchant_clarity_agent', 'guardrail_agent', 'clarity_session_mem', 'card_platform_svc'],
    inputs: ['Customer chat message', 'PersistedClaritySession', 'Customer transactions & disputes'],
    outputs: ['Intent', 'Selected tool invocation', 'Next workflow phase'],
    registeredTools: [
      'searchCustomerTransactions',
      'verifyTransactionEligibility',
      'enrichMerchantDetails',
      'getMandatoryDocumentsForDispute',
      'validateSingleDocumentFile',
      'validateUploadedDocuments',
      'formatDisputeStatusSummary',
    ],
    routingConditions: 'Intent-driven routing + ownership isolation + duplicate dispute blocking.',
    securityBoundary: 'Runs runGuardrailCheck on every message & uploaded filename.',
    overviewVisible: true,
  },
  {
    id: 'phase2_critic_orch',
    layer: 'ORCHESTRATION',
    title: 'Phase-2 Critic Orchestrator',
    shortRole: 'AnalystSequentialPipeline + reasonCodes.ts',
    responsibility: 'Sequentially runs 4 agents and routes >90% auto-batch cases straight to Daily Batch + Temp Credit.',
    technologies: ['evaluatePhase2CriticRouting', 'AUTO_BATCH_ELIGIBLE_REASON_CODES'],
    connectedTo: ['merchant_clarity_agent', 'evidence_agent', 'reason_code_agent', 'critic_agent', 'daily_batch_exporter', 'ops_gov_approver'],
    inputs: ['Stage 1–4 confidence scores', 'Dispute amountInr', 'Applied reasonCode'],
    outputs: ['AUTO_BATCH', 'APPROVAL_REQUIRED_REASON_CODE', 'APPROVAL_REQUIRED_HIGH_VALUE', 'REVIEW_LOW_CONFIDENCE'],
    routingConditions: '>90% & <₹40k & eligible code → Daily Batch + PC; >90% gated → Stage-4 Gov Approver; ≤90% → Operator Review.',
    securityBoundary: 'Fraud (10.4/4837/RP-101/F29) & Unrecognised (10.5/4863/RP-102/C02) never auto-batch.',
    overviewVisible: true,
  },
  {
    id: 'auto_closure_agent',
    layer: 'ORCHESTRATION',
    title: 'Autonomous Closure Agent',
    shortRole: 'GovernanceClosurePanel.tsx',
    responsibility: 'Auto-resolves post-filing disputes, validates Zod Locked Templates, sends Customer Letters & closes cases.',
    technologies: ['React Effect Orchestrator', 'renderLockedTemplate'],
    connectedTo: ['locked_templates', 'zustand_store', 'customer_portal'],
    inputs: ['FILED_WITH_NETWORK', 'REPRESENTMENT', 'PRE_ARBITRATION', 'RESOLVED_*', 'CUSTOMER_LETTER_SENT'],
    outputs: ['RESOLVED_CREDITED / DEBITED', 'CUSTOMER_LETTER_SENT', 'CLOSED', 'CustomerStatusUpdate'],
    routingConditions: 'Uncontested/non-3DS → Credit & Close; 3DS Pre-Arb → Debit, Reverse PC & Close.',
    securityBoundary: 'Only sends Compliance-approved Zod-validated templates.',
    overviewVisible: true,
  },

  // Layer 4: Specialized Agents
  {
    id: 'merchant_clarity_agent',
    layer: 'AGENTS',
    title: 'Merchant Clarity Agent',
    shortRole: 'merchant_clarity_agent (LLM)',
    responsibility: 'Translates cryptic raw descriptors into trading name, address, MCC & auth explanation.',
    technologies: ['LLM Agent v1.3.0', 'BankAIGateway'],
    connectedTo: ['bank_ai_gateway', 'mcp_vault'],
    inputs: ['rawDescriptor', 'merchantRecord', 'authMethod'],
    outputs: ['plainLanguageExplanation'],
    agentId: 'merchant_clarity_agent',
    registeredTools: ['lookup_warehouse_txn', 'read_merchant_directory'],
    routingConditions: 'Invoked early in Customer Portal & Stage 1 of Disputes Queue.',
    securityBoundary: 'Tool-allowlisted via BankAIGateway.',
  },
  {
    id: 'intake_agent',
    layer: 'AGENTS',
    title: 'Intake Agent',
    shortRole: 'intake_agent (LLM)',
    responsibility: 'Extracts dispute fields from unstructured emails/notes and checks missing evidence.',
    technologies: ['LLM Agent v1.8.0', 'BankAIGateway'],
    connectedTo: ['bank_ai_gateway', 'critic_agent', 'mcp_network_rules'],
    inputs: ['emailOrNoteText', 'customerContext'],
    outputs: ['category', 'extractedAmount', 'missingEvidence', 'recommendedState'],
    agentId: 'intake_agent',
    registeredTools: ['read_email', 'lookup_warehouse_txn', 'read_network_rules'],
    routingConditions: 'Critic ≥90% → AUTO_RAISED; <90% → NEEDS_REVIEW.',
    securityBoundary: 'Cannot call batch or filing tools.',
  },
  {
    id: 'evidence_agent',
    layer: 'AGENTS',
    title: 'Evidence Completeness Agent',
    shortRole: 'evidence_agent (LLM)',
    responsibility: 'Verifies receipts, statements, delivery proofs, and email threads against network rules.',
    technologies: ['LLM Agent v1.6.0', 'BankAIGateway'],
    connectedTo: ['bank_ai_gateway', 'critic_agent'],
    inputs: ['dispute', 'evidenceItems', 'networkRules'],
    outputs: ['isComplete', 'missingItems', 'qualitySummary'],
    agentId: 'evidence_agent',
    registeredTools: ['read_dispute', 'read_evidence', 'read_network_rules'],
    securityBoundary: 'Read-only evidence inspection.',
  },
  {
    id: 'reason_code_agent',
    layer: 'AGENTS',
    title: 'Reason-Code & Evidence Agent',
    shortRole: 'reason_code_agent (LLM)',
    responsibility: 'Recommends optimal Visa/MC/RuPay/Amex reason code & filing window.',
    technologies: ['LLM Agent v2.3.0', 'suggestReasonCodeForDispute'],
    connectedTo: ['bank_ai_gateway', 'critic_agent', 'mcp_network_rules'],
    inputs: ['dispute', 'networkRules'],
    outputs: ['suggestedReasonCode', 'confidence', 'missingEvidence', 'rationale'],
    agentId: 'reason_code_agent',
    registeredTools: ['read_dispute', 'read_network_rules', 'lookup_warehouse_txn'],
    securityBoundary: 'Validated behind Critic Agent; deterministic fallback if Critic fails.',
    overviewVisible: true,
  },
  {
    id: 'critic_agent',
    layer: 'AGENTS',
    title: 'Critic & Groundedness Agent',
    shortRole: 'critic_agent (LLM)',
    responsibility: 'Validates groundedness & evidence citations of all agent outputs; triggers fallback on miss.',
    technologies: ['LLM Agent v1.0.0', 'evaluateWithCritic'],
    connectedTo: ['bank_ai_gateway', 'tracing_service'],
    inputs: ['agentOutput', 'dispute', 'networkRules'],
    outputs: ['passed', 'groundednessScore', 'issues', 'fallbackTriggered'],
    agentId: 'critic_agent',
    registeredTools: ['read_dispute', 'read_evidence', 'read_network_rules', 'validate_groundedness'],
    securityBoundary: 'Blocks ungrounded claims & enforces minimum groundedness threshold.',
    overviewVisible: true,
  },
  {
    id: 'deadline_agent',
    layer: 'AGENTS',
    title: 'Deadline & RBI Clock Agent',
    shortRole: 'deadline_agent (DETERMINISTIC)',
    responsibility: 'Computes 17:00 IST cut-offs (72h Amber / 24h Red) and RBI T+10 / T+90 statutory clocks.',
    technologies: ['Deterministic Engine v2.1.0', 'evaluateDualClocks'],
    connectedTo: ['zustand_store', 'ops_home_ui'],
    inputs: ['dispute', 'simulatedNowIso', 'networkRules'],
    outputs: ['networkAlert', 'hoursToCutoff', 'rbiWatchlistFlags'],
    agentId: 'deadline_agent',
    registeredTools: ['read_dispute', 'read_network_rules', 'emit_deadline_alert'],
    securityBoundary: 'Deterministic, zero LLM hallucination risk on statutory deadlines.',
  },
  {
    id: 'representment_drafter',
    layer: 'AGENTS',
    title: 'Representment Drafter',
    shortRole: 'representment_drafter (LLM)',
    responsibility: 'Drafts structured representment and pre-arbitration rebuttal packages citing evidence.',
    technologies: ['LLM Agent v1.5.0', 'BankAIGateway'],
    connectedTo: ['bank_ai_gateway', 'disputes_queue_ui'],
    inputs: ['dispute', 'evidenceItems', 'networkRules'],
    outputs: ['draftRebuttalText', 'citedEvidenceIds'],
    agentId: 'representment_drafter',
    registeredTools: ['read_dispute', 'read_evidence', 'read_network_rules'],
    securityBoundary: 'Draft requires governance review before external submission.',
  },
  {
    id: 'fraud_tradeoff_agent',
    layer: 'AGENTS',
    title: 'Fraud Trade-Off Agent',
    shortRole: 'evaluateFraudTradeOffAgent (/fraud)',
    responsibility: 'Weighs fraud loss exposure vs chargeback representment odds for FRAUD_HANDOFF cases.',
    technologies: ['Risk Heuristic Engine', 'TypeScript'],
    connectedTo: ['fraud_risk_desk', 'disputes_queue_ui'],
    inputs: ['amountInr', 'authMethod', 'cardInPossession', 'fraudHandoffReason'],
    outputs: ['ESCALATE_FRAUD | CLEAR_TO_DISPUTE', 'confidencePct', 'tradeOffSummary'],
    securityBoundary: 'Advisory recommendation only; Fraud Risk human decides escalation vs clearance.',
  },

  // Layer 5: LLM, MCP & Tools
  {
    id: 'bank_ai_gateway',
    layer: 'LLM_MCP_TOOLS',
    title: 'BankAIGateway (LLM Router)',
    shortRole: 'aiGateway.ts',
    responsibility: 'Single approved gateway routing all LLM calls with PCI redaction, allowlists, and fallback.',
    technologies: ['Primary: gemini3.5-flash-lite', 'Fallback: gpt-4o-mini'],
    connectedTo: ['guardrail_agent', 'critic_agent', 'tracing_service'],
    inputs: ['AgentDefinition', 'rawInput', 'requestedTools', 'AppSettings'],
    outputs: ['GatewayResult', 'TraceRecord', 'usedFallback', 'costInr'],
    apiOrMcp: ['Approved Cloud Region LLM Endpoint', 'Automatic Fallback Router'],
    securityBoundary: 'Rejects unregistered tool calls & redacts PAN/CVV before model invocation.',
    overviewVisible: true,
  },
  {
    id: 'mcp_vault',
    layer: 'LLM_MCP_TOOLS',
    title: 'CardPlatform Vault MCP',
    shortRole: 'SSE • MTLS • 4 Tools',
    responsibility: 'MCP server exposing tokenised PAN lookup, live auth status, and 18-month warehouse queries.',
    technologies: ['MCP Server (SSE)', 'mTLS Auth'],
    connectedTo: ['card_platform_svc', 'cloud_warehouse'],
    inputs: ['MCP Client tool discovery / invocation'],
    outputs: ['Tokenised transaction & auth payload'],
    apiOrMcp: ['mcp://vault.internal.ridgewaybank.in:8443/sse'],
    mcpFlow: [
      '1. MCP Client opens SSE session over mTLS',
      '2. Discovers 4 registered vault tools (tokenised lookup, auth check, merchant dir, warehouse)',
      '3. Invokes tool with tokenisedPan (never raw PAN)',
      '4. Returns structured result to Agentic Orchestration Layer',
    ],
    securityBoundary: 'Tokenised PAN only; detokenisation isolated inside CardPlatform Vault.',
    overviewVisible: true,
  },
  {
    id: 'mcp_rbi_ledger',
    layer: 'LLM_MCP_TOOLS',
    title: 'RBI Compliance & Template MCP',
    shortRole: 'HTTP • OAUTH2 • 6 Tools',
    responsibility: 'MCP server for Zod-validated Locked Templates, RBI T+10/T+90 SLA ledger, and Ombudsman feed.',
    technologies: ['MCP Server (HTTP)', 'OAuth2'],
    connectedTo: ['locked_templates', 'tracing_service'],
    inputs: ['Template ID + variables', 'SLA clock query'],
    outputs: ['Validated template payload', 'RBI audit record'],
    apiOrMcp: ['mcp://compliance.internal.ridgewaybank.in:8443/http'],
    mcpFlow: [
      '1. MCP Client authenticates via OAuth2',
      '2. Discovers 6 compliance & template tools',
      '3. Validates template slots via Zod schema',
      '4. Returns approved communication or SLA status',
    ],
    securityBoundary: 'Blocks freeform AI money messages; enforces approved templates.',
  },
  {
    id: 'mcp_network_rules',
    layer: 'LLM_MCP_TOOLS',
    title: 'Network Clearing & Rules MCP',
    shortRole: 'STDIO • 5 Tools',
    responsibility: 'MCP server serving versioned Visa, Mastercard, RuPay & Amex reason-code & window rules.',
    technologies: ['MCP Server (STDIO)', 'Local Process'],
    connectedTo: ['reason_code_agent', 'batch_export_agent'],
    inputs: ['Network', 'Category', 'AuthMethod'],
    outputs: ['ReasonCode rule, filingWindowDays, requiredEvidence'],
    apiOrMcp: ['stdio://ridgeway-network-rules-server'],
    mcpFlow: [
      '1. MCP Client spawns STDIO transport',
      '2. Discovers 5 network-rule & batch tools',
      '3. Queries versioned rule table by network & category',
      '4. Returns deterministic filing windows & evidence checklists',
    ],
    securityBoundary: 'Versioned rules managed exclusively by Platform Owner.',
  },

  // Layer 6: Business Services
  {
    id: 'dispute_service',
    layer: 'SERVICES',
    title: 'Dispute Lifecycle Service',
    shortRole: 'disputeService.ts',
    responsibility: 'Executes validated state transitions, Provisional Credit decisions, and template rendering.',
    technologies: ['TypeScript', 'Zod', 'stateMachine.ts'],
    connectedTo: ['zustand_store', 'role_guard', 'locked_templates'],
    inputs: ['Dispute', 'Target State', 'Actor Role', 'Template Variables'],
    outputs: ['Updated Dispute + TimelineEvent'],
    dbInteractions: ['Reads & writes disputes[] and timeline[] in Zustand store'],
    securityBoundary: 'Validates ALLOWED_TRANSITIONS and RBAC on every transition.',
    overviewVisible: true,
  },
  {
    id: 'card_platform_svc',
    layer: 'SERVICES',
    title: 'CardPlatform Service & Vault',
    shortRole: 'cardPlatform.ts',
    responsibility: 'Simulated vendor card platform with tokenised PAN vault and live authorisation status.',
    technologies: ['TypeScript', 'cardPlatformVault'],
    connectedTo: ['rate_limiter', 'cloud_warehouse'],
    inputs: ['Transaction ID', 'Tokenised PAN'],
    outputs: ['Live authorisation status (live or cached)'],
    apiOrMcp: ['fetchLiveAuthorisationStatus (10 req/s rate-limited)'],
    securityBoundary: 'Detokenisation restricted inside simulated vault.',
  },
  {
    id: 'cloud_warehouse',
    layer: 'SERVICES',
    title: 'Cloud Warehouse (18-Month)',
    shortRole: 'cloudWarehouseService',
    responsibility: 'Provides 18-month historical transaction & dispute fallback when rate limiter saturates.',
    technologies: ['TypeScript', 'Warehouse Cache'],
    connectedTo: ['zustand_store'],
    inputs: ['Transaction lookup fallback'],
    outputs: ['Cached transaction & settlement metadata'],
    dbInteractions: ['Read-only 18-month tokenised query boundary'],
    securityBoundary: 'Stores tokenised card references only.',
  },
  {
    id: 'batch_export_agent',
    layer: 'SERVICES',
    title: 'Daily Network Batch Exporter',
    shortRole: 'batchExporter.ts + batch_export_agent',
    responsibility: 'Packages QUEUED_FOR_DAILY_BATCH disputes per network into CSV files for 17:00 IST upload.',
    technologies: ['Deterministic Agent v1.4.0', 'CSV Generator'],
    connectedTo: ['zustand_store', 'daily_batch_exporter'],
    inputs: ['CardNetwork', 'QUEUED_FOR_DAILY_BATCH disputes'],
    outputs: ['BatchExportRecord', 'FILED_WITH_NETWORK transitions'],
    dbInteractions: ['Appends BatchExportRecord and updates dispute states'],
    securityBoundary: 'Only OPS_GOVERNANCE_APPROVER (or Critic Auto-Batch staging) feeds export.',
    overviewVisible: true,
  },

  // Layer 7: Database & State
  {
    id: 'zustand_store',
    layer: 'DATABASE',
    title: 'Zustand Application Store',
    shortRole: 'useAppStore.ts (In-Memory DB)',
    responsibility: 'Holds disputes, transactions, merchants, customers, agentRuns, traces, templates & customerUpdates.',
    technologies: ['Zustand', 'Synthetic Seed (seed.ts)'],
    connectedTo: ['customer_portal', 'disputes_queue_ui', 'ops_home_ui'],
    inputs: ['State transitions', 'Agent runs', 'Customer updates'],
    outputs: ['Reactive UI state across all 4 roles'],
    dbInteractions: ['CRUD on disputes, evidence, clarityPackets, batchExports, customerUpdates'],
    securityBoundary: 'Deterministic synthetic dataset; zero real customer PII.',
    overviewVisible: true,
  },
  {
    id: 'clarity_session_mem',
    layer: 'DATABASE',
    title: 'Clarity Conversation Memory',
    shortRole: 'localStorage (PersistedClaritySession)',
    responsibility: 'Persists multi-turn Customer AI Assistant phase, intent, selected tx, and uploaded draft docs.',
    technologies: ['Browser localStorage', 'saveClaritySession / restoreClaritySession'],
    connectedTo: ['customer_supervisor'],
    inputs: ['Workflow phase updates'],
    outputs: ['Restored session draft on reload / New Chat clear'],
    dbInteractions: ['Keyed per customerId in browser storage'],
    securityBoundary: 'Cleared cleanly on New Chat without touching submitted disputes.',
  },

  // Layer 8: Human Approval & Processing
  {
    id: 'operator_review_q',
    layer: 'HUMAN_APPROVAL',
    title: 'Dispute Operator Review Queue',
    shortRole: 'DISPUTE_OPERATOR (≤90% Critic)',
    responsibility: 'Handles low-confidence (≤90%) intake & pipeline exceptions and forwards to Stage-4 Governance.',
    technologies: ['Review Queue', 'Confirm Categorisation'],
    connectedTo: ['ops_gov_approver', 'role_guard'],
    inputs: ['REVIEW_LOW_CONFIDENCE disputes'],
    outputs: ['Confirmed cases forwarded to PROVISIONAL_CREDIT_DECISION'],
    securityBoundary: 'Cannot approve gated Stage-4 sign-offs or export network batches.',
  },
  {
    id: 'ops_gov_approver',
    layer: 'HUMAN_APPROVAL',
    title: 'Ops Governance Approver',
    shortRole: 'OPS_GOVERNANCE_APPROVER (Stage 4)',
    responsibility: '1-click Approve & Send to Batch Queue for gated reason codes, high-value & low-conf escalations.',
    technologies: ['SupervisorWorkbench', 'Maker-Checker'],
    connectedTo: ['daily_batch_exporter', 'dispute_service', 'role_guard'],
    inputs: ['PROVISIONAL_CREDIT_DECISION / READY_TO_FILE disputes'],
    outputs: ['Applied Provisional Credit + QUEUED_FOR_DAILY_BATCH'],
    securityBoundary: 'Enforces preparedByUserId !== approvedByUserId.',
    overviewVisible: true,
  },
  {
    id: 'daily_batch_exporter',
    layer: 'HUMAN_APPROVAL',
    title: 'Daily 17:00 IST Batch Queue',
    shortRole: '/batch (BatchExporterPage)',
    responsibility: 'Consolidates auto-batched & governance-approved disputes by network with Temp Credit pills.',
    technologies: ['BatchExporterPage', '17:00 IST Cut-Off Clocks'],
    connectedTo: ['batch_export_agent', 'auto_closure_agent'],
    inputs: ['QUEUED_FOR_DAILY_BATCH disputes'],
    outputs: ['Exported .CSV manifest & FILED_WITH_NETWORK'],
    securityBoundary: 'Restricted to OPS_GOVERNANCE_APPROVER.',
    overviewVisible: true,
  },
  {
    id: 'fraud_risk_desk',
    layer: 'HUMAN_APPROVAL',
    title: 'Fraud Risk Investigation Desk',
    shortRole: '/fraud (FraudHandoffPage)',
    responsibility: 'Investigates FRAUD_HANDOFF cases & blocked emails using the Fraud Trade-Off Agent.',
    technologies: ['FraudHandoffPage', 'Fraud Trade-Off Agent'],
    connectedTo: ['fraud_tradeoff_agent', 'dispute_service'],
    inputs: ['FRAUD_HANDOFF disputes', 'BLOCKED emails'],
    outputs: ['Prepared Fraud Handoff OR Cleared to CATEGORISED'],
    securityBoundary: 'Isolated fraud triage path; human confirms final escalation or clearance.',
  },

  // Layer 9: Security, Governance & Observability
  {
    id: 'guardrail_agent',
    layer: 'SECURITY_OBS',
    title: 'Guardrail & PCI Redaction',
    shortRole: 'guardrail_agent + pciRedaction.ts',
    responsibility: 'Masks 13–19 digit Luhn PANs & CVVs and blocks prompt-injection payloads before LLM calls.',
    technologies: ['Luhn Validator', 'Regex Injection Detector', 'v3.0.1'],
    connectedTo: ['bank_ai_gateway', 'tracing_service'],
    inputs: ['Raw user/email text'],
    outputs: ['Redacted text, panRedactedCount, injectionBlocked'],
    agentId: 'guardrail_agent',
    registeredTools: ['redact_pci', 'detect_injection', 'log_trace_span'],
    securityBoundary: 'Zero raw PANs or CVVs ever reach an LLM or trace log.',
    overviewVisible: true,
  },
  {
    id: 'locked_templates',
    layer: 'SECURITY_OBS',
    title: 'Zod Locked Templates',
    shortRole: '/compliance + renderLockedTemplate',
    responsibility: 'Stores versioned Compliance letter templates; validates required {{variables}} via Zod.',
    technologies: ['Zod Schema Validation', 'LockedTemplate[]'],
    connectedTo: ['dispute_service', 'auto_closure_agent'],
    inputs: ['Template ID', 'Dispute variables'],
    outputs: ['Validated customer communication'],
    securityBoundary: 'Freeform AI messages about money are blocked.',
  },
  {
    id: 'tracing_service',
    layer: 'SECURITY_OBS',
    title: 'Tracing & Cost Observability',
    shortRole: 'tracing.ts + cost.ts + /admin',
    responsibility: 'Records immutable gateway spans, latency, token cost, fallback usage & guardrail blocks.',
    technologies: ['tracingService', 'computeCostSummary'],
    connectedTo: ['zustand_store'],
    inputs: ['Gateway invocation spans'],
    outputs: ['TraceRecord[]', 'Cost telemetry'],
    securityBoundary: 'Logs redacted text & hashes only; never stores unmasked PANs.',
    overviewVisible: true,
  },
];

export const ESSENTIAL_ARCH_EDGES: Array<[string, string]> = [
  ['customer_portal', 'role_guard'],
  ['auto_intake_ui', 'role_guard'],
  ['role_guard', 'orchestrator_agent'],
  ['rate_limiter', 'card_platform_svc'],
  ['orchestrator_agent', 'customer_supervisor'],
  ['orchestrator_agent', 'phase2_critic_orch'],
  ['orchestrator_agent', 'auto_closure_agent'],
  ['customer_supervisor', 'merchant_clarity_agent'],
  ['phase2_critic_orch', 'reason_code_agent'],
  ['phase2_critic_orch', 'critic_agent'],
  ['reason_code_agent', 'bank_ai_gateway'],
  ['bank_ai_gateway', 'mcp_vault'],
  ['bank_ai_gateway', 'mcp_network_rules'],
  ['dispute_service', 'zustand_store'],
  ['phase2_critic_orch', 'ops_gov_approver'],
  ['ops_gov_approver', 'daily_batch_exporter'],
  ['guardrail_agent', 'tracing_service'],
];

export const WORKFLOW_SCENARIOS: WorkflowScenario[] = [
  {
    id: 'merchant_prevention',
    label: '1. Merchant Recognition & Dispute Prevention',
    summary: 'Customer asks about an unrecognised charge; Clarity AI enriches merchant details and deflects the dispute.',
    steps: [
      {
        stepNumber: 1,
        title: 'Customer Query & Guardrail Check',
        description: 'Customer enters natural language query in Clarity AI Assistant; Guardrail checks for PCI/injection.',
        activeNodeIds: ['customer_portal', 'guardrail_agent'],
        completedNodeIds: [],
        dataPayload: 'Query: "I don\'t recognise ₹2,450 charge" → Guardrail: PASS (0 PANs)',
      },
      {
        stepNumber: 2,
        title: 'Supervisor Intent + Rate-Limited Lookup',
        description: 'Customer Supervisor classifies intent and checks live auth via 10 req/s Rate Limiter & Vault MCP.',
        activeNodeIds: ['customer_supervisor', 'rate_limiter', 'mcp_vault', 'card_platform_svc'],
        completedNodeIds: ['customer_portal', 'guardrail_agent'],
        dataPayload: 'searchCustomerTransactions → fetchLiveAuthorisationStatus (SETTLED)',
      },
      {
        stepNumber: 3,
        title: 'Merchant Clarity Enrichment',
        description: 'Merchant Clarity Agent resolves raw descriptor to trading name, city & MCC.',
        activeNodeIds: ['merchant_clarity_agent', 'bank_ai_gateway'],
        completedNodeIds: ['customer_portal', 'guardrail_agent', 'customer_supervisor', 'rate_limiter', 'mcp_vault', 'card_platform_svc'],
        dataPayload: 'Descriptor "RAZ*URBANCLAP" → "Urban Company, Bengaluru (MCC 7299)"',
      },
      {
        stepNumber: 4,
        title: 'Customer Recognises & Deflects Dispute',
        description: 'Customer clicks "Yes, I recognize it"; DisputeService records DEFLECTED_BY_MERCHANT_CLARITY.',
        activeNodeIds: ['dispute_service', 'zustand_store', 'clarity_hub'],
        completedNodeIds: ['customer_portal', 'guardrail_agent', 'customer_supervisor', 'rate_limiter', 'mcp_vault', 'card_platform_svc', 'merchant_clarity_agent', 'bank_ai_gateway'],
        dataPayload: 'State: DEFLECTED_BY_MERCHANT_CLARITY (0 chargeback cost)',
        branchNote: 'Dispute prevented before entering operations queue.',
      },
    ],
  },
  {
    id: 'customer_submission',
    label: '2. Complete Customer Dispute Submission',
    summary: 'End-to-end guided filing from Customer Portal through document validation to Clarity Agent Hub.',
    steps: [
      {
        stepNumber: 1,
        title: 'Transaction Selection & Eligibility',
        description: 'Supervisor verifies customer ownership and checks for duplicate disputes.',
        activeNodeIds: ['customer_portal', 'customer_supervisor', 'clarity_session_mem'],
        completedNodeIds: [],
        dataPayload: 'verifyTransactionEligibility → Eligible (no active duplicate)',
      },
      {
        stepNumber: 2,
        title: 'Network Rules & Mandatory Docs',
        description: 'Network Rules MCP provides required evidence checklist for the dispute category.',
        activeNodeIds: ['mcp_network_rules', 'reason_code_agent'],
        completedNodeIds: ['customer_portal', 'customer_supervisor', 'clarity_session_mem'],
        dataPayload: 'Required Evidence: [RECEIPT, STATEMENT]',
      },
      {
        stepNumber: 3,
        title: 'File Validation & RAISED Transition',
        description: 'Uploaded files validated; DisputeService creates RAISED case and syncs to Clarity Agent Hub.',
        activeNodeIds: ['dispute_service', 'zustand_store', 'clarity_hub', 'tracing_service'],
        completedNodeIds: ['customer_portal', 'customer_supervisor', 'clarity_session_mem', 'mcp_network_rules', 'reason_code_agent'],
        dataPayload: 'Dispute RAISED + ClarityPacket attached → Synced to /clarity-agent',
      },
    ],
  },
  {
    id: 'fraud_referral',
    label: '3. Unauthorised Transaction & Fraud Referral',
    summary: 'Suspicious / unauthorised dispute or blocked adversarial email routed to Fraud Risk with Fraud Trade-Off Agent.',
    steps: [
      {
        stepNumber: 1,
        title: 'Guardrail & Fraud Detection',
        description: 'Guardrail redacts PANs, blocks adversarial injection, or flags card-not-in-possession fraud.',
        activeNodeIds: ['auto_intake_ui', 'guardrail_agent', 'tracing_service'],
        completedNodeIds: [],
        dataPayload: 'PAN redacted • FRAUD_HANDOFF / BLOCKED flagged',
      },
      {
        stepNumber: 2,
        title: 'Fraud Trade-Off Agent Evaluation',
        description: 'Fraud Trade-Off Agent weighs fraud exposure vs chargeback recovery odds.',
        activeNodeIds: ['fraud_risk_desk', 'fraud_tradeoff_agent'],
        completedNodeIds: ['auto_intake_ui', 'guardrail_agent', 'tracing_service'],
        dataPayload: 'Recommendation: ESCALATE_FRAUD (94% confidence) or CLEAR_TO_DISPUTE',
      },
      {
        stepNumber: 3,
        title: 'Human Fraud Risk Decision',
        description: 'Ops Governance / Fraud Risk confirms Fraud Handoff or clears back to Dispute Queue (CATEGORISED).',
        activeNodeIds: ['dispute_service', 'zustand_store'],
        completedNodeIds: ['auto_intake_ui', 'guardrail_agent', 'tracing_service', 'fraud_risk_desk', 'fraud_tradeoff_agent'],
        dataPayload: 'Human checkpoint completed → Audit timeline updated',
      },
    ],
  },
  {
    id: 'evidence_validation',
    label: '4. Evidence Collection & Validation',
    summary: 'Evidence Completeness Agent verifies proofs against network rules and triggers AWAITING_CUSTOMER_INFO if missing.',
    steps: [
      {
        stepNumber: 1,
        title: 'Evidence Agent Inspection',
        description: 'Evidence Agent reads attached files and compares against Network Rules MCP.',
        activeNodeIds: ['disputes_queue_ui', 'evidence_agent', 'bank_ai_gateway', 'mcp_network_rules'],
        completedNodeIds: [],
        dataPayload: 'Checking RECEIPT, DELIVERY_PROOF, EMAIL_THREAD',
      },
      {
        stepNumber: 2,
        title: 'Critic Groundedness Verification',
        description: 'Critic Agent validates evidence references and groundedness score.',
        activeNodeIds: ['critic_agent', 'tracing_service'],
        completedNodeIds: ['disputes_queue_ui', 'evidence_agent', 'bank_ai_gateway', 'mcp_network_rules'],
        dataPayload: 'Critic score: 94% (PASSED)',
      },
      {
        stepNumber: 3,
        title: 'Checklist Dispatch (If Missing)',
        description: 'Missing proofs trigger Zod-validated Locked Template checklist and AWAITING_CUSTOMER_INFO.',
        activeNodeIds: ['locked_templates', 'dispute_service', 'zustand_store'],
        completedNodeIds: ['disputes_queue_ui', 'evidence_agent', 'bank_ai_gateway', 'mcp_network_rules', 'critic_agent', 'tracing_service'],
        dataPayload: 'Locked Template validated via Zod → Customer notified',
      },
    ],
  },
  {
    id: 'reason_code_investigation',
    label: '5. Investigation & Reason-Code Recommendation',
    summary: 'Phase-2 Critic Orchestrator runs 4 agents sequentially and routes by confidence & reason-code policy.',
    steps: [
      {
        stepNumber: 1,
        title: 'Stage 1–3 Sequential Agents',
        description: 'Clarity, Evidence, and Backend Transaction Check run in sequence via BankAIGateway.',
        activeNodeIds: ['disputes_queue_ui', 'phase2_critic_orch', 'merchant_clarity_agent', 'evidence_agent', 'card_platform_svc'],
        completedNodeIds: [],
        dataPayload: 'Stage 1: 94% • Stage 2: 93% • Stage 3: 95% (Settled)',
      },
      {
        stepNumber: 2,
        title: 'Stage 4 Reason-Code & Critic Gate',
        description: 'Reason-Code Agent selects network code; Critic checks >90% & auto-batch eligibility.',
        activeNodeIds: ['reason_code_agent', 'critic_agent', 'bank_ai_gateway', 'mcp_network_rules'],
        completedNodeIds: ['disputes_queue_ui', 'phase2_critic_orch', 'merchant_clarity_agent', 'evidence_agent', 'card_platform_svc'],
        dataPayload: 'VISA 12.6 (Duplicate Charge) • All 4 scores >90%',
      },
      {
        stepNumber: 3,
        title: 'Conditional Routing Branch',
        description: 'Auto-batch eligible (>90%, <₹40k) → Daily Batch + Temp Credit; Gated → Stage-4 Gov Approver; ≤90% → Operator Review.',
        activeNodeIds: ['daily_batch_exporter', 'ops_gov_approver', 'operator_review_q', 'zustand_store'],
        completedNodeIds: ['disputes_queue_ui', 'phase2_critic_orch', 'merchant_clarity_agent', 'evidence_agent', 'card_platform_svc', 'reason_code_agent', 'critic_agent', 'bank_ai_gateway', 'mcp_network_rules'],
        dataPayload: 'Routed to QUEUED_FOR_DAILY_BATCH with PC: APPLIED',
      },
    ],
  },
  {
    id: 'human_approval_filing',
    label: '6. Human Approval & Network Filing',
    summary: 'Ops Governance Approver performs Maker-Checker sign-off and exports daily 17:00 IST network CSV.',
    steps: [
      {
        stepNumber: 1,
        title: 'Maker-Checker & Governance Sign-Off',
        description: 'RoleGuard verifies preparedByUserId !== approvedByUserId; Gov Approver clicks Approve & Send to Batch Queue.',
        activeNodeIds: ['role_guard', 'ops_gov_approver', 'dispute_service'],
        completedNodeIds: [],
        dataPayload: 'PC: APPLIED • State → QUEUED_FOR_DAILY_BATCH',
      },
      {
        stepNumber: 2,
        title: '17:00 IST Cut-Off Monitoring',
        description: 'Deadline & RBI Clock Agent tracks remaining hours to network cut-off.',
        activeNodeIds: ['deadline_agent', 'daily_batch_exporter'],
        completedNodeIds: ['role_guard', 'ops_gov_approver', 'dispute_service'],
        dataPayload: 'Cut-off check: 17:00 IST window active',
      },
      {
        stepNumber: 3,
        title: 'Network CSV Export & Filing',
        description: 'Daily Batch Exporter generates per-network CSV and transitions cases to FILED_WITH_NETWORK.',
        activeNodeIds: ['batch_export_agent', 'zustand_store'],
        completedNodeIds: ['role_guard', 'ops_gov_approver', 'dispute_service', 'deadline_agent', 'daily_batch_exporter'],
        dataPayload: 'CSV exported → State: FILED_WITH_NETWORK',
      },
    ],
  },
  {
    id: 'merchant_representment',
    label: '7. Merchant Representment & Pre-Arbitration',
    summary: 'Representment Drafter builds rebuttal citing evidence for merchant contest or pre-arbitration.',
    steps: [
      {
        stepNumber: 1,
        title: 'Merchant Representment Received',
        description: 'Filed dispute enters REPRESENTMENT or PRE_ARBITRATION.',
        activeNodeIds: ['disputes_queue_ui', 'ops_home_ui'],
        completedNodeIds: [],
        dataPayload: 'State: REPRESENTMENT / PRE_ARBITRATION',
      },
      {
        stepNumber: 2,
        title: 'Representment Drafter Agent',
        description: 'Drafts structured rebuttal package citing attached evidence via BankAIGateway + Critic.',
        activeNodeIds: ['representment_drafter', 'bank_ai_gateway', 'critic_agent', 'tracing_service'],
        completedNodeIds: ['disputes_queue_ui', 'ops_home_ui'],
        dataPayload: 'Rebuttal package generated & Critic-verified',
      },
      {
        stepNumber: 3,
        title: 'Governance Review & Outcome',
        description: 'Outcome advances to Final Credit or Final Debit resolution.',
        activeNodeIds: ['auto_closure_agent', 'zustand_store'],
        completedNodeIds: ['disputes_queue_ui', 'ops_home_ui', 'representment_drafter', 'bank_ai_gateway', 'critic_agent', 'tracing_service'],
        dataPayload: 'Ready for final resolution & locked letter',
      },
    ],
  },
  {
    id: 'additional_evidence',
    label: '8. Additional Evidence Collection Loop',
    summary: 'Dispute loops back to AWAITING_CUSTOMER_INFO, collects customer proofs in Clarity AI, and resumes.',
    steps: [
      {
        stepNumber: 1,
        title: 'Missing Proof Identified',
        description: 'Evidence Agent flags missing proof; Locked Template requests document from customer.',
        activeNodeIds: ['evidence_agent', 'locked_templates', 'dispute_service'],
        completedNodeIds: [],
        dataPayload: 'State → AWAITING_CUSTOMER_INFO',
      },
      {
        stepNumber: 2,
        title: 'Customer Uploads via Clarity AI',
        description: 'Customer uploads document; validateSingleDocumentFile checks format & safety.',
        activeNodeIds: ['customer_portal', 'customer_supervisor', 'guardrail_agent'],
        completedNodeIds: ['evidence_agent', 'locked_templates', 'dispute_service'],
        dataPayload: 'Document validated & attached via attachEvidenceToDispute',
      },
      {
        stepNumber: 3,
        title: 'Resume Evidence Gathering',
        description: 'Dispute transitions back to EVIDENCE_GATHERING for filing.',
        activeNodeIds: ['zustand_store', 'clarity_hub'],
        completedNodeIds: ['evidence_agent', 'locked_templates', 'dispute_service', 'customer_portal', 'customer_supervisor', 'guardrail_agent'],
        dataPayload: 'State → EVIDENCE_GATHERING',
      },
    ],
  },
  {
    id: 'temporary_credit',
    label: '9. Temporary Credit Processing',
    summary: 'Provisional credit applied automatically in AUTO_BATCH or via Stage-4 Gov Approver, and reversed if debited.',
    steps: [
      {
        stepNumber: 1,
        title: 'RBI T+10 Clock & Tier Check',
        description: 'Deadline Agent evaluates RBI T+10 shadow credit SLA; RBAC checks Maker-Checker.',
        activeNodeIds: ['deadline_agent', 'role_guard'],
        completedNodeIds: [],
        dataPayload: 'RBI T+10 SLA active • Maker-Checker valid',
      },
      {
        stepNumber: 2,
        title: 'Provisional Credit Applied',
        description: 'Critic (AUTO_BATCH) or Gov Approver applies Temporary Credit (PC: APPLIED).',
        activeNodeIds: ['phase2_critic_orch', 'ops_gov_approver', 'dispute_service'],
        completedNodeIds: ['deadline_agent', 'role_guard'],
        dataPayload: 'provisionalCredit.status = APPLIED',
      },
      {
        stepNumber: 3,
        title: 'Visible in Batch & Customer Chatbot',
        description: 'Batch Exporter shows Temp Credit pill; Customer Clarity AI reports issued credit.',
        activeNodeIds: ['daily_batch_exporter', 'zustand_store', 'customer_portal'],
        completedNodeIds: ['deadline_agent', 'role_guard', 'phase2_critic_orch', 'ops_gov_approver', 'dispute_service'],
        dataPayload: 'Customer notified: Temporary credit issued',
      },
    ],
  },
  {
    id: 'final_resolution',
    label: '10. Final Dispute Resolution & Auto-Closure',
    summary: 'Auto-Closure Agent resolves final outcome, validates Zod Locked Template, sends letter & closes case.',
    steps: [
      {
        stepNumber: 1,
        title: 'Final Credit or Debit Outcome',
        description: 'Auto-Closure Agent resolves to RESOLVED_CREDITED or RESOLVED_DEBITED (reversing PC if debited).',
        activeNodeIds: ['ops_home_ui', 'auto_closure_agent', 'dispute_service'],
        completedNodeIds: [],
        dataPayload: 'Outcome: RESOLVED_CREDITED / RESOLVED_DEBITED',
      },
      {
        stepNumber: 2,
        title: 'Zod Locked Template Validation',
        description: 'RBI Compliance MCP + renderLockedTemplate validate all required slots.',
        activeNodeIds: ['mcp_rbi_ledger', 'locked_templates'],
        completedNodeIds: ['ops_home_ui', 'auto_closure_agent', 'dispute_service'],
        dataPayload: 'Zod slots validated → CUSTOMER_LETTER_SENT',
      },
      {
        stepNumber: 3,
        title: 'Case Closed & Customer Synced',
        description: 'Dispute transitions to CLOSED and customerUpdates pushes final notice to Clarity AI.',
        activeNodeIds: ['zustand_store', 'customer_portal'],
        completedNodeIds: ['ops_home_ui', 'auto_closure_agent', 'dispute_service', 'mcp_rbi_ledger', 'locked_templates'],
        dataPayload: 'State: CLOSED • CustomerStatusUpdate recorded',
      },
    ],
  },
  {
    id: 'customer_tracking',
    label: '11. Customer Status Tracking',
    summary: 'Customer asks Clarity AI Assistant for live status; Supervisor reads persisted store & stage updates.',
    steps: [
      {
        stepNumber: 1,
        title: 'Status Query in Clarity AI',
        description: 'Customer asks "What is the status of my dispute?" in Customer Portal.',
        activeNodeIds: ['customer_portal', 'customer_supervisor'],
        completedNodeIds: [],
        dataPayload: 'Intent: CHECK_DISPUTE_STATUS',
      },
      {
        stepNumber: 2,
        title: 'Store & CustomerUpdates Read',
        description: 'formatDisputeStatusSummary reads live dispute state, Temp Credit status & customerUpdates.',
        activeNodeIds: ['zustand_store', 'clarity_session_mem'],
        completedNodeIds: ['customer_portal', 'customer_supervisor'],
        dataPayload: 'Friendly status + PC status + Latest stage approval note',
      },
      {
        stepNumber: 3,
        title: 'Safe Response Returned',
        description: 'Clarity AI displays accurate status without exposing internal notes or raw PANs.',
        activeNodeIds: ['customer_portal'],
        completedNodeIds: ['customer_portal', 'customer_supervisor', 'zustand_store', 'clarity_session_mem'],
        dataPayload: 'Response rendered to cardholder',
      },
    ],
  },
];

export function computeLiveDisputeNodeStates(params: {
  dispute: Dispute | null;
  agentRuns: AgentRun[];
  traces: TraceRecord[];
  clocks: ReturnType<typeof evaluateDualClocks> | null;
}): Record<string, NodeExecStatus> {
  const map: Record<string, NodeExecStatus> = {};
  for (const n of ARCH_NODES) map[n.id] = 'INACTIVE';

  const { dispute, agentRuns, traces, clocks } = params;
  if (!dispute) return map;

  const set = (id: string, st: NodeExecStatus) => {
    map[id] = st;
  };

  // Base intake & storage always touched for an existing dispute
  set('zustand_store', 'COMPLETED');
  set('role_guard', 'COMPLETED');
  set(
    'orchestrator_agent',
    ['CLOSED', 'DEFLECTED_BY_MERCHANT_CLARITY'].includes(dispute.state)
      ? 'COMPLETED'
      : 'EXECUTING'
  );
  set('deadline_agent', clocks?.networkAlert === 'MISSED' ? 'BLOCKED' : 'COMPLETED');

  if (dispute.intakeChannel === 'EMAIL') {
    set('auto_intake_ui', 'COMPLETED');
    set('intake_agent', 'COMPLETED');
  } else {
    set('customer_portal', 'COMPLETED');
    set('customer_supervisor', 'COMPLETED');
  }

  if (dispute.clarityPacket) {
    set('clarity_hub', 'COMPLETED');
    set('merchant_clarity_agent', 'COMPLETED');
    set('rate_limiter', 'COMPLETED');
    set('card_platform_svc', 'COMPLETED');
    set('mcp_vault', 'COMPLETED');
  }

  const runsForDispute = agentRuns.filter((r) => r.disputeId === dispute.id);
  const hasRunningAgent = runsForDispute.some((r) => r.status === 'RUNNING');
  for (const r of runsForDispute) {
    if (r.status === 'RUNNING') {
      set(r.agentId, 'EXECUTING');
      set('bank_ai_gateway', 'EXECUTING');
    } else if (r.status === 'FAILED') {
      set(r.agentId, 'BLOCKED');
    } else {
      set(r.agentId, 'COMPLETED');
      set('bank_ai_gateway', 'COMPLETED');
    }
    if (r.criticReview) {
      set('critic_agent', r.criticReview.passed ? 'COMPLETED' : 'PENDING');
    }
  }

  if (traces.some((t) => t.injectionBlocked || t.status === 'BLOCKED')) {
    set('guardrail_agent', 'COMPLETED');
    set('tracing_service', 'COMPLETED');
  } else {
    set('guardrail_agent', 'COMPLETED');
    set('tracing_service', 'COMPLETED');
  }

  if (dispute.reasonCode !== 'PENDING') {
    set('reason_code_agent', 'COMPLETED');
    set('mcp_network_rules', 'COMPLETED');
  }

  if (dispute.evidence.length > 0) {
    set('evidence_agent', 'COMPLETED');
  }

  // State-specific active / pending / blocked mapping
  switch (dispute.state) {
    case 'RAISED':
      set('disputes_queue_ui', hasRunningAgent ? 'EXECUTING' : 'PENDING');
      set('phase2_critic_orch', hasRunningAgent ? 'EXECUTING' : 'PENDING');
      break;
    case 'DEFLECTED_BY_MERCHANT_CLARITY':
      set('merchant_clarity_agent', 'COMPLETED');
      set('dispute_service', 'COMPLETED');
      break;
    case 'AWAITING_CUSTOMER_INFO':
      set('evidence_agent', 'PENDING');
      set('locked_templates', 'COMPLETED');
      set('customer_portal', 'PENDING');
      break;
    case 'CATEGORISED':
    case 'EVIDENCE_GATHERING':
      set('disputes_queue_ui', 'EXECUTING');
      set('phase2_critic_orch', 'COMPLETED');
      set('operator_review_q', 'PENDING');
      break;
    case 'PROVISIONAL_CREDIT_DECISION':
    case 'READY_TO_FILE':
      set('phase2_critic_orch', 'COMPLETED');
      set('ops_gov_approver', 'PENDING');
      set('disputes_queue_ui', 'PENDING');
      break;
    case 'QUEUED_FOR_DAILY_BATCH':
      set('phase2_critic_orch', 'COMPLETED');
      set('ops_gov_approver', 'COMPLETED');
      set('daily_batch_exporter', 'EXECUTING');
      set('batch_export_agent', 'PENDING');
      break;
    case 'FILED_WITH_NETWORK':
      set('daily_batch_exporter', 'COMPLETED');
      set('batch_export_agent', 'COMPLETED');
      set('ops_home_ui', 'PENDING');
      set('auto_closure_agent', 'PENDING');
      break;
    case 'REPRESENTMENT':
    case 'PRE_ARBITRATION':
      set('daily_batch_exporter', 'COMPLETED');
      set('representment_drafter', 'EXECUTING');
      set('auto_closure_agent', 'PENDING');
      break;
    case 'RESOLVED_CREDITED':
    case 'RESOLVED_DEBITED':
      set('dispute_service', 'COMPLETED');
      set('locked_templates', 'PENDING');
      set('mcp_rbi_ledger', 'PENDING');
      set('auto_closure_agent', 'EXECUTING');
      break;
    case 'CUSTOMER_LETTER_SENT':
      set('locked_templates', 'COMPLETED');
      set('mcp_rbi_ledger', 'COMPLETED');
      set('auto_closure_agent', 'PENDING');
      break;
    case 'CLOSED':
      set('dispute_service', 'COMPLETED');
      set('auto_closure_agent', 'COMPLETED');
      set('locked_templates', 'COMPLETED');
      break;
    case 'FRAUD_HANDOFF':
      set('fraud_risk_desk', 'EXECUTING');
      set('fraud_tradeoff_agent', 'COMPLETED');
      set('guardrail_agent', 'BLOCKED');
      break;
  }

  return map;
}
