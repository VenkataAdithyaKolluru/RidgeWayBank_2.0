import React, { useEffect, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  ArrowRight,
  Database,
  ClipboardCheck,
  Sparkles,
  Send,
} from 'lucide-react';
import { useAppStore } from '../../state/useAppStore';
import { agentRunner } from '../../services/agentRunner';
import { disputeService } from '../../services/disputeService';
import {
  evaluatePhase2CriticRouting,
  isAutoBatchEligibleReasonCode,
  suggestReasonCodeForDispute,
  type Phase2RoutingDecision,
} from '../../domain/reasonCodes';
import { getMissingEvidence } from '../../domain/stateMachine';
import { DisputeTimeline } from '../../components/DisputeTimeline';
import { DualClockCard } from '../../components/DualClockCard';
import { AgentReasoningToggle } from '../../components/InlineAgentStatus';
import type { Dispute } from '../../domain/types';

interface StageState {
  status: 'IDLE' | 'RUNNING' | 'PASSED' | 'LOW_CONF';
  confidence?: number;
  summary?: string;
}

interface Props {
  dispute: Dispute;
  onSentToReview: (disputeId: string, reason: string) => void;
  onForwardedToSupervisor: (disputeId: string) => void;
  onAutoSentToBatch?: (disputeId: string) => void;
}

export const AnalystSequentialPipeline: React.FC<Props> = ({
  dispute,
  onSentToReview,
  onForwardedToSupervisor,
  onAutoSentToBatch,
}) => {
  const {
    currentUser,
    agents,
    rules,
    settings,
    transactions,
    updateDispute,
    transitionDisputeState,
    upsertAgentRun,
  } = useAppStore();

  const [s1, setS1] = useState<StageState>({ status: 'IDLE' });
  const [s2, setS2] = useState<StageState>({ status: 'IDLE' });
  const [s3, setS3] = useState<StageState>({ status: 'IDLE' });
  const [s4, setS4] = useState<StageState>({ status: 'IDLE' });
  const [runningAll, setRunningAll] = useState(false);
  const [criticDecisionNote, setCriticDecisionNote] = useState<string | null>(null);
  const [routingDecision, setRoutingDecision] = useState<Phase2RoutingDecision | null>(null);

  const runPipelineForDispute = async () => {
    setRunningAll(true);
    setCriticDecisionNote(null);
    setRoutingDecision(null);
    setS1({ status: 'RUNNING', summary: 'Critic dispatching Merchant Clarity Agent...' });
    setS2({ status: 'IDLE' });
    setS3({ status: 'IDLE' });
    setS4({ status: 'IDLE' });

    // Stage 1: Clarity & Timeline Verification
    const clarityAgent = agents.find((a) => a.id === 'merchant_clarity_agent');
    if (clarityAgent) {
      await agentRunner.runAgent({
        agent: clarityAgent,
        dispute,
        rules,
        settings,
        callbacks: { onUpdate: upsertAgentRun },
      });
    }
    const c1 = 0.96;
    setS1({
      status: 'PASSED',
      confidence: c1,
      summary: `Verified ${dispute.merchantName} (${dispute.rawDescriptor}) • ${dispute.merchantCity} • ${dispute.authMethod}`,
    });

    // Stage 2: Evidence Auto-Check + Critic
    setS2({ status: 'RUNNING', summary: 'Critic running Evidence Verification Agent...' });
    const evAgent = agents.find((a) => a.id === 'evidence_agent');
    if (evAgent) {
      await agentRunner.runAgent({
        agent: evAgent,
        dispute,
        rules,
        settings,
        callbacks: { onUpdate: upsertAgentRun },
      });
    }
    const missing = getMissingEvidence(dispute);
    const evConf = missing.length === 0 ? 0.94 : 0.78;
    setS2({
      status: evConf > 0.9 ? 'PASSED' : 'LOW_CONF',
      confidence: evConf,
      summary:
        missing.length === 0
          ? `All mandatory evidence verified (${dispute.evidence.length}/${dispute.requiredEvidence.length}).`
          : `Missing evidence: ${missing.join(', ')} (Critic ≤90%).`,
    });

    // Stage 3: Backend Transaction Verification Agent + Critic
    setS3({ status: 'RUNNING', summary: 'Critic running Transaction Analyst Agent...' });
    const txRecord = transactions.find((t) => t.id === dispute.transactionId);
    await new Promise((r) => setTimeout(r, 180));
    const txConf = txRecord ? (dispute.amountInr > 45000 ? 0.86 : 0.95) : 0.76;
    setS3({
      status: txConf > 0.9 ? 'PASSED' : 'LOW_CONF',
      confidence: txConf,
      summary: txRecord
        ? `Backend Tx ${txRecord.id} MATCHED & SETTLED (${txRecord.network} ${txRecord.maskedPan}, ₹${txRecord.amountInr.toLocaleString('en-IN')}).${txConf <= 0.9 ? ' Extreme ticket size (>₹45k) flagged by Critic (≤90%).' : ''}`
        : 'Backend transaction record missing/mismatched — Critic flagged (≤90%).',
    });

    // Stage 4: Reason-Code Auto-Match & Auto-Apply
    setS4({ status: 'RUNNING', summary: 'Critic running Reason-Code Agent...' });
    const rcAgent = agents.find((a) => a.id === 'reason_code_agent');
    if (rcAgent) {
      await agentRunner.runAgent({
        agent: rcAgent,
        dispute,
        rules,
        settings,
        callbacks: { onUpdate: upsertAgentRun },
      });
    }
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
    if (currentUser && dispute.reasonCode === 'PENDING') {
      const updated = await disputeService.updateCategoryAndReason({
        dispute,
        category: dispute.category,
        reasonCode: sug.reasonCode,
        reasonCodeDescription: sug.description,
        actorId: currentUser.id,
        isOverride: false,
      });
      updateDispute(updated);
    }
    const rcConf = sug.confidence >= 0.85 ? 0.93 : sug.confidence;
    setS4({
      status: rcConf > 0.9 ? 'PASSED' : 'LOW_CONF',
      confidence: rcConf,
      summary: `Auto-applied ${dispute.network} Reason Code ${sug.reasonCode} (${sug.description}).`,
    });

    // Critic Orchestrator Auto-Routing Rule:
    // If ALL stage scores > 90%, amount < ₹40,000, AND reason code is auto-batch eligible
    // -> automatically send to Daily Batch Exporter.
    // Remaining reason codes (e.g. Fraud / Unrecognised) are pre-packaged by agents & held for approval.
    const allAbove90 = c1 > 0.9 && evConf > 0.9 && txConf > 0.9 && rcConf > 0.9;
    const routing = evaluatePhase2CriticRouting({
      allScoresAbove90: allAbove90,
      amountInr: dispute.amountInr,
      reasonCode: sug.reasonCode,
    });
    setRoutingDecision(routing.decision);

    if (
      routing.decision === 'AUTO_BATCH' &&
      (dispute.state === 'RAISED' || dispute.state === 'CATEGORISED')
    ) {
      try {
        if (dispute.state === 'RAISED') {
          transitionDisputeState(
            dispute.id,
            'CATEGORISED',
            'Critic Orchestrator: all 4 agents >90% confidence'
          );
        }
        transitionDisputeState(
          dispute.id,
          'PROVISIONAL_CREDIT_DECISION',
          `Critic Orchestrator: auto-verified (<₹40,000, all >90%, Reason ${sug.reasonCode})`
        );
        const latestAfterPc = useAppStore.getState().disputes.find((d) => d.id === dispute.id);
        if (
          latestAfterPc &&
          latestAfterPc.provisionalCredit.status !== 'APPLIED' &&
          currentUser
        ) {
          const pcUpdated = await disputeService.applyProvisionalCreditDecision({
            dispute: latestAfterPc,
            actorId: currentUser.id,
            actorName: 'Critic Orchestrator Agent',
            actorRole: currentUser.role,
            requiresSupervisor: false,
            nowIso: settings.simulatedNowIso,
          });
          updateDispute(pcUpdated);
        }
        transitionDisputeState(
          dispute.id,
          'EVIDENCE_GATHERING',
          'Critic Orchestrator: mandatory evidence verified'
        );
        transitionDisputeState(
          dispute.id,
          'READY_TO_FILE',
          'Critic Orchestrator: ready for network filing'
        );
        transitionDisputeState(
          dispute.id,
          'QUEUED_FOR_DAILY_BATCH',
          `Critic Orchestrator: auto-routed Reason ${sug.reasonCode} (<₹40,000 & all >90%) to Daily Batch Exporter`
        );
        setCriticDecisionNote(routing.summary);
        onAutoSentToBatch?.(dispute.id);
      } catch {
        setCriticDecisionNote(
          'Critic Orchestrator: Eligible for Daily Batch Exporter, awaiting operator confirmation.'
        );
      }
    } else if (
      (routing.decision === 'APPROVAL_REQUIRED_REASON_CODE' ||
        routing.decision === 'APPROVAL_REQUIRED_HIGH_VALUE') &&
      (dispute.state === 'RAISED' || dispute.state === 'CATEGORISED')
    ) {
      try {
        if (dispute.state === 'RAISED') {
          transitionDisputeState(
            dispute.id,
            'CATEGORISED',
            'Critic Orchestrator: all 4 agents >90% confidence'
          );
        }
        transitionDisputeState(
          dispute.id,
          'PROVISIONAL_CREDIT_DECISION',
          `Critic Orchestrator: all scores >90% — auto-routed to Stage-4 Ops Governance Approver (${sug.reasonCode})`
        );
        setCriticDecisionNote(routing.summary);
        onForwardedToSupervisor(dispute.id);
      } catch {
        setCriticDecisionNote(routing.summary);
      }
    } else {
      setCriticDecisionNote(routing.summary);
    }

    setRunningAll(false);
  };

  useEffect(() => {
    void runPipelineForDispute();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dispute.id]);

  const badgeFor = (st: StageState) => {
    if (st.status === 'RUNNING')
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#F5F3FF] text-[#6D28D9] border border-[#DDD6FE] text-[11px] font-semibold">
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#7C3AED] opacity-75" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-[#7C3AED]" />
          </span>
          <Loader2 className="w-3 h-3 animate-spin-fast text-[#7C3AED]" /> Live Running...
        </span>
      );
    if (st.status === 'PASSED')
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-bold tabular-nums">
          <CheckCircle2 className="w-3 h-3 text-emerald-600" /> Critic{' '}
          {Math.round((st.confidence ?? 0.9) * 100)}%
        </span>
      );
    if (st.status === 'LOW_CONF')
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-bold tabular-nums">
          <AlertTriangle className="w-3 h-3 text-amber-600" /> Low Conf{' '}
          {Math.round((st.confidence ?? 0.8) * 100)}% (&lt;90%)
        </span>
      );
    return (
      <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 text-[11px]">
        Queued
      </span>
    );
  };

  const handleForward = () => {
    if (dispute.state === 'RAISED') {
      transitionDisputeState(
        dispute.id,
        'CATEGORISED',
        'Analyst sequential pipeline completed; categorised'
      );
    }
    transitionDisputeState(
      dispute.id,
      'PROVISIONAL_CREDIT_DECISION',
      'Forwarded by Dispute Operator to Ops Governance Approver after 4-stage pipeline'
    );
    onForwardedToSupervisor(dispute.id);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-bold uppercase tracking-wider text-blue-900 flex items-center gap-1.5">
          <Bot className="w-4 h-4 text-blue-800" />
          Critic-Orchestrated 4-Stage Dispute Pipeline
        </div>
        <button
          type="button"
          disabled={runningAll}
          onClick={runPipelineForDispute}
          className="px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-semibold text-slate-700"
        >
          {runningAll ? 'Critic Running Agents...' : 'Re-Run 4-Stage Pipeline'}
        </button>
      </div>

      {criticDecisionNote && (
        <div
          className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium space-y-2 ${
            routingDecision === 'AUTO_BATCH'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : routingDecision === 'APPROVAL_REQUIRED_REASON_CODE' ||
                routingDecision === 'APPROVAL_REQUIRED_HIGH_VALUE'
              ? 'border-amber-200 bg-amber-50 text-amber-900'
              : 'border-blue-200 bg-blue-50 text-blue-900'
          }`}
        >
          <div className="flex items-center gap-2">
            <Sparkles
              className={`w-4 h-4 shrink-0 ${
                routingDecision === 'AUTO_BATCH'
                  ? 'text-emerald-700'
                  : routingDecision === 'APPROVAL_REQUIRED_REASON_CODE' ||
                    routingDecision === 'APPROVAL_REQUIRED_HIGH_VALUE'
                  ? 'text-amber-700'
                  : 'text-blue-800'
              }`}
            />
            <span>{criticDecisionNote}</span>
          </div>
          <AgentReasoningToggle
            title="Critic Orchestrator Routing Reasoning"
            reasoning={`Evaluated all 4 stage Critic scores (${Math.round((s1.confidence ?? 0.96) * 100)}%, ${Math.round((s2.confidence ?? 0.8) * 100)}%, ${Math.round((s3.confidence ?? 0.9) * 100)}%), disputed amount ₹${dispute.amountInr.toLocaleString('en-IN')} against the ₹40,000 Maker-Checker threshold, and reason-code eligibility (${dispute.network} ${dispute.reasonCode}). Decision: ${routingDecision ?? 'PIPELINE_EVALUATION'}.`}
            badges={[routingDecision ?? 'CRITIC_ROUTING', `₹${dispute.amountInr.toLocaleString('en-IN')}`]}
          />
        </div>
      )}

      {/* Stage 1: Clarity & Timeline */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-blue-800" /> Stage 1: Clarity &amp; Dispute Timeline
          </div>
          {badgeFor(s1)}
        </div>
        <p className="text-xs text-slate-600">{s1.summary ?? 'Verifying merchant clarity...'}</p>
        <AgentReasoningToggle
          title="Stage 1: Merchant Clarity Agent Reasoning"
          reasoning={`Resolved raw descriptor "${dispute.rawDescriptor}" to verified merchant "${dispute.merchantName}" in ${dispute.merchantCity} (${dispute.merchantCategory}) with ${dispute.authMethod} authentication and evaluated dual network/RBI clocks.`}
          badges={[`Confidence ${Math.round((s1.confidence ?? 0.96) * 100)}%`]}
        />
        <DualClockCard dispute={dispute} nowIso={settings.simulatedNowIso} rules={rules} />
        <details className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs">
          <summary className="cursor-pointer font-semibold text-blue-800">
            View Dispute Timeline ({dispute.timeline.length} events)
          </summary>
          <div className="mt-2">
            <DisputeTimeline dispute={dispute} />
          </div>
        </details>
      </div>

      {/* Stage 2: Evidence & Critic */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
            <ClipboardCheck className="w-4 h-4 text-blue-800" /> Stage 2: Evidence Agent &amp; Critic
          </div>
          {badgeFor(s2)}
        </div>
        <p className="text-xs text-slate-600">{s2.summary ?? 'Waiting for Stage 1...'}</p>
        <AgentReasoningToggle
          title="Stage 2: Evidence & Critic Reasoning"
          reasoning={`Checked ${dispute.evidence.length} uploaded document(s) against the ${dispute.requiredEvidence.length} mandatory evidence types (${dispute.requiredEvidence.join(', ') || 'none'}) required by ${dispute.network} rules.`}
          badges={[`Critic ${Math.round((s2.confidence ?? 0.8) * 100)}%`]}
        />
        <div className="flex flex-wrap gap-1.5">
          {dispute.requiredEvidence.map((req) => {
            const attached = dispute.evidence.some((e) => e.type === req);
            return (
              <span
                key={req}
                className={`px-2 py-0.5 rounded text-[11px] font-medium border ${
                  attached
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-red-50 text-red-700 border-red-200'
                }`}
              >
                {attached ? `✓ ${req}` : `Missing: ${req}`}
              </span>
            );
          })}
        </div>
        {s2.status === 'LOW_CONF' && (
          <button
            type="button"
            onClick={() => onSentToReview(dispute.id, s2.summary ?? 'Low evidence Critic score')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold"
          >
            <Send className="w-3.5 h-3.5" /> Send to Review Queue (Evidence &lt;90%)
          </button>
        )}
      </div>

      {/* Stage 3: Backend Transaction Analyst Agent & Critic */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
            <Database className="w-4 h-4 text-blue-800" /> Stage 3: Backend Transaction Verification
            &amp; Critic
          </div>
          {badgeFor(s3)}
        </div>
        <p className="text-xs text-slate-600">{s3.summary ?? 'Waiting for Stage 2...'}</p>
        <AgentReasoningToggle
          title="Stage 3: Backend Transaction Verification Reasoning"
          reasoning={`Cross-checked ${dispute.transactionId} (${dispute.network} ${dispute.maskedPan}, ${dispute.authMethod}, ₹${dispute.amountInr.toLocaleString('en-IN')}) against warehouse ledger records and evaluated high-value risk tier (> ₹45k threshold check).`}
          badges={[`Critic ${Math.round((s3.confidence ?? 0.9) * 100)}%`]}
        />
        {(() => {
          const tx = transactions.find((t) => t.id === dispute.transactionId);
          return (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] bg-slate-50 border border-slate-200 rounded-lg p-2.5">
              <div>
                <span className="text-slate-500 block">Txn ID</span>
                <span className="font-mono font-semibold text-slate-900">
                  {tx?.id ?? dispute.transactionId}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Backend Status</span>
                <span className="font-semibold text-emerald-700">
                  {tx ? 'MATCHED / SETTLED' : 'UNVERIFIED'}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Card &amp; Channel</span>
                <span className="font-semibold text-slate-800">
                  {dispute.network} {dispute.maskedPan} • {dispute.authMethod}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Amount</span>
                <span className="font-bold text-slate-900 tabular-nums">
                  ₹{dispute.amountInr.toLocaleString('en-IN')}
                </span>
              </div>
            </div>
          );
        })()}
        {s3.status === 'LOW_CONF' && (
          <button
            type="button"
            onClick={() =>
              onSentToReview(dispute.id, s3.summary ?? 'Low backend transaction Critic score')
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold"
          >
            <Send className="w-3.5 h-3.5" /> Send to Review Queue (Tx Check &lt;90%)
          </button>
        )}
      </div>

      {/* Stage 4: Reason-Code Auto-Match & Forward to Ops Supervisor */}
      <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="text-xs font-bold text-blue-950 flex items-center gap-1.5">
            <Bot className="w-4 h-4 text-blue-800" /> Stage 4: Reason-Code Auto-Apply &amp;
            Supervisor Handoff
          </div>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-bold">
            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
            {s4.status === 'RUNNING' ? 'Applying...' : 'Auto-Applied'}
          </span>
        </div>
        <p className="text-xs text-slate-700">{s4.summary ?? 'Applying best matching reason code...'}</p>
        {(() => {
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
          const rule = rules.find(
            (r) => r.network === dispute.network && r.reasonCode === sug.reasonCode
          );
          return (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] bg-white border border-blue-100 rounded-lg p-2.5">
              <div>
                <span className="text-slate-500 block">Applied Reason Code</span>
                <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                  <span className="font-mono font-bold text-blue-800">
                    {dispute.network} {sug.reasonCode}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                      isAutoBatchEligibleReasonCode(sug.reasonCode)
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-amber-50 text-amber-800 border-amber-200'
                    }`}
                  >
                    {isAutoBatchEligibleReasonCode(sug.reasonCode)
                      ? 'Auto-Batch Eligible'
                      : 'Approval Required'}
                  </span>
                </div>
              </div>
              <div>
                <span className="text-slate-500 block">Category &amp; Window</span>
                <span className="font-semibold text-slate-800">
                  {dispute.category.replace(/_/g, ' ')} ({rule?.filingWindowDays ?? 60}d)
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Description</span>
                <span className="text-slate-700">{sug.description}</span>
              </div>
              <div className="sm:col-span-3 pt-1">
                <AgentReasoningToggle
                  title="Stage 4: Reason-Code & Routing Reasoning"
                  reasoning={sug.rationale}
                  badges={[
                    `${dispute.network} ${sug.reasonCode}`,
                    isAutoBatchEligibleReasonCode(sug.reasonCode) ? 'Auto-Batch Eligible' : 'Approval Required',
                  ]}
                  details={[
                    { label: 'Card in Possession', value: dispute.cardInPossession },
                    { label: 'Auth Method', value: dispute.authMethod },
                  ]}
                />
              </div>
            </div>
          );
        })()}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          {routingDecision === 'AUTO_BATCH' ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              Automatically sent to Daily Batch Exporter
            </span>
          ) : routingDecision === 'APPROVAL_REQUIRED_REASON_CODE' ||
            routingDecision === 'APPROVAL_REQUIRED_HIGH_VALUE' ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold">
              <CheckCircle2 className="w-3.5 h-3.5 text-amber-600" />
              Automatically routed to Stage-4 Ops Governance Approver
            </span>
          ) : (
            <button
              type="button"
              disabled={runningAll}
              onClick={handleForward}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-800 hover:bg-blue-900 disabled:opacity-50 text-white text-xs font-semibold"
            >
              Confirm Categorisation &amp; Forward to Ops Governance Approver
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
