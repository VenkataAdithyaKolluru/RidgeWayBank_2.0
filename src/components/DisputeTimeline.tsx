import React from 'react';
import { Bot, User, RefreshCw, CheckCircle2, CreditCard } from 'lucide-react';
import type { Dispute } from '../domain/types';
import { StatusBadge } from './StatusBadge';

export const DisputeTimeline: React.FC<{ dispute: Dispute }> = ({ dispute }) => {
  return (
    <div className="space-y-3">
      {/* Provisional Credit Status Banner */}
      <div
        className={`rounded-lg border p-3 flex flex-wrap items-center justify-between gap-2 ${
          dispute.provisionalCredit.status === 'APPLIED'
            ? 'border-emerald-200 bg-emerald-50/70'
            : dispute.provisionalCredit.status === 'REVERSED'
            ? 'border-red-200 bg-red-50/70'
            : 'border-slate-200 bg-slate-50'
        }`}
      >
        <div className="text-xs font-medium text-slate-600 flex items-center gap-1.5">
          <CreditCard className="w-3.5 h-3.5 text-slate-500" />
          Provisional Credit (Shadow Reversal)
        </div>
        {dispute.provisionalCredit.status === 'NONE' && (
          <span className="text-xs font-medium text-slate-500">Not Applied</span>
        )}
        {dispute.provisionalCredit.status === 'APPLIED' && (
          <span className="text-xs font-semibold text-emerald-700 flex items-center gap-1 tabular-nums">
            <CheckCircle2 className="w-3.5 h-3.5" />
            Applied: ₹{dispute.provisionalCredit.amountInr.toLocaleString('en-IN')}
          </span>
        )}
        {dispute.provisionalCredit.status === 'REVERSED' && (
          <span className="text-xs font-semibold text-red-700 flex items-center gap-1 tabular-nums">
            <RefreshCw className="w-3.5 h-3.5" />
            Reversed: ₹{dispute.provisionalCredit.amountInr.toLocaleString('en-IN')} on{' '}
            {dispute.provisionalCredit.reversedAt?.slice(0, 10)}
          </span>
        )}
      </div>

      {/* Events */}
      <ol className="relative border-l border-slate-200 ml-3 space-y-4">
        {dispute.timeline.map((evt) => (
          <li key={evt.id} className="ml-5">
            <span
              className={`absolute -left-2.5 flex h-5 w-5 items-center justify-center rounded-full border ${
                evt.agentRunId
                  ? 'bg-blue-50 border-blue-300'
                  : 'bg-white border-slate-300'
              }`}
            >
              {evt.agentRunId ? (
                <Bot className="w-3 h-3 text-blue-800" />
              ) : (
                <User className="w-3 h-3 text-slate-500" />
              )}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge state={evt.toState} />
              <span className="text-xs text-slate-500">
                {new Date(evt.timestamp).toLocaleString('en-IN', {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })}
              </span>
            </div>
            <p className="text-sm text-slate-800 mt-1">{evt.reason}</p>
            <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap gap-3">
              <span>
                Actor: {evt.actorName} ({evt.actorRole.replace(/_/g, ' ')})
              </span>
              {evt.agentRunId && (
                <span className="font-mono text-blue-700">Run: {evt.agentRunId}</span>
              )}
              {evt.metadata?.provisionalCreditReversedInr && (
                <span className="text-red-700 font-medium flex items-center gap-1 tabular-nums">
                  <RefreshCw className="w-3 h-3" />
                  PC Reversal: ₹
                  {Number(evt.metadata.provisionalCreditReversedInr).toLocaleString('en-IN')}
                </span>
              )}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
};
