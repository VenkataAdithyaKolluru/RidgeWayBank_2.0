import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  CreditCard,
  Send,
  ArrowRight,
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
  const navigate = useNavigate();
  const [loadingPc, setLoadingPc] = useState(false);

  if (!currentUser) return null;

  const clocks = evaluateDualClocks(dispute, settings.simulatedNowIso, rules);
  const pcTier = evaluateProvisionalCreditTier(dispute, isOnRbiBreachWatchlist(clocks));
  const mcCheck = validateMakerChecker(dispute.preparedByUserId, currentUser.id);
  const pcApplied = dispute.provisionalCredit.status === 'APPLIED';

  const handleApprovePc = async () => {
    setLoadingPc(true);
    try {
      const updated = await disputeService.applyProvisionalCreditDecision({
        dispute,
        actorId: currentUser.id,
        actorName: currentUser.name,
        actorRole: currentUser.role,
        requiresSupervisor: pcTier.requiresSupervisor,
        nowIso: settings.simulatedNowIso,
      });
      updateDispute(updated);
      onStatusMsg(
        'OK',
        `Approved Provisional Credit of ₹${dispute.amountInr.toLocaleString('en-IN')} on ${dispute.caseRef}.`
      );
    } catch (err) {
      onStatusMsg('ERR', err instanceof Error ? err.message : 'Unable to approve Provisional Credit');
    } finally {
      setLoadingPc(false);
    }
  };

  const handleSendToBatch = () => {
    try {
      if (dispute.state === 'PROVISIONAL_CREDIT_DECISION') {
        transitionDisputeState(
          dispute.id,
          'EVIDENCE_GATHERING',
          'Supervisor verified Analyst evidence & summary'
        );
      }
      if (
        dispute.state === 'PROVISIONAL_CREDIT_DECISION' ||
        dispute.state === 'EVIDENCE_GATHERING'
      ) {
        transitionDisputeState(
          dispute.id,
          'READY_TO_FILE',
          'Supervisor approved for network filing'
        );
      }
      transitionDisputeState(
        dispute.id,
        'QUEUED_FOR_DAILY_BATCH',
        'Sent to Daily 17:00 IST Batch Queue by Operations Supervisor'
      );
      onSentToBatch(dispute.id);
    } catch (err) {
      onStatusMsg('ERR', err instanceof Error ? err.message : 'Unable to send to batch queue');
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

      {/* 2. Provisional Credit Maker-Checker Approval */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-blue-800" />
            Step 1: Provisional Credit Approval (Maker-Checker)
          </div>
          <span
            className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
              pcApplied
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-amber-50 text-amber-800 border-amber-200'
            }`}
          >
            {pcApplied
              ? `Applied: ₹${dispute.provisionalCredit.amountInr.toLocaleString('en-IN')}`
              : 'Pending Supervisor Approval'}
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

        {!pcApplied && (
          <button
            type="button"
            disabled={loadingPc || !mcCheck.valid}
            onClick={handleApprovePc}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-800 hover:bg-blue-900 disabled:opacity-50 text-white text-xs font-semibold"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            {loadingPc
              ? 'Approving...'
              : `Approve & Apply Provisional Credit (₹${dispute.amountInr.toLocaleString('en-IN')})`}
          </button>
        )}
      </div>

      {/* 3. Send Dispute to Daily Batch Queue */}
      <div className="rounded-xl border border-teal-200 bg-teal-50/50 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-sm font-bold text-teal-950 flex items-center gap-1.5">
            <Send className="w-4 h-4 text-teal-700" />
            Step 2: Send to Daily 17:00 IST Batch Queue
          </div>
          <p className="text-xs text-teal-800 mt-0.5">
            Moves {dispute.caseRef} directly into <code>QUEUED_FOR_DAILY_BATCH</code> for network
            CSV export.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => navigate('/batch')}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-800"
          >
            Open Batch Exporter <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleSendToBatch}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
          >
            <Send className="w-3.5 h-3.5" />
            Send to Batch Queue
          </button>
        </div>
      </div>
    </div>
  );
};
