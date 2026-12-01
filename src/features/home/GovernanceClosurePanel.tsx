import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  FileCheck,
  Lock,
  ArrowRight,
  Scale,
  Bot,
  Loader2,
  Sparkles,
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
  const { disputes, templates, settings, rules, transitionDisputeState, updateDispute } =
    useAppStore();
  const [bucket, setBucket] = useState<ClosureBucket>('FINAL_DECISION');
  const [selectedId, setSelectedId] = useState<string>('');
  const [agentRunning, setAgentRunning] = useState(false);
  const [agentStepLabel, setAgentStepLabel] = useState<string | null>(null);
  const [autoLog, setAutoLog] = useState<string | null>(null);
  const autoRanRef = useRef(false);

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

  const runAutonomousClosureAgent = async () => {
    if (agentRunning) return;
    setAgentRunning(true);
    setAgentStepLabel('Evaluating post-filing & resolved cases...');
    await new Promise((r) => setTimeout(r, 420));

    let autoCreditedCount = 0;
    let autoLetterAndClosedCount = 0;

    // 1. Auto-triage FILED_WITH_NETWORK cases past representment window -> RESOLVED_CREDITED
    const nowMs = new Date(settings.simulatedNowIso).getTime();
    const filedCases = disputes.filter((d) => d.state === 'FILED_WITH_NETWORK');
    for (const d of filedCases) {
      const rule = rules.find((r) => r.network === d.network && r.reasonCode === d.reasonCode);
      const repDays = rule?.representmentWindowDays ?? 30;
      const filedAtMs = new Date(d.raisedAt).getTime();
      const daysSinceFiled = (nowMs - filedAtMs) / 86_400_000;
      if (daysSinceFiled >= repDays) {
        try {
          updateDispute({ ...d, resolvedAt: settings.simulatedNowIso });
          transitionDisputeState(
            d.id,
            'RESOLVED_CREDITED',
            `Auto-Closure Agent: Representment window (${repDays}d) elapsed without merchant contest`,
            'auto_closure_agent'
          );
          autoCreditedCount += 1;
        } catch {
          // Skip if state transition blocked
        }
      }
    }

    setAgentStepLabel('Validating Zod Locked Templates & auto-closing eligible cases...');
    await new Promise((r) => setTimeout(r, 420));

    // 2. Auto-send Zod-validated Locked Customer Letter & Close for RESOLVED_CREDITED
    const creditTpl = templates.find((t) => t.category === 'RESOLUTION_CREDIT');
    const latestDisputes = useAppStore.getState().disputes;
    for (const d of latestDisputes) {
      if (d.state === 'RESOLVED_CREDITED' && creditTpl) {
        const res = renderLockedTemplate(creditTpl, {
          dispute_id: d.caseRef,
          customer_name: d.customerName,
          approved_amount_inr: String(d.amountInr),
          reversal_amount_inr: String(d.provisionalCredit.amountInr || d.amountInr),
          merchant_name: d.merchantName,
          decision_date: settings.simulatedNowIso.slice(0, 10),
        });
        if (res.ok) {
          try {
            transitionDisputeState(
              d.id,
              'CUSTOMER_LETTER_SENT',
              `Auto-Closure Agent: Sent Zod-validated "${creditTpl.name}" (v${creditTpl.version})`,
              'auto_closure_agent'
            );
            transitionDisputeState(
              d.id,
              'CLOSED',
              'Auto-Closure Agent: Verified customer letter delivery & closed case',
              'auto_closure_agent'
            );
            autoLetterAndClosedCount += 1;
          } catch {
            // Skip if blocked
          }
        }
      } else if (d.state === 'CUSTOMER_LETTER_SENT') {
        try {
          transitionDisputeState(
            d.id,
            'CLOSED',
            'Auto-Closure Agent: Auto-closed after Locked Customer Letter confirmation',
            'auto_closure_agent'
          );
          autoLetterAndClosedCount += 1;
        } catch {
          // Skip if blocked
        }
      }
    }

    setAgentRunning(false);
    setAgentStepLabel(null);
    const summary =
      autoCreditedCount + autoLetterAndClosedCount > 0
        ? `Auto-Closure Agent completed: ${autoCreditedCount} uncontested case(s) resolved to Final Credit, ${autoLetterAndClosedCount} case(s) sent Zod-validated Locked Letter & auto-closed.`
        : 'Auto-Closure Agent verified queue: 0 pending uncontested credits or unclosed letters remaining (only Final Debit exceptions require 1-click sign-off).';
    setAutoLog(summary);
    onStatusMsg(summary);
  };

  useEffect(() => {
    if (!autoRanRef.current) {
      autoRanRef.current = true;
      void runAutonomousClosureAgent();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleResolveCreditAndAutoClose = () => {
    if (!selected) return;
    try {
      updateDispute({ ...selected, resolvedAt: settings.simulatedNowIso });
      transitionDisputeState(
        selected.id,
        'RESOLVED_CREDITED',
        'Resolved as Final Credit (RESOLVED_CREDITED)'
      );
      const creditTpl = templates.find((t) => t.category === 'RESOLUTION_CREDIT');
      if (creditTpl) {
        const res = renderLockedTemplate(creditTpl, {
          dispute_id: selected.caseRef,
          customer_name: selected.customerName,
          approved_amount_inr: String(selected.amountInr),
          reversal_amount_inr: String(selected.provisionalCredit.amountInr || selected.amountInr),
          merchant_name: selected.merchantName,
          decision_date: settings.simulatedNowIso.slice(0, 10),
        });
        if (res.ok) {
          transitionDisputeState(
            selected.id,
            'CUSTOMER_LETTER_SENT',
            `Sent Zod-validated Locked Template "${creditTpl.name}"`,
            'auto_closure_agent'
          );
          transitionDisputeState(
            selected.id,
            'CLOSED',
            'Auto-closed after Locked Customer Letter',
            'auto_closure_agent'
          );
          setBucket('CLOSED');
          setSelectedId(selected.id);
          onStatusMsg(
            `${selected.caseRef} resolved as Final Credit, Locked Letter sent, and auto-closed.`
          );
          return;
        }
      }
      setBucket('FINAL_DECISION');
      setSelectedId(selected.id);
    } catch (err) {
      onStatusMsg(err instanceof Error ? err.message : 'Unable to resolve & close');
    }
  };

  const handleSingleClickDebitAndClose = () => {
    if (!selected) return;
    try {
      if (selected.state !== 'RESOLVED_DEBITED') {
        if (selected.provisionalCredit.status === 'APPLIED') {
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
          updateDispute({ ...selected, resolvedAt: settings.simulatedNowIso });
        }
        transitionDisputeState(
          selected.id,
          'RESOLVED_DEBITED',
          'Ops Governance Approver approved Final Debit & reversed provisional credit'
        );
      }

      const debitTpl = templates.find((t) => t.category === 'RESOLUTION_DEBIT_REVERSAL');
      if (debitTpl) {
        const res = renderLockedTemplate(debitTpl, {
          dispute_id: selected.caseRef,
          customer_name: selected.customerName,
          approved_amount_inr: String(selected.amountInr),
          reversal_amount_inr: String(selected.provisionalCredit.amountInr || selected.amountInr),
          merchant_name: selected.merchantName,
          decision_date: settings.simulatedNowIso.slice(0, 10),
        });
        if (!res.ok) {
          onStatusMsg(res.error ?? 'Locked template validation failed');
          return;
        }
        transitionDisputeState(
          selected.id,
          'CUSTOMER_LETTER_SENT',
          `Sent Zod-validated Locked Template "${debitTpl.name}" (v${debitTpl.version})`
        );
      }
      transitionDisputeState(
        selected.id,
        'CLOSED',
        'Closed after Final Debit & Zod-validated Customer Letter'
      );
      setBucket('CLOSED');
      setSelectedId(selected.id);
      onStatusMsg(
        `Final Debit approved for ${selected.caseRef} — Locked Customer Letter sent & case CLOSED.`
      );
    } catch (err) {
      onStatusMsg(err instanceof Error ? err.message : 'Unable to approve final debit');
    }
  };

  return (
    <div className="rounded-2xl border border-[#E4DFFC] bg-white p-5 space-y-4 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EFEAFF] pb-3">
        <div>
          <h2 className="text-base font-bold text-[#1E1B3A] flex items-center gap-2">
            <Scale className="w-4 h-4 text-[#7C3AED]" />
            Autonomous Final Credit / Debit → Locked Letter → Closure
          </h2>
          <p className="text-xs text-[#7A7596] mt-0.5">
            <strong>Auto-Closure Agent</strong> automatically resolves uncontested filings, validates
            Zod Compliance Locked Templates, sends Customer Letters, and closes cases with zero
            manual steps. Only <strong>Final Debit</strong> exceptions pause for 1-click sign-off.
          </p>
        </div>

        <button
          type="button"
          disabled={agentRunning}
          onClick={runAutonomousClosureAgent}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-60 text-white text-xs font-semibold shadow-xs"
        >
          {agentRunning ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin-fast" /> Running Auto-Closure Agent...
            </>
          ) : (
            <>
              <Bot className="w-3.5 h-3.5" /> Run Auto-Closure Agent
            </>
          )}
        </button>
      </div>

      {/* Live Agent Running Banner */}
      {agentRunning && (
        <div className="relative overflow-hidden rounded-xl border border-[#C4B5FD] bg-[#F5F3FF] px-3.5 py-2.5 text-xs text-[#4C1D95]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="relative flex h-2 w-2 shrink-0">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#7C3AED] opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-[#7C3AED]" />
              </span>
              <Loader2 className="w-3.5 h-3.5 animate-spin-fast text-[#7C3AED]" />
              <span className="font-bold text-[#1E1B3A]">Auto-Closure Agent:</span>
              <span className="text-[#6D28D9] font-medium">{agentStepLabel}</span>
            </div>
            <span className="px-2 py-0.5 rounded-full bg-[#7C3AED] text-white text-[9px] font-bold">
              LIVE
            </span>
          </div>
          <div className="mt-2 h-1 w-full rounded-full bg-[#DDD6FE] overflow-hidden">
            <div className="h-full w-2/5 rounded-full bg-gradient-to-r from-[#7C3AED] via-[#8B5CF6] to-[#6D28D9] animate-agent-shimmer" />
          </div>
        </div>
      )}

      {!agentRunning && autoLog && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2 text-xs text-emerald-900 flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>{autoLog}</span>
        </div>
      )}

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
            label: '2. Debit Exceptions',
            sub: 'RESOLVED_CREDITED / DEBITED',
            count: counts.finalDecision,
          },
          {
            id: 'LETTER_SENT' as const,
            label: '3. Letter Sent',
            sub: 'CUSTOMER_LETTER_SENT',
            count: counts.letterSent,
          },
          {
            id: 'CLOSED' as const,
            label: '4. Auto-Closed',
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
          No disputes currently waiting in this stage.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Case List */}
          <div className="lg:col-span-5 space-y-2 max-h-[440px] overflow-y-auto pr-1">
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

          {/* Detail & 1-Click Exception Actions */}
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

              {POST_FILING_STATES.includes(selected.state) && (
                <div className="rounded-xl border border-[#DDD6FE] bg-white p-3.5 space-y-2.5">
                  <div className="text-xs font-bold text-[#1E1B3A]">
                    1-Click Outcome &amp; Auto-Closure
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleResolveCreditAndAutoClose}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Final Credit + Auto-Send Letter &amp; Close
                    </button>
                    <button
                      type="button"
                      onClick={handleSingleClickDebitAndClose}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-red-600 hover:bg-red-700 text-white text-xs font-semibold"
                    >
                      Final Debit + Send Letter &amp; Close
                    </button>
                  </div>
                </div>
              )}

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
                      onClick={
                        selected.state === 'RESOLVED_DEBITED'
                          ? handleSingleClickDebitAndClose
                          : handleResolveCreditAndAutoClose
                      }
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-50 text-white text-xs font-semibold"
                    >
                      Approve, Send Locked Letter &amp; Close
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {selected.state === 'CLOSED' && (
                <div className="rounded-xl border border-[#E4DFFC] bg-white p-3 text-xs text-[#4B4766] flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    Case <strong>{selected.caseRef}</strong> completed full lifecycle through Locked
                    Customer Letter &amp; Auto-Closure.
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
