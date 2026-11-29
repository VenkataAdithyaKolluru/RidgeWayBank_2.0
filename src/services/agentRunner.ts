import type {
  AgentDefinition,
  AgentRun,
  AppSettings,
  CriticReview,
  Dispute,
  NetworkRule,
} from '../domain/types';
import { suggestReasonCodeForDispute } from '../domain/reasonCodes';
import { getMissingEvidence } from '../domain/stateMachine';
import { bankAIGateway } from './aiGateway';

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface AgentRunCallbacks {
  onUpdate: (run: AgentRun) => void;
}

function evaluateWithCritic(params: {
  agentId: string;
  output: Record<string, unknown>;
  dispute?: Dispute;
  rawText?: string;
  rules: NetworkRule[];
  settings: AppSettings;
}): CriticReview {
  const { agentId, output, dispute, rawText, rules, settings } = params;
  const issues: string[] = [];
  let score = 0.94;

  if (agentId === 'reason_code_agent' && dispute) {
    const code = String(output.suggestedReasonCode ?? '');
    const existsInRules = rules.some((r) => r.network === dispute.network && r.reasonCode === code);
    if (!existsInRules) {
      issues.push(`Reason code "${code}" not found in ${dispute.network} rule table.`);
      score -= 0.35;
    }
    if (!output.rationale) {
      issues.push('Missing grounded rationale citing transaction/network attributes.');
      score -= 0.15;
    }
  }

  if (agentId === 'evidence_agent' && dispute) {
    if (!Array.isArray(output.missingEvidence)) {
      issues.push('Missing evidence array not grounded against requiredEvidence.');
      score -= 0.25;
    }
  }

  if (agentId === 'representment_drafter' && dispute) {
    const draft = String(output.draftRebuttalText ?? '');
    if (!draft.includes(dispute.caseRef) || !draft.includes(dispute.merchantName)) {
      issues.push('Rebuttal draft omitted verified case reference or merchant name.');
      score -= 0.25;
    }
  }

  if (agentId === 'fraud_triage_router' && dispute) {
    const signals = (output.riskSignals as string[]) ?? [];
    if (signals.length === 0) {
      issues.push('Fraud triage returned zero grounded risk signals.');
      score -= 0.25;
    }
  }

  if (agentId === 'intake_agent' && rawText && !output.suggestedCategory) {
    issues.push('Intake extraction did not map to a valid dispute category.');
    score -= 0.25;
  }

  if (settings.simulateCriticFallback) {
    issues.push('Simulated Critic groundedness threshold miss — triggered Critic fallback.');
    score = Math.min(score, settings.criticMinGroundednessScore - 0.12);
  }

  const passed = score >= settings.criticMinGroundednessScore && issues.length === 0;
  const fallbackTriggered = !passed;
  const modelUsed = fallbackTriggered ? settings.criticFallbackModel : settings.criticModel;

  return {
    passed,
    groundednessScore: Math.max(0, Math.round(score * 100) / 100),
    issues,
    fallbackTriggered,
    modelUsed,
    summary: passed
      ? `Critic verified groundedness (${Math.round(score * 100)}%) and evidence references.`
      : `Critic flagged ${issues.length} issue(s) (${Math.round(score * 100)}% < ${Math.round(
          settings.criticMinGroundednessScore * 100
        )}%); fallback (${modelUsed}) applied.`,
  };
}

export const agentRunner = {
  async runAgent(params: {
    agent: AgentDefinition;
    dispute?: Dispute;
    rawText?: string;
    rules: NetworkRule[];
    settings: AppSettings;
    requestedTools?: string[];
    callbacks?: AgentRunCallbacks;
  }): Promise<AgentRun> {
    const { agent, dispute, rawText, rules, settings, callbacks } = params;
    const runId = `run_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const now = new Date().toISOString();

    const steps: AgentRun['steps'] = [
      { id: 's1', label: 'Guardrail & PCI Redaction', status: 'RUNNING', startedAt: now },
      { id: 's2', label: 'Tool Allowlist & Context Fetch', status: 'PENDING', startedAt: now },
      { id: 's3', label: 'Model Inference', status: 'PENDING', startedAt: now },
    ];
    if (settings.criticEnabled && agent.id !== 'critic_agent') {
      steps.push({
        id: 's4',
        label: 'Critic Agent: Groundedness & Quality Check',
        status: 'PENDING',
        startedAt: now,
      });
    }

    const run: AgentRun = {
      id: runId,
      agentId: agent.id,
      agentName: agent.name,
      disputeId: dispute?.id,
      status: 'RUNNING',
      startedAt: now,
      steps,
      reasoningSummary: 'Executing guardrail checks and preparing structured recommendation...',
      inputs: {
        disputeRef: dispute?.caseRef ?? 'N/A',
        channel: dispute?.intakeChannel ?? 'EMAIL',
      },
      modelUsed: settings.primaryModel,
      usedFallback: false,
      traceId: '',
    };

    callbacks?.onUpdate({ ...run });
    await delay(140);

    const inputString =
      rawText ??
      (dispute
        ? `Case ${dispute.caseRef}: ${dispute.network} ₹${dispute.amountInr} at ${dispute.merchantName} (${dispute.rawDescriptor}), category=${dispute.category}, cardInPossession=${dispute.cardInPossession}, auth=${dispute.authMethod}. Notes: ${dispute.unrecognisedReason}`
        : 'General agent invocation');

    const requestedTools = params.requestedTools ?? agent.toolAllowlist.slice(0, 2);

    const gwRes = await bankAIGateway.invoke({
      agent,
      disputeId: dispute?.id,
      runId,
      rawInput: inputString,
      requestedTools,
      settings,
      executeMock: () => {
        if (!dispute && agent.id === 'intake_agent') {
          const text = (rawText ?? '').toLowerCase();
          const amtMatch = (rawText ?? '').match(/(?:₹|rs\.?|inr)\s*([\d,]+)/i);
          const extractedAmountInr = amtMatch ? Number(amtMatch[1]!.replace(/,/g, '')) : 6400;
          const suggestedCategory = text.includes('fraud') || text.includes('unauthori')
            ? 'FRAUD_UNAUTHORISED'
            : text.includes('duplicate') || text.includes('twice')
            ? 'DUPLICATE_CHARGE'
            : text.includes('not received') || text.includes('never shipped') || text.includes('delivery')
            ? 'GOODS_NOT_RECEIVED'
            : text.includes('subscription') || text.includes('cancel')
            ? 'SUBSCRIPTION_CANCELLED'
            : text.includes('defect') || text.includes('damaged')
            ? 'DEFECTIVE_OR_NOT_AS_DESCRIBED'
            : 'UNRECOGNISED';
          return {
            suggestedCategory,
            extractedAmountInr,
            suggestedReason:
              (rawText ?? '').replace(/^Subject:\s*/i, '').split('\n')[0]?.slice(0, 140) ||
              'Email dispute intake',
            missingEvidence: ['RECEIPT', 'EMAIL_THREAD'],
            confidence: 0.89,
            rationale: `Extracted category=${suggestedCategory}, amount=₹${extractedAmountInr.toLocaleString('en-IN')} from email.`,
          };
        }
        if (dispute && (agent.id === 'reason_code_agent' || agent.id === 'intake_agent')) {
          const sug = suggestReasonCodeForDispute(
            {
              network: dispute.network,
              category: dispute.category,
              cardInPossession: dispute.cardInPossession,
              authMethod: dispute.authMethod,
              amountInr: dispute.amountInr,
            },
            rules
          );
          const missing = getMissingEvidence(dispute);
          return {
            suggestedCategory: dispute.category,
            suggestedReasonCode: sug.reasonCode,
            suggestedReasonDescription: sug.description,
            confidence: sug.confidence,
            missingEvidence: missing,
            rationale: sug.rationale,
          };
        }
        if (dispute && agent.id === 'evidence_agent') {
          const missing = getMissingEvidence(dispute);
          return {
            isComplete: missing.length === 0,
            missingEvidence: missing,
            summary:
              missing.length === 0
                ? 'All mandatory network evidence verified.'
                : `Missing ${missing.join(', ')} before READY_TO_FILE.`,
          };
        }
        if (dispute && agent.id === 'merchant_clarity_agent') {
          return {
            clarityExplanation: `"${dispute.rawDescriptor}" is the billing descriptor for ${dispute.merchantName} (${dispute.merchantCategory}) in ${dispute.merchantCity}, authenticated via ${dispute.authMethod}.`,
          };
        }
        if (dispute && agent.id === 'representment_drafter') {
          return {
            draftRebuttalText: `RIDGEWAY BANK REPRESENTMENT PACKAGE\nCase: ${dispute.caseRef} | Network: ${dispute.network} | Reason Code: ${dispute.reasonCode}\nAmount: ₹${dispute.amountInr}\n\nSummary: Cardholder (${dispute.customerName}) disputes charge at ${dispute.merchantName}. Verified evidence attached (${dispute.evidence.map((e) => e.name).join(', ') || 'Pending'}). Requesting chargeback uphold.`,
          };
        }
        if (dispute && agent.id === 'fraud_triage_router') {
          const riskSignals: string[] = [];
          if (dispute.cardInPossession === 'NO') {
            riskSignals.push('Card reported lost/stolen or not in possession');
          } else if (dispute.cardInPossession === 'NOT_SURE') {
            riskSignals.push('Card possession unconfirmed by cardholder');
          }
          if (dispute.category === 'FRAUD_UNAUTHORISED') {
            riskSignals.push('Dispute categorised as Fraud / Unauthorised');
          }
          if (dispute.amountInr >= 20000) {
            riskSignals.push(`High-value transaction (₹${dispute.amountInr.toLocaleString('en-IN')})`);
          }
          if (dispute.authMethod !== 'CHIP_AND_PIN') {
            riskSignals.push(`Card-not-present / ${dispute.authMethod} authentication`);
          }
          const recommendFraudHandoff =
            dispute.cardInPossession === 'NO' ||
            dispute.category === 'FRAUD_UNAUTHORISED' ||
            riskSignals.length >= 2;
          if (riskSignals.length === 0) {
            riskSignals.push('Card in possession with Chip & PIN; no acute fraud velocity signal');
          }
          return {
            recommendFraudHandoff,
            riskSignals,
            confidence: recommendFraudHandoff ? 0.89 : 0.84,
            summary: recommendFraudHandoff
              ? `Recommend FRAUD_HANDOFF (${riskSignals.length} risk signals).`
              : 'Low fraud escalation risk; keep in Dispute Ops queue.',
          };
        }
        return { status: 'OK', detail: 'Completed' };
      },
    });

    run.traceId = gwRes.trace.id;
    run.modelUsed = gwRes.modelUsed;
    run.usedFallback = gwRes.usedFallback;

    if (!gwRes.ok) {
      run.status = 'FAILED';
      run.completedAt = new Date().toISOString();
      run.reasoningSummary = gwRes.blockedReason ?? 'Blocked by security guardrail';
      run.steps = run.steps.map((s, i) =>
        i === 0 ? { ...s, status: 'FAILED', detail: gwRes.blockedReason } : { ...s, status: 'FAILED' }
      );
      callbacks?.onUpdate({ ...run });
      return run;
    }

    let finalOutputs = gwRes.output ?? {};
    if (settings.criticEnabled && agent.id !== 'critic_agent') {
      const criticReview = evaluateWithCritic({
        agentId: agent.id,
        output: finalOutputs,
        dispute,
        rawText,
        rules,
        settings,
      });
      run.criticReview = criticReview;
      if (criticReview.fallbackTriggered) {
        run.usedFallback = true;
        // Apply deterministic safe fallback adjustment when Critic flags an issue
        if (agent.id === 'reason_code_agent' && dispute) {
          const safeSug = suggestReasonCodeForDispute(
            {
              network: dispute.network,
              category: dispute.category,
              cardInPossession: dispute.cardInPossession,
              authMethod: dispute.authMethod,
              amountInr: dispute.amountInr,
            },
            rules
          );
          finalOutputs = {
            ...finalOutputs,
            suggestedReasonCode: safeSug.reasonCode,
            suggestedReasonDescription: safeSug.description,
            rationale: `${safeSug.rationale} (Verified via Critic fallback ${criticReview.modelUsed})`,
          };
        }
      }
    }

    run.steps = run.steps.map((s) => ({
      ...s,
      status: 'COMPLETE',
      completedAt: new Date().toISOString(),
    }));
    run.outputs = finalOutputs;
    run.confidence = Number(finalOutputs.confidence ?? 0.88);
    run.status = 'WAITING_FOR_HUMAN';
    run.completedAt = new Date().toISOString();
    run.reasoningSummary = String(
      finalOutputs.rationale ??
        finalOutputs.summary ??
        finalOutputs.clarityExplanation ??
        'Recommendation ready for human review (Accept / Edit / Reject).'
    );

    callbacks?.onUpdate({ ...run });
    return run;
  },
};
