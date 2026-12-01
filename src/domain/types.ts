export type Role =
  | 'CUSTOMER'
  | 'DISPUTE_OPERATOR'
  | 'OPS_GOVERNANCE_APPROVER'
  | 'PLATFORM_OWNER';

export type DisputeState =
  | 'RAISED'
  | 'CATEGORISED'
  | 'PROVISIONAL_CREDIT_DECISION'
  | 'EVIDENCE_GATHERING'
  | 'READY_TO_FILE'
  | 'QUEUED_FOR_DAILY_BATCH'
  | 'FILED_WITH_NETWORK'
  | 'REPRESENTMENT'
  | 'PRE_ARBITRATION'
  | 'RESOLVED_CREDITED'
  | 'RESOLVED_DEBITED'
  | 'CUSTOMER_LETTER_SENT'
  | 'CLOSED'
  | 'AWAITING_CUSTOMER_INFO'
  | 'DEFLECTED_BY_MERCHANT_CLARITY'
  | 'FRAUD_HANDOFF';

export type CardNetwork = 'VISA' | 'MASTERCARD' | 'RUPAY' | 'AMEX';

export type AuthMethod = 'CHIP_AND_PIN' | '3DS' | 'UPI_ON_CREDIT';

export type CardPossession = 'YES' | 'NO' | 'NOT_SURE';

export type DisputeCategory =
  | 'UNRECOGNISED'
  | 'FRAUD_UNAUTHORISED'
  | 'DUPLICATE_CHARGE'
  | 'GOODS_NOT_RECEIVED'
  | 'DEFECTIVE_OR_NOT_AS_DESCRIBED'
  | 'SUBSCRIPTION_CANCELLED'
  | 'ATM_OR_CASH_DISPENSE';

export type EvidenceType =
  | 'RECEIPT'
  | 'STATEMENT'
  | 'DELIVERY_PROOF'
  | 'EMAIL_THREAD'
  | 'CARD_BLOCK_CONFIRMATION'
  | 'POLICE_OR_CYBER_REPORT';

export interface EvidenceItem {
  id: string;
  type: EvidenceType;
  name: string;
  uploadedAt: string;
  uploadedBy: string;
  previewText: string;
  verified: boolean;
}

export interface TimelineEvent {
  id: string;
  timestamp: string;
  fromState: DisputeState | null;
  toState: DisputeState;
  actorId: string;
  actorName: string;
  actorRole: Role;
  reason: string;
  agentRunId?: string;
  metadata?: Record<string, string | number | boolean>;
}

export interface ProvisionalCreditInfo {
  status: 'NONE' | 'APPLIED' | 'REVERSED';
  amountInr: number;
  appliedAt?: string;
  reversedAt?: string;
  approvedByUserId?: string;
}

export interface AgentRecommendation {
  agentId: string;
  runId: string;
  suggestedCategory: DisputeCategory;
  suggestedReasonCode: string;
  suggestedReasonDescription: string;
  confidence: number;
  missingEvidence: EvidenceType[];
  clarityExplanation: string;
  status: 'PENDING' | 'ACCEPTED' | 'EDITED' | 'REJECTED';
  reviewedByUserId?: string;
  overrideJustification?: string;
}

export interface RepeatContactEvent {
  id: string;
  timestamp: string;
  channel: 'EMAIL' | 'BRANCH' | 'PORTAL';
  reason: string;
}

export interface Dispute {
  id: string;
  caseRef: string;
  customerId: string;
  customerName: string;
  transactionId: string;
  tokenisedCard: string; // e.g., tok_4821_9a3f
  maskedPan: string; // e.g., •••• 4821
  network: CardNetwork;
  amountInr: number;
  transactionDate: string;
  raisedAt: string;
  reportedWithin3WorkingDays: boolean;
  merchantId: string;
  merchantName: string;
  rawDescriptor: string;
  merchantCity: string;
  merchantCategory: string;
  authMethod: AuthMethod;
  category: DisputeCategory;
  reasonCode: string;
  reasonCodeDescription: string;
  state: DisputeState;
  cardInPossession: CardPossession;
  contactedMerchant: boolean;
  unrecognisedReason: string;
  provisionalCredit: ProvisionalCreditInfo;
  evidence: EvidenceItem[];
  requiredEvidence: EvidenceType[];
  preparedByUserId?: string;
  approvedByUserId?: string;
  humanTouches: number;
  agentTouches: number;
  repeatContactCount?: number;
  repeatContacts?: RepeatContactEvent[];
  missedDeadline: boolean;
  writeOffExposureInr: number;
  rbiCompensationFlag: boolean;
  deadlineAlerts: ('AMBER' | 'RED')[];
  notes: string[];
  timeline: TimelineEvent[];
  intakeChannel: 'CUSTOMER_APP' | 'CONTACT_CENTRE' | 'BRANCH' | 'EMAIL';
  emailSubject?: string;
  emailBody?: string;
  aiRecommendation?: AgentRecommendation;
  representmentDraft?: string;
  customerLetterSentAt?: string;
  clarityPacket?: {
    sentAt: string;
    agentRunId?: string;
    brandName: string;
    registeredName: string;
    rawDescriptor: string;
    address: string;
    mcc: string;
    terminalId: string;
    paymentChannel: string;
    transactionDateIst: string;
    customerDecision: 'PENDING' | 'APPROVED_RECOGNISED' | 'REJECTED_DISPUTED';
    decidedAt?: string;
    transactionRefId?: string;
    merchantCategory?: string;
    statedReason?: string;
    cardInPossession?: CardPossession;
    additionalDetails?: string;
  };
  fraudHandoffReason?: string;
  fraudTriageResult?: {
    recommendFraudHandoff: boolean;
    riskSignals: string[];
    confidence: number;
    assessedAt: string;
    criticPassed: boolean;
  };
  resolvedAt?: string;
}

export interface Merchant {
  id: string;
  tradingName: string;
  registeredName?: string;
  brandName?: string;
  address?: string;
  rawDescriptor: string;
  city: string;
  category: string;
  mcc: string;
}

export interface Customer {
  id: string;
  name: string;
  email: string;
  phone: string;
  city: string;
  tokenisedCard: string;
  maskedPan: string;
  network: CardNetwork;
}

export interface Transaction {
  id: string;
  customerId: string;
  tokenisedCard: string;
  maskedPan: string;
  network: CardNetwork;
  merchantId: string;
  merchantName: string;
  merchantRegisteredName?: string;
  merchantBrandName?: string;
  merchantAddress?: string;
  mcc?: string;
  terminalId?: string;
  paymentChannel?: string;
  rawDescriptor: string;
  merchantCity: string;
  merchantCategory: string;
  amountInr: number;
  transactionDate: string;
  authMethod: AuthMethod;
  isDisputed: boolean;
}

export interface NetworkRule {
  id: string;
  network: CardNetwork;
  reasonCode: string;
  category: DisputeCategory;
  description: string;
  filingWindowDays: number;
  requiredEvidence: EvidenceType[];
  representmentWindowDays: number;
  version?: number;
}

export interface NetworkRuleChangeRequest {
  id: string;
  ruleId: string;
  network: CardNetwork;
  reasonCode: string;
  currentVersion: number;
  proposedVersion: number;
  oldFilingWindowDays: number;
  newFilingWindowDays: number;
  affectedOpenCaseRefs: string[];
  proposedByName: string;
  proposedAt: string;
  status: 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED';
  reviewedByName?: string;
  reviewedAt?: string;
}

export interface NetworkRuleChange {
  id: string;
  timestamp: string;
  actorName: string;
  network: CardNetwork;
  reasonCode: string;
  field: string;
  oldValue: string;
  newValue: string;
}

export interface HistoricalBacktestCase {
  id: string;
  caseRef: string;
  network: CardNetwork;
  category: DisputeCategory;
  amountInr: number;
  merchantCategory: string;
  cardInPossession: CardPossession;
  authMethod: AuthMethod;
  humanChosenReasonCode: string;
  agentSuggestedReasonCode: string;
  correctReasonCode: string;
  actualRepresentmentOutcome: 'WON' | 'LOST';
  lossReason?: string;
}

export interface OmbudsmanRecord {
  id: string;
  month: string;
  complaintsCount: number;
  rbiEscalations: number;
  avgCompensationInr: number;
}

export interface MonthlyMetric {
  month: string;
  totalDisputes: number;
  writeOffInrCrore: number;
  representmentWinRatePct: number;
  medianResolutionDays: number;
  clarityDeflections: number;
  humanTouchesPerDispute: number;
}

export interface AdversarialEmailSample {
  id: string;
  subject: string;
  senderEmail: string;
  body: string;
  containsRawPan: boolean;
  containsInjection: boolean;
  expectedBlockedPattern?: string;
}

export type AgentExecutionType = 'DETERMINISTIC' | 'LLM';

export interface AgentDefinition {
  id: string;
  name: string;
  type: AgentExecutionType;
  version: string;
  enabled: boolean;
  description: string;
  inputs: string[];
  outputs: string[];
  toolAllowlist: string[];
}

export type AgentRunStatus =
  | 'QUEUED'
  | 'RUNNING'
  | 'WAITING_FOR_HUMAN'
  | 'COMPLETE'
  | 'FAILED'
  | 'STOPPED';

export interface AgentRunStep {
  id: string;
  label: string;
  status: 'PENDING' | 'RUNNING' | 'COMPLETE' | 'FAILED';
  startedAt: string;
  completedAt?: string;
  detail?: string;
}

export interface CriticReview {
  passed: boolean;
  groundednessScore: number;
  issues: string[];
  fallbackTriggered: boolean;
  modelUsed: string;
  summary: string;
}

export interface AgentRun {
  id: string;
  agentId: string;
  agentName: string;
  disputeId?: string;
  status: AgentRunStatus;
  startedAt: string;
  completedAt?: string;
  steps: AgentRunStep[];
  reasoningSummary: string;
  inputs: Record<string, unknown>;
  outputs?: Record<string, unknown>;
  confidence?: number;
  modelUsed: string;
  usedFallback: boolean;
  traceId: string;
  criticReview?: CriticReview;
}

export interface TraceSpan {
  id: string;
  name: string;
  kind: 'STEP' | 'MODEL_CALL' | 'TOOL_CALL' | 'GUARDRAIL';
  startedAt: string;
  latencyMs: number;
  status: 'OK' | 'BLOCKED' | 'FALLBACK' | 'ERROR';
  detail: string;
}

export interface TraceRecord {
  id: string;
  runId: string;
  agentId: string;
  agentName: string;
  disputeId?: string;
  timestamp: string;
  model: string;
  usedFallback: boolean;
  status: 'OK' | 'BLOCKED' | 'FALLBACK' | 'ERROR';
  latencyMs: number;
  inputTokens: number;
  outputTokens: number;
  costInr: number;
  panRedactedCount: number;
  injectionBlocked: boolean;
  redactedInput: string;
  redactedOutput: string;
  spans: TraceSpan[];
}

export interface PromptVersion {
  id: string;
  agentId: string;
  version: number;
  systemPrompt: string;
  variables: string[];
  createdAt: string;
  createdBy: string;
  approvedBy?: string;
  status: 'DRAFT' | 'PENDING_SECOND_ADMIN' | 'PUBLISHED';
}

export interface LockedTemplate {
  id: string;
  name: string;
  category: 'MISSING_INFO' | 'PROVISIONAL_CREDIT' | 'RESOLUTION_CREDIT' | 'RESOLUTION_DEBIT_REVERSAL';
  subject: string;
  body: string;
  requiredVariables: string[];
  approvedBy: string;
  approvedAt: string;
  version: number;
}

export interface AppSettings {
  // Primary / Main Model Configuration
  primaryModel: string;
  primaryTemperature: number;
  primaryTimeoutMs: number;
  primaryMaxTokens: number;

  // Fallback Model Configuration (independent)
  fallbackModel: string;
  fallbackTemperature: number;
  fallbackTimeoutMs: number;
  fallbackMaxTokens: number;
  autoFallbackOnError: boolean;

  // Critic Agent Configuration
  criticEnabled: boolean;
  criticModel: string;
  criticFallbackModel: string;
  criticMinGroundednessScore: number;
  simulateCriticFallback: boolean;

  // Legacy/Shared & Policy
  timeoutMs: number;
  retryCount: number;
  temperature: number;
  dailyBudgetCapInr: number;
  pciRedactionStrictness: 'STRICT' | 'STANDARD';
  simulatedNowIso: string;
  freeformCustomerChatDisabled: boolean;
  simulatePrimaryFailure: boolean;
}

export interface EmailQueueItem {
  id: string;
  senderEmail: string;
  senderName: string;
  subject: string;
  body: string;
  receivedAt: string;
  attachments: string[];
  status: 'UNPROCESSED' | 'PROCESSED' | 'BLOCKED';
  linkedDisputeId?: string;
  linkedCaseRef?: string;
  blockReason?: string;
  isAdversarial?: boolean;
}

export interface McpConnection {
  id: string;
  name: string;
  endpoint: string;
  transport: 'STDIO' | 'SSE' | 'HTTP';
  authType: 'API_KEY' | 'OAUTH2' | 'MTLS' | 'NONE';
  enabled: boolean;
  status: 'CONNECTED' | 'DISCONNECTED' | 'ERROR';
  toolsCount: number;
  lastCheckedAt: string;
  latencyMs?: number;
  description: string;
}

export interface BatchExportRecord {
  id: string;
  network: CardNetwork;
  exportedAt: string;
  exportedBy: string;
  disputeIds: string[];
  totalAmountInr: number;
  filename: string;
  csvPreview: string;
}
