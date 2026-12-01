import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  FileCheck,
  Lock,
  MailCheck,
  ArrowRight,
  Scale,
  Archive,
} from 'lucide-react';
import { useAppStore } from '../../state/useAppStore';
import { renderLockedTemplate } from '../../services/disputeService';
import { StatusBadge } from '../../components/StatusBadge';
import { DisputeTimeline } from '../../components/DisputeTimeline';
import type { Dispute, DisputeState } from '../../domain/types';

type ClosureBucket = 'POST_FILING' | 'FINAL_DECISION' | 'LETTER_SENT' | 'CLOSED';

const POST_FILING_STATES: DisputeState[] = [
  'FILED_WITH_NETWORK',
  'REPRESENTMENT',
  'PRE_ARBITRATION',
];
const FINAL_DECISION_STATES: DisputeState[] = ['RESOLVED_CREDITED', 'RESOLVED_DEBITED'];

interface Props {
  onStatusMsg: (msg: string) => void;
}

export const GovernanceClosurePanel: React.FC<Props> = ({ onStatusMsg }) => {
  const { disputes, templates, settings, transitionDisputeState, updateDispute } = useAppStore();
  const [bucket, setBucket] = useState<ClosureBucket>('FINAL_DECISION');
  const [selectedId, setSelectedId] = useState<string>('');

  const counts = useMemo(
    () => ({
      postFiling: disputes.filter((d) => POST_FILING_STATES.includes(d.state)).length,
      finalDecision: disputes.filter((d) => FINAL_DECISION_STATES.includes(d.state)).length,
      letterSent: disputes.filter((d) => d.state === 'CUSTOMER_LETTER_SENT').length,
      closed: disputes.filter((d) => d.state === 'CLOSED').length,
    }),
    [disputes]
  );

  const filtered = useMemo(() => {
    if (bucket === 'POST_FILING') {
      return disputes.filter((d) => POST_FILING_STATES.includes(d.state));
    }
    if (bucket === 'FINAL_DECISION') {
      return disputes.filter((d) => FINAL_DECISION_STATES.includes(d.state));
    }
    if (bucket === 'LETTER_SENT') {
      return disputes.filter((d) => d.state === 'CUSTOMER_LETTER_SENT');
    }
    return disputes.filter((d) => d.state === 'CLOSED');
  }, [disputes, bucket]);

  const selected: Dispute | null =
    filtered.find((d) => d.id === selectedId) ?? filtered[0] ?? null;

  const lockedTemplatePreview = useMemo(() => {
    if (!selected || !FINAL_DECISION_STATES.includes(selected.state)) return null;
    const isDebit = selected.state === 'RESOLVED_DEBITED';
    const tpl = templates.find((t) =>
      isDebit ? t.category === 'RESOLUTION_DEBIT_REVERSAL' : t.category === 'RESOLUTION_CREDIT'
    );
    if (!tpl) return null;
    const rendered = renderLockedTemplate(tpl, {
      dispute_id: selected.caseRef,
      customer_name: selected.customerName,
      approved_amount_inr: String(selected.amountInr),
      reversal_amount_inr: String(selected.provisionalCredit.amountInr || selected.amountInr),
      merchant_name: selected.merchantName,
      decision_date: settings.simulatedNowIso.slice(0, 10),
    });
    return { tpl, rendered };
  }, [selected, templates, settings.simulatedNowIso]);

  const handleResolveOutcome = (outcome: 'RESOLVED_CREDITED' | 'RESOLVED_DEBITED') => {
    if (!selected) return;
    try {
      if (outcome === 'RESOLVED_DEBITED' && selected.provisionalCredit.status === 'APPLIED') {
        updateDispute({
          ...selected,
          provisionalCredit: {
            ...selected.provisionalCredit,
            status: 'REVERSED',
            reversedAt: settings.simulatedNowIso,
          },
          resolvedAt: settings.simulatedNowIso,
        });
      } else {
        updateDispute({
          ...selected,
          resolvedAt: settings.simulatedNowIso,
        });
      }
      transitionDisputeState(
        selected.id,
        outcome,
        outcome === 'RESOLVED_CREDITED'
          ? 'Ops Governance Approver recorded Final Credit (RESOLVED_CREDITED)'
          : 'Ops Governance Approver recorded Final Debit & reversed provisional credit (RESOLVED_DEBITED)'
      );
      setBucket('FINAL_DECISION');
      setSelectedId(selected.id);
      onStatusMsg(
        `${selected.caseRef} resolved as ${outcome}. Ready to send Zod-validated Customer Letter.`
      );
    } catch (err) {
      onStatusMsg(err instanceof Error ? err.message : 'Unable to resolve dispute');
    }
  };

  const handleSendLockedCustomerLetter = () => {
    if (!selected || !lockedTemplatePreview) return;
    if (!lockedTemplatePreview.rendered.ok) {
      onStatusMsg(lockedTemplatePreview.rendered.error ?? 'Locked template validation failed');
      return;
    }
    try {
      transitionDisputeState(
        selected.id,
        'CUSTOMER_LETTER_SENT',
        `Sent Zod-validated Locked Template "${lockedTemplatePreview.tpl.name}" (v${lockedTemplatePreview.tpl.version})`
      );
      setBucket('LETTER_SENT');
      setSelectedId(selected.id);
      onStatusMsg(
        `Customer Letter sent for ${selected.caseRef} using "${lockedTemplatePreview.tpl.name}". Ready to close.`
      );
    } catch (err) {
      onStatusMsg(err instanceof Error ? err.message : 'Unable to send customer letter');
    }
  };

  const handleCloseDispute = () => {
    if (!selected) return;
    try {
      transitionDisputeState(
        selected.id,
        'CLOSED',
        'Ops Governance Approver verified Customer Letter & closed dispute'
      );
      setBucket('CLOSED');
      setSelectedId(selected.id);
      onStatusMsg(`Dispute ${selected.caseRef} is now CLOSED.`);
    } catch (err) {
      onStatusMsg(err instanceof Error ? err.message : 'Unable to close dispute');
    }
  };

  return (
    <div className="rounded-2xl border border-[#E4DFFC] bg-white p-5 space-y-4 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EFEAFF] pb-3">
        <div>
          <h2 className="text-base font-bold text-[#1E1B3A] flex items-center gap-2">
            <Scale className="w-4 h-4 text-[#7C3AED]" />
            Final Credit / Debit → Locked Customer Letter → Closure Pipeline
          </h2>
          <p className="text-xs text-[#7A7596] mt-0.5">
            Complete post-filing resolutions (<code>RESOLVED_CREDITED</code> /{' '}
            <code>RESOLVED_DEBITED</code>), send Zod-validated Compliance Locked Templates (
            <code>CUSTOMER_LETTER_SENT</code>), and close cases (<code>CLOSED</code>).
          </p>
        </div>
      </div>

      {/* Stage Filter Buckets */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        {[
          {
            id: 'POST_FILING' as const,
            label: '1. Filed / Representment',
            sub: 'FILED • REPRESENTMENT • PRE_ARB',
            count: counts.postFiling,
          },
          {
            id: 'FINAL_DECISION' as const,
            label: '2. Final Credit / Debit',
            sub: 'RESOLVED_CREDITED / DEBITED',
            count: counts.finalDecision,
          },
          {
            id: 'LETTER_SENT' as const,
            label: '3. Customer Letter Sent',
            sub: 'CUSTOMER_LETTER_SENT',
            count: counts.letterSent,
          },
          {
            id: 'CLOSED' as const,
            label: '4. Closed Cases',
            sub: 'CLOSED',
            count: counts.closed,
          },
        ].map((tabItem) => (
          <button
            key={tabItem.id}
            type="button"
            onClick={() => {
              setBucket(tabItem.id);
              setSelectedId('');
            }}
            className={`text-left rounded-xl border p-3 transition-all ${
              bucket === tabItem.id
                ? 'border-[#7C3AED] bg-[#F5F3FF] ring-2 ring-[#7C3AED]/15'
                : 'border-[#E4DFFC] bg-[#FAF9FF] hover:border-[#C4B5FD]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#1E1B3A]">{tabItem.label}</span>
              <span className="px-2 py-0.5 rounded-full bg-white border border-[#DDD6FE] text-[#6D28D9] text-[11px] font-bold tabular-nums">
                {tabItem.count}
              </span>
            </div>
            <div className="text-[10px] font-mono text-[#7A7596] mt-1 truncate">{tabItem.sub}</div>
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#DDD6FE] bg-[#FAF9FF] p-8 text-center text-xs text-[#7A7596]">
          No disputes currently in this post-filing stage.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Case List */}
          <div className="lg:col-span-5 space-y-2 max-h-[460px] overflow-y-auto pr-1">
            {filtered.map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => setSelectedId(d.id)}
                className={`w-full text-left rounded-xl border p-3 space-y-1 transition-all ${
                  selected?.id === d.id
                    ? 'border-[#7C3AED] bg-[#F5F3FF]/70 ring-1 ring-[#7C3AED]/20'
                    : 'border-[#E4DFFC] bg-white hover:border-[#C4B5FD]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-mono font-bold text-[#6D28D9]">{d.caseRef}</span>
                  <StatusBadge state={d.state} />
                </div>
                <div className="text-xs font-bold text-[#1E1B3A] tabular-nums">
                  {d.merchantName} — ₹{d.amountInr.toLocaleString('en-IN')}
                </div>
                <div className="text-[11px] text-[#7A7596]">
                  {d.customerName} • {d.network} • Code {d.reasonCode}
                </div>
              </button>
            ))}
          </div>

          {/* Detail & Resolution Actions */}
          {selected && (
            <div className="lg:col-span-7 rounded-xl border border-[#E4DFFC] bg-[#FAF9FF] p-4 space-y-3.5">
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#E4DFFC] pb-2.5">
                <div>
                  <div className="text-sm font-bold text-[#1E1B3A]">
                    {selected.caseRef} — {selected.merchantName}
                  </div>
                  <div className="text-xs text-[#7A7596]">
                    {selected.customerName} • ₹{selected.amountInr.toLocaleString('en-IN')} • PC:{' '}
                    {selected.provisionalCredit.status}
                  </div>
                </div>
                <StatusBadge state={selected.state} />
              </div>

              {/* Step 1: Post-Filing -> Final Credit or Debit */}
              {POST_FILING_STATES.includes(selected.state) && (
                <div className="rounded-xl border border-[#DDD6FE] bg-white p-3.5 space-y-2.5">
                  <div className="text-xs font-bold text-[#1E1B3A]">
                    Post-Filing / Representment Decision
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {selected.state === 'FILED_WITH_NETWORK' && (
                      <button
                        type="button"
                        onClick={() => {
                          transitionDisputeState(
                            selected.id,
                            'REPRESENTMENT',
                            'Merchant submitted representment package'
                          );
                          onStatusMsg(`Moved ${selected.caseRef} to REPRESENTMENT.`);
                        }}
                        className="px-3 py-1.5 rounded-full border border-[#DDD6FE] bg-[#F5F3FF] hover:bg-[#EDE9FE] text-[#6D28D9] text-xs font-semibold"
                      >
                        Move to Representment
                      </button>
                    )}
                    {selected.state === 'REPRESENTMENT' && (
                      <button
                        type="button"
                        onClick={() => {
                          transitionDisputeState(
                            selected.id,
                            'PRE_ARBITRATION',
                            'Escalated to Pre-Arbitration by Ops Governance Approver'
                          );
                          onStatusMsg(`Escalated ${selected.caseRef} to PRE_ARBITRATION.`);
                        }}
                        className="px-3 py-1.5 rounded-full border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-semibold"
                      >
                        Escalate to Pre-Arbitration
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleResolveOutcome('RESOLVED_CREDITED')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Final Credit (RESOLVED_CREDITED)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleResolveOutcome('RESOLVED_DEBITED')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-red-600 hover:bg-red-700 text-white text-xs font-semibold"
                    >
                      Final Debit (RESOLVED_DEBITED)
                    </button>
                  </div>
                </div>
              )}

              {/* Step 2: Final Credit / Debit -> Zod-Validated Locked Template Customer Letter */}
              {FINAL_DECISION_STATES.includes(selected.state) && lockedTemplatePreview && (
                <div className="rounded-xl border border-[#DDD6FE] bg-white p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold text-[#1E1B3A] flex items-center gap-1.5">
                      <FileCheck className="w-4 h-4 text-[#7C3AED]" />
                      {lockedTemplatePreview.tpl.name} (v{lockedTemplatePreview.tpl.version})
                    </div>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold">
                      <Lock className="w-3 h-3" /> Zod-Validated • Approved by{' '}
                      {lockedTemplatePreview.tpl.approvedBy}
                    </span>
                  </div>

                  {lockedTemplatePreview.rendered.ok ? (
                    <div className="rounded-lg border border-[#E4DFFC] bg-[#FAF9FF] p-3 space-y-1.5 text-xs">
                      <div className="font-semibold text-[#1E1B3A]">
                        Subject: {lockedTemplatePreview.rendered.renderedSubject}
                      </div>
                      <pre className="whitespace-pre-wrap font-sans text-[#4B4766] leading-relaxed">
                        {lockedTemplatePreview.rendered.renderedBody}
                      </pre>
                    </div>
                  ) : (
                    <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5">
                      {lockedTemplatePreview.rendered.error}
                    </div>
                  )}

                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={!lockedTemplatePreview.rendered.ok}
                      onClick={handleSendLockedCustomerLetter}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-50 text-white text-xs font-semibold"
                    >
                      <MailCheck className="w-3.5 h-3.5" />
                      Send Locked Customer Letter (CUSTOMER_LETTER_SENT)
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {/* Step 3: Customer Letter Sent -> Close Dispute */}
              {selected.state === 'CUSTOMER_LETTER_SENT' && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-emerald-900">
                    <div className="font-bold">Locked Customer Letter Sent</div>
                    <div className="text-emerald-800 mt-0.5">
                      Ready for final sign-off and archival closure.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleCloseDispute}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-xs font-semibold"
                  >
                    <Archive className="w-3.5 h-3.5" /> Close Dispute (CLOSED)
                  </button>
                </div>
              )}

              {selected.state === 'CLOSED' && (
                <div className="rounded-xl border border-[#E4DFFC] bg-white p-3 text-xs text-[#4B4766] flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    Case <strong>{selected.caseRef}</strong> completed full lifecycle through Customer
                    Letter &amp; Closure.
                  </span>
                </div>
              )}

              <details className="rounded-xl border border-[#E4DFFC] bg-white p-2.5 text-xs">
                <summary className="cursor-pointer font-semibold text-[#6D28D9]">
                  View Full Audit Timeline ({selected.timeline.length} events)
                </summary>
                <div className="mt-2">
                  <DisputeTimeline dispute={selected} />
                </div>
              </details>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
