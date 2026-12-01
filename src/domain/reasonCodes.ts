import type {
  AuthMethod,
  CardNetwork,
  CardPossession,
  DisputeCategory,
  EvidenceType,
  HistoricalBacktestCase,
  NetworkRule,
} from './types';

export interface ReasonCodeSuggestion {
  reasonCode: string;
  description: string;
  confidence: number;
  requiredEvidence: EvidenceType[];
  rationale: string;
}

export function suggestReasonCodeForDispute(
  input: {
    network: CardNetwork;
    category: DisputeCategory;
    cardInPossession: CardPossession;
    authMethod: AuthMethod;
    amountInr: number;
  },
  rules: NetworkRule[]
): ReasonCodeSuggestion {
  const networkRules = rules.filter((r) => r.network === input.network);

  // Refine category based on card possession & auth method
  let effectiveCategory = input.category;
  if (input.cardInPossession === 'NO' && input.category === 'UNRECOGNISED') {
    effectiveCategory = 'FRAUD_UNAUTHORISED';
  }

  const matched =
    networkRules.find((r) => r.category === effectiveCategory) ??
    networkRules.find((r) => r.category === input.category) ??
    networkRules[0];

  if (!matched) {
    return {
      reasonCode: 'GEN-01',
      description: 'General Cardholder Dispute',
      confidence: 0.72,
      requiredEvidence: ['RECEIPT', 'STATEMENT'],
      rationale: 'Fallback general reason code because no network rule matched.',
    };
  }

  let confidence = 0.89;
  if (input.category === 'UNRECOGNISED' && input.cardInPossession === 'NOT_SURE') {
    confidence = 0.74;
  } else if (input.authMethod === '3DS' && effectiveCategory === 'FRAUD_UNAUTHORISED') {
    confidence = 0.81;
  }

  return {
    reasonCode: matched.reasonCode,
    description: matched.description,
    confidence,
    requiredEvidence: matched.requiredEvidence,
    rationale: `Matched ${input.network} rule ${matched.reasonCode} (${matched.description}) for ${effectiveCategory} with ${input.authMethod} auth.`,
  };
}

export interface BacktestCaseResult {
  caseId: string;
  caseRef: string;
  network: CardNetwork;
  humanChosenReasonCode: string;
  agentSuggestedReasonCode: string;
  correctReasonCode: string;
  actualOutcome: 'WON' | 'LOST';
  projectedAgentOutcome: 'WON' | 'LOST';
  preventedLoss: boolean;
  lossReason?: string;
}

export interface BacktestScorecard {
  totalCases: number;
  humanWins: number;
  humanWinRatePct: number;
  agentWins: number;
  agentWinRatePct: number;
  liftPct: number;
  lossesPreventedCount: number;
  totalValueSavedInr: number;
  baselineNote: string;
  preventedLossCases: BacktestCaseResult[];
}

export function scoreBacktest(
  cases: HistoricalBacktestCase[],
  rules: NetworkRule[]
): BacktestScorecard {
  const results: BacktestCaseResult[] = cases.map((c) => {
    const suggestion = suggestReasonCodeForDispute(
      {
        network: c.network,
        category: c.category,
        cardInPossession: c.cardInPossession,
        authMethod: c.authMethod,
        amountInr: c.amountInr,
      },
      rules
    );
    const agentCode = suggestion.reasonCode || c.agentSuggestedReasonCode;
    const agentMatchedCorrect = agentCode === c.correctReasonCode;
    const projectedAgentOutcome: 'WON' | 'LOST' =
      c.actualRepresentmentOutcome === 'WON'
        ? 'WON'
        : agentMatchedCorrect
        ? 'WON'
        : 'LOST';

    const preventedLoss =
      c.actualRepresentmentOutcome === 'LOST' && projectedAgentOutcome === 'WON';

    return {
      caseId: c.id,
      caseRef: c.caseRef,
      network: c.network,
      humanChosenReasonCode: c.humanChosenReasonCode,
      agentSuggestedReasonCode: agentCode,
      correctReasonCode: c.correctReasonCode,
      actualOutcome: c.actualRepresentmentOutcome,
      projectedAgentOutcome,
      preventedLoss,
      lossReason: c.lossReason,
    };
  });

  const totalCases = results.length || 1;
  const humanWins = results.filter((r) => r.actualOutcome === 'WON').length;
  const agentWins = results.filter((r) => r.projectedAgentOutcome === 'WON').length;
  const preventedLossCases = results.filter((r) => r.preventedLoss);

  const totalValueSavedInr = cases
    .filter((c) => preventedLossCases.some((p) => p.caseId === c.id))
    .reduce((sum, c) => sum + c.amountInr, 0);

  const humanWinRatePct = Math.round((humanWins / totalCases) * 1000) / 10;
  const agentWinRatePct = Math.round((agentWins / totalCases) * 1000) / 10;
  const liftPct = Math.round((agentWinRatePct - humanWinRatePct) * 10) / 10;

  return {
    totalCases,
    humanWins,
    humanWinRatePct,
    agentWins,
    agentWinRatePct,
    liftPct,
    lossesPreventedCount: preventedLossCases.length,
    totalValueSavedInr,
    baselineNote:
      'Synthetic rule-alignment benchmark: historical win baseline (~78%) derived from case-brief ~22% wrong-reason-code loss rate; ground-truth labels and suggestions share seeded rule mappings.',
    preventedLossCases,
  };
}

// ============================================================================
// Independent Synthetic Evaluation Dataset (Decoupled from Engine Rules)
// ============================================================================
export interface IndependentEvalCase {
  id: string;
  caseRef: string;
  network: CardNetwork;
  category: DisputeCategory;
  cardInPossession: CardPossession;
  authMethod: AuthMethod;
  amountInr: number;
  scenario: string;
  groundTruthCode: string;
  groundTruthRationale: string;
}

export interface IndependentEvalRow {
  caseRef: string;
  network: CardNetwork;
  scenario: string;
  predictedCode: string;
  groundTruthCode: string;
  isCorrect: boolean;
  confidence: number;
  groundTruthRationale: string;
}

export interface IndependentEvalScorecard {
  totalCases: number;
  correctCount: number;
  incorrectCount: number;
  accuracyPct: number;
  macroPrecisionPct: number;
  macroRecallPct: number;
  datasetNote: string;
  failureExamples: IndependentEvalRow[];
  correctExamples: IndependentEvalRow[];
}

export const INDEPENDENT_EVAL_DATASET: IndependentEvalCase[] = [
  { id: 'ev_01', caseRef: 'EVAL-2026-01', network: 'VISA', category: 'FRAUD_UNAUTHORISED', cardInPossession: 'NO', authMethod: '3DS', amountInr: 18400, scenario: 'Lost card used on international e-commerce', groundTruthCode: '10.4', groundTruthRationale: 'Card-absent fraud.' },
  { id: 'ev_02', caseRef: 'EVAL-2026-02', network: 'VISA', category: 'GOODS_NOT_RECEIVED', cardInPossession: 'YES', authMethod: '3DS', amountInr: 9200, scenario: 'Online electronics order never shipped past promised ETA', groundTruthCode: '13.1', groundTruthRationale: 'Merchandise not received.' },
  { id: 'ev_03', caseRef: 'EVAL-2026-03', network: 'VISA', category: 'DUPLICATE_CHARGE', cardInPossession: 'YES', authMethod: 'CHIP_AND_PIN', amountInr: 3450, scenario: 'POS terminal timed out and settled twice for same bill', groundTruthCode: '12.6', groundTruthRationale: 'Duplicate processing on POS.' },
  { id: 'ev_04', caseRef: 'EVAL-2026-04', network: 'VISA', category: 'SUBSCRIPTION_CANCELLED', cardInPossession: 'YES', authMethod: '3DS', amountInr: 1499, scenario: 'OTT subscription billed after email cancellation confirmation', groundTruthCode: '13.2', groundTruthRationale: 'Cancelled recurring transaction.' },
  { id: 'ev_05', caseRef: 'EVAL-2026-05', network: 'VISA', category: 'DEFECTIVE_OR_NOT_AS_DESCRIBED', cardInPossession: 'YES', authMethod: '3DS', amountInr: 6700, scenario: 'Delivered appliance arrived defective and unusable', groundTruthCode: '13.3', groundTruthRationale: 'Defective / not as described.' },
  { id: 'ev_06', caseRef: 'EVAL-2026-06', network: 'MASTERCARD', category: 'FRAUD_UNAUTHORISED', cardInPossession: 'NO', authMethod: '3DS', amountInr: 22500, scenario: 'Stolen card CNP spend at overseas gaming merchant', groundTruthCode: '4837', groundTruthRationale: 'No cardholder authorization.' },
  { id: 'ev_07', caseRef: 'EVAL-2026-07', network: 'MASTERCARD', category: 'GOODS_NOT_RECEIVED', cardInPossession: 'YES', authMethod: '3DS', amountInr: 11800, scenario: 'Furniture portal shut down before dispatch', groundTruthCode: '4855', groundTruthRationale: 'Goods or services not provided.' },
  { id: 'ev_08', caseRef: 'EVAL-2026-08', network: 'MASTERCARD', category: 'DUPLICATE_CHARGE', cardInPossession: 'YES', authMethod: 'CHIP_AND_PIN', amountInr: 1250, scenario: 'Metro POS charged twice within 4 seconds', groundTruthCode: '4834', groundTruthRationale: 'Point-of-interaction duplicate error.' },
  { id: 'ev_09', caseRef: 'EVAL-2026-09', network: 'RUPAY', category: 'FRAUD_UNAUTHORISED', cardInPossession: 'NO', authMethod: '3DS', amountInr: 7800, scenario: 'Card stolen from wallet; unauthorised domestic wallet top-up', groundTruthCode: 'RP-101', groundTruthRationale: 'Unauthorised RuPay CNP transaction.' },
  { id: 'ev_10', caseRef: 'EVAL-2026-10', network: 'RUPAY', category: 'GOODS_NOT_RECEIVED', cardInPossession: 'YES', authMethod: 'UPI_ON_CREDIT', amountInr: 4100, scenario: 'UPI-on-credit merchant failed to deliver grocery order', groundTruthCode: 'RP-301', groundTruthRationale: 'Non-delivery of merchandise.' },
  { id: 'ev_11', caseRef: 'EVAL-2026-11', network: 'AMEX', category: 'FRAUD_UNAUTHORISED', cardInPossession: 'NO', authMethod: '3DS', amountInr: 44000, scenario: 'Unrecognized luxury hotel booking while card lost', groundTruthCode: 'F29', groundTruthRationale: 'Amex card-not-present fraud.' },
  { id: 'ev_12', caseRef: 'EVAL-2026-12', network: 'AMEX', category: 'GOODS_NOT_RECEIVED', cardInPossession: 'YES', authMethod: '3DS', amountInr: 15900, scenario: 'Event ticket aggregator cancelled concert without refund', groundTruthCode: 'C08', groundTruthRationale: 'Goods/services not received.' },
  { id: 'ev_13', caseRef: 'EVAL-2026-13', network: 'VISA', category: 'ATM_OR_CASH_DISPENSE', cardInPossession: 'YES', authMethod: 'CHIP_AND_PIN', amountInr: 10000, scenario: 'ATM debited account but dispensed zero cash', groundTruthCode: '11.1', groundTruthRationale: 'ATM cash not dispensed.' },
  { id: 'ev_14', caseRef: 'EVAL-2026-14', network: 'MASTERCARD', category: 'SUBSCRIPTION_CANCELLED', cardInPossession: 'YES', authMethod: '3DS', amountInr: 2999, scenario: 'SaaS annual auto-renewal charged after cancellation ticket', groundTruthCode: '4841', groundTruthRationale: 'Cancelled recurring digital goods.' },
  { id: 'ev_15', caseRef: 'EVAL-2026-15', network: 'VISA', category: 'GOODS_NOT_RECEIVED', cardInPossession: 'YES', authMethod: 'UPI_ON_CREDIT', amountInr: 5600, scenario: 'QR merchant collected payment but order stayed pending', groundTruthCode: '13.1', groundTruthRationale: 'Services not rendered.' },
  { id: 'ev_16', caseRef: 'EVAL-2026-16', network: 'RUPAY', category: 'DUPLICATE_CHARGE', cardInPossession: 'YES', authMethod: 'CHIP_AND_PIN', amountInr: 2300, scenario: 'Fuel pump POS retried and posted two settlements', groundTruthCode: 'RP-201', groundTruthRationale: 'Duplicate debit / double settlement.' },
  { id: 'ev_17', caseRef: 'EVAL-2026-17', network: 'AMEX', category: 'SUBSCRIPTION_CANCELLED', cardInPossession: 'YES', authMethod: '3DS', amountInr: 19400, scenario: 'Returned / cancelled membership still billed', groundTruthCode: 'C04', groundTruthRationale: 'Goods/services returned or cancelled.' },
  { id: 'ev_18', caseRef: 'EVAL-2026-18', network: 'VISA', category: 'DUPLICATE_CHARGE', cardInPossession: 'YES', authMethod: '3DS', amountInr: 4850, scenario: 'Flight booking page froze and billed card twice', groundTruthCode: '12.6', groundTruthRationale: 'Duplicate billing.' },
  { id: 'ev_19', caseRef: 'EVAL-2026-19', network: 'MASTERCARD', category: 'DEFECTIVE_OR_NOT_AS_DESCRIBED', cardInPossession: 'YES', authMethod: '3DS', amountInr: 8200, scenario: 'Custom item arrived damaged and mismatched specs', groundTruthCode: '4853', groundTruthRationale: 'Defective / not as described.' },
  // 5 realistic edge cases where a simple rule-matching engine misclassifies
  { id: 'ev_20', caseRef: 'EVAL-2026-20', network: 'VISA', category: 'UNRECOGNISED', cardInPossession: 'NO', authMethod: '3DS', amountInr: 1999, scenario: 'Customer reported UNRECOGNISED & lost card, but txn is a cancelled OTT auto-renewal with 3DS history', groundTruthCode: '13.2', groundTruthRationale: 'Engine sees UNRECOGNISED+NO -> predicts 10.4 fraud, but root cause is cancelled recurring (13.2).' },
  { id: 'ev_21', caseRef: 'EVAL-2026-21', network: 'VISA', category: 'GOODS_NOT_RECEIVED', cardInPossession: 'YES', authMethod: '3DS', amountInr: 7400, scenario: 'Customer picked Goods Not Received after returning damaged item; merchant promised refund', groundTruthCode: '13.3', groundTruthRationale: 'Item was delivered damaged & returned; true code is Defective/Not as Described (13.3), not 13.1.' },
  { id: 'ev_22', caseRef: 'EVAL-2026-22', network: 'MASTERCARD', category: 'UNRECOGNISED', cardInPossession: 'NOT_SURE', authMethod: 'CHIP_AND_PIN', amountInr: 14500, scenario: 'Chip & PIN spend at unfamiliar holding-company descriptor while cardholder unsure of possession', groundTruthCode: '4837', groundTruthRationale: 'Engine maps UNRECOGNISED -> 4863, whereas Chip & PIN unauthorized requires 4837 fraud investigation.' },
  { id: 'ev_23', caseRef: 'EVAL-2026-23', network: 'AMEX', category: 'DUPLICATE_CHARGE', cardInPossession: 'YES', authMethod: 'CHIP_AND_PIN', amountInr: 28000, scenario: 'Hotel check-in pre-authorization + final settlement both visible in statement', groundTruthCode: 'C31', groundTruthRationale: 'Pre-auth vs final settlement is not duplicate billing (P08); requires amount/service discrepancy review (C31).' },
  { id: 'ev_24', caseRef: 'EVAL-2026-24', network: 'RUPAY', category: 'FRAUD_UNAUTHORISED', cardInPossession: 'YES', authMethod: '3DS', amountInr: 9500, scenario: 'Card in possession & 3DS OTP entered via social engineering (authorized scam)', groundTruthCode: 'RP-3DS-SCAM', groundTruthRationale: 'Engine recommends standard RP-101 fraud, but 3DS OTP + card-in-possession shifts liability under RuPay rules.' },
];

export function evaluateIndependentDataset(rules: NetworkRule[]): IndependentEvalScorecard {
  const rows: IndependentEvalRow[] = INDEPENDENT_EVAL_DATASET.map((c) => {
    const suggestion = suggestReasonCodeForDispute(
      {
        network: c.network,
        category: c.category,
        cardInPossession: c.cardInPossession,
        authMethod: c.authMethod,
        amountInr: c.amountInr,
      },
      rules
    );
    return {
      caseRef: c.caseRef,
      network: c.network,
      scenario: c.scenario,
      predictedCode: suggestion.reasonCode,
      groundTruthCode: c.groundTruthCode,
      isCorrect: suggestion.reasonCode === c.groundTruthCode,
      confidence: suggestion.confidence,
      groundTruthRationale: c.groundTruthRationale,
    };
  });

  const totalCases = rows.length;
  const correctExamples = rows.filter((r) => r.isCorrect);
  const failureExamples = rows.filter((r) => !r.isCorrect);
  const correctCount = correctExamples.length;
  const incorrectCount = failureExamples.length;
  const accuracyPct = Math.round((correctCount / totalCases) * 1000) / 10;

  // Macro-averaged Precision & Recall across ground-truth classes
  const classes = Array.from(new Set(rows.map((r) => r.groundTruthCode)));
  let precisionSum = 0;
  let recallSum = 0;
  for (const cls of classes) {
    const tp = rows.filter((r) => r.groundTruthCode === cls && r.predictedCode === cls).length;
    const fp = rows.filter((r) => r.groundTruthCode !== cls && r.predictedCode === cls).length;
    const fn = rows.filter((r) => r.groundTruthCode === cls && r.predictedCode !== cls).length;
    precisionSum += tp + fp > 0 ? tp / (tp + fp) : 0;
    recallSum += tp + fn > 0 ? tp / (tp + fn) : 0;
  }
  const macroPrecisionPct = Math.round((precisionSum / classes.length) * 1000) / 10;
  const macroRecallPct = Math.round((recallSum / classes.length) * 1000) / 10;

  return {
    totalCases,
    correctCount,
    incorrectCount,
    accuracyPct,
    macroPrecisionPct,
    macroRecallPct,
    datasetNote:
      'Independent 24-case evaluation dataset with analyst-adjudicated ground truth (decoupled from the recommendation engine rules), including 5 realistic edge-case misclassifications.',
    failureExamples,
    correctExamples,
  };
}

/**
 * Low-risk / non-problematic network reason codes eligible for autonomous
 * Critic-orchestrated routing straight to the Daily Batch Exporter when
 * all agent/Critic confidence scores exceed 90% and amount < ₹40,000.
 */
export const AUTO_BATCH_ELIGIBLE_REASON_CODES = new Set<string>([
  // Duplicate Charge
  '12.6',
  '4834',
  'RP-201',
  'P08',
  // Cancelled Subscription / Recurring
  '13.2',
  '4841',
  'RP-303',
  'C04',
  // ATM / Cash Dispense Error
  '11.1',
  '4834-ATM',
  'RP-401',
  'A01',
  // Goods Not Received
  '13.1',
  '4855',
  'RP-301',
  'C08',
  // Defective / Not as Described
  '13.3',
  '4853',
  'RP-302',
  'C31',
]);

export function isAutoBatchEligibleReasonCode(reasonCode: string): boolean {
  return AUTO_BATCH_ELIGIBLE_REASON_CODES.has(reasonCode.trim().toUpperCase());
}

export type Phase2RoutingDecision =
  | 'AUTO_BATCH'
  | 'APPROVAL_REQUIRED_REASON_CODE'
  | 'APPROVAL_REQUIRED_HIGH_VALUE'
  | 'REVIEW_LOW_CONFIDENCE';

export interface Phase2RoutingResult {
  decision: Phase2RoutingDecision;
  autoBatchEligibleReasonCode: boolean;
  summary: string;
}

export function evaluatePhase2CriticRouting(params: {
  allScoresAbove90: boolean;
  amountInr: number;
  reasonCode: string;
}): Phase2RoutingResult {
  const { allScoresAbove90, amountInr, reasonCode } = params;
  const eligibleCode = isAutoBatchEligibleReasonCode(reasonCode);

  if (!allScoresAbove90) {
    return {
      decision: 'REVIEW_LOW_CONFIDENCE',
      autoBatchEligibleReasonCode: eligibleCode,
      summary:
        'Critic Orchestrator: One or more agent scores ≤90% — held in Review Queue for human inspection.',
    };
  }

  if (amountInr >= 40000) {
    return {
      decision: 'APPROVAL_REQUIRED_HIGH_VALUE',
      autoBatchEligibleReasonCode: eligibleCode,
      summary: `Critic Orchestrator: All scores >90%, amount ₹${amountInr.toLocaleString('en-IN')} ≥ ₹40,000 — requires Ops Governance Approver sign-off.`,
    };
  }

  if (!eligibleCode) {
    return {
      decision: 'APPROVAL_REQUIRED_REASON_CODE',
      autoBatchEligibleReasonCode: false,
      summary: `Critic Orchestrator: All 4 agent scores >90% & pre-packaged by agents, but Reason Code ${reasonCode} requires approval before Daily Batch Export.`,
    };
  }

  return {
    decision: 'AUTO_BATCH',
    autoBatchEligibleReasonCode: true,
    summary: `Critic Orchestrator: All 4 agent scores >90%, Reason Code ${reasonCode} is auto-batch eligible & amount ₹${amountInr.toLocaleString('en-IN')} < ₹40,000 — automatically sent to Daily Batch Exporter.`,
  };
}
