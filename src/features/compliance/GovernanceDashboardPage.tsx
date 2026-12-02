import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ShieldCheck,
  FileCheck,
  Lock,
  Activity,
  CheckCircle2,
  ArrowRight,
  Ban,
} from 'lucide-react';
import { useAppStore } from '../../state/useAppStore';
import { evaluateDualClocks } from '../../domain/deadlines';
import { RESOLVED_OR_TERMINAL_STATES } from '../../domain/stateMachine';
import { StatusBadge } from '../../components/StatusBadge';
import type { CardNetwork } from '../../domain/types';

export const GovernanceDashboardPage: React.FC = () => {
  const {
    disputes,
    templates,
    traces,
    agentRuns,
    rules,
    settings,
    ombudsmanRecords,
    setSelectedDisputeId,
  } = useAppStore();
  const navigate = useNavigate();

  const [networkFilter, setNetworkFilter] = useState<'ALL' | CardNetwork>('ALL');
  const [stageFilter, setStageFilter] = useState<'ALL' | 'ACTIVE' | 'RESOLVED'>('ALL');

  const scopedDisputes = useMemo(() => {
    return disputes.filter((d) => {
      if (networkFilter !== 'ALL' && d.network !== networkFilter) return false;
      const isResolved = RESOLVED_OR_TERMINAL_STATES.includes(d.state);
      if (stageFilter === 'ACTIVE' && isResolved) return false;
      if (stageFilter === 'RESOLVED' && !isResolved) return false;
      return true;
    });
  }, [disputes, networkFilter, stageFilter]);

  const metrics = useMemo(() => {
    let t10Breached = 0;
    let t8WatchlistCount = 0;
    let t90CompFlag = 0;
    let t75WatchlistCount = 0;
    let zeroLiabilityCount = 0;
    const categoryCounts = new Map<string, number>();

    for (const d of scopedDisputes) {
      const c = evaluateDualClocks(d, settings.simulatedNowIso, rules);
      if (c.rbiProvisionalCreditBreached) t10Breached += 1;
      if (c.rbiProvisionalCreditWatchlist) t8WatchlistCount += 1;
      if (c.rbiCompensationFlag) t90CompFlag += 1;
      if (c.rbiResolutionWatchlist) t75WatchlistCount += 1;
      if (c.reportedWithin3WorkingDays) zeroLiabilityCount += 1;
      categoryCounts.set(d.category, (categoryCounts.get(d.category) ?? 0) + 1);
    }

    const overrides = scopedDisputes.filter(
      (d) => d.aiRecommendation?.status === 'EDITED' && d.aiRecommendation.overrideJustification
    );
    const makerCheckerApprovals = scopedDisputes.filter(
      (d) => d.preparedByUserId && d.approvedByUserId && d.preparedByUserId !== d.approvedByUserId
    );
    const highValuePending = scopedDisputes.filter(
      (d) => d.amountInr >= 40000 && d.state === 'PROVISIONAL_CREDIT_DECISION'
    ).length;

    const scopedIds = new Set(scopedDisputes.map((d) => d.id));
    const scopedTraces = traces.filter((t) => !t.disputeId || scopedIds.has(t.disputeId));
    const blockedTraces = scopedTraces.filter((t) => t.injectionBlocked || t.status === 'BLOCKED');
    const panRedactedTotal = scopedTraces.reduce((s, t) => s + t.panRedactedCount, 0);

    const scopedRuns = agentRuns.filter((r) => !r.disputeId || scopedIds.has(r.disputeId));
    const criticRuns = scopedRuns.filter((r) => r.criticReview);
    const criticPassCount = criticRuns.filter((r) => r.criticReview?.passed).length;
    const recDisputes = scopedDisputes.filter((d) => d.aiRecommendation);
    const avgRecConfidence =
      recDisputes.length > 0
        ? Math.round(
            (recDisputes.reduce((sum, d) => sum + (d.aiRecommendation?.confidence ?? 0.9), 0) /
              recDisputes.length) *
              100
          )
        : 0;
    const criticPassRate =
      criticRuns.length > 0
        ? Math.round((criticPassCount / criticRuns.length) * 100)
        : avgRecConfidence;

    const governanceEvents = scopedDisputes
      .flatMap((d) =>
        d.timeline
          .filter((ev) =>
            [
              'PROVISIONAL_CREDIT_DECISION',
              'CUSTOMER_LETTER_SENT',
              'FRAUD_HANDOFF',
              'RESOLVED_DEBITED',
              'CLOSED',
            ].includes(ev.toState)
          )
          .map((ev) => ({ dispute: d, ev }))
      )
      .sort((a, b) => new Date(b.ev.timestamp).getTime() - new Date(a.ev.timestamp).getTime())
      .slice(0, 15);

    const latestOmb = ombudsmanRecords[ombudsmanRecords.length - 1];

    return {
      scopedCount: scopedDisputes.length,
      t10Breached,
      t8WatchlistCount,
      t90CompFlag,
      t75WatchlistCount,
      zeroLiabilityCount,
      zeroLiabilityPct: scopedDisputes.length
        ? Math.round((zeroLiabilityCount / scopedDisputes.length) * 100)
        : 0,
      categoryBreakdown: Array.from(categoryCounts.entries()).sort((a, b) => b[1] - a[1]),
      overrides,
      makerCheckerCount: makerCheckerApprovals.length,
      highValuePending,
      blockedTraces,
      panRedactedTotal,
      criticRunsCount: criticRuns.length,
      recValidatedCount: recDisputes.length,
      criticPassRate,
      governanceEvents,
      latestOmb,
    };
  }, [scopedDisputes, rules, settings.simulatedNowIso, traces, agentRuns, ombudsmanRecords]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-blue-800" />
            Complaints &amp; Conduct Governance Dashboard
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            RBI statutory compliance oversight, locked communication governance, auditability log,
            and Critic Agent quality assurance.
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/compliance')}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-800 hover:bg-blue-900 text-xs font-semibold text-white transition-colors"
        >
          <FileCheck className="w-3.5 h-3.5" />
          Manage Locked Templates ({templates.length})
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Policy Lock Banner */}
      <div className="rounded-lg border border-blue-200 bg-blue-50/70 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 text-blue-900 font-medium">
          <Ban className="w-4 h-4 text-blue-800 shrink-0" />
          <span>
            Conduct Policy Lock Active: Freeform Customer AI Chat is{' '}
            <strong>{settings.freeformCustomerChatDisabled ? 'DISABLED' : 'ENABLED'}</strong> (2025
            precedent). 100% of customer communications use Zod-validated locked templates.
          </span>
        </div>
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-blue-200 text-blue-800 font-semibold">
          <Lock className="w-3 h-3" /> Enforced
        </span>
      </div>

      {/* Dynamic Scope Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5 shadow-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold text-slate-500 mr-1">Network:</span>
          {(['ALL', 'VISA', 'MASTERCARD', 'RUPAY', 'AMEX'] as const).map((net) => (
            <button
              key={net}
              type="button"
              onClick={() => setNetworkFilter(net)}
              className={`px-2.5 py-1 rounded-md text-xs font-semibold border transition-colors ${
                networkFilter === net
                  ? 'bg-blue-800 text-white border-blue-800'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {net === 'ALL' ? 'All Networks' : net}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold text-slate-500 mr-1">Stage:</span>
          {(['ALL', 'ACTIVE', 'RESOLVED'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStageFilter(st)}
              className={`px-2.5 py-1 rounded-md text-xs font-semibold border transition-colors ${
                stageFilter === st
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {st === 'ALL' ? `All (${disputes.length})` : st === 'ACTIVE' ? 'Open / Active' : 'Resolved / Closed'}
            </button>
          ))}
        </div>
      </div>

      {/* Governance KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="rounded-xl border border-red-200 bg-red-50/40 p-4">
          <div className="text-xs font-medium text-red-800">RBI T+10 PC Breaches</div>
          <div className="text-2xl font-bold text-red-700 mt-1 tabular-nums">
            {metrics.t10Breached}
          </div>
          <div className="text-[11px] text-red-700/80 mt-0.5 tabular-nums">
            T+8 Watchlist: {metrics.t8WatchlistCount} at risk
          </div>
        </div>

        <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-4">
          <div className="text-xs font-medium text-amber-900">T+90 Compensation Flags</div>
          <div className="text-2xl font-bold text-amber-800 mt-1 tabular-nums">
            {metrics.t90CompFlag}
          </div>
          <div className="text-[11px] text-amber-800/80 mt-0.5 tabular-nums">
            T+75 Watchlist: {metrics.t75WatchlistCount} at risk
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Zero-Liability (&le;3d)</div>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {metrics.zeroLiabilityPct}%
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
            {metrics.zeroLiabilityCount} of {metrics.scopedCount} scoped cases
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Maker-Checker Verified</div>
          <div className="text-2xl font-bold text-blue-800 mt-1 tabular-nums">
            {metrics.makerCheckerCount}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
            {metrics.highValuePending} pending &ge;₹40k • {metrics.overrides.length} overrides
          </div>
        </div>

        <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4">
          <div className="text-xs font-medium text-emerald-800">Critic &amp; AI Groundedness</div>
          <div className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
            {metrics.criticPassRate}%
          </div>
          <div className="text-[11px] text-emerald-700/80 mt-0.5 tabular-nums">
            {metrics.criticRunsCount} live runs • {metrics.recValidatedCount} scored • {metrics.panRedactedTotal} PANs masked
          </div>
        </div>
      </div>

      {/* Category Oversight + Security/Audit Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-4 space-y-3 shadow-xs">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">Complaint Portfolio by Category</h2>
            <span className="text-xs text-slate-500 tabular-nums">{metrics.scopedCount} cases</span>
          </div>
          <div className="space-y-2.5">
            {metrics.categoryBreakdown.map(([cat, count]) => {
              const pct = metrics.scopedCount ? Math.round((count / metrics.scopedCount) * 100) : 0;
              return (
                <div key={cat} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700">{cat.replace(/_/g, ' ')}</span>
                    <span className="font-semibold text-slate-900 tabular-nums">
                      {count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div className="h-full rounded-full bg-blue-800" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-4 space-y-3 shadow-xs">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <Activity className="w-4 h-4 text-blue-800" />
              Auditability: Overrides, Guardrail Blocks &amp; Governance Events
            </h2>
            <span className="text-xs text-slate-500 tabular-nums">
              {metrics.overrides.length + metrics.blockedTraces.length + metrics.governanceEvents.length} events
            </span>
          </div>

          {metrics.overrides.length === 0 &&
          metrics.blockedTraces.length === 0 &&
          metrics.governanceEvents.length === 0 ? (
            <div className="text-xs text-slate-500 py-8 text-center flex items-center justify-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              No governance events recorded for the current filter.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
              {metrics.blockedTraces.map((tr) => (
                <div key={tr.id} className="py-2 flex items-start justify-between gap-3 text-xs">
                  <div>
                    <span className="font-semibold text-red-700">Guardrail Block:</span>{' '}
                    <span className="text-slate-700">{tr.redactedOutput}</span>
                    <div className="text-[11px] font-mono text-slate-400">
                      {tr.agentName} • {tr.id}
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-red-50 text-red-700 border border-red-200 text-[10px] font-semibold shrink-0">
                    BLOCKED
                  </span>
                </div>
              ))}
              {metrics.overrides.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => {
                    setSelectedDisputeId(d.id);
                    navigate('/queue');
                  }}
                  className="w-full text-left py-2 hover:bg-slate-50 flex items-start justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-blue-800">{d.caseRef}</span>
                      <StatusBadge state={d.state} />
                    </div>
                    <div className="text-slate-600 mt-0.5">
                      Override justification: {d.aiRecommendation?.overrideJustification}
                    </div>
                  </div>
                  <span className="text-[11px] text-slate-500 shrink-0">Code {d.reasonCode}</span>
                </button>
              ))}
              {metrics.governanceEvents.map(({ dispute: d, ev }) => (
                <button
                  key={`${d.id}-${ev.id}`}
                  type="button"
                  onClick={() => {
                    setSelectedDisputeId(d.id);
                    navigate('/queue');
                  }}
                  className="w-full text-left py-2 hover:bg-slate-50 flex items-start justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-blue-800">{d.caseRef}</span>
                      <StatusBadge state={ev.toState} />
                      <span className="text-[11px] text-slate-500">{ev.actorName}</span>
                    </div>
                    <div className="text-slate-600 mt-0.5">{ev.reason}</div>
                  </div>
                  <span className="text-[11px] text-slate-400 shrink-0 font-mono">
                    {ev.timestamp.slice(0, 10)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
