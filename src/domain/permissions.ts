import type { Dispute, DisputeState, Role } from './types';

export type PermissionAction =
  | 'RAISE_DISPUTE'
  | 'VIEW_EMAIL_QUEUE'
  | 'VIEW_CUSTOMER_PORTAL'
  | 'VIEW_DISPUTE_QUEUE'
  | 'ACCEPT_AGENT_RECOMMENDATION'
  | 'OVERRIDE_REASON_CODE'
  | 'CONFIRM_LOW_VALUE_PC'
  | 'APPROVE_HIGH_VALUE_PC'
  | 'CONFIRM_READY_TO_FILE'
  | 'EXPORT_DAILY_BATCH'
  | 'SEND_LOCKED_TEMPLATE'
  | 'EDIT_LOCKED_TEMPLATE'
  | 'VIEW_GOVERNANCE_DASHBOARD'
  | 'VIEW_FRAUD_HANDOFF'
  | 'RUN_BACKTEST'
  | 'ADMIN_MANAGE_AGENTS'
  | 'ADMIN_EDIT_PROMPTS'
  | 'ADMIN_APPROVE_PROMPT'
  | 'ADMIN_EDIT_SETTINGS'
  | 'ADMIN_EDIT_RULES'
  | 'VIEW_BUSINESS_DASHBOARD';

export const ROLE_PERMISSIONS: Record<Role, PermissionAction[]> = {
  CUSTOMER: ['RAISE_DISPUTE', 'VIEW_CUSTOMER_PORTAL'],
  BRANCH_STAFF: ['RAISE_DISPUTE', 'VIEW_EMAIL_QUEUE'],
  DISPUTE_ANALYST: [
    'VIEW_DISPUTE_QUEUE',
    'ACCEPT_AGENT_RECOMMENDATION',
    'OVERRIDE_REASON_CODE',
    'CONFIRM_LOW_VALUE_PC',
    'CONFIRM_READY_TO_FILE',
    'SEND_LOCKED_TEMPLATE',
  ],
  OPS_SUPERVISOR: [
    'VIEW_DISPUTE_QUEUE',
    'ACCEPT_AGENT_RECOMMENDATION',
    'OVERRIDE_REASON_CODE',
    'CONFIRM_LOW_VALUE_PC',
    'APPROVE_HIGH_VALUE_PC',
    'CONFIRM_READY_TO_FILE',
    'EXPORT_DAILY_BATCH',
    'SEND_LOCKED_TEMPLATE',
  ],
  COMPLIANCE_REVIEWER: [
    'VIEW_DISPUTE_QUEUE',
    'EDIT_LOCKED_TEMPLATE',
    'VIEW_GOVERNANCE_DASHBOARD',
  ],
  FRAUD_RISK_ANALYST: ['VIEW_FRAUD_HANDOFF'],
  EXECUTIVE: ['VIEW_BUSINESS_DASHBOARD'],
  ADMINISTRATOR: [
    'RUN_BACKTEST',
    'ADMIN_MANAGE_AGENTS',
    'ADMIN_EDIT_PROMPTS',
    'ADMIN_APPROVE_PROMPT',
    'ADMIN_EDIT_SETTINGS',
    'ADMIN_EDIT_RULES',
  ],
};

export function hasPermission(role: Role, action: PermissionAction): boolean {
  return ROLE_PERMISSIONS[role].includes(action);
}

export const HIGH_VALUE_THRESHOLD_INR = 5000;

export interface ProvisionalCreditApprovalCheck {
  requiresSupervisor: boolean;
  reasons: string[];
}

export function evaluateProvisionalCreditTier(
  dispute: Pick<Dispute, 'amountInr' | 'aiRecommendation' | 'rbiCompensationFlag'>,
  isRbiWatchlistOrBreach: boolean
): ProvisionalCreditApprovalCheck {
  const reasons: string[] = [];
  if (dispute.amountInr >= HIGH_VALUE_THRESHOLD_INR) {
    reasons.push(`Amount ₹${dispute.amountInr.toLocaleString('en-IN')} >= ₹5,000 threshold`);
  }
  if (dispute.aiRecommendation?.status === 'EDITED') {
    reasons.push('Manual reason-code override requires Supervisor approval');
  }
  if ((dispute.aiRecommendation?.confidence ?? 1) < 0.78) {
    reasons.push('Low agent confidence (< 78%) requires Supervisor approval');
  }
  if (isRbiWatchlistOrBreach || dispute.rbiCompensationFlag) {
    reasons.push('RBI breach/watchlist case requires Supervisor approval');
  }

  return {
    requiresSupervisor: reasons.length > 0,
    reasons,
  };
}

/**
 * Maker-checker enforcement: the approver must not be the same user who prepared the dispute.
 */
export function validateMakerChecker(
  preparedByUserId: string | undefined,
  approverUserId: string
): { valid: boolean; error?: string } {
  if (preparedByUserId && preparedByUserId === approverUserId) {
    return {
      valid: false,
      error: `Maker-checker violation: user ${approverUserId} cannot approve a dispute they prepared.`,
    };
  }
  return { valid: true };
}

const TRANSITION_ROLE_MATRIX: Record<DisputeState, Role[]> = {
  RAISED: ['CUSTOMER', 'BRANCH_STAFF', 'DISPUTE_ANALYST', 'OPS_SUPERVISOR'],
  DEFLECTED_BY_MERCHANT_CLARITY: ['CUSTOMER', 'BRANCH_STAFF', 'DISPUTE_ANALYST', 'OPS_SUPERVISOR'],
  CATEGORISED: ['BRANCH_STAFF', 'DISPUTE_ANALYST', 'OPS_SUPERVISOR', 'FRAUD_RISK_ANALYST'],
  AWAITING_CUSTOMER_INFO: ['BRANCH_STAFF', 'DISPUTE_ANALYST', 'OPS_SUPERVISOR'],
  PROVISIONAL_CREDIT_DECISION: ['DISPUTE_ANALYST', 'OPS_SUPERVISOR'],
  EVIDENCE_GATHERING: ['DISPUTE_ANALYST', 'OPS_SUPERVISOR'],
  READY_TO_FILE: ['DISPUTE_ANALYST', 'OPS_SUPERVISOR'],
  QUEUED_FOR_DAILY_BATCH: ['DISPUTE_ANALYST', 'OPS_SUPERVISOR'],
  FILED_WITH_NETWORK: ['OPS_SUPERVISOR'],
  REPRESENTMENT: ['DISPUTE_ANALYST', 'OPS_SUPERVISOR'],
  PRE_ARBITRATION: ['DISPUTE_ANALYST', 'OPS_SUPERVISOR'],
  RESOLVED_CREDITED: ['DISPUTE_ANALYST', 'OPS_SUPERVISOR'],
  RESOLVED_DEBITED: ['DISPUTE_ANALYST', 'OPS_SUPERVISOR'],
  CUSTOMER_LETTER_SENT: ['DISPUTE_ANALYST', 'OPS_SUPERVISOR', 'COMPLIANCE_REVIEWER'],
  CLOSED: ['DISPUTE_ANALYST', 'OPS_SUPERVISOR'],
  FRAUD_HANDOFF: ['BRANCH_STAFF', 'DISPUTE_ANALYST', 'OPS_SUPERVISOR'],
};

export function canTransitionState(
  role: Role,
  toState: DisputeState
): { allowed: boolean; error?: string } {
  const allowedRoles = TRANSITION_ROLE_MATRIX[toState] ?? [];
  if (!allowedRoles.includes(role)) {
    return {
      allowed: false,
      error: `Role ${role} is not authorized to transition disputes to ${toState}.`,
    };
  }
  return { allowed: true };
}

export function requiresMakerCheckerForState(toState: DisputeState): boolean {
  return (
    toState === 'READY_TO_FILE' ||
    toState === 'QUEUED_FOR_DAILY_BATCH' ||
    toState === 'FILED_WITH_NETWORK' ||
    toState === 'CUSTOMER_LETTER_SENT'
  );
}
