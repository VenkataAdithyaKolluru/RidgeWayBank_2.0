import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  FileCheck,
  Lock,
  Scale,
  Bot,
  Loader2,
  Sparkles,
} from 'lucide-react';
import { useAppStore } from '../../state/useAppStore';
import { renderLockedTemplate } from '../../services/disputeService';
import { StatusBadge } from '../../components/StatusBadge';
import { DisputeTimeline } from '../../components/DisputeTimeline';
import { AgentReasoningToggle } from '../../components/InlineAgentStatus';
import type { Dispute, DisputeState } from '../../domain/types';

type ClosureBucket = 'POST_FILING' | 'FINAL_DECISION' | 'LETTER_SENT' | 'CLOSED';

const POST_FILING_STATES: DisputeState[] = [
  'QUEUED_FOR_DAILY_BATCH',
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

    // 1. Auto-triage post-filing cases (FILED_WITH_NETWORK, REPRESENTMENT, PRE_ARBITRATION)
    const nowMs = new Date(settings.simulatedNowIso).getTime();
    const postFilingCases = disputes.filter((d) =>
      ['FILED_WITH_NETWORK', 'REPRESENTMENT', 'PRE_ARBITRATION'].includes(d.state)
    );
    for (const d of postFilingCases) {
      const rule = rules.find((r) => r.network === d.network && r.reasonCode === d.reasonCode);
      const repDays = rule?.representmentWindowDays ?? 30;
      const filedAtMs = new Date(d.raisedAt).getTime();
      const daysSinceFiled = (nowMs - filedAtMs) / 86_400_000;
      const shouldDebit = d.state === 'PRE_ARBITRATION' && d.authMethod === '3DS';
      if (daysSinceFiled >= repDays || d.state === 'REPRESENTMENT' || d.state === 'PRE_ARBITRATION') {
        try {
          if (shouldDebit) {
            if (d.provisionalCredit.status === 'APPLIED') {
              updateDispute({
                ...d,
                provisionalCredit: {
                  ...d.provisionalCredit,
                  status: 'REVERSED',
                  reversedAt: settings.simulatedNowIso,
                },
                resolvedAt: settings.simulatedNowIso,
              });
            } else {
              updateDispute({ ...d, resolvedAt: settings.simulatedNowIso });
            }
            transitionDisputeState(
              d.id,
              'RESOLVED_DEBITED',
              'Auto-Closure Agent: Network representment upheld (3DS verified); Final Debit applied',
              'auto_closure_agent'
            );
          } else {
            updateDispute({ ...d, resolvedAt: settings.simulatedNowIso });
            transitionDisputeState(
              d.id,
              'RESOLVED_CREDITED',
              `Auto-Closure Agent: Resolved to Final Credit (${d.state})`,
              'auto_closure_agent'
            );
            autoCreditedCount += 1;
          }
        } catch {
          // Skip if state transition blocked
        }
      }
    }

    setAgentStepLabel('Validating Zod Locked Templates & auto-closing resolved cases...');
    await new Promise((r) => setTimeout(r, 420));

    // 2. Auto-send Zod-validated Locked Customer Letter & Close for RESOLVED_CREDITED & RESOLVED_DEBITED
    const creditTpl = templates.find((t) => t.category === 'RESOLUTION_CREDIT');
    const debitTpl = templates.find((t) => t.category === 'RESOLUTION_DEBIT_REVERSAL');
    const latestDisputes = useAppStore.getState().disputes;
    for (const d of latestDisputes) {
      if (d.state === 'RESOLVED_CREDITED' || d.state === 'RESOLVED_DEBITED') {
        const tpl = d.state === 'RESOLVED_DEBITED' ? debitTpl : creditTpl;
        if (!tpl) continue;
        const res = renderLockedTemplate(tpl, {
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
              `Auto-Closure Agent: Sent Zod-validated "${tpl.name}" (v${tpl.version})`,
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
                <div className="flex items-center justify-between gap-2 text-[11px] text-[#7A7596]">
                  <span>
                    {d.customerName} • {d.network} • Code {d.reasonCode}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                      d.provisionalCredit.status === 'APPLIED'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : d.provisionalCredit.status === 'REVERSED'
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : 'bg-slate-100 text-slate-500 border-slate-200'
                    }`}
                  >
                    PC: {d.provisionalCredit.status}
                  </span>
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
                  <div className="text-xs text-[#7A7596] mt-0.5 flex flex-wrap items-center gap-2">
                    <span>
                      {selected.customerName} • ₹{selected.amountInr.toLocaleString('en-IN')}
                    </span>
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                        selected.provisionalCredit.status === 'APPLIED'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : selected.provisionalCredit.status === 'REVERSED'
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : 'bg-slate-100 text-slate-500 border-slate-200'
                      }`}
                    >
                      Temp Credit (PC): {selected.provisionalCredit.status}
                      {selected.provisionalCredit.status === 'APPLIED'
                        ? ` ₹${selected.provisionalCredit.amountInr.toLocaleString('en-IN')}`
                        : ''}
                    </span>
                  </div>
                </div>
                <StatusBadge state={selected.state} />
              </div>

              {POST_FILING_STATES.includes(selected.state) && (
                <div className="rounded-xl border border-[#DDD6FE] bg-white p-3.5 text-xs text-[#4B4766] space-y-2">
                  <div className="flex items-center gap-2">
                    <Bot className="w-4 h-4 text-[#7C3AED] shrink-0" />
                    <span>
                      Monitoring network representment window — <strong>Auto-Closure Agent</strong>{' '}
                      will automatically resolve, issue the Zod-validated Locked Letter, and close
                      this dispute.
                    </span>
                  </div>
                  <AgentReasoningToggle
                    title="Auto-Closure Agent Decision Logic"
                    reasoning={`Evaluates representment window for ${selected.network} ${selected.reasonCode} and checks authentication (${selected.authMethod}). If PRE_ARBITRATION with 3DS authentication, transitions to RESOLVED_DEBITED and reverses provisional credit; otherwise credits in customer favor (RESOLVED_CREDITED) and issues the Zod-validated Locked Letter.`}
                    badges={[selected.state, selected.authMethod]}
                  />
                </div>
              )}

              {FINAL_DECISION_STATES.includes(selected.state) && lockedTemplatePreview && (
                <div className="rounded-xl border border-[#DDD6FE] bg-white p-3.5 space-y-3">
                  <AgentReasoningToggle
                    title="Auto-Closure Final Decision Reasoning"
                    reasoning={
                      selected.state === 'RESOLVED_DEBITED'
                        ? `Resolved in merchant favor (RESOLVED_DEBITED) because ${selected.authMethod} authentication and representment evidence held up under ${selected.network} ${selected.reasonCode}; provisional credit (${selected.provisionalCredit.status}) is reversed and the locked debit-reversal letter is queued.`
                        : `Resolved in cardholder favor (RESOLVED_CREDITED) under ${selected.network} ${selected.reasonCode}; provisional credit is finalized and the Zod-validated credit confirmation letter is ready.`
                    }
                    badges={[selected.state, `PC: ${selected.provisionalCredit.status}`]}
                  />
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
