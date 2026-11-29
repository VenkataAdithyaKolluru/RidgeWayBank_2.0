import React from 'react';
import { Clock, ShieldAlert, CheckCircle2, AlertTriangle } from 'lucide-react';
import type { Dispute, NetworkRule } from '../domain/types';
import { evaluateDualClocks } from '../domain/deadlines';

export const DualClockCard: React.FC<{
  dispute: Dispute;
  nowIso: string;
  rules: NetworkRule[];
}> = ({ dispute, nowIso, rules }) => {
  const clocks = evaluateDualClocks(dispute, nowIso, rules);

  const alertColors = {
    NONE: 'border-slate-200 bg-slate-50/70',
    AMBER: 'border-amber-300 bg-amber-50/70',
    RED: 'border-red-300 bg-red-50/70',
    MISSED: 'border-red-400 bg-red-50',
  }[clocks.networkAlert];

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
      {/* Clock 1: Network Filing Clock */}
      <div className={`rounded-lg border p-3.5 ${alertColors}`}>
        <div className="flex items-center justify-between mb-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-blue-800" />
            Clock 1: Network Filing ({dispute.network})
          </span>
          {clocks.networkFilingStopped ? (
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
              Filed / Queued
            </span>
          ) : (
            <span
              className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${
                clocks.networkAlert === 'MISSED'
                  ? 'bg-red-100 text-red-800 border-red-300'
                  : clocks.networkAlert === 'RED'
                  ? 'bg-red-50 text-red-700 border-red-200'
                  : clocks.networkAlert === 'AMBER'
                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                  : 'bg-white text-slate-600 border-slate-200'
              }`}
            >
              {clocks.networkAlert === 'NONE' ? 'ON TRACK' : clocks.networkAlert}
            </span>
          )}
        </div>
        <div className="text-sm font-semibold text-slate-900 tabular-nums">
          Cut-off: {clocks.networkDeadlineDate} 17:00 IST
        </div>
        <div className="text-xs text-slate-600 mt-1 tabular-nums">
          {clocks.networkFilingStopped
            ? 'Network filing clock stopped.'
            : clocks.hoursToCutoff > 0
            ? `${clocks.hoursToCutoff}h remaining until daily batch cut-off`
            : `Missed cut-off by ${Math.abs(clocks.hoursToCutoff)}h — Write-off exposure: ₹${dispute.amountInr.toLocaleString('en-IN')}`}
        </div>
      </div>

      {/* Clock 2: RBI Statutory Protection Clock */}
      <div
        className={`rounded-lg border p-3.5 ${
          clocks.rbiCompensationFlag || clocks.rbiProvisionalCreditBreached
            ? 'border-red-300 bg-red-50/70'
            : clocks.rbiProvisionalCreditWatchlist || clocks.rbiResolutionWatchlist
            ? 'border-amber-300 bg-amber-50/70'
            : 'border-slate-200 bg-slate-50/70'
        }`}
      >
        <div className="flex items-center justify-between mb-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
            <ShieldAlert className="w-3.5 h-3.5 text-blue-800" />
            Clock 2: RBI Statutory SLA
          </span>
          <span
            className={`text-[11px] font-medium px-2 py-0.5 rounded border ${
              clocks.reportedWithin3WorkingDays
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-white text-slate-600 border-slate-200'
            }`}
          >
            {clocks.reportedWithin3WorkingDays ? '<= 3d Zero-Liability' : '> 3d Reported'}
          </span>
        </div>

        <div className="flex items-center justify-between text-xs mt-1">
          <span className="text-slate-600">Shadow Reversal (T+10):</span>
          {clocks.rbiProvisionalCreditStopped ? (
            <span className="text-emerald-700 flex items-center gap-1 font-semibold">
              <CheckCircle2 className="w-3.5 h-3.5" /> Stopped (PC {dispute.provisionalCredit.status})
            </span>
          ) : (
            <span
              className={`font-semibold tabular-nums ${
                clocks.rbiProvisionalCreditBreached
                  ? 'text-red-700'
                  : clocks.rbiProvisionalCreditWatchlist
                  ? 'text-amber-700'
                  : 'text-slate-800'
              }`}
            >
              {clocks.rbiProvisionalCreditHoursRemaining > 0
                ? `${Math.round(clocks.rbiProvisionalCreditHoursRemaining)}h left`
                : 'BREACHED'}
            </span>
          )}
        </div>

        <div className="flex items-center justify-between text-xs mt-1.5">
          <span className="text-slate-600">Final Resolution (T+90):</span>
          <span
            className={`font-semibold flex items-center gap-1 tabular-nums ${
              clocks.rbiCompensationFlag
                ? 'text-red-700'
                : clocks.rbiResolutionWatchlist
                ? 'text-amber-700'
                : 'text-slate-800'
            }`}
          >
            {clocks.rbiCompensationFlag && <AlertTriangle className="w-3.5 h-3.5" />}
            {clocks.rbiCompensationFlag
              ? 'BREACHED (Compensation Flag)'
              : `${Math.max(0, Math.round(clocks.rbiResolutionDaysRemaining))}d remaining (Day ${Math.round(clocks.daysSinceRaised)})`}
          </span>
        </div>
      </div>
    </div>
  );
};
