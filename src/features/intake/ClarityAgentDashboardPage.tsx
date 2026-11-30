import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Sparkles,
  CheckCircle2,
  XCircle,
  Clock,
  ArrowRight,
} from 'lucide-react';
import { useAppStore } from '../../state/useAppStore';
import { StatusBadge } from '../../components/StatusBadge';

export const ClarityAgentDashboardPage: React.FC = () => {
  const { disputes } = useAppStore();
  const navigate = useNavigate();

  const [filter, setFilter] = useState<'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED'>('ALL');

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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-blue-800" />
            Customer Re-Verification Agent Dashboard
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            100% of unrecognised transactions automatically receive a Merchant Clarity verification
            packet. Track Awaiting Decision, Recognised, and Rejected &amp; Raised Dispute outcomes.
          </p>
        </div>

        <button
          type="button"
          onClick={() => navigate('/email-queue')}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-800 hover:bg-blue-900 text-xs font-semibold text-white"
        >
          Open Auto-Intake <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* 3 Sent-Only Outcome Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-4 shadow-xs">
          <div className="text-xs font-medium text-amber-900 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-amber-600" /> Awaiting for Decision
          </div>
          <div className="text-2xl font-bold text-amber-700 mt-1 tabular-nums">{stats.pending}</div>
          <div className="text-[11px] text-amber-800/80 mt-0.5">
            Packet sent to customer notification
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
            Customer recognised payment (deflected)
          </div>
        </div>

        <div className="rounded-xl border border-red-200 bg-red-50/40 p-4 shadow-xs">
          <div className="text-xs font-medium text-red-800 flex items-center gap-1.5">
            <XCircle className="w-3.5 h-3.5 text-red-600" /> Rejected &amp; Raised Dispute
          </div>
          <div className="text-2xl font-bold text-red-700 mt-1 tabular-nums">
            {stats.rejected}
          </div>
          <div className="text-[11px] text-red-700/80 mt-0.5">
            Customer rejected clarity → routed to Auto-Intake
          </div>
        </div>
      </div>

      {/* Filter & Sent Verifications List */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 shadow-xs">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['ALL', `All Sent (${stats.total})`],
              ['PENDING', `Awaiting Decision (${stats.pending})`],
              ['APPROVED', `Recognised (${stats.approved})`],
              ['REJECTED', `Rejected & Raised (${stats.rejected})`],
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

        <div className="divide-y divide-slate-100 max-h-[60vh] overflow-y-auto">
          {filtered.map((d) => {
            const pkt = d.clarityPacket!;
            return (
              <div
                key={d.id}
                className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono font-semibold text-blue-800">{d.caseRef}</span>
                    <span className="font-semibold text-slate-900">{d.customerName}</span>
                    <span className="text-slate-600 tabular-nums">
                      ₹{d.amountInr.toLocaleString('en-IN')}
                    </span>
                    <StatusBadge state={d.state} />
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {pkt.brandName} ({pkt.registeredName}) • {pkt.address} • {pkt.paymentChannel}
                  </div>
                </div>

                <span
                  className={`shrink-0 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                    pkt.customerDecision === 'APPROVED_RECOGNISED'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : pkt.customerDecision === 'REJECTED_DISPUTED'
                      ? 'bg-red-50 text-red-700 border-red-200'
                      : 'bg-amber-50 text-amber-800 border-amber-200'
                  }`}
                >
                  {pkt.customerDecision === 'PENDING'
                    ? 'Awaiting Decision'
                    : pkt.customerDecision === 'APPROVED_RECOGNISED'
                    ? 'Recognised'
                    : 'Rejected & Raised Dispute'}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
