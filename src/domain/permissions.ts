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
  DISPUTE_OPERATOR: [
    'RAISE_DISPUTE',
    'VIEW_EMAIL_QUEUE',
    'VIEW_DISPUTE_QUEUE',
    'ACCEPT_AGENT_RECOMMENDATION',
    'OVERRIDE_REASON_CODE',
    'CONFIRM_LOW_VALUE_PC',
    'CONFIRM_READY_TO_FILE',
    'SEND_LOCKED_TEMPLATE',
  ],
  OPS_GOVERNANCE_APPROVER: [
    'VIEW_DISPUTE_QUEUE',
    'ACCEPT_AGENT_RECOMMENDATION',
    'OVERRIDE_REASON_CODE',
    'CONFIRM_LOW_VALUE_PC',
    'APPROVE_HIGH_VALUE_PC',
    'CONFIRM_READY_TO_FILE',
    'EXPORT_DAILY_BATCH',
    'SEND_LOCKED_TEMPLATE',
    'EDIT_LOCKED_TEMPLATE',
    'VIEW_GOVERNANCE_DASHBOARD',
    'VIEW_FRAUD_HANDOFF',
  ],
  PLATFORM_OWNER: [
    'VIEW_BUSINESS_DASHBOARD',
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
  RAISED: ['CUSTOMER', 'DISPUTE_OPERATOR', 'OPS_GOVERNANCE_APPROVER'],
  DEFLECTED_BY_MERCHANT_CLARITY: ['CUSTOMER', 'DISPUTE_OPERATOR', 'OPS_GOVERNANCE_APPROVER'],
  CATEGORISED: ['DISPUTE_OPERATOR', 'OPS_GOVERNANCE_APPROVER'],
  AWAITING_CUSTOMER_INFO: ['DISPUTE_OPERATOR', 'OPS_GOVERNANCE_APPROVER'],
  PROVISIONAL_CREDIT_DECISION: ['DISPUTE_OPERATOR', 'OPS_GOVERNANCE_APPROVER'],
  EVIDENCE_GATHERING: ['DISPUTE_OPERATOR', 'OPS_GOVERNANCE_APPROVER'],
  READY_TO_FILE: ['DISPUTE_OPERATOR', 'OPS_GOVERNANCE_APPROVER'],
  QUEUED_FOR_DAILY_BATCH: ['DISPUTE_OPERATOR', 'OPS_GOVERNANCE_APPROVER'],
  FILED_WITH_NETWORK: ['OPS_GOVERNANCE_APPROVER'],
  REPRESENTMENT: ['DISPUTE_OPERATOR', 'OPS_GOVERNANCE_APPROVER'],
  PRE_ARBITRATION: ['DISPUTE_OPERATOR', 'OPS_GOVERNANCE_APPROVER'],
  RESOLVED_CREDITED: ['DISPUTE_OPERATOR', 'OPS_GOVERNANCE_APPROVER'],
  RESOLVED_DEBITED: ['DISPUTE_OPERATOR', 'OPS_GOVERNANCE_APPROVER'],
  CUSTOMER_LETTER_SENT: ['DISPUTE_OPERATOR', 'OPS_GOVERNANCE_APPROVER'],
  CLOSED: ['DISPUTE_OPERATOR', 'OPS_GOVERNANCE_APPROVER'],
  FRAUD_HANDOFF: ['DISPUTE_OPERATOR', 'OPS_GOVERNANCE_APPROVER'],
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
