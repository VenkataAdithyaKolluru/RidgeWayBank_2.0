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
const IST_OFFSET_MS = 5.5 * MS_PER_HOUR;

export const INDIAN_BANK_HOLIDAYS_2026 = new Set<string>([
  '2026-01-26', // Republic Day
  '2026-03-25', // Holi
  '2026-04-03', // Good Friday
  '2026-05-01', // Maharashtra Day
  '2026-08-15', // Independence Day
  '2026-10-02', // Gandhi Jayanti
  '2026-11-08', // Diwali
  '2026-12-25', // Christmas
]);

function formatIstDateKey(ms: number): string {
  const ist = new Date(ms + IST_OFFSET_MS);
  const yyyy = ist.getUTCFullYear();
  const mm = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(ist.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function isBusinessDayIst(ms: number): boolean {
  const ist = new Date(ms + IST_OFFSET_MS);
  const dow = ist.getUTCDay();
  if (dow === 0 || dow === 6) return false;
  return !INDIAN_BANK_HOLIDAYS_2026.has(formatIstDateKey(ms));
}

export function addBusinessDaysIso(startIso: string, businessDays: number): string {
  let cursorMs = new Date(startIso).getTime();
  let added = 0;
  while (added < businessDays) {
    cursorMs += MS_PER_DAY;
    if (isBusinessDayIst(cursorMs)) added += 1;
  }
  return new Date(cursorMs).toISOString();
}

export function countBusinessDaysBetween(startIso: string, endIso: string): number {
  const startMs = new Date(startIso).getTime();
  const endMs = new Date(endIso).getTime();
  if (endMs <= startMs) return 0;
  let cursor = startMs;
  let fullDays = 0;
  while (cursor + MS_PER_DAY <= endMs) {
    cursor += MS_PER_DAY;
    if (isBusinessDayIst(cursor)) fullDays += 1;
  }
  const remainderFraction = (endMs - cursor) / MS_PER_DAY;
  return fullDays + (isBusinessDayIst(endMs) ? remainderFraction : 0);
}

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
 * Computes the Effective Filing Cut-Off: network deadline date at 17:00 IST (+05:30),
 * rolling forward to the next Indian banking business day if it lands on a weekend/holiday.
 */
export function computeEffectiveCutoffIso(
  transactionDateIso: string,
  filingWindowDays: number
): { deadlineDate: string; cutoffIso: string } {
  const txDate = new Date(transactionDateIso);
  let deadlineMs = txDate.getTime() + filingWindowDays * MS_PER_DAY;
  while (!isBusinessDayIst(deadlineMs)) {
    deadlineMs += MS_PER_DAY;
  }
  const deadlineDate = formatIstDateKey(deadlineMs);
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

  // Clock 2: RBI Statutory Protection Clock (T+10 business days for shadow PC, T+90 calendar days for final resolution)
  const daysSinceRaised = Math.max(0, (nowMs - raisedMs) / MS_PER_DAY);
  const businessDaysSinceRaised = countBusinessDaysBetween(dispute.raisedAt, nowIso);

  const rbiProvisionalCreditDueIso = addBusinessDaysIso(dispute.raisedAt, 10);
  const pcDueMs = new Date(rbiProvisionalCreditDueIso).getTime();
  const rbiProvisionalCreditStopped =
    dispute.provisionalCredit.status !== 'NONE' ||
    PAST_PROVISIONAL_CREDIT_STATES.includes(dispute.state);
  const rbiProvisionalCreditHoursRemaining = (pcDueMs - nowMs) / MS_PER_HOUR;

  const rbiProvisionalCreditWatchlist =
    !rbiProvisionalCreditStopped && businessDaysSinceRaised >= 8;
  const rbiProvisionalCreditBreached =
    !rbiProvisionalCreditStopped && businessDaysSinceRaised > 10;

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
