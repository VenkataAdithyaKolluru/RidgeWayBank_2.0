import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Sparkles,
  CheckCircle2,
  XCircle,
  Clock,
  ArrowRight,
  FileCheck2,
  Building2,
} from 'lucide-react';
import { useAppStore } from '../../state/useAppStore';
import { StatusBadge } from '../../components/StatusBadge';
import { AgentReasoningToggle } from '../../components/InlineAgentStatus';

export const ClarityAgentDashboardPage: React.FC = () => {
  const { disputes, setSelectedDisputeId } = useAppStore();
  const navigate = useNavigate();

  const [filter, setFilter] = useState<'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED'>('ALL');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const sentVerifications = useMemo(
    () => disputes.filter((d) => Boolean(d.clarityPacket)),
    [disputes]
  );

  const stats = useMemo(() => {
    const pending = sentVerifications.filter(
      (d) => d.clarityPacket?.customerDecision === 'PENDING'
    ).length;
    const approved = sentVerifications.filter(
      (d) => d.clarityPacket?.customerDecision === 'APPROVED_RECOGNISED'
    ).length;
    const rejected = sentVerifications.filter(
      (d) => d.clarityPacket?.customerDecision === 'REJECTED_DISPUTED'
    ).length;
    return { total: sentVerifications.length, pending, approved, rejected };
  }, [sentVerifications]);

  const filtered = useMemo(() => {
    return sentVerifications
      .filter((d) => {
        if (filter === 'PENDING') return d.clarityPacket?.customerDecision === 'PENDING';
        if (filter === 'APPROVED')
          return d.clarityPacket?.customerDecision === 'APPROVED_RECOGNISED';
        if (filter === 'REJECTED')
          return d.clarityPacket?.customerDecision === 'REJECTED_DISPUTED';
        return true;
      })
      .slice(0, 45);
  }, [sentVerifications, filter]);

  const selectedDispute =
    filtered.find((d) => d.id === selectedId) ?? filtered[0] ?? null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-blue-800" />
            Clarity Agent Hub — Customer Re-Verification &amp; Chatbot Submissions
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Synced directly with the Customer AI Dispute Assistant. Inspect complete transaction
            details, customer responses, uploaded documents, and recognition outcomes.
          </p>
        </div>

        <button
          type="button"
          onClick={() => navigate('/queue')}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-800 hover:bg-blue-900 text-xs font-semibold text-white"
        >
          Open Disputes Queue <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* 3 Outcome Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-4 shadow-xs">
          <div className="text-xs font-medium text-amber-900 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-amber-600" /> Awaiting Decision
          </div>
          <div className="text-2xl font-bold text-amber-700 mt-1 tabular-nums">{stats.pending}</div>
          <div className="text-[11px] text-amber-800/80 mt-0.5">
            Verification summary awaiting customer confirmation
          </div>
        </div>

        <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 shadow-xs">
          <div className="text-xs font-medium text-emerald-800 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Recognised &amp; Closed
          </div>
          <div className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
            {stats.approved}
          </div>
          <div className="text-[11px] text-emerald-700/80 mt-0.5">
            Customer recognized payment (no unauthorized escalation)
          </div>
        </div>

        <div className="rounded-xl border border-red-200 bg-red-50/40 p-4 shadow-xs">
          <div className="text-xs font-medium text-red-800 flex items-center gap-1.5">
            <XCircle className="w-3.5 h-3.5 text-red-600" /> Not Recognized &amp; Routed
          </div>
          <div className="text-2xl font-bold text-red-700 mt-1 tabular-nums">
            {stats.rejected}
          </div>
          <div className="text-[11px] text-red-700/80 mt-0.5">
            Customer rejected recognition → routed to Dispute Operator
          </div>
        </div>
      </div>

      {/* Master-Detail View */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left List */}
        <div className="lg:col-span-6 rounded-xl border border-slate-200 bg-white p-4 space-y-3 shadow-xs">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['ALL', `All (${stats.total})`],
                ['PENDING', `Pending (${stats.pending})`],
                ['APPROVED', `Recognised (${stats.approved})`],
                ['REJECTED', `Not Recognised (${stats.rejected})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`px-3 py-1 rounded-full text-xs font-semibold border ${
                  filter === key
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="divide-y divide-slate-100 max-h-[58vh] overflow-y-auto">
            {filtered.map((d) => {
              const pkt = d.clarityPacket!;
              const isSel = selectedDispute?.id === d.id;
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setSelectedId(d.id)}
                  className={`w-full text-left py-3 px-2 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs transition-colors ${
                    isSel ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-semibold text-blue-800">{d.caseRef}</span>
                      <span className="font-semibold text-slate-900">{d.customerName}</span>
                      <span className="text-slate-600 tabular-nums">
                        ₹{d.amountInr.toLocaleString('en-IN')}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                      {pkt.brandName} • {pkt.address}
                    </div>
                  </div>

                  <span
                    className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                      pkt.customerDecision === 'APPROVED_RECOGNISED'
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : pkt.customerDecision === 'REJECTED_DISPUTED'
                        ? 'bg-red-50 text-red-700 border-red-200'
                        : 'bg-amber-50 text-amber-800 border-amber-200'
                    }`}
                  >
                    {pkt.customerDecision === 'PENDING'
                      ? 'Pending'
                      : pkt.customerDecision === 'APPROVED_RECOGNISED'
                      ? 'Recognised'
                      : 'Not Recognised'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Detail Panel — Complete Transferred Dispute & Verification Info */}
        <div className="lg:col-span-6 rounded-xl border border-slate-200 bg-white p-4 space-y-4 shadow-xs">
          {!selectedDispute ? (
            <div className="text-xs text-slate-500 py-8 text-center">
              Select a submission on the left to inspect complete details.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
                <div>
                  <div className="text-xs font-mono font-semibold text-blue-800">
                    {selectedDispute.caseRef} • {selectedDispute.network}
                  </div>
                  <div className="text-base font-bold text-slate-900">
                    {selectedDispute.customerName} — ₹
                    {selectedDispute.amountInr.toLocaleString('en-IN')}
                  </div>
                </div>
                <StatusBadge state={selectedDispute.state} />
              </div>

              {/* Transaction Information */}
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1.5 text-xs">
                <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-blue-800" />
                  Verified Transaction Details
                </div>
                <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-slate-700">
                  <div>
                    <span className="text-slate-500">Brand:</span>{' '}
                    <strong>{selectedDispute.clarityPacket?.brandName}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Registered Name:</span>{' '}
                    <strong>{selectedDispute.clarityPacket?.registeredName}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Location:</span>{' '}
                    <strong>{selectedDispute.clarityPacket?.address}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Date/Time:</span>{' '}
                    <strong>{selectedDispute.clarityPacket?.transactionDateIst}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Tx Ref ID:</span>{' '}
                    <strong className="font-mono">
                      {selectedDispute.clarityPacket?.transactionRefId ??
                        selectedDispute.transactionId}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Category / MCC:</span>{' '}
                    <strong>
                      {selectedDispute.clarityPacket?.merchantCategory ??
                        selectedDispute.merchantCategory}{' '}
                      ({selectedDispute.clarityPacket?.mcc})
                    </strong>
                  </div>
                </div>
              </div>

              {/* Customer Responses & Recognition Status */}
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2 text-xs text-slate-700">
                <div className="font-semibold text-slate-900">
                  Customer Responses &amp; Recognition Status
                </div>
                <AgentReasoningToggle
                  title="Clarity AI Agent Reasoning"
                  reasoning={
                    selectedDispute.clarityPacket?.customerDecision === 'APPROVED_RECOGNISED'
                      ? `Presented verified trading name "${selectedDispute.clarityPacket?.brandName}", location "${selectedDispute.clarityPacket?.address}", and ${selectedDispute.authMethod} context; customer confirmed recognition, so Clarity Agent deflected the case before operator intake.`
                      : selectedDispute.clarityPacket?.customerDecision === 'REJECTED_DISPUTED'
                      ? `Presented merchant clarity card for "${selectedDispute.rawDescriptor}" (${selectedDispute.clarityPacket?.brandName}); customer did not recognise the charge, so Clarity Agent routed the verified packet and evidence to Dispute Operator queue.`
                      : `Awaiting customer confirmation on the Merchant Clarity verification packet for "${selectedDispute.rawDescriptor}".`
                  }
                  badges={[selectedDispute.clarityPacket?.customerDecision ?? 'PENDING']}
                />
                <div className="text-[11px] space-y-0.5">
                  <div>
                    <strong>Stated Reason:</strong>{' '}
                    {selectedDispute.clarityPacket?.statedReason ??
                      selectedDispute.unrecognisedReason}
                  </div>
                  <div>
                    <strong>Card in Possession:</strong>{' '}
                    {selectedDispute.clarityPacket?.cardInPossession ??
                      selectedDispute.cardInPossession}
                  </div>
                  <div>
                    <strong>Recognition Decision:</strong>{' '}
                    {selectedDispute.clarityPacket?.customerDecision.replace(/_/g, ' ')}
                  </div>
                  {selectedDispute.clarityPacket?.additionalDetails && (
                    <div>
                      <strong>Additional Info:</strong>{' '}
                      {selectedDispute.clarityPacket.additionalDetails}
                    </div>
                  )}
                </div>
              </div>

              {/* Uploaded Supporting Documents */}
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1.5 text-xs">
                <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                  <FileCheck2 className="w-3.5 h-3.5 text-emerald-600" />
                  Uploaded Supporting Documents ({selectedDispute.evidence.length})
                </div>
                {selectedDispute.evidence.length === 0 ? (
                  <div className="text-[11px] text-slate-500">No documents attached.</div>
                ) : (
                  <div className="space-y-1">
                    {selectedDispute.evidence.map((ev) => (
                      <div
                        key={ev.id}
                        className="flex items-center justify-between bg-white border border-slate-200 rounded px-2.5 py-1 text-[11px]"
                      >
                        <span className="font-medium text-slate-800">
                          {ev.name} ({ev.type})
                        </span>
                        <span className="text-emerald-700 font-semibold">
                          {ev.verified ? 'Validated ✓' : 'Pending'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  setSelectedDisputeId(selectedDispute.id);
                  navigate('/queue');
                }}
                className="w-full py-2 rounded-lg bg-blue-800 hover:bg-blue-900 text-xs font-semibold text-white flex items-center justify-center gap-1.5"
              >
                Open in Disputes Queue <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
