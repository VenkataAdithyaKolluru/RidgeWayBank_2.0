import React, { useState } from 'react';
import {
  CheckCircle2,
  Send,
  ShieldCheck,
  FileCheck2,
  Database,
  Bot,
} from 'lucide-react';
import { useAppStore } from '../../state/useAppStore';
import { disputeService } from '../../services/disputeService';
import { evaluateDualClocks, isOnRbiBreachWatchlist } from '../../domain/deadlines';
import { evaluateProvisionalCreditTier, validateMakerChecker } from '../../domain/permissions';
import { DualClockCard } from '../../components/DualClockCard';
import { DisputeTimeline } from '../../components/DisputeTimeline';
import { AgentReasoningToggle } from '../../components/InlineAgentStatus';
import type { Dispute } from '../../domain/types';

interface Props {
  dispute: Dispute;
  onSentToBatch: (disputeId: string) => void;
  onStatusMsg: (type: 'OK' | 'ERR', text: string) => void;
}

export const SupervisorWorkbench: React.FC<Props> = ({
  dispute,
  onSentToBatch,
  onStatusMsg,
}) => {
  const { currentUser, rules, settings, updateDispute, transitionDisputeState } = useAppStore();
  const [submitting, setSubmitting] = useState(false);

  if (!currentUser) return null;

  const clocks = evaluateDualClocks(dispute, settings.simulatedNowIso, rules);
  const pcTier = evaluateProvisionalCreditTier(dispute, isOnRbiBreachWatchlist(clocks));
  const mcCheck = validateMakerChecker(dispute.preparedByUserId, currentUser.id);
  const pcApplied = dispute.provisionalCredit.status === 'APPLIED';

  const handleApproveAndSendToBatch = async () => {
    setSubmitting(true);
    try {
      if (!pcApplied && mcCheck.valid) {
        const updated = await disputeService.applyProvisionalCreditDecision({
          dispute,
          actorId: currentUser.id,
          actorName: currentUser.name,
          actorRole: currentUser.role,
          requiresSupervisor: pcTier.requiresSupervisor,
          nowIso: settings.simulatedNowIso,
        });
        updateDispute(updated);
      }

      if (dispute.state === 'PROVISIONAL_CREDIT_DECISION') {
        transitionDisputeState(
          dispute.id,
          'EVIDENCE_GATHERING',
          'Ops Governance Approver verified evidence & summary'
        );
      }
      if (
        dispute.state === 'PROVISIONAL_CREDIT_DECISION' ||
        dispute.state === 'EVIDENCE_GATHERING'
      ) {
        transitionDisputeState(
          dispute.id,
          'READY_TO_FILE',
          'Ops Governance Approver approved for network filing'
        );
      }
      transitionDisputeState(
        dispute.id,
        'QUEUED_FOR_DAILY_BATCH',
        'Approved & sent to Batch Queue by Ops Governance Approver'
      );
      onSentToBatch(dispute.id);
    } catch (err) {
      onStatusMsg('ERR', err instanceof Error ? err.message : 'Unable to approve & send to batch queue');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* 1. Complete Analyst & Agent Process Summary */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
        <div className="text-xs font-bold uppercase tracking-wider text-blue-900 flex items-center gap-1.5">
          <ShieldCheck className="w-4 h-4 text-blue-800" />
          End-to-End Process Summary (Forwarded by Dispute Analyst)
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
          <div className="rounded-lg bg-white border border-slate-200 p-3 space-y-1">
            <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
              <Bot className="w-3.5 h-3.5 text-blue-800" /> Clarity &amp; Reason Code
            </div>
            <div className="font-semibold text-slate-900">
              {dispute.merchantName} ({dispute.rawDescriptor})
            </div>
            <div className="text-slate-600">
              Code <span className="font-mono font-bold text-blue-800">{dispute.reasonCode}</span> •{' '}
              {dispute.category.replace(/_/g, ' ')}
            </div>
            <div className="pt-1">
              <AgentReasoningToggle
                title="Upstream Agent & Governance Reasoning"
                reasoning={
                  dispute.aiRecommendation?.clarityExplanation ??
                  `Matched ${dispute.network} ${dispute.reasonCode} for ${dispute.category.replace(/_/g, ' ')} (${dispute.authMethod}, card in possession: ${dispute.cardInPossession}). ${pcTier.requiresSupervisor ? 'Escalated to Stage-4 Ops Governance Approver due to ₹40,000+ threshold or Maker-Checker policy.' : 'Eligible for Ops Governance batch release.'}`
                }
                badges={[
                  `${dispute.network} ${dispute.reasonCode}`,
                  pcTier.requiresSupervisor ? 'Maker-Checker Required' : 'Standard Tier',
                ]}
              />
            </div>
          </div>

          <div className="rounded-lg bg-white border border-slate-200 p-3 space-y-1">
            <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
              <FileCheck2 className="w-3.5 h-3.5 text-emerald-600" /> Evidence &amp; Backend Tx
            </div>
            <div className="font-semibold text-slate-900">
              Evidence: {dispute.evidence.length}/{dispute.requiredEvidence.length} attached
            </div>
            <div className="text-slate-600 flex items-center gap-1">
              <Database className="w-3 h-3 text-slate-500" /> Tx {dispute.transactionId} •{' '}
              {dispute.authMethod}
            </div>
          </div>
        </div>

        <DualClockCard dispute={dispute} nowIso={settings.simulatedNowIso} rules={rules} />

        <details className="rounded-lg border border-slate-200 bg-white p-2.5 text-xs">
          <summary className="cursor-pointer font-semibold text-blue-800">
            View Full Action Timeline ({dispute.timeline.length} events)
          </summary>
          <div className="mt-2">
            <DisputeTimeline dispute={dispute} />
          </div>
        </details>
      </div>

      {/* 2. Governance Approval & Send to Batch Queue (Single Action) */}
      <div className="rounded-xl border border-teal-200 bg-teal-50/50 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-sm font-bold text-teal-950 flex items-center gap-1.5">
              <Send className="w-4 h-4 text-teal-700" />
              Ops Governance Approval &amp; Batch Queue
            </div>
            <p className="text-xs text-teal-800 mt-0.5">
              Approves {dispute.caseRef} (including Provisional Credit if applicable) and sends it directly to the Batch Queue.
            </p>
          </div>
          <span
            className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
              pcApplied
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-amber-50 text-amber-800 border-amber-200'
            }`}
          >
            {pcApplied
              ? `Provisional Credit Applied: ₹${dispute.provisionalCredit.amountInr.toLocaleString('en-IN')}`
              : 'Pending Governance Approval'}
          </span>
        </div>

        {pcTier.reasons.length > 0 && (
          <div className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
            Escalation Reasons: {pcTier.reasons.join(' • ')}
          </div>
        )}

        {!mcCheck.valid && (
          <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            {mcCheck.error}
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="button"
            disabled={submitting}
            onClick={handleApproveAndSendToBatch}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white text-xs font-semibold"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            {submitting ? 'Approving & Sending...' : 'Approve & Send to Batch Queue'}
          </button>
        </div>
      </div>
    </div>
  );
};
