import type {
  Dispute,
  DisputeState,
  EvidenceType,
  Role,
  TimelineEvent,
} from './types';

export const ALLOWED_TRANSITIONS: Record<DisputeState, DisputeState[]> = {
  RAISED: ['CATEGORISED', 'DEFLECTED_BY_MERCHANT_CLARITY', 'FRAUD_HANDOFF'],
  CATEGORISED: [
    'PROVISIONAL_CREDIT_DECISION',
    'AWAITING_CUSTOMER_INFO',
    'DEFLECTED_BY_MERCHANT_CLARITY',
    'FRAUD_HANDOFF',
  ],
  PROVISIONAL_CREDIT_DECISION: ['EVIDENCE_GATHERING', 'FRAUD_HANDOFF'],
  EVIDENCE_GATHERING: [
    'READY_TO_FILE',
    'AWAITING_CUSTOMER_INFO',
    'FRAUD_HANDOFF',
  ],
  AWAITING_CUSTOMER_INFO: ['EVIDENCE_GATHERING'],
  READY_TO_FILE: ['QUEUED_FOR_DAILY_BATCH', 'EVIDENCE_GATHERING', 'FRAUD_HANDOFF'],
  QUEUED_FOR_DAILY_BATCH: ['FILED_WITH_NETWORK'],
  FILED_WITH_NETWORK: ['REPRESENTMENT', 'RESOLVED_CREDITED', 'RESOLVED_DEBITED'],
  REPRESENTMENT: [
    'PRE_ARBITRATION',
    'EVIDENCE_GATHERING',
    'RESOLVED_CREDITED',
    'RESOLVED_DEBITED',
  ],
  PRE_ARBITRATION: [
    'EVIDENCE_GATHERING',
    'RESOLVED_CREDITED',
    'RESOLVED_DEBITED',
  ],
  RESOLVED_CREDITED: ['CUSTOMER_LETTER_SENT'],
  RESOLVED_DEBITED: ['CUSTOMER_LETTER_SENT'],
  CUSTOMER_LETTER_SENT: ['CLOSED'],
  CLOSED: [],
  DEFLECTED_BY_MERCHANT_CLARITY: [],
  FRAUD_HANDOFF: [],
};

export const TERMINAL_STATES: DisputeState[] = [
  'CLOSED',
  'DEFLECTED_BY_MERCHANT_CLARITY',
  'FRAUD_HANDOFF',
];

export const RESOLVED_OR_TERMINAL_STATES: DisputeState[] = [
  'RESOLVED_CREDITED',
  'RESOLVED_DEBITED',
  'CUSTOMER_LETTER_SENT',
  'CLOSED',
  'DEFLECTED_BY_MERCHANT_CLARITY',
  'FRAUD_HANDOFF',
];

export function canTransition(from: DisputeState, to: DisputeState): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export function getMissingEvidence(
  dispute: Pick<Dispute, 'requiredEvidence' | 'evidence'>
): EvidenceType[] {
  const present = new Set(dispute.evidence.map((e) => e.type));
  return dispute.requiredEvidence.filter((req) => !present.has(req));
}

export function isEvidenceComplete(
  dispute: Pick<Dispute, 'requiredEvidence' | 'evidence'>
): boolean {
  return getMissingEvidence(dispute).length === 0;
}

export interface TransitionInput {
  dispute: Dispute;
  toState: DisputeState;
  actorId: string;
  actorName: string;
  actorRole: Role;
  reason: string;
  timestamp: string;
  agentRunId?: string;
  metadata?: Record<string, string | number | boolean>;
}

export function transitionDispute(input: TransitionInput): Dispute {
  const { dispute, toState, actorId, actorName, actorRole, reason, timestamp, agentRunId, metadata } =
    input;

  if (!canTransition(dispute.state, toState)) {
    throw new Error(
      `Invalid state transition from ${dispute.state} to ${toState} on ${dispute.caseRef}`
    );
  }

  // Evidence completeness is NOT required for PROVISIONAL_CREDIT_DECISION,
  // but IS required before READY_TO_FILE.
  if (toState === 'READY_TO_FILE' && !isEvidenceComplete(dispute)) {
    const missing = getMissingEvidence(dispute);
    throw new Error(
      `Cannot move to READY_TO_FILE: missing mandatory evidence (${missing.join(', ')})`
    );
  }

  // A dispute past its network cut-off cannot be queued or filed without a recorded missed-deadline event
  if (
    (toState === 'QUEUED_FOR_DAILY_BATCH' || toState === 'FILED_WITH_NETWORK') &&
    dispute.missedDeadline &&
    !dispute.timeline.some((e) => e.metadata?.missedDeadline === true)
  ) {
    throw new Error(
      `Cannot move ${dispute.caseRef} to ${toState} after cut-off without a recorded missed-deadline event.`
    );
  }

  const event: TimelineEvent = {
    id: `evt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    timestamp,
    fromState: dispute.state,
    toState,
    actorId,
    actorName,
    actorRole,
    reason,
    agentRunId,
    metadata,
  };

  let updatedProvisionalCredit = { ...dispute.provisionalCredit };
  let resolvedAt = dispute.resolvedAt;
  let customerLetterSentAt = dispute.customerLetterSentAt;

  // When resolving as RESOLVED_DEBITED, reverse any applied provisional credit
  if (toState === 'RESOLVED_DEBITED') {
    resolvedAt = timestamp;
    if (updatedProvisionalCredit.status === 'APPLIED') {
      updatedProvisionalCredit = {
        ...updatedProvisionalCredit,
        status: 'REVERSED',
        reversedAt: timestamp,
      };
      event.metadata = {
        ...event.metadata,
        provisionalCreditReversedInr: updatedProvisionalCredit.amountInr,
        reversalTimestamp: timestamp,
      };
    }
  } else if (toState === 'RESOLVED_CREDITED') {
    resolvedAt = timestamp;
  } else if (toState === 'CUSTOMER_LETTER_SENT') {
    customerLetterSentAt = timestamp;
  }

  return {
    ...dispute,
    state: toState,
    provisionalCredit: updatedProvisionalCredit,
    resolvedAt,
    customerLetterSentAt,
    timeline: [...dispute.timeline, event],
  };
}
