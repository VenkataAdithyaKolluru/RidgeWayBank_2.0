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

  return {
    totalCases: results.length,
    humanWins,
    humanWinRatePct,
    agentWins,
    agentWinRatePct,
    liftPct: Math.round((agentWinRatePct - humanWinRatePct) * 10) / 10,
    lossesPreventedCount: preventedLossCases.length,
    totalValueSavedInr,
    baselineNote:
      'Synthetic baseline (~78% human win rate) derived from the case brief figure of ~22% representment losses from wrong reason codes.',
    preventedLossCases,
  };
}
