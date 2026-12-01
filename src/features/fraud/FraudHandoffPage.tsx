import React, { useMemo, useState } from 'react';
import {
  ShieldAlert,
  CheckCircle2,
  MailWarning,
  ArrowLeftCircle,
  FileWarning,
  Bot,
  Sparkles,
} from 'lucide-react';
import { useAppStore } from '../../state/useAppStore';
import { StatusBadge } from '../../components/StatusBadge';
import { DisputeTimeline } from '../../components/DisputeTimeline';
import { DualClockCard } from '../../components/DualClockCard';
import type { Dispute } from '../../domain/types';

interface FraudTradeOffSuggestion {
  recommendation: 'ESCALATE_FRAUD' | 'CLEAR_TO_DISPUTE';
  confidencePct: number;
  headline: string;
  tradeOffSummary: string;
  rationale: string;
}

function evaluateFraudTradeOffAgent(d: Dispute): FraudTradeOffSuggestion {
  const highRiskAuth = d.cardInPossession === 'NO';
  const highAmount = d.amountInr >= 40000;
  const velocityOrCompromise =
    (d.fraudHandoffReason ?? '').toLowerCase().includes('compromise') ||
    (d.fraudHandoffReason ?? '').toLowerCase().includes('velocity') ||
    d.category === 'FRAUD_UNAUTHORISED';

  if (highRiskAuth || (velocityOrCompromise && highAmount)) {
    return {
      recommendation: 'ESCALATE_FRAUD',
      confidencePct: highRiskAuth && velocityOrCompromise ? 94 : 89,
      headline: 'Recommend: Prepare Fraud Handoff (Escalate & Protect Card)',
      tradeOffSummary: `Fraud exposure ₹${d.amountInr.toLocaleString('en-IN')} outweighs chargeback representment odds (${d.authMethod}, card in possession: ${d.cardInPossession}).`,
      rationale: `Fraud Trade-Off Agent recommends escalation: ${d.authMethod} auth, card possession ${d.cardInPossession}, exposure ₹${d.amountInr.toLocaleString('en-IN')}.`,
    };
  }

  return {
    recommendation: 'CLEAR_TO_DISPUTE',
    confidencePct: d.authMethod === '3DS' || d.cardInPossession === 'YES' ? 91 : 84,
    headline: 'Recommend: Clear & Return to Dispute Queue',
    tradeOffSummary: `Card in possession (${d.cardInPossession}) with ${d.authMethod} auth favors standard network chargeback recovery over card-block friction.`,
    rationale: `Fraud Trade-Off Agent recommends clearing to Dispute Queue: ${d.authMethod} auth, card possession ${d.cardInPossession}, standard recovery path preferred.`,
  };
}

export const FraudHandoffPage: React.FC = () => {
  const {
    disputes,
    emailQueue,
    rules,
    settings,
    updateDispute,
    transitionDisputeState,
    updateEmailQueueItem,
  } = useAppStore();

  const handoffs = disputes.filter((d) => d.state === 'FRAUD_HANDOFF');
  const riskyEmails = emailQueue.filter((e) => e.status === 'BLOCKED' || e.isAdversarial);

  const [tab, setTab] = useState<'DISPUTES' | 'EMAILS'>('DISPUTES');
  const [selectedId, setSelectedId] = useState(handoffs[0]?.id ?? '');
  const [noteInput, setNoteInput] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  const selected = handoffs.find((d) => d.id === selectedId) ?? handoffs[0] ?? null;
  const tradeOffSuggestion = useMemo(
    () => (selected ? evaluateFraudTradeOffAgent(selected) : null),
    [selected]
  );

  const handleConfirmFraud = () => {
    if (!selected) return;
    const note = noteInput.trim() || 'Fraud Risk confirmed card compromise & escalated.';
    updateDispute({
      ...selected,
      notes: [...selected.notes, `[FRAUD RISK] ${note}`],
      fraudHandoffReason: note,
    });
    setNoteInput('');
    setNotice(`Fraud Handoff Prepared for ${selected.caseRef} (simulated Fraud Risk integration).`);
  };

  const handleReturnToDisputeQueue = () => {
    if (!selected) return;
    transitionDisputeState(
      selected.id,
      'CATEGORISED',
      noteInput.trim() || 'Cleared by Fraud Risk — returned to Dispute Queue'
    );
    setNoteInput('');
    setNotice(`Cleared ${selected.caseRef} and returned to Dispute Queue (CATEGORISED).`);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-red-600" />
            Fraud Risk — Risky Disputes &amp; Blocked Emails
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Investigate <code>FRAUD_HANDOFF</code> disputes and Guardrail-blocked adversarial emails,
            confirm fraud escalations, or return cleared cases to the Dispute Queue.
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setTab('DISPUTES')}
            className={`px-3 py-1.5 rounded-md font-semibold ${
              tab === 'DISPUTES' ? 'bg-white text-red-700 shadow-xs' : 'text-slate-600'
            }`}
          >
            Fraud Disputes ({handoffs.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('EMAILS')}
            className={`px-3 py-1.5 rounded-md font-semibold ${
              tab === 'EMAILS' ? 'bg-white text-red-700 shadow-xs' : 'text-slate-600'
            }`}
          >
            Risky / Blocked Emails ({riskyEmails.length})
          </button>
        </div>
      </div>

      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs text-emerald-900 flex items-center justify-between">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-emerald-700 font-semibold hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {tab === 'EMAILS' ? (
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 shadow-xs">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <MailWarning className="w-4 h-4 text-red-600" />
            Guardrail-Flagged &amp; Adversarial Emails
          </h2>
          {riskyEmails.length === 0 ? (
            <div className="text-xs text-slate-500 py-6 text-center">
              No risky or blocked emails currently flagged.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {riskyEmails.map((em) => (
                <div key={em.id} className="py-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-xs font-bold text-slate-900">{em.subject}</span>
                      <span className="text-xs text-slate-500 ml-2">({em.senderEmail})</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-red-50 text-red-700 border border-red-200 text-[10px] font-bold">
                        {em.status}
                      </span>
                      {em.status !== 'BLOCKED' && (
                        <button
                          type="button"
                          onClick={() => {
                            updateEmailQueueItem(em.id, {
                              status: 'BLOCKED',
                              blockReason: 'Quarantined by Fraud Risk',
                            });
                            setNotice(`Quarantined risky email "${em.subject}".`);
                          }}
                          className="px-2.5 py-1 rounded bg-red-600 hover:bg-red-700 text-white text-[11px] font-semibold"
                        >
                          Quarantine
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                    {em.body}
                  </div>
                  {em.blockReason && (
                    <div className="text-[11px] text-red-700 font-medium flex items-center gap-1">
                      <FileWarning className="w-3.5 h-3.5" /> {em.blockReason}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      ) : handoffs.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          No FRAUD_HANDOFF cases currently in queue.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 space-y-2 max-h-[75vh] overflow-y-auto pr-1">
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
                    Handoff Reason:{' '}
                    {selected.fraudHandoffReason ?? 'Suspicious velocity / card compromise'}
                  </p>
                </div>
                <StatusBadge state={selected.state} />
              </div>

              <DualClockCard dispute={selected} nowIso={settings.simulatedNowIso} rules={rules} />

              {/* Fraud Trade-Off Agent Suggestion */}
              {tradeOffSuggestion && (
                <div className="rounded-xl border border-purple-200 bg-purple-50/70 p-3.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold text-purple-950 flex items-center gap-1.5">
                      <Bot className="w-4 h-4 text-purple-700" />
                      Fraud Trade-Off Agent Suggestion
                    </div>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white border border-purple-200 text-purple-800 text-[11px] font-bold tabular-nums">
                      <Sparkles className="w-3 h-3 text-purple-600" />
                      {tradeOffSuggestion.confidencePct}% confidence
                    </span>
                  </div>
                  <div className="text-xs font-semibold text-slate-900">
                    {tradeOffSuggestion.headline}
                  </div>
                  <p className="text-xs text-slate-700">{tradeOffSuggestion.tradeOffSummary}</p>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => setNoteInput(tradeOffSuggestion.rationale)}
                      className="px-2.5 py-1 rounded-lg bg-purple-700 hover:bg-purple-800 text-white text-[11px] font-semibold"
                    >
                      Use Agent Rationale
                    </button>
                  </div>
                </div>
              )}

              {/* Fraud Risk Actions */}
              <div className="rounded-lg border border-red-200 bg-red-50/40 p-3.5 space-y-2.5">
                <div className="text-xs font-bold text-red-900">
                  Fraud Risk Investigation Decision
                </div>
                <input
                  type="text"
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder="Enter fraud investigation note or clearance justification..."
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-800"
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleConfirmFraud}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-xs font-semibold text-white"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> Prepare Fraud Handoff
                  </button>
                  <button
                    type="button"
                    onClick={handleReturnToDisputeQueue}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-300 text-xs font-semibold text-slate-800"
                  >
                    <ArrowLeftCircle className="w-3.5 h-3.5" /> Clear &amp; Return to Dispute Queue
                  </button>
                </div>
              </div>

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
