import type { Dispute, DisputeState, NetworkRule } from './types';
import { RESOLVED_OR_TERMINAL_STATES } from './stateMachine';

export interface DualClockStatus {
  // Clock 1: Network Filing Clock
  networkDeadlineDate: string; // YYYY-MM-DD
  effectiveCutoffIso: string; // YYYY-MM-DDT17:00:00+05:30
  hoursToCutoff: number;
  networkAlert: 'NONE' | 'AMBER' | 'RED' | 'MISSED';
  networkFilingStopped: boolean;

  // Clock 2: RBI Statutory Protection Clock
  daysSinceRaised: number;
  rbiProvisionalCreditDueIso: string; // T+10 days
  rbiProvisionalCreditStopped: boolean;
  rbiProvisionalCreditHoursRemaining: number;
  rbiProvisionalCreditWatchlist: boolean; // T+8 days with no provisional credit
  rbiProvisionalCreditBreached: boolean; // T+10 days with no provisional credit

  rbiResolutionDueIso: string; // T+90 days
  rbiResolutionDaysRemaining: number;
  rbiResolutionWatchlist: boolean; // T+75 days unresolved
  rbiCompensationFlag: boolean; // T+90 days breached unresolved
  reportedWithin3WorkingDays: boolean;
}

const MS_PER_HOUR = 3_600_000;
const MS_PER_DAY = 86_400_000;

const PAST_PROVISIONAL_CREDIT_STATES: DisputeState[] = [
  'EVIDENCE_GATHERING',
  'READY_TO_FILE',
  'QUEUED_FOR_DAILY_BATCH',
  'FILED_WITH_NETWORK',
  'REPRESENTMENT',
  'PRE_ARBITRATION',
  'RESOLVED_CREDITED',
  'RESOLVED_DEBITED',
  'CUSTOMER_LETTER_SENT',
  'CLOSED',
  'DEFLECTED_BY_MERCHANT_CLARITY',
  'FRAUD_HANDOFF',
];

const FILED_OR_LATER_STATES: DisputeState[] = [
  'QUEUED_FOR_DAILY_BATCH',
  'FILED_WITH_NETWORK',
  'REPRESENTMENT',
  'PRE_ARBITRATION',
  'RESOLVED_CREDITED',
  'RESOLVED_DEBITED',
  'CUSTOMER_LETTER_SENT',
  'CLOSED',
  'DEFLECTED_BY_MERCHANT_CLARITY',
  'FRAUD_HANDOFF',
];

/**
 * Computes the Effective Filing Cut-Off: network deadline date at 17:00 IST (+05:30).
 */
export function computeEffectiveCutoffIso(
  transactionDateIso: string,
  filingWindowDays: number
): { deadlineDate: string; cutoffIso: string } {
  const txDate = new Date(transactionDateIso);
  const deadlineMs = txDate.getTime() + filingWindowDays * MS_PER_DAY;
  // Format date in IST (+05:30)
  const istOffsetMs = 5.5 * MS_PER_HOUR;
  const istDate = new Date(deadlineMs + istOffsetMs);
  const yyyy = istDate.getUTCFullYear();
  const mm = String(istDate.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(istDate.getUTCDate()).padStart(2, '0');
  const deadlineDate = `${yyyy}-${mm}-${dd}`;
  return {
    deadlineDate,
    cutoffIso: `${deadlineDate}T17:00:00+05:30`,
  };
}

export function evaluateDualClocks(
  dispute: Pick<
    Dispute,
    | 'transactionDate'
    | 'raisedAt'
    | 'state'
    | 'network'
    | 'reasonCode'
    | 'provisionalCredit'
    | 'reportedWithin3WorkingDays'
  >,
  nowIso: string,
  rules: NetworkRule[]
): DualClockStatus {
  const nowMs = new Date(nowIso).getTime();
  const raisedMs = new Date(dispute.raisedAt).getTime();

  const matchingRule = rules.find(
    (r) => r.network === dispute.network && r.reasonCode === dispute.reasonCode
  );
  const filingWindowDays = matchingRule?.filingWindowDays ?? 60;

  const { deadlineDate, cutoffIso } = computeEffectiveCutoffIso(
    dispute.transactionDate,
    filingWindowDays
  );
  const cutoffMs = new Date(cutoffIso).getTime();
  const hoursToCutoff = (cutoffMs - nowMs) / MS_PER_HOUR;
  const networkFilingStopped = FILED_OR_LATER_STATES.includes(dispute.state);

  let networkAlert: 'NONE' | 'AMBER' | 'RED' | 'MISSED' = 'NONE';
  if (!networkFilingStopped) {
    if (hoursToCutoff <= 0) {
      networkAlert = 'MISSED';
    } else if (hoursToCutoff <= 24) {
      networkAlert = 'RED';
    } else if (hoursToCutoff <= 72) {
      networkAlert = 'AMBER';
    }
  }

  // Clock 2: RBI Statutory Protection Clock
  const daysSinceRaised = Math.max(0, (nowMs - raisedMs) / MS_PER_DAY);

  const pcDueMs = raisedMs + 10 * MS_PER_DAY;
  const rbiProvisionalCreditDueIso = new Date(pcDueMs).toISOString();
  const rbiProvisionalCreditStopped =
    dispute.provisionalCredit.status !== 'NONE' ||
    PAST_PROVISIONAL_CREDIT_STATES.includes(dispute.state);
  const rbiProvisionalCreditHoursRemaining = (pcDueMs - nowMs) / MS_PER_HOUR;

  const rbiProvisionalCreditWatchlist =
    !rbiProvisionalCreditStopped && daysSinceRaised >= 8;
  const rbiProvisionalCreditBreached =
    !rbiProvisionalCreditStopped && daysSinceRaised > 10;

  const resDueMs = raisedMs + 90 * MS_PER_DAY;
  const rbiResolutionDueIso = new Date(resDueMs).toISOString();
  const isResolved = RESOLVED_OR_TERMINAL_STATES.includes(dispute.state);
  const rbiResolutionDaysRemaining = (resDueMs - nowMs) / MS_PER_DAY;

  const rbiResolutionWatchlist = !isResolved && daysSinceRaised >= 75;
  const rbiCompensationFlag = !isResolved && daysSinceRaised > 90;

  return {
    networkDeadlineDate: deadlineDate,
    effectiveCutoffIso: cutoffIso,
    hoursToCutoff: Math.round(hoursToCutoff * 10) / 10,
    networkAlert,
    networkFilingStopped,
    daysSinceRaised: Math.round(daysSinceRaised * 10) / 10,
    rbiProvisionalCreditDueIso,
    rbiProvisionalCreditStopped,
    rbiProvisionalCreditHoursRemaining:
      Math.round(rbiProvisionalCreditHoursRemaining * 10) / 10,
    rbiProvisionalCreditWatchlist,
    rbiProvisionalCreditBreached,
    rbiResolutionDueIso,
    rbiResolutionDaysRemaining: Math.round(rbiResolutionDaysRemaining * 10) / 10,
    rbiResolutionWatchlist,
    rbiCompensationFlag,
    reportedWithin3WorkingDays: dispute.reportedWithin3WorkingDays,
  };
}

export function isOnRbiBreachWatchlist(status: DualClockStatus): boolean {
  return (
    status.rbiProvisionalCreditWatchlist ||
    status.rbiProvisionalCreditBreached ||
    status.rbiResolutionWatchlist ||
    status.rbiCompensationFlag
  );
}
