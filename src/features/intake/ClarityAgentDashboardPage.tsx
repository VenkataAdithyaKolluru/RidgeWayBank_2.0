import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Sparkles,
  CheckCircle2,
  XCircle,
  Clock,
  Send,
  ArrowRight,
  ShieldCheck,
} from 'lucide-react';
import { useAppStore } from '../../state/useAppStore';
import { agentRunner } from '../../services/agentRunner';
import { StatusBadge } from '../../components/StatusBadge';

export const ClarityAgentDashboardPage: React.FC = () => {
  const {
    disputes,
    agents,
    rules,
    settings,
    attachClarityPacket,
    upsertAgentRun,
  } = useAppStore();
  const navigate = useNavigate();

  const [filter, setFilter] = useState<'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED' | 'UNSENT'>('ALL');
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const unrecognisedOrClarity = useMemo(
    () => disputes.filter((d) => d.clarityPacket || d.category === 'UNRECOGNISED'),
    [disputes]
  );

  const stats = useMemo(() => {
    const withPacket = unrecognisedOrClarity.filter((d) => d.clarityPacket);
    const pending = withPacket.filter((d) => d.clarityPacket?.customerDecision === 'PENDING').length;
    const approved = withPacket.filter(
      (d) => d.clarityPacket?.customerDecision === 'APPROVED_RECOGNISED'
    ).length;
    const rejected = withPacket.filter(
      (d) => d.clarityPacket?.customerDecision === 'REJECTED_DISPUTED'
    ).length;
    const unsent = unrecognisedOrClarity.filter((d) => !d.clarityPacket).length;
    return { total: unrecognisedOrClarity.length, pending, approved, rejected, unsent };
  }, [unrecognisedOrClarity]);

  const filtered = useMemo(() => {
    return unrecognisedOrClarity
      .filter((d) => {
        if (filter === 'PENDING') return d.clarityPacket?.customerDecision === 'PENDING';
        if (filter === 'APPROVED') return d.clarityPacket?.customerDecision === 'APPROVED_RECOGNISED';
        if (filter === 'REJECTED') return d.clarityPacket?.customerDecision === 'REJECTED_DISPUTED';
        if (filter === 'UNSENT') return !d.clarityPacket;
        return true;
      })
      .slice(0, 40);
  }, [unrecognisedOrClarity, filter]);

  const handleDispatchPacket = async (d: (typeof disputes)[number]) => {
    setSendingId(d.id);
    try {
      const clarityAgent = agents.find((a) => a.id === 'merchant_clarity_agent');
      let runId: string | undefined;
      if (clarityAgent) {
        const run = await agentRunner.runAgent({
          agent: clarityAgent,
          dispute: d,
          rules,
          settings,
          callbacks: { onUpdate: upsertAgentRun },
        });
        runId = run.id;
      }
      attachClarityPacket(d.id, {
        sentAt: settings.simulatedNowIso,
        agentRunId: runId,
        brandName: d.merchantName,
        registeredName: `${d.merchantName} Commerce Pvt. Ltd.`,
        rawDescriptor: d.rawDescriptor,
        address: `${d.merchantCity}, India`,
        mcc: '5999',
        terminalId: 'TID-BRANCH-CLARITY',
        paymentChannel: d.authMethod.replace(/_/g, ' '),
        transactionDateIst: `${new Date(d.transactionDate).toLocaleString('en-IN', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          hour12: true,
          timeZone: 'Asia/Kolkata',
        })} IST`,
        customerDecision: 'PENDING',
      });
      setNotice(`Merchant Clarity Agent dispatched verification packet to ${d.customerName} (${d.caseRef}).`);
    } finally {
      setSendingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-blue-800" />
            Customer Re-Verification Agent Dashboard
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Dedicated Branch Staff monitor for the automated Merchant Clarity Agent communicating
            with customers on unrecognised transaction disputes.
          </p>
        </div>

        <button
          type="button"
          onClick={() => navigate('/email-queue')}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-800 hover:bg-blue-900 text-xs font-semibold text-white"
        >
          Go to Auto-Intake <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {notice && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs text-blue-900 flex items-center justify-between">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-blue-700 font-semibold hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-amber-600" /> Awaiting Customer Decision
          </div>
          <div className="text-2xl font-bold text-amber-700 mt-1 tabular-nums">{stats.pending}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Notification sent to portal</div>
        </div>

        <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 shadow-xs">
          <div className="text-xs font-medium text-emerald-800 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Approved / Recognised
          </div>
          <div className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">{stats.approved}</div>
          <div className="text-[11px] text-emerald-700/80 mt-0.5">Deflected &amp; closed automatically</div>
        </div>

        <div className="rounded-xl border border-red-200 bg-red-50/40 p-4 shadow-xs">
          <div className="text-xs font-medium text-red-800 flex items-center gap-1.5">
            <XCircle className="w-3.5 h-3.5 text-red-600" /> Rejected / Confirmed Dispute
          </div>
          <div className="text-2xl font-bold text-red-700 mt-1 tabular-nums">{stats.rejected}</div>
          <div className="text-[11px] text-red-700/80 mt-0.5">Forwarded to Auto-Intake &amp; Analyst</div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-blue-800" /> Unsent Unrecognised Cases
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">{stats.unsent}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Ready for agent packet dispatch</div>
        </div>
      </div>

      {/* Filter & List */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 shadow-xs">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['ALL', `All (${stats.total})`],
              ['PENDING', `Awaiting Decision (${stats.pending})`],
              ['APPROVED', `Recognised (${stats.approved})`],
              ['REJECTED', `Confirmed Dispute (${stats.rejected})`],
              ['UNSENT', `Unsent (${stats.unsent})`],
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
          {filtered.map((d) => (
            <div key={d.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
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
                  {d.merchantName} ({d.rawDescriptor}) • {d.merchantCity} • {d.authMethod}
                </div>
              </div>

              <div className="shrink-0">
                {d.clarityPacket ? (
                  <span
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                      d.clarityPacket.customerDecision === 'APPROVED_RECOGNISED'
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : d.clarityPacket.customerDecision === 'REJECTED_DISPUTED'
                        ? 'bg-red-50 text-red-700 border-red-200'
                        : 'bg-amber-50 text-amber-800 border-amber-200'
                    }`}
                  >
                    {d.clarityPacket.customerDecision.replace(/_/g, ' ')}
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={sendingId === d.id}
                    onClick={() => handleDispatchPacket(d)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-blue-800 hover:bg-blue-900 disabled:opacity-50 text-white text-[11px] font-semibold"
                  >
                    <Send className="w-3 h-3" />
                    {sendingId === d.id ? 'Sending...' : 'Dispatch Clarity Agent'}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
