import React, { useMemo, useState, useCallback } from 'react';
import {
  Bot,
  CheckCircle2,
  FileText,
  Mail,
  Send,
  ShieldAlert,
  AlertTriangle,
  Search,
  RefreshCw,
  Loader2,
  ArrowRight,
  CreditCard,
  ClipboardList,
} from 'lucide-react';
import { useAppStore } from '../../state/useAppStore';
import { StatusBadge } from '../../components/StatusBadge';
import { DualClockCard } from '../../components/DualClockCard';
import { DisputeTimeline } from '../../components/DisputeTimeline';
import { AgentRecommendationCard } from '../../components/AgentRecommendationCard';
import { InlineAgentStatus } from '../../components/InlineAgentStatus';
import { AnalystSequentialPipeline } from './AnalystSequentialPipeline';
import { SupervisorWorkbench } from './SupervisorWorkbench';
import { evaluateDualClocks, isOnRbiBreachWatchlist } from '../../domain/deadlines';
import { isAutoBatchEligibleReasonCode } from '../../domain/reasonCodes';
import { evaluateProvisionalCreditTier, hasPermission } from '../../domain/permissions';
import { getMissingEvidence, isEvidenceComplete } from '../../domain/stateMachine';
import { disputeService, renderLockedTemplate } from '../../services/disputeService';
import { agentRunner } from '../../services/agentRunner';
import type { EvidenceType } from '../../domain/types';

type QueueFilter =
  | 'ALL'
  | 'NEEDS_PC'
  | 'RBI_WATCHLIST'
  | 'DEADLINE_ALERTS'
  | 'AWAITING_INFO'
  | 'READY_TO_FILE'
  | 'REVIEW_QUEUE';

const Spinner: React.FC<{ className?: string }> = ({ className = 'w-3.5 h-3.5' }) => (
  <Loader2 className={`${className} animate-spin-fast`} />
);

const ActionBtn: React.FC<{
  onClick: () => void;
  disabled?: boolean;
  loading?: boolean;
  variant?: 'primary' | 'success' | 'danger' | 'warning' | 'ghost' | 'violet' | 'cyan' | 'teal' | 'orange' | 'rose';
  icon?: React.ReactNode;
  children: React.ReactNode;
}> = ({ onClick, disabled, loading, variant = 'primary', icon, children }) => {
  const base =
    'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors duration-150 select-none';
  const disabledCls = disabled || loading ? 'opacity-50 cursor-not-allowed pointer-events-none' : 'cursor-pointer';

  const variants: Record<string, string> = {
    primary: 'bg-blue-800 hover:bg-blue-900 text-white border border-blue-900/20',
    success: 'bg-emerald-700 hover:bg-emerald-800 text-white border border-emerald-800/20',
    danger: 'bg-red-700 hover:bg-red-800 text-white border border-red-800/20',
    warning: 'bg-amber-600 hover:bg-amber-700 text-white border border-amber-700/20',
    ghost: 'bg-white hover:bg-slate-50 text-slate-700 border border-slate-300',
    violet: 'bg-blue-800 hover:bg-blue-900 text-white border border-blue-900/20',
    cyan: 'bg-sky-700 hover:bg-sky-800 text-white border border-sky-800/20',
    teal: 'bg-teal-700 hover:bg-teal-800 text-white border border-teal-800/20',
    orange: 'bg-orange-600 hover:bg-orange-700 text-white border border-orange-700/20',
    rose: 'bg-red-50 hover:bg-red-100 text-red-800 border border-red-200',
  };

  return (
    <button
      type="button"
      disabled={disabled || loading}
      onClick={onClick}
      className={`${base} ${variants[variant] ?? variants.primary} ${disabledCls}`}
    >
      {loading ? <Spinner /> : icon}
      {children}
    </button>
  );
};

const AgentAssistBtn: React.FC<{
  agentId: string;
  label: string;
  icon: React.ReactNode;
  loading: boolean;
  onClick: (id: string) => void;
  highlight?: boolean;
}> = ({ agentId, label, icon, loading, onClick, highlight }) => (
  <button
    type="button"
    disabled={loading}
    onClick={() => onClick(agentId)}
    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border text-xs font-medium transition-colors duration-150
      ${loading ? 'opacity-60 cursor-wait' : 'cursor-pointer'}
      ${
        highlight
          ? 'bg-blue-50 hover:bg-blue-100 border-blue-200 text-blue-900'
          : 'bg-white hover:bg-slate-50 border-slate-300 text-slate-700'
      }
    `}
  >
    {loading ? <Spinner className="w-3.5 h-3.5 text-blue-800" /> : icon}
    <span>{label}</span>
    {loading && <span className="ml-1 text-[10px] text-blue-800">Running…</span>}
  </button>
);

export const DisputesQueuePage: React.FC = () => {
  const {
    currentUser,
    disputes,
    rules,
    agents,
    templates,
    settings,
    selectedDisputeId,
    setSelectedDisputeId,
    updateDispute,
    attachEvidenceToDispute,
    logRepeatContact,
    transitionDisputeState,
    upsertAgentRun,
    agentRuns,
  } = useAppStore();

  const [filter, setFilter] = useState<QueueFilter>('ALL');
  const [search, setSearch] = useState('');
  const [reviewQueueIds, setReviewQueueIds] = useState<string[]>([]);
  const [actionMsg, setActionMsg] = useState<{ type: 'OK' | 'ERR'; text: string } | null>(null);
  const [loadingAgent, setLoadingAgent] = useState<string | null>(null);
  const [loadingPC, setLoadingPC] = useState(false);
  const [editingDraft, setEditingDraft] = useState(false);
  const [draftText, setDraftText] = useState('');
  const [editingClarity, setEditingClarity] = useState(false);
  const [clarityText, setClarityText] = useState('');

  const filtered = useMemo(() => {
    const isAnalyst = currentUser?.role === 'DISPUTE_OPERATOR';
    const isSupervisor = currentUser?.role === 'OPS_GOVERNANCE_APPROVER';
    const analystStates = ['RAISED', 'CATEGORISED', 'EVIDENCE_GATHERING', 'AWAITING_CUSTOMER_INFO'];
    const supervisorStates = ['PROVISIONAL_CREDIT_DECISION', 'READY_TO_FILE'];
    const seenRefs = new Set<string>();

    const list = disputes.filter((d) => {
      if (seenRefs.has(d.caseRef)) return false;
      seenRefs.add(d.caseRef);

      if (isAnalyst && !analystStates.includes(d.state)) return false;
      if (isSupervisor && filter === 'ALL' && !supervisorStates.includes(d.state)) return false;

      if (search.trim()) {
        const q = search.toLowerCase();
        const match =
          d.caseRef.toLowerCase().includes(q) ||
          d.customerName.toLowerCase().includes(q) ||
          d.merchantName.toLowerCase().includes(q) ||
          d.reasonCode.toLowerCase().includes(q);
        if (!match) return false;
      }
      const clocks = evaluateDualClocks(d, settings.simulatedNowIso, rules);
      switch (filter) {
        case 'REVIEW_QUEUE':
          return reviewQueueIds.includes(d.id);
        case 'NEEDS_PC':
          return (
            d.provisionalCredit.status === 'NONE' &&
            (d.state === 'CATEGORISED' || d.state === 'PROVISIONAL_CREDIT_DECISION')
          );
        case 'RBI_WATCHLIST':
          return isOnRbiBreachWatchlist(clocks);
        case 'DEADLINE_ALERTS':
          return (
            clocks.networkAlert === 'AMBER' ||
            clocks.networkAlert === 'RED' ||
            clocks.networkAlert === 'MISSED' ||
            isOnRbiBreachWatchlist(clocks)
          );
        case 'AWAITING_INFO':
          return d.state === 'AWAITING_CUSTOMER_INFO';
        case 'READY_TO_FILE':
          return d.state === 'READY_TO_FILE' || d.state === 'QUEUED_FOR_DAILY_BATCH';
        default:
          return isAnalyst ? !reviewQueueIds.includes(d.id) : true;
      }
    });

    if (isAnalyst && filter === 'ALL') {
      const passesAll = list.filter(
        (d) => isEvidenceComplete(d) && d.amountInr <= 45000
      );
      const hasIssue = list.filter(
        (d) => !isEvidenceComplete(d) || d.amountInr > 45000
      );
      const top3Pass = passesAll.slice(0, 3);
      const next2Issue = hasIssue.slice(0, 2);
      const usedIds = new Set([...top3Pass, ...next2Issue].map((d) => d.id));
      const rest = list.filter((d) => !usedIds.has(d.id));
      return [...top3Pass, ...next2Issue, ...rest];
    }

    return list;
  }, [disputes, filter, search, settings.simulatedNowIso, rules, currentUser?.role, reviewQueueIds]);

  const selected = filtered.find((d) => d.id === selectedDisputeId) ?? filtered[0] ?? null;

  if (!currentUser) return null;

  const clocks = selected ? evaluateDualClocks(selected, settings.simulatedNowIso, rules) : null;
  const pcTier =
    selected && clocks
      ? evaluateProvisionalCreditTier(selected, isOnRbiBreachWatchlist(clocks))
      : null;
  const missingEvidence = selected ? getMissingEvidence(selected) : [];
  const evidenceComplete = selected ? isEvidenceComplete(selected) : false;

  const showMsg = (type: 'OK' | 'ERR', text: string) => {
    setActionMsg({ type, text });
    setTimeout(() => setActionMsg(null), 5000);
  };

  const handleRunSingleAgent = async (agentId: string) => {
    if (!selected || loadingAgent) return;
    const agent = agents.find((a) => a.id === agentId);
    if (!agent || !agent.enabled) {
      showMsg('ERR', `Agent ${agentId} is disabled in Admin Registry.`);
      return;
    }
    setLoadingAgent(agentId);
    try {
      const run = await agentRunner.runAgent({
        agent,
        dispute: selected,
        rules,
        settings,
        callbacks: { onUpdate: upsertAgentRun },
      });
      if (run.status === 'FAILED') {
        showMsg('ERR', `Agent run failed: ${run.reasoningSummary}`);
        return;
      }
      if (agentId === 'representment_drafter' && run.outputs?.draftRebuttalText) {
        const draft = String(run.outputs.draftRebuttalText);
        setDraftText(draft);
        setEditingDraft(false);
        updateDispute({
          ...selected,
          representmentDraft: draft,
          agentTouches: selected.agentTouches + 1,
        });
      } else if (agentId === 'merchant_clarity_agent' && run.outputs?.clarityExplanation) {
        const explanation = String(run.outputs.clarityExplanation);
        setClarityText(explanation);
        updateDispute({
          ...selected,
          agentTouches: selected.agentTouches + 1,
          aiRecommendation: selected.aiRecommendation
            ? { ...selected.aiRecommendation, clarityExplanation: explanation }
            : {
                agentId: agent.id,
                runId: run.id,
                suggestedCategory: selected.category,
                suggestedReasonCode: selected.reasonCode,
                suggestedReasonDescription: selected.reasonCodeDescription,
                confidence: 0.9,
                missingEvidence: getMissingEvidence(selected),
                clarityExplanation: explanation,
                status: 'PENDING',
              },
        });
      } else if (agentId === 'reason_code_agent' && run.outputs?.suggestedReasonCode) {
        updateDispute({
          ...selected,
          agentTouches: selected.agentTouches + 1,
          aiRecommendation: {
            agentId: agent.id,
            runId: run.id,
            suggestedCategory: selected.category,
            suggestedReasonCode: String(run.outputs.suggestedReasonCode),
            suggestedReasonDescription: String(run.outputs.suggestedReasonDescription ?? ''),
            confidence: Number(run.outputs.confidence ?? 0.88),
            missingEvidence: (run.outputs.missingEvidence as EvidenceType[]) ?? [],
            clarityExplanation: selected.aiRecommendation?.clarityExplanation ?? '',
            status: 'PENDING',
          },
        });
      } else if (agentId === 'evidence_agent' && run.outputs) {
        updateDispute({
          ...selected,
          agentTouches: selected.agentTouches + 1,
          aiRecommendation: selected.aiRecommendation
            ? {
                ...selected.aiRecommendation,
                missingEvidence: (run.outputs.missingEvidence as EvidenceType[]) ?? [],
              }
            : undefined,
        });
      }
      showMsg('OK', `${agent.name} completed (Run ${run.id}).`);
    } finally {
      setLoadingAgent(null);
    }
  };

  const handleApplyProvisionalCredit = async () => {
    if (!selected || !pcTier || loadingPC) return;
    setLoadingPC(true);
    try {
      const updated = await disputeService.applyProvisionalCreditDecision({
        dispute: selected,
        actorId: currentUser.id,
        actorName: currentUser.name,
        actorRole: currentUser.role,
        requiresSupervisor: pcTier.requiresSupervisor,
        nowIso: settings.simulatedNowIso,
      });
      updateDispute(updated);
      showMsg(
        'OK',
        `Provisional credit of ₹${updated.amountInr.toLocaleString('en-IN')} applied; moved to EVIDENCE_GATHERING.`
      );
    } catch (err) {
      showMsg('ERR', err instanceof Error ? err.message : 'Failed to apply provisional credit');
    } finally {
      setLoadingPC(false);
    }
  };

  const handleAttachSyntheticEvidence = (type: EvidenceType) => {
    if (!selected) return;
    attachEvidenceToDispute(selected.id, {
      id: `ev_${Date.now()}_${type}`,
      type,
      name: `${type.toLowerCase()}_${selected.caseRef}.pdf`,
      uploadedAt: settings.simulatedNowIso,
      uploadedBy: currentUser.name,
      previewText: `Synthetic ${type} attached by ${currentUser.name} for ${selected.caseRef}.`,
      verified: true,
    });
    showMsg('OK', `Attached ${type} to ${selected.caseRef}.`);
  };

  const handleTransition = useCallback(
    (toState: Parameters<typeof transitionDisputeState>[1], reason: string) => {
      if (!selected) return;
      try {
        transitionDisputeState(selected.id, toState, reason);
        showMsg('OK', `Transitioned ${selected.caseRef} to ${toState.replace(/_/g, ' ')}.`);
      } catch (err) {
        showMsg('ERR', err instanceof Error ? err.message : 'Transition failed');
      }
    },
    [selected, transitionDisputeState]
  );

  const handleSendMissingInfoChecklist = () => {
    if (!selected) return;
    const tpl = templates.find((t) => t.category === 'MISSING_INFO');
    if (!tpl) return;
    const res = renderLockedTemplate(tpl, {
      dispute_id: selected.caseRef,
      customer_name: selected.customerName,
      disputed_amount_inr: String(selected.amountInr),
      merchant_name: selected.merchantName,
      network: selected.network,
      missing_items: (missingEvidence.length ? missingEvidence : ['RECEIPT']).join(', '),
    });
    if (!res.ok) {
      showMsg('ERR', res.error ?? 'Template validation failed');
      return;
    }
    handleTransition(
      'AWAITING_CUSTOMER_INFO',
      `Sent locked "${tpl.name}" for missing: ${missingEvidence.join(', ')}`
    );
  };

  const handleSendLockedLetter = () => {
    if (!selected) return;
    const isDebit = selected.state === 'RESOLVED_DEBITED';
    const tpl = templates.find((t) =>
      isDebit ? t.category === 'RESOLUTION_DEBIT_REVERSAL' : t.category === 'RESOLUTION_CREDIT'
    )!;
    const res = renderLockedTemplate(tpl, {
      dispute_id: selected.caseRef,
      customer_name: selected.customerName,
      approved_amount_inr: String(selected.amountInr),
      reversal_amount_inr: String(selected.provisionalCredit.amountInr || selected.amountInr),
      merchant_name: selected.merchantName,
      decision_date: settings.simulatedNowIso.slice(0, 10),
    });
    if (!res.ok) {
      showMsg('ERR', res.error ?? 'Template validation failed');
      return;
    }
    handleTransition('CUSTOMER_LETTER_SENT', `Sent locked Compliance template "${tpl.name}"`);
  };

  const canRunAgentAssists = hasPermission(currentUser.role, 'ACCEPT_AGENT_RECOMMENDATION');
  const canManageLifecycle = hasPermission(currentUser.role, 'CONFIRM_READY_TO_FILE');
  const canApprovePC = pcTier
    ? pcTier.requiresSupervisor
      ? hasPermission(currentUser.role, 'APPROVE_HIGH_VALUE_PC')
      : hasPermission(currentUser.role, 'CONFIRM_LOW_VALUE_PC')
    : false;

  const networkRulesForCase = selected ? rules.filter((r) => r.network === selected.network) : [];
  const latestRunFor = (agentId: string) =>
    selected ? agentRuns.find((r) => r.agentId === agentId && r.disputeId === selected.id) : undefined;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
      {/* Left Queue List */}
      <div className="xl:col-span-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-lg font-bold text-slate-900">
            Disputes Queue{' '}
            <span className="text-sm font-medium text-slate-500 tabular-nums">({filtered.length})</span>
          </h1>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search case ref, customer, merchant, code..."
            className="w-full rounded-lg bg-white border border-slate-300 pl-9 pr-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-blue-800 focus:ring-2 focus:ring-blue-800/15 placeholder:text-slate-400"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(currentUser.role === 'DISPUTE_OPERATOR'
            ? ([
                ['ALL', 'Analyst Queue'],
                ['REVIEW_QUEUE', `Review Queue (${reviewQueueIds.length})`],
                ['DEADLINE_ALERTS', 'Urgent'],
                ['RBI_WATCHLIST', 'RBI Watchlist'],
              ] as [QueueFilter, string][])
            : ([
                ['ALL', 'All'],
                ['NEEDS_PC', 'Needs PC'],
                ['RBI_WATCHLIST', 'RBI Watchlist'],
                ['DEADLINE_ALERTS', 'Urgent'],
                ['READY_TO_FILE', 'Ready / Queued'],
                ['REVIEW_QUEUE', `Review Queue (${reviewQueueIds.length})`],
              ] as [QueueFilter, string][])
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`px-3 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                filter === key
                  ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="space-y-2 max-h-[72vh] overflow-y-auto pr-1">
          {filtered.slice(0, 60).map((d) => {
            const c = evaluateDualClocks(d, settings.simulatedNowIso, rules);
            const isSel = selected?.id === d.id;
            return (
              <button
                key={d.id}
                type="button"
                onClick={() => setSelectedDisputeId(d.id)}
                className={`w-full text-left rounded-lg border p-3 space-y-1.5 transition-colors ${
                  isSel
                    ? 'border-blue-800 bg-blue-50/50 ring-1 ring-blue-800/20'
                    : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-mono font-semibold text-blue-800">
                    {d.caseRef} • {d.network}
                  </span>
                  {!['DISPUTE_OPERATOR', 'OPS_GOVERNANCE_APPROVER'].includes(currentUser.role) && (
                    <StatusBadge state={d.state} />
                  )}
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="font-semibold text-slate-900 truncate">{d.merchantName}</span>
                  <span className="font-bold text-slate-900 shrink-0 tabular-nums">
                    ₹{d.amountInr.toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span>
                    {d.customerName} •{' '}
                    {d.reasonCode === 'PENDING' ? 'Reason Pending' : `Code ${d.reasonCode}`}
                  </span>
                  <div className="flex gap-1">
                    {d.reasonCode !== 'PENDING' && (
                      <span
                        className={`px-1.5 py-0.5 rounded font-semibold text-[10px] border ${
                          isAutoBatchEligibleReasonCode(d.reasonCode)
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}
                      >
                        {isAutoBatchEligibleReasonCode(d.reasonCode)
                          ? 'Auto-Batch'
                          : 'Approval Req'}
                      </span>
                    )}
                    {c.networkAlert !== 'NONE' && (
                      <span
                        className={`px-1.5 py-0.5 rounded font-semibold text-[10px] border ${
                          c.networkAlert === 'AMBER'
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-red-50 text-red-700 border-red-200'
                        }`}
                      >
                        {c.networkAlert}
                      </span>
                    )}
                    {isOnRbiBreachWatchlist(c) && (
                      <span className="px-1.5 py-0.5 rounded bg-red-50 text-red-700 border border-red-200 font-semibold text-[10px]">
                        RBI
                      </span>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right Detail Workbench */}
      <div className="xl:col-span-7 space-y-4">
        {actionMsg && (
          <div
            className={`animate-fade-in-up rounded-lg border px-4 py-2.5 text-xs font-medium flex items-center gap-2 ${
              actionMsg.type === 'ERR'
                ? 'border-red-200 bg-red-50 text-red-800'
                : 'border-emerald-200 bg-emerald-50 text-emerald-800'
            }`}
          >
            {actionMsg.type === 'ERR' ? (
              <AlertTriangle className="w-4 h-4 shrink-0 text-red-600" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
            )}
            {actionMsg.text}
          </div>
        )}

        {!selected ? (
          <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
            Select a dispute from the queue to inspect clocks, recommendations, and actions.
          </div>
        ) : (
          <div key={selected.id} className="rounded-xl border border-slate-200 bg-white p-5 space-y-5 shadow-xs">
            {/* Header */}
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-xl font-bold text-slate-900 tracking-tight">{selected.caseRef}</h2>
                  <StatusBadge state={selected.state} />
                </div>
                <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-2">
                  <span>
                    {selected.customerName} ({selected.tokenisedCard} / {selected.maskedPan}) •{' '}
                    {selected.merchantName} ({selected.rawDescriptor})
                  </span>
                  {canRunAgentAssists && (
                    <AgentAssistBtn
                      agentId="merchant_clarity_agent"
                      label="Explain Merchant"
                      icon={<Bot className="w-3 h-3 text-blue-800" />}
                      loading={loadingAgent === 'merchant_clarity_agent'}
                      onClick={handleRunSingleAgent}
                    />
                  )}
                </div>
              </div>
              <div className="text-right">
                <div className="text-2xl font-bold text-slate-900 tabular-nums">
                  ₹{selected.amountInr.toLocaleString('en-IN')}
                </div>
                <div className="text-xs text-slate-500 tabular-nums">
                  {selected.network} •{' '}
                  {selected.reasonCode === 'PENDING'
                    ? 'Reason Pending Approval'
                    : `Reason ${selected.reasonCode}`}{' '}
                  • Touches: {selected.humanTouches}h / {selected.agentTouches}a
                </div>
              </div>
            </div>

            <InlineAgentStatus run={latestRunFor('merchant_clarity_agent')} />

            {currentUser.role === 'DISPUTE_OPERATOR' ? (
              <AnalystSequentialPipeline
                key={selected.id}
                dispute={selected}
                onSentToReview={(id, reason) => {
                  const nextItem = filtered.find((d) => d.id !== id);
                  setReviewQueueIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
                  setSelectedDisputeId(nextItem?.id ?? null);
                  showMsg('OK', `Moved ${selected.caseRef} to Review Queue (<90%): ${reason}`);
                }}
                onForwardedToSupervisor={(id) => {
                  const nextItem = filtered.find((d) => d.id !== id);
                  setSelectedDisputeId(nextItem?.id ?? null);
                  showMsg(
                    'OK',
                    `Confirmed & forwarded ${selected.caseRef} to Ops Governance Approver.`
                  );
                }}
                onAutoSentToBatch={(id) => {
                  const nextItem = filtered.find((d) => d.id !== id);
                  setSelectedDisputeId(nextItem?.id ?? null);
                  showMsg(
                    'OK',
                    `Sent ${selected.caseRef} to Daily Batch Exporter.`
                  );
                }}
              />
            ) : currentUser.role === 'OPS_GOVERNANCE_APPROVER' ? (
              <SupervisorWorkbench
                key={selected.id}
                dispute={selected}
                onSentToBatch={(id) => {
                  const nextItem = filtered.find((d) => d.id !== id);
                  setSelectedDisputeId(nextItem?.id ?? null);
                  showMsg(
                    'OK',
                    `Sent ${selected.caseRef} to Daily 17:00 IST Batch Queue.`
                  );
                }}
                onStatusMsg={showMsg}
              />
            ) : (
              <>
            {/* Sequential Enterprise Banking Pipeline */}
            {(() => {
              const stageIdx =
                selected.state === 'RAISED' || selected.state === 'DEFLECTED_BY_MERCHANT_CLARITY'
                  ? 0
                  : selected.state === 'CATEGORISED'
                  ? 1
                  : selected.state === 'PROVISIONAL_CREDIT_DECISION'
                  ? 2
                  : selected.state === 'EVIDENCE_GATHERING' ||
                    selected.state === 'AWAITING_CUSTOMER_INFO'
                  ? 3
                  : 4;
              const steps = [
                '1. Intake & Clarity',
                '2. Reason Code & Critic',
                '3. Provisional Credit',
                '4. Evidence & Proofs',
                '5. Supervisor / Batch',
              ];
              const confPct = Math.round((selected.aiRecommendation?.confidence ?? 0.85) * 100);
              const isHighConf = confPct >= 90;
              return (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                    {steps.map((label, idx) => (
                      <div
                        key={label}
                        className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold text-center ${
                          idx < stageIdx
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                            : idx === stageIdx
                            ? 'bg-blue-800 border-blue-800 text-white shadow-xs'
                            : 'bg-slate-50 border-slate-200 text-slate-500'
                        }`}
                      >
                        {label}
                      </div>
                    ))}
                  </div>

                  <div
                    className={`rounded-lg border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
                      isHighConf
                        ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                        : 'bg-amber-50/70 border-amber-200 text-amber-900'
                    }`}
                  >
                    <div>
                      <span className="font-bold">
                        {isHighConf
                          ? `High Confidence (${confPct}%) — Review & Approve`
                          : `Low Confidence (${confPct}%) — Manual Check Required`}
                      </span>
                      <span className="ml-2 text-[11px] opacity-90">
                        {pcTier?.requiresSupervisor
                          ? 'Requires Ops Supervisor approval'
                          : 'Standard workflow tier'}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Dual Clocks */}
            <DualClockCard dispute={selected} nowIso={settings.simulatedNowIso} rules={rules} />

            {/* Contextual Reason-Code Recommendation */}
            {!canRunAgentAssists && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
                View-only queue mode for{' '}
                <span className="text-slate-900 font-semibold">
                  {currentUser.role.replace(/_/g, ' ')}
                </span>
                . Switch to Dispute Analyst or Ops Supervisor to run AI agents or transition cases.
              </div>
            )}

            <div className="space-y-2.5">
              {canRunAgentAssists && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Reason Code &amp; Categorisation
                  </span>
                  <AgentAssistBtn
                    agentId="reason_code_agent"
                    label={selected.aiRecommendation ? 'Re-run Reason-Code Agent' : 'Suggest Reason Code'}
                    icon={<Bot className="w-3.5 h-3.5 text-blue-800" />}
                    loading={loadingAgent === 'reason_code_agent'}
                    onClick={handleRunSingleAgent}
                    highlight
                  />
                </div>
              )}
              <InlineAgentStatus run={latestRunFor('reason_code_agent')} />
              {selected.aiRecommendation && (
                <AgentRecommendationCard
                  key={`${selected.id}_${selected.aiRecommendation.runId}`}
                  recommendation={{ ...selected.aiRecommendation, missingEvidence }}
                  networkRules={networkRulesForCase}
                  disabled={!canRunAgentAssists}
                  onAccept={async () => {
                    const updated = await disputeService.updateCategoryAndReason({
                      dispute: selected,
                      category: selected.aiRecommendation!.suggestedCategory,
                      reasonCode: selected.aiRecommendation!.suggestedReasonCode,
                      reasonCodeDescription: selected.aiRecommendation!.suggestedReasonDescription,
                      actorId: currentUser.id,
                      isOverride: false,
                    });
                    updateDispute(updated);
                    showMsg('OK', 'Accepted agent reason-code recommendation.');
                  }}
                  onEdit={async (code, desc, justification) => {
                    const updated = await disputeService.updateCategoryAndReason({
                      dispute: selected,
                      category: selected.category,
                      reasonCode: code,
                      reasonCodeDescription: desc,
                      actorId: currentUser.id,
                      overrideJustification: justification,
                      isOverride: true,
                    });
                    updateDispute(updated);
                    showMsg('OK', `Overrode reason code to ${code}.`);
                  }}
                  onReject={() => {
                    updateDispute({
                      ...selected,
                      aiRecommendation: { ...selected.aiRecommendation!, status: 'REJECTED' },
                    });
                    showMsg('OK', 'Rejected recommendation.');
                  }}
                />
              )}
            </div>

            {/* Provisional Credit Decision */}
            {pcTier && (
              <div
                className={`rounded-lg border p-4 space-y-2.5 ${
                  selected.provisionalCredit.status === 'APPLIED'
                    ? 'border-emerald-200 bg-emerald-50/50'
                    : 'border-slate-200 bg-slate-50/60'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                    <CreditCard className="w-4 h-4 text-blue-800" />
                    Provisional Credit Decision
                    {loadingPC && <Spinner className="w-3.5 h-3.5 text-blue-800" />}
                  </div>
                  <span
                    className={`text-[11px] px-2 py-0.5 rounded font-semibold border ${
                      pcTier.requiresSupervisor
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    }`}
                  >
                    {pcTier.requiresSupervisor
                      ? 'Requires Ops Supervisor (Maker-Checker)'
                      : 'Standard Tier • Eligible for Operator Confirmation'}
                  </span>
                </div>
                {pcTier.reasons.length > 0 && (
                  <ul className="text-xs text-slate-600 list-disc ml-4">
                    {pcTier.reasons.map((r) => (
                      <li key={r}>{r}</li>
                    ))}
                  </ul>
                )}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {selected.provisionalCredit.status === 'NONE' &&
                  (selected.state === 'CATEGORISED' ||
                    selected.state === 'PROVISIONAL_CREDIT_DECISION') ? (
                    canApprovePC ? (
                      <ActionBtn
                        onClick={handleApplyProvisionalCredit}
                        loading={loadingPC}
                        variant="primary"
                        icon={<CheckCircle2 className="w-3.5 h-3.5" />}
                      >
                        Approve &amp; Apply Provisional Credit (₹
                        {selected.amountInr.toLocaleString('en-IN')})
                      </ActionBtn>
                    ) : (
                      <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-3 py-1.5">
                        {pcTier.requiresSupervisor
                          ? 'High-value / escalated case: switch to Ops Supervisor to approve Provisional Credit.'
                          : 'View-only: Dispute Analyst or Ops Supervisor required to confirm Provisional Credit.'}
                      </div>
                    )
                  ) : (
                    <div className="text-xs text-slate-700 flex items-center gap-1.5 tabular-nums">
                      {selected.provisionalCredit.status === 'APPLIED' && (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      )}
                      {selected.provisionalCredit.status === 'REVERSED' && (
                        <RefreshCw className="w-3.5 h-3.5 text-red-600" />
                      )}
                      Status: <span className="font-semibold">{selected.provisionalCredit.status}</span>{' '}
                      {selected.provisionalCredit.status !== 'NONE' &&
                        `(₹${selected.provisionalCredit.amountInr.toLocaleString('en-IN')})`}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Evidence Checklist */}
            <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <ClipboardList className="w-4 h-4 text-blue-800" />
                  Evidence Checklist
                  <span className="text-xs font-normal text-slate-500 tabular-nums">
                    ({selected.evidence.length}/{selected.requiredEvidence.length}) • Repeat Contacts:{' '}
                    {selected.repeatContactCount ?? 0}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    logRepeatContact(selected.id, 'BRANCH', 'Analyst logged customer follow-up');
                    showMsg('OK', `Logged repeat customer contact on ${selected.caseRef}.`);
                  }}
                  className="px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700"
                >
                  + Log Repeat Contact
                </button>
                <div className="flex items-center gap-2">
                  {canRunAgentAssists && (
                    <AgentAssistBtn
                      agentId="evidence_agent"
                      label="Check Evidence"
                      icon={<Bot className="w-3.5 h-3.5 text-blue-800" />}
                      loading={loadingAgent === 'evidence_agent'}
                      onClick={handleRunSingleAgent}
                    />
                  )}
                  <span
                    className={`text-xs font-semibold px-2 py-0.5 rounded border ${
                      evidenceComplete
                        ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                        : 'text-amber-800 bg-amber-50 border-amber-200'
                    }`}
                  >
                    {evidenceComplete ? 'Complete' : `Missing: ${missingEvidence.join(', ')}`}
                  </span>
                </div>
              </div>

              <InlineAgentStatus run={latestRunFor('evidence_agent')} />

              <div className="flex flex-wrap gap-2">
                {selected.requiredEvidence.map((req) => {
                  const hasIt = selected.evidence.some((e) => e.type === req);
                  return (
                    <button
                      key={req}
                      type="button"
                      disabled={hasIt || !canManageLifecycle}
                      onClick={() => handleAttachSyntheticEvidence(req)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors ${
                        hasIt
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200 cursor-default'
                          : !canManageLifecycle
                          ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                          : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-300 cursor-pointer'
                      }`}
                    >
                      {hasIt ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <FileText className="w-3.5 h-3.5 text-slate-500" />
                      )}
                      {hasIt ? `${req} Attached` : `+ Attach ${req}`}
                    </button>
                  );
                })}
              </div>

              {!evidenceComplete &&
                (selected.state === 'CATEGORISED' || selected.state === 'EVIDENCE_GATHERING') &&
                canManageLifecycle && (
                  <ActionBtn
                    onClick={handleSendMissingInfoChecklist}
                    variant="ghost"
                    icon={<Send className="w-3.5 h-3.5 text-blue-800" />}
                  >
                    Generate Missing-Info Communication Preview
                  </ActionBtn>
                )}

              {selected.state === 'AWAITING_CUSTOMER_INFO' && (
                <div className="rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900">
                  Awaiting customer upload via Customer Portal Notification. Any attached evidence
                  is automatically checked by the Evidence Agent.
                </div>
              )}
            </div>

            {/* Representment & Rebuttal Draft (contextual) */}
            {(selected.representmentDraft ||
              ['FILED_WITH_NETWORK', 'REPRESENTMENT', 'PRE_ARBITRATION'].includes(selected.state)) && (
              <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-blue-800" /> Representment &amp; Rebuttal Package
                  </div>
                  <div className="flex items-center gap-2">
                    {canRunAgentAssists && (
                      <AgentAssistBtn
                        agentId="representment_drafter"
                        label={selected.representmentDraft ? 'Regenerate Draft' : 'Draft Representment'}
                        icon={<Bot className="w-3.5 h-3.5 text-blue-800" />}
                        loading={loadingAgent === 'representment_drafter'}
                        onClick={handleRunSingleAgent}
                      />
                    )}
                    {canManageLifecycle && selected.representmentDraft && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            if (selected.representmentDraft) {
                              navigator.clipboard?.writeText(selected.representmentDraft);
                              showMsg('OK', 'Copied representment draft to clipboard.');
                            }
                          }}
                          className="px-2.5 py-1 rounded-md bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-700 border border-slate-300"
                        >
                          Copy
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (editingDraft) {
                              updateDispute({ ...selected, representmentDraft: draftText });
                              setEditingDraft(false);
                              showMsg('OK', 'Saved edited representment draft.');
                            } else {
                              setDraftText(selected.representmentDraft ?? '');
                              setEditingDraft(true);
                            }
                          }}
                          className="px-2.5 py-1 rounded-md bg-white hover:bg-slate-50 text-[11px] font-medium text-blue-800 border border-slate-300"
                        >
                          {editingDraft ? 'Save Draft' : 'Edit Draft'}
                        </button>
                      </>
                    )}
                  </div>
                </div>
                <InlineAgentStatus run={latestRunFor('representment_drafter')} />
                {selected.representmentDraft &&
                  (editingDraft ? (
                    <div className="space-y-2">
                      <textarea
                        rows={6}
                        value={draftText}
                        onChange={(e) => setDraftText(e.target.value)}
                        className="w-full rounded-md bg-white border border-blue-800/40 p-3 text-xs font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-800/15"
                      />
                      <button
                        type="button"
                        onClick={() => setEditingDraft(false)}
                        className="px-2.5 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-[11px] text-slate-700"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <pre className="text-xs text-slate-700 whitespace-pre-wrap font-mono bg-white rounded-md p-3 border border-slate-200">
                      {selected.representmentDraft}
                    </pre>
                  ))}
              </div>
            )}

            {/* Editable Merchant Clarity Note */}
            {selected.aiRecommendation?.clarityExplanation && (
              <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-slate-900">
                    Merchant Clarity Explanation (Autofilled)
                  </div>
                  {canRunAgentAssists && (
                    <button
                      type="button"
                      onClick={() => {
                        if (editingClarity) {
                          updateDispute({
                            ...selected,
                            aiRecommendation: {
                              ...selected.aiRecommendation!,
                              clarityExplanation: clarityText,
                            },
                          });
                          setEditingClarity(false);
                          showMsg('OK', 'Updated merchant clarity note.');
                        } else {
                          setClarityText(selected.aiRecommendation?.clarityExplanation ?? '');
                          setEditingClarity(true);
                        }
                      }}
                      className="px-2.5 py-1 rounded-md bg-white hover:bg-slate-50 text-[11px] font-medium text-blue-800 border border-slate-300"
                    >
                      {editingClarity ? 'Save Note' : 'Edit Note'}
                    </button>
                  )}
                </div>
                {editingClarity ? (
                  <input
                    type="text"
                    value={clarityText}
                    onChange={(e) => setClarityText(e.target.value)}
                    className="w-full rounded-md bg-white border border-blue-800/40 px-3 py-1.5 text-xs text-slate-900 focus:outline-none"
                  />
                ) : (
                  <p className="text-xs text-slate-700">{selected.aiRecommendation.clarityExplanation}</p>
                )}
              </div>
            )}

            {/* Lifecycle Transitions */}
            {canManageLifecycle && (
              <div className="space-y-2 pt-2 border-t border-slate-200">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <ArrowRight className="w-3.5 h-3.5" />
                  Lifecycle Actions
                </div>
                <div className="flex flex-wrap gap-2">
                  {selected.state === 'RAISED' && (
                    <ActionBtn
                      onClick={() => handleTransition('CATEGORISED', 'Categorised by analyst')}
                      variant="primary"
                      icon={<ArrowRight className="w-3.5 h-3.5" />}
                    >
                      Move to CATEGORISED
                    </ActionBtn>
                  )}
                  {selected.state === 'EVIDENCE_GATHERING' && (
                    <>
                      <ActionBtn
                        onClick={() =>
                          handleTransition('READY_TO_FILE', 'All mandatory evidence verified')
                        }
                        variant="cyan"
                        icon={<CheckCircle2 className="w-3.5 h-3.5" />}
                      >
                        Approve &amp; Forward to Ops Supervisor
                      </ActionBtn>
                      {!evidenceComplete && (
                        <ActionBtn
                          onClick={() =>
                            handleTransition(
                              'AWAITING_CUSTOMER_INFO',
                              `Requested missing evidence: ${missingEvidence.join(', ')}`
                            )
                          }
                          variant="warning"
                          icon={<Mail className="w-3.5 h-3.5" />}
                        >
                          Request Missing Info
                        </ActionBtn>
                      )}
                    </>
                  )}
                  {selected.state === 'READY_TO_FILE' && (
                    <ActionBtn
                      onClick={() =>
                        handleTransition('QUEUED_FOR_DAILY_BATCH', 'Queued for 17:00 IST bulk batch')
                      }
                      variant="teal"
                      icon={<ArrowRight className="w-3.5 h-3.5" />}
                    >
                      Queue for Daily Batch
                    </ActionBtn>
                  )}
                  {selected.state === 'FILED_WITH_NETWORK' && (
                    <>
                      <ActionBtn
                        onClick={() =>
                          handleTransition('REPRESENTMENT', 'Merchant submitted representment')
                        }
                        variant="orange"
                        icon={<ArrowRight className="w-3.5 h-3.5" />}
                      >
                        Move to REPRESENTMENT
                      </ActionBtn>
                      <ActionBtn
                        onClick={() =>
                          handleTransition('RESOLVED_CREDITED', 'Chargeback accepted by acquirer')
                        }
                        variant="success"
                        icon={<CheckCircle2 className="w-3.5 h-3.5" />}
                      >
                        Resolve Credited
                      </ActionBtn>
                    </>
                  )}
                  {(selected.state === 'REPRESENTMENT' || selected.state === 'PRE_ARBITRATION') && (
                    <>
                      <ActionBtn
                        onClick={() =>
                          handleTransition('RESOLVED_CREDITED', 'Representment won by bank')
                        }
                        variant="success"
                        icon={<CheckCircle2 className="w-3.5 h-3.5" />}
                      >
                        Resolve Credited
                      </ActionBtn>
                      <ActionBtn
                        onClick={() =>
                          handleTransition(
                            'RESOLVED_DEBITED',
                            'Merchant representment upheld; reversing provisional credit'
                          )
                        }
                        variant="danger"
                        icon={<RefreshCw className="w-3.5 h-3.5" />}
                      >
                        Resolve Debited (Reverse PC)
                      </ActionBtn>
                      <ActionBtn
                        onClick={() =>
                          handleTransition(
                            'EVIDENCE_GATHERING',
                            'Looping back to gather rebuttal evidence'
                          )
                        }
                        variant="ghost"
                        icon={<ArrowRight className="w-3.5 h-3.5" />}
                      >
                        Loop Back to Evidence
                      </ActionBtn>
                    </>
                  )}
                  {(selected.state === 'RESOLVED_CREDITED' ||
                    selected.state === 'RESOLVED_DEBITED') && (
                    <ActionBtn
                      onClick={handleSendLockedLetter}
                      variant="primary"
                      icon={<Send className="w-3.5 h-3.5" />}
                    >
                      Generate Locked Communication Preview
                    </ActionBtn>
                  )}
                  {selected.state === 'CUSTOMER_LETTER_SENT' && (
                    <ActionBtn
                      onClick={() =>
                        handleTransition('CLOSED', 'Dispute closed after customer letter')
                      }
                      variant="ghost"
                      icon={<CheckCircle2 className="w-3.5 h-3.5" />}
                    >
                      Close Dispute
                    </ActionBtn>
                  )}
                  {['RAISED', 'CATEGORISED', 'PROVISIONAL_CREDIT_DECISION', 'EVIDENCE_GATHERING', 'READY_TO_FILE'].includes(
                    selected.state
                  ) && (
                    <ActionBtn
                      onClick={() =>
                        handleTransition('FRAUD_HANDOFF', 'Escalated to Fraud Risk team (read-only)')
                      }
                      variant="rose"
                      icon={<ShieldAlert className="w-3.5 h-3.5" />}
                    >
                      Fraud Handoff
                    </ActionBtn>
                  )}
                </div>
              </div>
            )}

            {/* Timeline */}
            <div className="pt-2 border-t border-slate-200">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-3">
                Audit Timeline ({selected.timeline.length} events)
              </h3>
              <DisputeTimeline dispute={selected} />
            </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* Fixed Toast */}
      {actionMsg && (
        <div
          role="status"
          className={`animate-fade-in-up fixed bottom-4 right-4 z-50 max-w-md rounded-lg border px-4 py-3 text-xs font-medium shadow-lg flex items-center gap-2 ${
            actionMsg.type === 'ERR'
              ? 'border-red-200 bg-red-50 text-red-900'
              : 'border-emerald-200 bg-emerald-50 text-emerald-900'
          }`}
        >
          {actionMsg.type === 'ERR' ? (
            <AlertTriangle className="w-4 h-4 shrink-0 text-red-600" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
          )}
          <span>{actionMsg.text}</span>
        </div>
      )}
    </div>
  );
};
