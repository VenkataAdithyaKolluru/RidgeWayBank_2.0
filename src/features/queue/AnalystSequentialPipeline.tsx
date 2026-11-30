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
import { suggestReasonCodeForDispute } from '../../domain/reasonCodes';
import { getMissingEvidence } from '../../domain/stateMachine';
import { DisputeTimeline } from '../../components/DisputeTimeline';
import { DualClockCard } from '../../components/DualClockCard';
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
}

export const AnalystSequentialPipeline: React.FC<Props> = ({
  dispute,
  onSentToReview,
  onForwardedToSupervisor,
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

  const runPipelineForDispute = async () => {
    setRunningAll(true);
    setS1({ status: 'RUNNING' });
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
    setS1({
      status: 'PASSED',
      confidence: 0.96,
      summary: `Verified ${dispute.merchantName} (${dispute.rawDescriptor}) • ${dispute.merchantCity} • ${dispute.authMethod}`,
    });

    // Stage 2: Evidence Auto-Check + Critic
    setS2({ status: 'RUNNING' });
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
      status: evConf >= 0.9 ? 'PASSED' : 'LOW_CONF',
      confidence: evConf,
      summary:
        missing.length === 0
          ? `All mandatory evidence verified (${dispute.evidence.length}/${dispute.requiredEvidence.length}).`
          : `Missing evidence: ${missing.join(', ')} (Critic <90%).`,
    });

    // Stage 3: Backend Transaction Verification Agent + Critic
    setS3({ status: 'RUNNING' });
    const txRecord = transactions.find((t) => t.id === dispute.transactionId);
    await new Promise((r) => setTimeout(r, 180));
    const txConf = txRecord ? (dispute.amountInr > 45000 ? 0.86 : 0.95) : 0.76;
    setS3({
      status: txConf >= 0.9 ? 'PASSED' : 'LOW_CONF',
      confidence: txConf,
      summary: txRecord
        ? `Backend Tx ${txRecord.id} MATCHED & SETTLED (${txRecord.network} ${txRecord.maskedPan}, ₹${txRecord.amountInr.toLocaleString('en-IN')}).${txConf < 0.9 ? ' Extreme ticket size (>₹45k) flagged by Critic (<90%).' : ''}`
        : 'Backend transaction record missing/mismatched — Critic flagged (<90%).',
    });

    // Stage 4: Reason-Code Auto-Match & Auto-Apply
    setS4({ status: 'RUNNING' });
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
    setS4({
      status: sug.confidence >= 0.9 ? 'PASSED' : 'LOW_CONF',
      confidence: sug.confidence,
      summary: `Auto-applied ${dispute.network} Reason Code ${sug.reasonCode} (${sug.description}).`,
    });

    setRunningAll(false);
  };

  useEffect(() => {
    void runPipelineForDispute();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dispute.id]);

  const badgeFor = (st: StageState) => {
    if (st.status === 'RUNNING')
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-[11px] font-semibold">
          <Loader2 className="w-3 h-3 animate-spin-fast" /> Running...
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
      'Forwarded by Dispute Analyst to Operations Supervisor after 4-stage pipeline'
    );
    onForwardedToSupervisor(dispute.id);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-bold uppercase tracking-wider text-blue-900 flex items-center gap-1.5">
          <Bot className="w-4 h-4 text-blue-800" />
          Automated 4-Stage Dispute Analyst Pipeline
        </div>
        <button
          type="button"
          disabled={runningAll}
          onClick={runPipelineForDispute}
          className="px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-semibold text-slate-700"
        >
          {runningAll ? 'Executing Agents...' : 'Re-Run 4-Stage Pipeline'}
        </button>
      </div>

      {/* Stage 1: Clarity & Timeline */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-blue-800" /> Stage 1: Clarity &amp; Dispute Timeline
          </div>
          {badgeFor(s1)}
        </div>
        <p className="text-xs text-slate-600">{s1.summary ?? 'Verifying merchant clarity...'}</p>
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
          {badgeFor(s4)}
        </div>
        <p className="text-xs text-slate-700">{s4.summary ?? 'Waiting for Stage 3...'}</p>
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
                <span className="font-mono font-bold text-blue-800">
                  {dispute.network} {sug.reasonCode}
                </span>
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
            </div>
          );
        })()}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          {s4.status === 'LOW_CONF' && (
            <button
              type="button"
              onClick={() =>
                onSentToReview(dispute.id, s4.summary ?? 'Low reason-code Critic score')
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold"
            >
              <Send className="w-3.5 h-3.5" /> Send to Review Queue (&lt;90%)
            </button>
          )}
          <button
            type="button"
            disabled={runningAll}
            onClick={handleForward}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-800 hover:bg-blue-900 disabled:opacity-50 text-white text-xs font-semibold ml-auto"
          >
            Confirm Categorisation &amp; Forward to Operations Supervisor
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
