import { create } from 'zustand';
import type {
  AgentDefinition,
  AgentRun,
  AppSettings,
  BatchExportRecord,
  CardNetwork,
  Customer,
  Dispute,
  DisputeCategory,
  DisputeState,
  EmailQueueItem,
  EvidenceItem,
  HistoricalBacktestCase,
  LockedTemplate,
  McpConnection,
  Merchant,
  MonthlyMetric,
  NetworkRule,
  NetworkRuleChange,
  NetworkRuleChangeRequest,
  OmbudsmanRecord,
  PromptVersion,
  Role,
  TraceRecord,
  Transaction,
} from '../domain/types';
import {
  BASE_NOW_ISO,
  generateSeedData,
  INITIAL_EMAIL_QUEUE,
  INITIAL_MCP_CONNECTIONS,
  LOCKED_TEMPLATES,
} from '../data/seed';
import { INITIAL_AGENTS } from '../agents/registry';
import { INITIAL_PROMPTS } from '../services/prompts';
import { DEFAULT_SETTINGS } from '../services/settings';
import { cardPlatformVault } from '../services/cardPlatform';
import { tracingService } from '../services/tracing';
import { evaluateDualClocks } from '../domain/deadlines';
import { transitionDispute, getMissingEvidence } from '../domain/stateMachine';
import { canTransitionState } from '../domain/permissions';
import { suggestReasonCodeForDispute } from '../domain/reasonCodes';
import { exportNetworkBatch } from '../services/batchExporter';
import { cardPlatformRateLimiter } from '../services/rateLimiter';

export interface DemoUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  title: string;
  customerId?: string;
}

export const DEMO_ACCOUNTS: DemoUser[] = [
  { id: 'cust_001', name: 'Aarav Mehta', email: 'aarav.mehta1@example.in', role: 'CUSTOMER', title: 'Cardholder (Mobile Portal)', customerId: 'cust_001' },
  { id: 'usr_operator_1', name: 'Priya Nair', email: 'priya.nair@ridgewaybank.in', role: 'DISPUTE_OPERATOR', title: 'Dispute Operator (Maker — Intake & Queue)' },
  { id: 'usr_approver_1', name: 'Vikram Rao', email: 'vikram.rao@ridgewaybank.in', role: 'OPS_GOVERNANCE_APPROVER', title: 'Ops & Governance Approver (Checker)' },
  { id: 'usr_owner_1', name: 'Suresh Menon', email: 'suresh.menon@ridgewaybank.in', role: 'PLATFORM_OWNER', title: 'Platform Owner (Executive & Admin)' },
];

export interface CustomerStatusUpdate {
  id: string;
  disputeId: string;
  customerId: string;
  caseRef: string;
  stage: DisputeState;
  message: string;
  timestamp: string;
}

function buildCustomerStageUpdateMessage(
  dispute: Dispute,
  toState: DisputeState,
  reason: string
): string {
  switch (toState) {
    case 'CATEGORISED':
      return `Case ${dispute.caseRef} (${dispute.merchantName}) has been verified and categorised by our Dispute Team.`;
    case 'PROVISIONAL_CREDIT_DECISION':
      return `Case ${dispute.caseRef} passed initial verification and was forwarded for Stage-4 Ops Governance approval.`;
    case 'EVIDENCE_GATHERING':
      return `Supporting evidence for ${dispute.caseRef} has been verified.`;
    case 'READY_TO_FILE':
      return `Case ${dispute.caseRef} is approved for card network filing.`;
    case 'QUEUED_FOR_DAILY_BATCH':
      return `Approved! Case ${dispute.caseRef} (${dispute.merchantName}) is queued in the Daily Network Batch for filing.`;
    case 'FILED_WITH_NETWORK':
      return `Case ${dispute.caseRef} has been filed with ${dispute.network} for chargeback recovery.`;
    case 'RESOLVED_CREDITED':
      return `Good news — ${dispute.caseRef} has been resolved in your favour and credited.`;
    case 'RESOLVED_DEBITED':
      return `Case ${dispute.caseRef} has been resolved (${reason}).`;
    default:
      return `Case ${dispute.caseRef} status updated: ${reason}`;
  }
}

interface AppState {
  currentUser: DemoUser | null;
  merchants: Merchant[];
  customers: Customer[];
  transactions: Transaction[];
  disputes: Dispute[];
  backtestCases: HistoricalBacktestCase[];
  monthlyMetrics: MonthlyMetric[];
  ombudsmanRecords: OmbudsmanRecord[];
  rules: NetworkRule[];
  ruleChangelog: NetworkRuleChange[];
  pendingRuleChanges: NetworkRuleChangeRequest[];
  agents: AgentDefinition[];
  agentRuns: AgentRun[];
  traces: TraceRecord[];
  prompts: PromptVersion[];
  templates: LockedTemplate[];
  settings: AppSettings;
  batchExports: BatchExportRecord[];
  emailQueue: EmailQueueItem[];
  mcpConnections: McpConnection[];
  deflectionCount: number;
  selectedDisputeId: string | null;
  agentDrawerOpen: boolean;

  // Actions
  signInAsRole: (role: Role, customName?: string) => void;
  signOut: () => void;
  setSelectedDisputeId: (id: string | null) => void;
  setAgentDrawerOpen: (open: boolean) => void;

  advanceClockHours: (hours: number) => void;
  resetClock: () => void;

  raiseDispute: (input: {
    customerId: string;
    transactionId?: string;
    merchantId: string;
    amountInr: number;
    transactionDate: string;
    category: DisputeCategory;
    cardInPossession: 'YES' | 'NO' | 'NOT_SURE';
    contactedMerchant: boolean;
    unrecognisedReason: string;
    intakeChannel: 'CUSTOMER_APP' | 'CONTACT_CENTRE' | 'BRANCH' | 'EMAIL';
    evidence?: EvidenceItem[];
    emailSubject?: string;
    emailBody?: string;
    notes?: string[];
  }) => Dispute;

  deflectByMerchantClarity: (tx: Transaction) => Dispute;
  withdrawDispute: (disputeId: string) => void;
  attachClarityPacket: (
    disputeId: string,
    packet: NonNullable<Dispute['clarityPacket']>
  ) => void;
  respondToClarityPacket: (
    disputeId: string,
    decision: 'APPROVED_RECOGNISED' | 'REJECTED_DISPUTED'
  ) => void;
  updateDispute: (updated: Dispute) => void;
  attachEvidenceToDispute: (disputeId: string, item: EvidenceItem) => void;
  logRepeatContact: (
    disputeId: string,
    channel: 'EMAIL' | 'BRANCH' | 'PORTAL',
    reason: string
  ) => void;
  transitionDisputeState: (disputeId: string, toState: DisputeState, reason: string, agentRunId?: string) => void;
  exportBatchForNetwork: (network: CardNetwork) => BatchExportRecord;

  upsertAgentRun: (run: AgentRun) => void;
  refreshTraces: () => void;
  toggleAgentEnabled: (agentId: string) => void;
  updateSettings: (patch: Partial<AppSettings>) => void;
  updateNetworkRule: (ruleId: string, patch: Partial<Pick<NetworkRule, 'filingWindowDays' | 'representmentWindowDays' | 'requiredEvidence' | 'description'>>) => void;
  proposeNetworkRuleChange: (ruleId: string, newFilingWindowDays: number) => void;
  reviewNetworkRuleChange: (requestId: string, decision: 'APPROVED' | 'REJECTED', reviewerName?: string) => void;
  addPromptDraft: (agentId: string, systemPrompt: string, variables: string[]) => void;
  approvePromptVersion: (promptId: string, secondAdminName: string) => void;
  updateLockedTemplate: (templateId: string, subject: string, body: string) => void;
  updateEmailQueueItem: (id: string, patch: Partial<EmailQueueItem>) => void;
  customerUpdates: CustomerStatusUpdate[];
  addMcpConnection: (conn: McpConnection) => void;
  toggleMcpConnection: (id: string) => void;
  testMcpConnection: (id: string) => void;
  resetSeedData: (seed?: number) => void;
}

function initSeeded(seed = 20261129) {
  const bundle = generateSeedData(seed);
  cardPlatformVault.seedFromCustomers(bundle.customers);
  tracingService.clear();
  cardPlatformRateLimiter.reset();
  return bundle;
}

const initialBundle = initSeeded();

function applyDeadlineSweep(disputes: Dispute[], nowIso: string, rules: NetworkRule[]): Dispute[] {
  return disputes.map((d) => {
    const clocks = evaluateDualClocks(d, nowIso, rules);
    const alerts: ('AMBER' | 'RED')[] = [];
    if (clocks.networkAlert === 'AMBER') alerts.push('AMBER');
    if (clocks.networkAlert === 'RED') alerts.push('RED');
    const missed = clocks.networkAlert === 'MISSED';
    const needsMissedEvent =
      missed && !d.timeline.some((e) => e.metadata?.missedDeadline === true);

    return {
      ...d,
      deadlineAlerts: alerts,
      missedDeadline: missed,
      rbiCompensationFlag: clocks.rbiCompensationFlag,
      writeOffExposureInr: missed ? d.amountInr : d.writeOffExposureInr,
      timeline: needsMissedEvent
        ? [
            ...d.timeline,
            {
              id: `tl_missed_${d.id}_${Date.now()}`,
              timestamp: nowIso,
              fromState: d.state,
              toState: d.state,
              actorId: 'deadline_agent',
              actorName: 'Deadline & RBI Clock Agent',
              actorRole: 'OPS_GOVERNANCE_APPROVER',
              agentRunId: 'deadline_agent',
              reason: `Missed 17:00 IST network filing cut-off (${clocks.networkDeadlineDate}); write-off exposure ₹${d.amountInr.toLocaleString('en-IN')} recorded`,
              metadata: {
                missedDeadline: true,
                writeOffExposureInr: d.amountInr,
              },
            },
          ]
        : d.timeline,
    };
  });
}

export const useAppStore = create<AppState>((set, get) => ({
  currentUser: null,
  merchants: initialBundle.merchants,
  customers: initialBundle.customers,
  transactions: initialBundle.transactions,
  disputes: applyDeadlineSweep(initialBundle.disputes, BASE_NOW_ISO, initialBundle.rules),
  backtestCases: initialBundle.backtestCases,
  monthlyMetrics: initialBundle.monthlyMetrics,
  ombudsmanRecords: initialBundle.ombudsmanRecords,
  rules: initialBundle.rules,
  ruleChangelog: [],
  pendingRuleChanges: [],
  agents: INITIAL_AGENTS,
  agentRuns: [],
  traces: [],
  prompts: INITIAL_PROMPTS,
  templates: LOCKED_TEMPLATES,
  settings: DEFAULT_SETTINGS,
  batchExports: [],
  emailQueue: INITIAL_EMAIL_QUEUE,
  customerUpdates: [],
  mcpConnections: INITIAL_MCP_CONNECTIONS,
  deflectionCount: initialBundle.disputes.filter((d) => d.state === 'DEFLECTED_BY_MERCHANT_CLARITY').length,
  selectedDisputeId: initialBundle.disputes[0]?.id ?? null,
  agentDrawerOpen: false,

  signInAsRole: (role, customName) => {
    const template = DEMO_ACCOUNTS.find((a) => a.role === role) ?? DEMO_ACCOUNTS[0]!;
    set({
      currentUser: customName ? { ...template, name: customName } : template,
    });
  },

  signOut: () => set({ currentUser: null }),

  setSelectedDisputeId: (id) => set({ selectedDisputeId: id }),
  setAgentDrawerOpen: (open) => set({ agentDrawerOpen: open }),

  advanceClockHours: (hours) => {
    const { settings, disputes, rules } = get();
    const nextMs = new Date(settings.simulatedNowIso).getTime() + hours * 3_600_000;
    const nextIso = new Date(nextMs).toISOString();
    set({
      settings: { ...settings, simulatedNowIso: nextIso },
      disputes: applyDeadlineSweep(disputes, nextIso, rules),
    });
  },

  resetClock: () => {
    const { settings, disputes, rules } = get();
    set({
      settings: { ...settings, simulatedNowIso: BASE_NOW_ISO },
      disputes: applyDeadlineSweep(disputes, BASE_NOW_ISO, rules),
    });
  },

  raiseDispute: (input) => {
    const state = get();
    const cust = state.customers.find((c) => c.id === input.customerId) ?? state.customers[0]!;
    const merch = state.merchants.find((m) => m.id === input.merchantId) ?? state.merchants[0]!;
    const tx = input.transactionId
      ? state.transactions.find((t) => t.id === input.transactionId)
      : undefined;
    const nowIso = state.settings.simulatedNowIso;
    const authMethod = tx?.authMethod ?? '3DS';
    const sug = suggestReasonCodeForDispute(
      {
        network: cust.network,
        category: input.category,
        cardInPossession: input.cardInPossession,
        authMethod,
        amountInr: input.amountInr,
      },
      state.rules
    );

    const nextNum = state.disputes.length + 1;
    const id = `dsp_${String(nextNum).padStart(4, '0')}`;
    const caseRef = `RW-2026-${String(nextNum).padStart(4, '0')}`;
    const actor = state.currentUser ?? DEMO_ACCOUNTS[0]!;
    const daysSinceTx =
      (new Date(nowIso).getTime() - new Date(input.transactionDate).getTime()) / 86_400_000;

    const newDispute: Dispute = {
      id,
      caseRef,
      customerId: cust.id,
      customerName: cust.name,
      transactionId: tx?.id ?? `tx_manual_${nextNum}`,
      tokenisedCard: cust.tokenisedCard,
      maskedPan: cust.maskedPan,
      network: cust.network,
      amountInr: input.amountInr,
      transactionDate: input.transactionDate,
      raisedAt: nowIso,
      reportedWithin3WorkingDays: daysSinceTx <= 3,
      merchantId: merch.id,
      merchantName: merch.tradingName,
      rawDescriptor: merch.rawDescriptor,
      merchantCity: merch.city,
      merchantCategory: merch.category,
      authMethod,
      category: input.category,
      reasonCode: 'PENDING',
      reasonCodeDescription: 'Awaiting analyst approval of reason-code suggestion',
      state: 'RAISED',
      cardInPossession: input.cardInPossession,
      contactedMerchant: input.contactedMerchant,
      unrecognisedReason: input.unrecognisedReason,
      provisionalCredit: { status: 'NONE', amountInr: 0 },
      evidence: input.evidence ?? [],
      requiredEvidence: sug.requiredEvidence,
      humanTouches: 1,
      agentTouches: 0,
      repeatContactCount: 0,
      repeatContacts: [],
      missedDeadline: false,
      writeOffExposureInr: input.amountInr,
      rbiCompensationFlag: false,
      deadlineAlerts: [],
      notes: input.notes ?? [],
      timeline: [
        {
          id: `tl_${Date.now()}`,
          timestamp: nowIso,
          fromState: null,
          toState: 'RAISED',
          actorId: actor.id,
          actorName: actor.name,
          actorRole: actor.role,
          reason: `Dispute raised via ${input.intakeChannel}`,
        },
      ],
      intakeChannel: input.intakeChannel,
      emailSubject: input.emailSubject,
      emailBody: input.emailBody,
      aiRecommendation: {
        agentId: 'reason_code_agent',
        runId: `run_init_${nextNum}`,
        suggestedCategory: input.category,
        suggestedReasonCode: sug.reasonCode,
        suggestedReasonDescription: sug.description,
        confidence: sug.confidence,
        missingEvidence: sug.requiredEvidence.filter(
          (r) => !(input.evidence ?? []).some((e) => e.type === r)
        ),
        clarityExplanation: `${merch.tradingName} (${merch.category}, ${merch.city}) appears as "${merch.rawDescriptor}" on statements.`,
        status: 'PENDING',
      },
    };

    set({
      disputes: [newDispute, ...state.disputes],
      selectedDisputeId: newDispute.id,
    });
    return newDispute;
  },

  deflectByMerchantClarity: (tx) => {
    const state = get();
    const actor = state.currentUser ?? DEMO_ACCOUNTS[0]!;
    const nowIso = state.settings.simulatedNowIso;
    const nextNum = state.disputes.length + 1;
    const cust = state.customers.find((c) => c.id === tx.customerId) ?? state.customers[0]!;

    const deflected: Dispute = {
      id: `dsp_def_${nextNum}`,
      caseRef: `RW-2026-${String(nextNum).padStart(4, '0')}`,
      customerId: cust.id,
      customerName: cust.name,
      transactionId: tx.id,
      tokenisedCard: tx.tokenisedCard,
      maskedPan: tx.maskedPan,
      network: tx.network,
      amountInr: tx.amountInr,
      transactionDate: tx.transactionDate,
      raisedAt: nowIso,
      reportedWithin3WorkingDays: true,
      merchantId: tx.merchantId,
      merchantName: tx.merchantName,
      rawDescriptor: tx.rawDescriptor,
      merchantCity: tx.merchantCity,
      merchantCategory: tx.merchantCategory,
      authMethod: tx.authMethod,
      category: 'UNRECOGNISED',
      reasonCode: 'DEFLECTED',
      reasonCodeDescription: 'Resolved at Merchant Clarity Gate',
      state: 'DEFLECTED_BY_MERCHANT_CLARITY',
      cardInPossession: 'YES',
      contactedMerchant: false,
      unrecognisedReason: 'Customer recognised merchant after viewing clarity card',
      provisionalCredit: { status: 'NONE', amountInr: 0 },
      evidence: [],
      requiredEvidence: [],
      humanTouches: 0,
      agentTouches: 1,
      missedDeadline: false,
      writeOffExposureInr: 0,
      rbiCompensationFlag: false,
      deadlineAlerts: [],
      notes: [],
      timeline: [
        {
          id: `tl_def_${Date.now()}`,
          timestamp: nowIso,
          fromState: 'RAISED',
          toState: 'DEFLECTED_BY_MERCHANT_CLARITY',
          actorId: actor.id,
          actorName: actor.name,
          actorRole: actor.role,
          reason: `Customer recognised ${tx.merchantName} (${tx.merchantCity}) via Merchant Clarity Gate`,
        },
      ],
      intakeChannel: 'CUSTOMER_APP',
    };

    set({
      disputes: [deflected, ...state.disputes],
      deflectionCount: state.deflectionCount + 1,
    });
    return deflected;
  },

  withdrawDispute: (disputeId) => {
    const state = get();
    const target = state.disputes.find((d) => d.id === disputeId);
    if (!target) return;
    if (
      target.state === 'CLOSED' ||
      target.state === 'DEFLECTED_BY_MERCHANT_CLARITY' ||
      target.state === 'RESOLVED_CREDITED' ||
      target.state === 'RESOLVED_DEBITED'
    ) {
      return;
    }
    const actor = state.currentUser ?? DEMO_ACCOUNTS[0]!;
    const nowIso = state.settings.simulatedNowIso;
    const withdrawn: Dispute = {
      ...target,
      state: 'CLOSED',
      writeOffExposureInr: 0,
      notes: [...target.notes, 'Withdrawn by customer from My Disputes'],
      timeline: [
        ...target.timeline,
        {
          id: `tl_wd_${Date.now()}`,
          timestamp: nowIso,
          fromState: target.state,
          toState: 'CLOSED',
          actorId: actor.id,
          actorName: actor.name,
          actorRole: actor.role,
          reason: 'Withdrawn by customer — removed from active dispute process',
        },
      ],
    };
    const statusUpdate: CustomerStatusUpdate = {
      id: `cu_wd_${Date.now()}`,
      disputeId: withdrawn.id,
      customerId: withdrawn.customerId,
      caseRef: withdrawn.caseRef,
      stage: 'CLOSED',
      message: `Case ${withdrawn.caseRef} (${withdrawn.merchantName}) was withdrawn at your request and closed from active processing.`,
      timestamp: nowIso,
    };
    set({
      disputes: state.disputes.map((d) => (d.id === disputeId ? withdrawn : d)),
      customerUpdates: [statusUpdate, ...state.customerUpdates],
    });
  },

  attachClarityPacket: (disputeId, packet) => {
    set((state) => ({
      disputes: state.disputes.map((d) =>
        d.id === disputeId
          ? {
              ...d,
              clarityPacket: packet,
              agentTouches: d.agentTouches + 1,
              timeline: [
                ...d.timeline,
                {
                  id: `tl_clr_${Date.now()}`,
                  timestamp: packet.sentAt,
                  fromState: d.state,
                  toState: d.state,
                  actorId: 'merchant_clarity_agent',
                  actorName: 'Merchant Clarity Agent',
                  actorRole: 'DISPUTE_OPERATOR',
                  agentRunId: packet.agentRunId,
                  reason: `Sent Merchant Clarity Verification Packet (${packet.brandName}) to customer`,
                },
              ],
            }
          : d
      ),
    }));
  },

  respondToClarityPacket: (disputeId, decision) => {
    const state = get();
    const target = state.disputes.find((d) => d.id === disputeId);
    if (!target || !target.clarityPacket) return;
    const nowIso = state.settings.simulatedNowIso;
    const nextState: DisputeState =
      decision === 'APPROVED_RECOGNISED' ? 'DEFLECTED_BY_MERCHANT_CLARITY' : 'CATEGORISED';
    const transitioned = transitionDispute({
      dispute: {
        ...target,
        clarityPacket: {
          ...target.clarityPacket,
          customerDecision: decision,
          decidedAt: nowIso,
        },
      },
      toState: nextState,
      actorId: target.customerId,
      actorName: target.customerName,
      actorRole: 'CUSTOMER',
      reason:
        decision === 'APPROVED_RECOGNISED'
          ? 'Customer approved Merchant Clarity Agent packet and recognised payment'
          : 'Customer rejected Merchant Clarity Agent packet and confirmed dispute',
      timestamp: nowIso,
    });
    set({
      disputes: state.disputes.map((d) => (d.id === disputeId ? transitioned : d)),
      deflectionCount:
        decision === 'APPROVED_RECOGNISED'
          ? state.deflectionCount + 1
          : state.deflectionCount,
    });
  },

  updateDispute: (updated) => {
    set((state) => ({
      disputes: state.disputes.map((d) => (d.id === updated.id ? updated : d)),
    }));
  },

  attachEvidenceToDispute: (disputeId, item) => {
    set((state) => ({
      disputes: state.disputes.map((d) => {
        if (d.id !== disputeId) return d;
        const evidence = d.evidence.some((e) => e.type === item.type)
          ? d.evidence
          : [...d.evidence, item];
        const nextMissing = getMissingEvidence({
          requiredEvidence: d.requiredEvidence,
          evidence,
        });
        return {
          ...d,
          evidence,
          aiRecommendation: d.aiRecommendation
            ? { ...d.aiRecommendation, missingEvidence: nextMissing }
            : undefined,
        };
      }),
    }));
  },

  logRepeatContact: (disputeId, channel, reason) => {
    const state = get();
    const nowIso = state.settings.simulatedNowIso;
    const actor = state.currentUser ?? DEMO_ACCOUNTS[0]!;
    set({
      disputes: state.disputes.map((d) => {
        if (d.id !== disputeId) return d;
        const nextCount = (d.repeatContactCount ?? 0) + 1;
        const event = {
          id: `rc_${Date.now()}`,
          timestamp: nowIso,
          channel,
          reason,
        };
        return {
          ...d,
          repeatContactCount: nextCount,
          repeatContacts: [...(d.repeatContacts ?? []), event],
          timeline: [
            ...d.timeline,
            {
              id: `tl_rc_${Date.now()}`,
              timestamp: nowIso,
              fromState: d.state,
              toState: d.state,
              actorId: actor.id,
              actorName: actor.name,
              actorRole: actor.role,
              reason: `Repeat customer contact (${channel}): ${reason}`,
              metadata: { repeatContactCount: nextCount },
            },
          ],
        };
      }),
    });
  },

  transitionDisputeState: (disputeId, toState, reason, agentRunId) => {
    const state = get();
    const target = state.disputes.find((d) => d.id === disputeId);
    if (!target) throw new Error(`Dispute ${disputeId} not found`);
    const actor = state.currentUser ?? DEMO_ACCOUNTS[3]!;
    const auth = canTransitionState(actor.role, toState);
    if (!auth.allowed) {
      throw new Error(auth.error);
    }
    const transitioned = transitionDispute({
      dispute: target,
      toState,
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.role,
      reason,
      timestamp: state.settings.simulatedNowIso,
      agentRunId,
    });
    const updated = {
      ...transitioned,
      humanTouches: agentRunId ? transitioned.humanTouches : transitioned.humanTouches + 1,
    };
    const statusUpdate: CustomerStatusUpdate = {
      id: `cu_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      disputeId: updated.id,
      customerId: updated.customerId,
      caseRef: updated.caseRef,
      stage: toState,
      message: buildCustomerStageUpdateMessage(updated, toState, reason),
      timestamp: state.settings.simulatedNowIso,
    };
    set({
      disputes: state.disputes.map((d) => (d.id === disputeId ? updated : d)),
      customerUpdates: [statusUpdate, ...state.customerUpdates],
    });
  },

  exportBatchForNetwork: (network) => {
    const state = get();
    const actor = state.currentUser ?? DEMO_ACCOUNTS[4]!;
    const { updatedDisputes, batchRecord } = exportNetworkBatch({
      network,
      disputes: state.disputes,
      actorId: actor.id,
      actorName: actor.name,
      actorRole: actor.role,
      nowIso: state.settings.simulatedNowIso,
    });
    const newlyFiledUpdates: CustomerStatusUpdate[] = updatedDisputes
      .filter((d) => {
        const prev = state.disputes.find((p) => p.id === d.id);
        return prev && prev.state !== 'FILED_WITH_NETWORK' && d.state === 'FILED_WITH_NETWORK';
      })
      .map((d) => ({
        id: `cu_batch_${d.id}_${Date.now()}`,
        disputeId: d.id,
        customerId: d.customerId,
        caseRef: d.caseRef,
        stage: 'FILED_WITH_NETWORK',
        message: buildCustomerStageUpdateMessage(d, 'FILED_WITH_NETWORK', 'Daily network batch export'),
        timestamp: state.settings.simulatedNowIso,
      }));
    set({
      disputes: updatedDisputes,
      batchExports: [batchRecord, ...state.batchExports],
      customerUpdates: [...newlyFiledUpdates, ...state.customerUpdates],
    });
    return batchRecord;
  },

  upsertAgentRun: (run) => {
    set((state) => {
      const exists = state.agentRuns.some((r) => r.id === run.id);
      const agentRuns = exists
        ? state.agentRuns.map((r) => (r.id === run.id ? run : r))
        : [run, ...state.agentRuns];
      return {
        agentRuns,
        traces: [...tracingService.getTraces()],
      };
    });
  },

  refreshTraces: () => {
    set({ traces: [...tracingService.getTraces()] });
  },

  toggleAgentEnabled: (agentId) => {
    set((state) => ({
      agents: state.agents.map((a) => (a.id === agentId ? { ...a, enabled: !a.enabled } : a)),
    }));
  },

  updateSettings: (patch) => {
    set((state) => ({
      settings: { ...state.settings, ...patch },
    }));
  },

  updateNetworkRule: (ruleId, patch) => {
    const state = get();
    const existing = state.rules.find((r) => r.id === ruleId);
    if (!existing) return;
    const actorName = state.currentUser?.name ?? 'Administrator';
    const changes: NetworkRuleChange[] = [];
    for (const [k, v] of Object.entries(patch)) {
      const oldV = String(existing[k as keyof NetworkRule]);
      const newV = String(v);
      if (oldV !== newV) {
        changes.push({
          id: `chg_${Date.now()}_${k}`,
          timestamp: state.settings.simulatedNowIso,
          actorName,
          network: existing.network,
          reasonCode: existing.reasonCode,
          field: k,
          oldValue: oldV,
          newValue: newV,
        });
      }
    }
    set({
      rules: state.rules.map((r) => (r.id === ruleId ? { ...r, ...patch } : r)),
      ruleChangelog: [...changes, ...state.ruleChangelog],
    });
  },

  proposeNetworkRuleChange: (ruleId, newFilingWindowDays) => {
    const state = get();
    const existing = state.rules.find((r) => r.id === ruleId);
    if (!existing || existing.filingWindowDays === newFilingWindowDays) return;

    const terminalStates = new Set<DisputeState>([
      'CLOSED',
      'DEFLECTED_BY_MERCHANT_CLARITY',
      'RESOLVED_CREDITED',
      'RESOLVED_DEBITED',
    ]);
    const affectedOpenCaseRefs = state.disputes
      .filter(
        (d) =>
          !terminalStates.has(d.state) &&
          d.network === existing.network &&
          d.reasonCode === existing.reasonCode
      )
      .map((d) => d.caseRef);

    const currentVersion = existing.version ?? 1;
    const req: NetworkRuleChangeRequest = {
      id: `rcr_${Date.now()}`,
      ruleId,
      network: existing.network,
      reasonCode: existing.reasonCode,
      currentVersion,
      proposedVersion: currentVersion + 1,
      oldFilingWindowDays: existing.filingWindowDays,
      newFilingWindowDays,
      affectedOpenCaseRefs,
      proposedByName: state.currentUser?.name ?? 'Network Operations Admin',
      proposedAt: state.settings.simulatedNowIso,
      status: 'PENDING_APPROVAL',
    };

    set({
      pendingRuleChanges: [req, ...state.pendingRuleChanges],
    });
  },

  reviewNetworkRuleChange: (requestId, decision, reviewerName) => {
    const state = get();
    const req = state.pendingRuleChanges.find((r) => r.id === requestId);
    if (!req || req.status !== 'PENDING_APPROVAL') return;
    const actor = reviewerName ?? 'Authorized Compliance Reviewer';
    const reviewedAt = state.settings.simulatedNowIso;

    const updatedRequests = state.pendingRuleChanges.map((r) =>
      r.id === requestId
        ? { ...r, status: decision, reviewedByName: actor, reviewedAt }
        : r
    );

    if (decision === 'REJECTED') {
      set({
        pendingRuleChanges: updatedRequests,
        ruleChangelog: [
          {
            id: `chg_${Date.now()}_rej`,
            timestamp: reviewedAt,
            actorName: actor,
            network: req.network,
            reasonCode: req.reasonCode,
            field: `v${req.proposedVersion} filingWindowDays (REJECTED)`,
            oldValue: `${req.oldFilingWindowDays}d`,
            newValue: `${req.newFilingWindowDays}d (${req.affectedOpenCaseRefs.length} open cases unaffected)`,
          },
          ...state.ruleChangelog,
        ],
      });
      return;
    }

    const updatedRules = state.rules.map((r) =>
      r.id === req.ruleId
        ? { ...r, filingWindowDays: req.newFilingWindowDays, version: req.proposedVersion }
        : r
    );
    const sweptDisputes = applyDeadlineSweep(
      state.disputes,
      state.settings.simulatedNowIso,
      updatedRules
    );

    set({
      rules: updatedRules,
      disputes: sweptDisputes,
      pendingRuleChanges: updatedRequests,
      ruleChangelog: [
        {
          id: `chg_${Date.now()}_app`,
          timestamp: reviewedAt,
          actorName: `${req.proposedByName} → Approved by ${actor}`,
          network: req.network,
          reasonCode: req.reasonCode,
          field: `v${req.currentVersion} → v${req.proposedVersion} filingWindowDays`,
          oldValue: `${req.oldFilingWindowDays}d`,
          newValue: `${req.newFilingWindowDays}d (${req.affectedOpenCaseRefs.length} open cases re-evaluated)`,
        },
        ...state.ruleChangelog,
      ],
    });
  },

  addPromptDraft: (agentId, systemPrompt, variables) => {
    const state = get();
    const existing = state.prompts.filter((p) => p.agentId === agentId);
    const maxVer = existing.reduce((m, p) => Math.max(m, p.version), 0);
    const draft: PromptVersion = {
      id: `pv_${agentId}_${maxVer + 1}`,
      agentId,
      version: maxVer + 1,
      systemPrompt,
      variables,
      createdAt: state.settings.simulatedNowIso,
      createdBy: state.currentUser?.name ?? 'Admin-1',
      status: 'PENDING_SECOND_ADMIN',
    };
    set({ prompts: [draft, ...state.prompts] });
  },

  approvePromptVersion: (promptId, secondAdminName) => {
    set((state) => ({
      prompts: state.prompts.map((p) =>
        p.id === promptId
          ? { ...p, approvedBy: secondAdminName, status: 'PUBLISHED' }
          : p
      ),
    }));
  },

  updateLockedTemplate: (templateId, subject, body) => {
    const state = get();
    set({
      templates: state.templates.map((t) =>
        t.id === templateId
          ? {
              ...t,
              subject,
              body,
              version: t.version + 1,
              approvedBy: state.currentUser?.name ?? 'Compliance Reviewer',
              approvedAt: state.settings.simulatedNowIso,
            }
          : t
      ),
    });
  },

  updateEmailQueueItem: (id, patch) => {
    set((state) => ({
      emailQueue: state.emailQueue.map((e) => (e.id === id ? { ...e, ...patch } : e)),
    }));
  },

  addMcpConnection: (conn) => {
    set((state) => ({
      mcpConnections: [conn, ...state.mcpConnections],
    }));
  },

  toggleMcpConnection: (id) => {
    set((state) => ({
      mcpConnections: state.mcpConnections.map((m) =>
        m.id === id
          ? {
              ...m,
              enabled: !m.enabled,
              status: !m.enabled ? 'CONNECTED' : 'DISCONNECTED',
              lastCheckedAt: state.settings.simulatedNowIso,
            }
          : m
      ),
    }));
  },

  testMcpConnection: (id) => {
    set((state) => ({
      mcpConnections: state.mcpConnections.map((m) =>
        m.id === id
          ? {
              ...m,
              status: m.enabled ? 'CONNECTED' : 'DISCONNECTED',
              latencyMs: m.enabled ? 15 + Math.floor(Math.random() * 35) : undefined,
              lastCheckedAt: state.settings.simulatedNowIso,
            }
          : m
      ),
    }));
  },

  resetSeedData: (seed = 20261129) => {
    const bundle = initSeeded(seed);
    set({
      merchants: bundle.merchants,
      customers: bundle.customers,
      transactions: bundle.transactions,
      disputes: applyDeadlineSweep(bundle.disputes, BASE_NOW_ISO, bundle.rules),
      backtestCases: bundle.backtestCases,
      monthlyMetrics: bundle.monthlyMetrics,
      ombudsmanRecords: bundle.ombudsmanRecords,
      rules: bundle.rules,
      ruleChangelog: [],
      pendingRuleChanges: [],
      agentRuns: [],
      traces: [],
      batchExports: [],
      emailQueue: INITIAL_EMAIL_QUEUE,
      mcpConnections: INITIAL_MCP_CONNECTIONS,
      settings: DEFAULT_SETTINGS,
      deflectionCount: bundle.disputes.filter((d) => d.state === 'DEFLECTED_BY_MERCHANT_CLARITY').length,
      selectedDisputeId: bundle.disputes[0]?.id ?? null,
    });
  },
}));
