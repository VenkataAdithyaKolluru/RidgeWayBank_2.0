import React from 'react';
import type { DisputeState } from '../domain/types';

const STATE_STYLES: Record<DisputeState, string> = {
  RAISED: 'bg-slate-100 text-slate-700 border-slate-200',
  CATEGORISED: 'bg-blue-50 text-blue-800 border-blue-200',
  PROVISIONAL_CREDIT_DECISION: 'bg-violet-50 text-violet-800 border-violet-200',
  EVIDENCE_GATHERING: 'bg-sky-50 text-sky-800 border-sky-200',
  AWAITING_CUSTOMER_INFO: 'bg-amber-50 text-amber-800 border-amber-200',
  READY_TO_FILE: 'bg-cyan-50 text-cyan-800 border-cyan-200',
  QUEUED_FOR_DAILY_BATCH: 'bg-teal-50 text-teal-800 border-teal-200',
  FILED_WITH_NETWORK: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  REPRESENTMENT: 'bg-orange-50 text-orange-800 border-orange-200',
  PRE_ARBITRATION: 'bg-rose-50 text-rose-800 border-rose-200',
  RESOLVED_CREDITED: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  RESOLVED_DEBITED: 'bg-red-50 text-red-800 border-red-200',
  CUSTOMER_LETTER_SENT: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  CLOSED: 'bg-slate-100 text-slate-500 border-slate-200',
  DEFLECTED_BY_MERCHANT_CLARITY: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  FRAUD_HANDOFF: 'bg-red-50 text-red-800 border-red-200',
};

export const StatusBadge: React.FC<{ state: DisputeState }> = ({ state }) => (
  <span
    className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border tracking-tight ${STATE_STYLES[state]}`}
  >
    {state.replace(/_/g, ' ')}
  </span>
);
