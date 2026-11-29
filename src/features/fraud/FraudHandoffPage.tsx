import React, { useState } from 'react';
import { ShieldAlert, Lock } from 'lucide-react';
import { useAppStore } from '../../state/useAppStore';
import { StatusBadge } from '../../components/StatusBadge';
import { DisputeTimeline } from '../../components/DisputeTimeline';
import { DualClockCard } from '../../components/DualClockCard';

export const FraudHandoffPage: React.FC = () => {
  const { disputes, rules, settings } = useAppStore();
  const handoffs = disputes.filter((d) => d.state === 'FRAUD_HANDOFF');
  const [selectedId, setSelectedId] = useState(handoffs[0]?.id ?? '');
  const selected = handoffs.find((d) => d.id === selectedId) ?? handoffs[0] ?? null;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-red-600" />
            Fraud Risk Analyst — Read-Only Handoff Queue ({handoffs.length})
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Simulated Read-Only Handoff Queue: Fraud Risk Analysts view FRAUD_HANDOFF cases only
            (no external Fraud Risk case-management acknowledgement integrated).
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-white border border-slate-200 text-xs font-medium text-slate-700">
          <Lock className="w-3.5 h-3.5 text-red-600" /> Read-Only Access
        </span>
      </div>

      {handoffs.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          No FRAUD_HANDOFF cases currently in queue.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 space-y-2">
            {handoffs.map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => setSelectedId(d.id)}
                className={`w-full text-left rounded-lg border p-3.5 space-y-1 transition-colors ${
                  selected?.id === d.id
                    ? 'border-red-600 bg-red-50/60 ring-1 ring-red-600/20'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono font-semibold text-red-700">{d.caseRef}</span>
                  <StatusBadge state={d.state} />
                </div>
                <div className="text-sm font-semibold text-slate-900 tabular-nums">
                  {d.merchantName} — ₹{d.amountInr.toLocaleString('en-IN')}
                </div>
                <div className="text-xs text-slate-500">
                  {d.customerName} • {d.maskedPan} • {d.authMethod}
                </div>
              </button>
            ))}
          </div>

          {selected && (
            <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">{selected.caseRef}</h2>
                  <p className="text-xs text-red-700 mt-0.5">
                    Handoff Reason: {selected.fraudHandoffReason ?? 'Suspicious velocity / card compromise'}
                  </p>
                </div>
                <StatusBadge state={selected.state} />
              </div>

              <DualClockCard dispute={selected} nowIso={settings.simulatedNowIso} rules={rules} />

              <div className="pt-2 border-t border-slate-200">
                <DisputeTimeline dispute={selected} />
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
