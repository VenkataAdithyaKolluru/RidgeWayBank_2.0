import { describe, it, expect } from 'vitest';
import {
  evaluateIndependentDataset,
  evaluatePhase2CriticRouting,
  isAutoBatchEligibleReasonCode,
  scoreBacktest,
  suggestReasonCodeForDispute,
} from './reasonCodes';
import type { HistoricalBacktestCase, NetworkRule } from './types';

const RULES: NetworkRule[] = [
  {
    id: 'r1',
    network: 'VISA',
    reasonCode: '10.4',
    category: 'FRAUD_UNAUTHORISED',
    description: 'Other Fraud - Card-Absent Environment',
    filingWindowDays: 120,
    requiredEvidence: ['STATEMENT', 'CARD_BLOCK_CONFIRMATION'],
    representmentWindowDays: 30,
  },
  {
    id: 'r2',
    network: 'VISA',
    reasonCode: '13.1',
    category: 'GOODS_NOT_RECEIVED',
    description: 'Merchandise/Services Not Received',
    filingWindowDays: 120,
    requiredEvidence: ['RECEIPT', 'EMAIL_THREAD'],
    representmentWindowDays: 30,
  },
];

describe('Reason-Code Scoring & Backtest', () => {
  it('suggests matching reason code and computes backtest lift', () => {
    const suggestion = suggestReasonCodeForDispute(
      {
        network: 'VISA',
        category: 'GOODS_NOT_RECEIVED',
        cardInPossession: 'YES',
        authMethod: '3DS',
        amountInr: 6500,
      },
      RULES
    );
    expect(suggestion.reasonCode).toBe('13.1');

    const cases: HistoricalBacktestCase[] = [
      {
        id: 'c1',
        caseRef: 'HIST-01',
        network: 'VISA',
        category: 'GOODS_NOT_RECEIVED',
        amountInr: 8000,
        merchantCategory: 'Electronics',
        cardInPossession: 'YES',
        authMethod: '3DS',
        humanChosenReasonCode: '10.4',
        agentSuggestedReasonCode: '13.1',
        correctReasonCode: '13.1',
        actualRepresentmentOutcome: 'LOST',
        lossReason: 'Wrong reason code (filed fraud instead of goods not received)',
      },
      {
        id: 'c2',
        caseRef: 'HIST-02',
        network: 'VISA',
        category: 'FRAUD_UNAUTHORISED',
        amountInr: 4000,
        merchantCategory: 'Travel',
        cardInPossession: 'NO',
        authMethod: 'CHIP_AND_PIN',
        humanChosenReasonCode: '10.4',
        agentSuggestedReasonCode: '10.4',
        correctReasonCode: '10.4',
        actualRepresentmentOutcome: 'WON',
      },
    ];

    const scorecard = scoreBacktest(cases, RULES);
    expect(scorecard.humanWins).toBe(1);
    expect(scorecard.agentWins).toBe(2);
    expect(scorecard.lossesPreventedCount).toBe(1);
    expect(scorecard.totalValueSavedInr).toBe(8000);
  });

  it('evaluates independent dataset with accuracy, precision, recall, and failure examples', () => {
    const evalRes = evaluateIndependentDataset(RULES);
    expect(evalRes.totalCases).toBe(24);
    expect(evalRes.incorrectCount).toBeGreaterThan(0);
    expect(evalRes.failureExamples.length).toBe(evalRes.incorrectCount);
    expect(evalRes.accuracyPct).toBeGreaterThan(0);
    expect(evalRes.macroPrecisionPct).toBeGreaterThan(0);
    expect(evalRes.macroRecallPct).toBeGreaterThan(0);
  });

  it('auto-routes >90% low-risk reason codes to Daily Batch Exporter and holds Fraud/Unrecognised for approval', () => {
    expect(isAutoBatchEligibleReasonCode('12.6')).toBe(true);
    expect(isAutoBatchEligibleReasonCode('13.1')).toBe(true);
    expect(isAutoBatchEligibleReasonCode('RP-303')).toBe(true);
    expect(isAutoBatchEligibleReasonCode('10.4')).toBe(false);
    expect(isAutoBatchEligibleReasonCode('4863')).toBe(false);

    const autoBatch = evaluatePhase2CriticRouting({
      allScoresAbove90: true,
      amountInr: 12000,
      reasonCode: '12.6',
    });
    expect(autoBatch.decision).toBe('AUTO_BATCH');

    const gatedFraud = evaluatePhase2CriticRouting({
      allScoresAbove90: true,
      amountInr: 12000,
      reasonCode: '10.4',
    });
    expect(gatedFraud.decision).toBe('APPROVAL_REQUIRED_REASON_CODE');

    const lowConf = evaluatePhase2CriticRouting({
      allScoresAbove90: false,
      amountInr: 12000,
      reasonCode: '12.6',
    });
    expect(lowConf.decision).toBe('REVIEW_LOW_CONFIDENCE');

    const highValue = evaluatePhase2CriticRouting({
      allScoresAbove90: true,
      amountInr: 45000,
      reasonCode: '12.6',
    });
    expect(highValue.decision).toBe('APPROVAL_REQUIRED_HIGH_VALUE');
  });
});
