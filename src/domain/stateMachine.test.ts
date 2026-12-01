import { describe, it, expect } from 'vitest';
import { transitionDispute, isEvidenceComplete } from './stateMachine';
import type { Dispute } from './types';

function makeDispute(overrides: Partial<Dispute> = {}): Dispute {
  return {
    id: 'dsp_1',
    caseRef: 'RW-2026-0001',
    customerId: 'cust_1',
    customerName: 'Aarav Mehta',
    transactionId: 'tx_1',
    tokenisedCard: 'tok_4821_abc',
    maskedPan: '•••• 4821',
    network: 'VISA',
    amountInr: 4200,
    transactionDate: '2026-11-01T10:00:00Z',
    raisedAt: '2026-11-02T10:00:00Z',
    reportedWithin3WorkingDays: true,
    merchantId: 'm_1',
    merchantName: 'Lakeside Grocers',
    rawDescriptor: 'LKSIDE GRCR BLR',
    merchantCity: 'Bengaluru',
    merchantCategory: 'Groceries',
    authMethod: 'CHIP_AND_PIN',
    category: 'UNRECOGNISED',
    reasonCode: '10.4',
    reasonCodeDescription: 'Other Fraud - Card-Absent Environment',
    state: 'RAISED',
    cardInPossession: 'YES',
    contactedMerchant: false,
    unrecognisedReason: 'Did not visit store',
    provisionalCredit: { status: 'NONE', amountInr: 0 },
    evidence: [],
    requiredEvidence: ['RECEIPT', 'STATEMENT'],
    humanTouches: 0,
    agentTouches: 0,
    missedDeadline: false,
    writeOffExposureInr: 4200,
    rbiCompensationFlag: false,
    deadlineAlerts: [],
    notes: [],
    timeline: [],
    intakeChannel: 'CUSTOMER_APP',
    ...overrides,
  };
}

describe('Dispute State Machine', () => {
  it('allows provisional credit decision before evidence is complete', () => {
    let d = makeDispute({ state: 'CATEGORISED', evidence: [] });
    expect(isEvidenceComplete(d)).toBe(false);

    d = transitionDispute({
      dispute: d,
      toState: 'PROVISIONAL_CREDIT_DECISION',
      actorId: 'usr_analyst',
      actorName: 'Priya Nair',
      actorRole: 'DISPUTE_OPERATOR',
      reason: 'Moving to PC decision prior to evidence gathering',
      timestamp: '2026-11-03T10:00:00Z',
    });
    expect(d.state).toBe('PROVISIONAL_CREDIT_DECISION');

    d = transitionDispute({
      dispute: d,
      toState: 'EVIDENCE_GATHERING',
      actorId: 'usr_analyst',
      actorName: 'Priya Nair',
      actorRole: 'DISPUTE_OPERATOR',
      reason: 'PC applied; gathering evidence',
      timestamp: '2026-11-03T10:05:00Z',
    });
    expect(d.state).toBe('EVIDENCE_GATHERING');
  });

  it('blocks READY_TO_FILE when mandatory evidence is missing', () => {
    const d = makeDispute({
      state: 'EVIDENCE_GATHERING',
      requiredEvidence: ['RECEIPT', 'STATEMENT'],
      evidence: [
        {
          id: 'ev_1',
          type: 'RECEIPT',
          name: 'receipt.pdf',
          uploadedAt: '2026-11-03T10:00:00Z',
          uploadedBy: 'cust_1',
          previewText: 'Receipt',
          verified: true,
        },
      ],
    });

    expect(() =>
      transitionDispute({
        dispute: d,
        toState: 'READY_TO_FILE',
        actorId: 'usr_analyst',
        actorName: 'Priya Nair',
        actorRole: 'DISPUTE_OPERATOR',
        reason: 'Attempt ready to file',
        timestamp: '2026-11-03T11:00:00Z',
      })
    ).toThrow(/missing mandatory evidence/i);
  });

  it('reverses provisional credit and records metadata when resolving as RESOLVED_DEBITED', () => {
    const d = makeDispute({
      state: 'REPRESENTMENT',
      provisionalCredit: {
        status: 'APPLIED',
        amountInr: 4200,
        appliedAt: '2026-11-03T10:00:00Z',
        approvedByUserId: 'usr_analyst',
      },
    });

    const resolved = transitionDispute({
      dispute: d,
      toState: 'RESOLVED_DEBITED',
      actorId: 'usr_sup',
      actorName: 'Vikram Rao',
      actorRole: 'OPS_GOVERNANCE_APPROVER',
      reason: 'Merchant representment upheld with valid 3DS proof',
      timestamp: '2026-11-20T12:00:00Z',
    });

    expect(resolved.state).toBe('RESOLVED_DEBITED');
    expect(resolved.provisionalCredit.status).toBe('REVERSED');
    expect(resolved.provisionalCredit.reversedAt).toBe('2026-11-20T12:00:00Z');
    const lastEvt = resolved.timeline[resolved.timeline.length - 1];
    expect(lastEvt?.metadata?.provisionalCreditReversedInr).toBe(4200);
  });

  it('rejects illegal transitions', () => {
    const d = makeDispute({ state: 'RAISED' });
    expect(() =>
      transitionDispute({
        dispute: d,
        toState: 'FILED_WITH_NETWORK',
        actorId: 'usr_analyst',
        actorName: 'Priya Nair',
        actorRole: 'DISPUTE_OPERATOR',
        reason: 'Skip states',
        timestamp: '2026-11-03T10:00:00Z',
      })
    ).toThrow(/Invalid state transition/);
  });
});
