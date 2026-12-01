import { describe, it, expect } from 'vitest';
import { disputeService } from './disputeService';
import { useAppStore } from '../state/useAppStore';
import type { Dispute } from '../domain/types';

const BASE_DISPUTE: Dispute = {
  id: 'dsp_mc_1',
  caseRef: 'RW-2026-0777',
  customerId: 'cust_1',
  customerName: 'Aarav Mehta',
  transactionId: 'tx_1',
  tokenisedCard: 'tok_4821_1',
  maskedPan: '•••• 4821',
  network: 'VISA',
  amountInr: 12000,
  transactionDate: '2026-11-20T10:00:00Z',
  raisedAt: '2026-11-21T10:00:00Z',
  reportedWithin3WorkingDays: true,
  merchantId: 'm_1',
  merchantName: 'Lakeside Grocers',
  rawDescriptor: 'LKSIDE GRCR BLR',
  merchantCity: 'Bengaluru',
  merchantCategory: 'Groceries',
  authMethod: '3DS',
  category: 'GOODS_NOT_RECEIVED',
  reasonCode: '13.1',
  reasonCodeDescription: 'Merchandise / Services Not Received',
  state: 'CATEGORISED',
  cardInPossession: 'YES',
  contactedMerchant: true,
  unrecognisedReason: 'Order never delivered',
  provisionalCredit: { status: 'NONE', amountInr: 0 },
  evidence: [],
  requiredEvidence: ['RECEIPT', 'DELIVERY_PROOF'],
  humanTouches: 1,
  agentTouches: 0,
  missedDeadline: false,
  writeOffExposureInr: 12000,
  rbiCompensationFlag: false,
  deadlineAlerts: [],
  notes: [],
  timeline: [],
  intakeChannel: 'CONTACT_CENTRE',
  preparedByUserId: 'usr_sup_1',
};

describe('disputeService Maker-Checker Enforcement', () => {
  it('rejects self-approval when preparedByUserId equals actorId', async () => {
    await expect(
      disputeService.applyProvisionalCreditDecision({
        dispute: BASE_DISPUTE,
        actorId: 'usr_sup_1',
        actorName: 'Vikram Rao',
        actorRole: 'OPS_GOVERNANCE_APPROVER',
        requiresSupervisor: true,
        nowIso: '2026-11-25T10:00:00Z',
      })
    ).rejects.toThrow(/Maker-checker violation/i);
  });

  it('enforces role authorization and maker-checker on filing transitions', async () => {
    await expect(
      disputeService.transition({
        dispute: BASE_DISPUTE,
        toState: 'FILED_WITH_NETWORK',
        actorId: 'usr_exec_1',
        actorName: 'Ananya Verma',
        actorRole: 'PLATFORM_OWNER',
        reason: 'Unauthorized role attempt',
        nowIso: '2026-11-25T10:00:00Z',
      })
    ).rejects.toThrow(/not authorized/i);

    await expect(
      disputeService.transition({
        dispute: {
          ...BASE_DISPUTE,
          state: 'EVIDENCE_GATHERING',
          evidence: [
            { id: 'e1', type: 'RECEIPT', name: 'r.pdf', uploadedAt: '2026-11-21T10:00:00Z', uploadedBy: 'x', previewText: 'ok', verified: true },
            { id: 'e2', type: 'DELIVERY_PROOF', name: 'd.pdf', uploadedAt: '2026-11-21T10:00:00Z', uploadedBy: 'x', previewText: 'ok', verified: true },
          ],
        },
        toState: 'READY_TO_FILE',
        actorId: 'usr_sup_1',
        actorName: 'Vikram Rao',
        actorRole: 'OPS_GOVERNANCE_APPROVER',
        reason: 'Self-filing attempt',
        nowIso: '2026-11-25T10:00:00Z',
      })
    ).rejects.toThrow(/Maker-checker violation/i);
  });

  it('tracks repeat customer contacts and appends timeline audit events', () => {
    const target = useAppStore.getState().disputes[0]!;
    const before = target.repeatContactCount ?? 0;
    useAppStore
      .getState()
      .logRepeatContact(target.id, 'PORTAL', 'Customer requested status update');
    const updated = useAppStore.getState().disputes.find((d) => d.id === target.id)!;
    expect(updated.repeatContactCount).toBe(before + 1);
    expect(updated.repeatContacts?.slice(-1)[0]?.channel).toBe('PORTAL');
    expect(updated.timeline.slice(-1)[0]?.reason).toContain('Repeat customer contact');
  });
});
