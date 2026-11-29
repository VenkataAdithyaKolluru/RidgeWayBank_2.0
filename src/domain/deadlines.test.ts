import { describe, it, expect } from 'vitest';
import { evaluateDualClocks, isOnRbiBreachWatchlist } from './deadlines';
import { transitionDispute } from './stateMachine';
import type { Dispute, NetworkRule } from './types';

const RULES: NetworkRule[] = [
  {
    id: 'r1',
    network: 'VISA',
    reasonCode: '10.4',
    category: 'FRAUD_UNAUTHORISED',
    description: 'Card-Absent Fraud',
    filingWindowDays: 60,
    requiredEvidence: ['STATEMENT'],
    representmentWindowDays: 30,
  },
];

describe('Dual-Clock SLA & Deadline Rules', () => {
  it('computes 17:00 IST cut-off and triggers Amber at 72h and Red at 24h', () => {
    const baseDispute = {
      transactionDate: '2026-09-01T10:00:00+05:30',
      raisedAt: '2026-09-02T10:00:00+05:30',
      state: 'EVIDENCE_GATHERING' as const,
      network: 'VISA' as const,
      reasonCode: '10.4',
      provisionalCredit: { status: 'APPLIED' as const, amountInr: 1000 },
      reportedWithin3WorkingDays: true,
    };

    // Deadline is 2026-10-31T17:00:00+05:30 (60 days after Sep 1)
    // 48h before cut-off -> AMBER
    const amber = evaluateDualClocks(baseDispute, '2026-10-29T17:00:00+05:30', RULES);
    expect(amber.networkAlert).toBe('AMBER');
    expect(amber.hoursToCutoff).toBe(48);

    // 12h before cut-off -> RED
    const red = evaluateDualClocks(baseDispute, '2026-10-31T05:00:00+05:30', RULES);
    expect(red.networkAlert).toBe('RED');
    expect(red.hoursToCutoff).toBe(12);

    // 1h after cut-off -> MISSED
    const missed = evaluateDualClocks(baseDispute, '2026-10-31T18:00:00+05:30', RULES);
    expect(missed.networkAlert).toBe('MISSED');
  });

  it('flags RBI T+8 watchlist, T+10 breach, T+75 watchlist, and T+90 compensation', () => {
    const d = {
      transactionDate: '2026-09-01T10:00:00Z',
      raisedAt: '2026-09-02T10:00:00Z',
      state: 'CATEGORISED' as const,
      network: 'VISA' as const,
      reasonCode: '10.4',
      provisionalCredit: { status: 'NONE' as const, amountInr: 0 },
      reportedWithin3WorkingDays: false,
    };

    // T+9 days -> watchlist true, breached false
    const t9 = evaluateDualClocks(d, '2026-09-11T10:00:00Z', RULES);
    expect(t9.rbiProvisionalCreditWatchlist).toBe(true);
    expect(t9.rbiProvisionalCreditBreached).toBe(false);
    expect(isOnRbiBreachWatchlist(t9)).toBe(true);

    // T+11 days -> breached true
    const t11 = evaluateDualClocks(d, '2026-09-13T10:00:00Z', RULES);
    expect(t11.rbiProvisionalCreditBreached).toBe(true);

    // T+92 days -> compensation flag true
    const t92 = evaluateDualClocks(d, '2026-12-03T10:00:00Z', RULES);
    expect(t92.rbiResolutionWatchlist).toBe(true);
    expect(t92.rbiCompensationFlag).toBe(true);
  });

  it('blocks filing after missed cut-off unless a missed-deadline event is recorded', () => {
    const overdue: Dispute = {
      id: 'dsp_late',
      caseRef: 'RW-2026-0999',
      customerId: 'cust_1',
      customerName: 'Aarav Mehta',
      transactionId: 'tx_1',
      tokenisedCard: 'tok_4821_1',
      maskedPan: '•••• 4821',
      network: 'VISA',
      amountInr: 5500,
      transactionDate: '2026-09-01T10:00:00+05:30',
      raisedAt: '2026-09-02T10:00:00+05:30',
      reportedWithin3WorkingDays: true,
      merchantId: 'm_1',
      merchantName: 'Lakeside Grocers',
      rawDescriptor: 'LKSIDE GRCR BLR',
      merchantCity: 'Bengaluru',
      merchantCategory: 'Groceries',
      authMethod: '3DS',
      category: 'UNRECOGNISED',
      reasonCode: '10.4',
      reasonCodeDescription: 'Card-Absent Fraud',
      state: 'READY_TO_FILE',
      cardInPossession: 'YES',
      contactedMerchant: false,
      unrecognisedReason: 'Unrecognised',
      provisionalCredit: { status: 'APPLIED', amountInr: 5500 },
      evidence: [],
      requiredEvidence: [],
      humanTouches: 1,
      agentTouches: 0,
      missedDeadline: true,
      writeOffExposureInr: 5500,
      rbiCompensationFlag: false,
      deadlineAlerts: [],
      notes: [],
      timeline: [],
      intakeChannel: 'CUSTOMER_APP',
    };

    expect(() =>
      transitionDispute({
        dispute: overdue,
        toState: 'QUEUED_FOR_DAILY_BATCH',
        actorId: 'usr_1',
        actorName: 'Priya Nair',
        actorRole: 'DISPUTE_ANALYST',
        reason: 'Attempt late queue',
        timestamp: '2026-11-01T10:00:00+05:30',
      })
    ).toThrow(/missed-deadline event/i);
  });
});
