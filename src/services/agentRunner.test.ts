import { describe, it, expect } from 'vitest';
import { INITIAL_AGENTS } from '../agents/registry';
import { INITIAL_NETWORK_RULES } from '../data/seed';
import { agentRunner } from './agentRunner';
import { DEFAULT_SETTINGS } from './settings';
import type { Dispute } from '../domain/types';

const SAMPLE_DISPUTE: Dispute = {
  id: 'dsp_critic_1',
  caseRef: 'RW-2026-0888',
  customerId: 'cust_1',
  customerName: 'Aarav Mehta',
  transactionId: 'tx_1',
  tokenisedCard: 'tok_4821_1',
  maskedPan: '•••• 4821',
  network: 'VISA',
  amountInr: 24500,
  transactionDate: '2026-11-25T10:00:00Z',
  raisedAt: '2026-11-26T10:00:00Z',
  reportedWithin3WorkingDays: true,
  merchantId: 'm_1',
  merchantName: 'Indus Electronics Hub',
  rawDescriptor: 'INDUS ELEC DEL',
  merchantCity: 'New Delhi',
  merchantCategory: 'Electronics',
  authMethod: '3DS',
  category: 'FRAUD_UNAUTHORISED',
  reasonCode: 'PENDING',
  reasonCodeDescription: 'Awaiting analyst approval',
  state: 'CATEGORISED',
  cardInPossession: 'NO',
  contactedMerchant: false,
  unrecognisedReason: 'Wallet misplaced',
  provisionalCredit: { status: 'NONE', amountInr: 0 },
  evidence: [],
  requiredEvidence: ['STATEMENT', 'CARD_BLOCK_CONFIRMATION'],
  humanTouches: 1,
  agentTouches: 0,
  missedDeadline: false,
  writeOffExposureInr: 24500,
  rbiCompensationFlag: false,
  deadlineAlerts: [],
  notes: [],
  timeline: [],
  intakeChannel: 'EMAIL',
};

describe('Critic Agent Validation & Fallback', () => {
  it('runs Critic validation behind reason_code_agent and triggers fallback when simulated', async () => {
    const rcAgent = INITIAL_AGENTS.find((a) => a.id === 'reason_code_agent')!;
    const okRun = await agentRunner.runAgent({
      agent: rcAgent,
      dispute: SAMPLE_DISPUTE,
      rules: INITIAL_NETWORK_RULES,
      settings: DEFAULT_SETTINGS,
    });
    expect(okRun.status).toBe('WAITING_FOR_HUMAN');
    expect(okRun.criticReview?.passed).toBe(true);
    expect(okRun.outputs?.suggestedReasonCode).toBe('10.4');

    const fallbackRun = await agentRunner.runAgent({
      agent: rcAgent,
      dispute: SAMPLE_DISPUTE,
      rules: INITIAL_NETWORK_RULES,
      settings: { ...DEFAULT_SETTINGS, simulateCriticFallback: true },
    });
    expect(fallbackRun.criticReview?.passed).toBe(false);
    expect(fallbackRun.criticReview?.fallbackTriggered).toBe(true);
    expect(fallbackRun.usedFallback).toBe(true);
  });
});
