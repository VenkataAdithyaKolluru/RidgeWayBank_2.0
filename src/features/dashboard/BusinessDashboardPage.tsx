import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  LineChart,
  Line,
  CartesianGrid,
} from 'recharts';
import { TrendingDown, TrendingUp, ShieldCheck, Sparkles, Loader2 } from 'lucide-react';
import { useAppStore } from '../../state/useAppStore';
import { evaluateDualClocks, isOnRbiBreachWatchlist } from '../../domain/deadlines';
import { agentRunner } from '../../services/agentRunner';
import { InlineAgentStatus } from '../../components/InlineAgentStatus';
import type { CardNetwork } from '../../domain/types';

const NETWORKS: CardNetwork[] = ['VISA', 'MASTERCARD', 'RUPAY', 'AMEX'];

export const BusinessDashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    disputes,
    deflectionCount,
    rules,
    settings,
    agents,
    agentRuns,
    traces,
    upsertAgentRun,
  } = useAppStore();

  const [execBriefLoading, setExecBriefLoading] = useState(false);

  const totalTouches = disputes.reduce((s, d) => s + d.humanTouches, 0);
  const avgHumanTouches = disputes.length
    ? Number((totalTouches / disputes.length).toFixed(2))
    : 0;
  const totalRepeatContacts = disputes.reduce((s, d) => s + (d.repeatContactCount ?? 0), 0);
  const avgRepeatContacts = disputes.length
    ? Number((totalRepeatContacts / disputes.length).toFixed(2))
    : 0;

  const creditedCount = disputes.filter((d) => d.state === 'RESOLVED_CREDITED').length;
  const debitedCount = disputes.filter((d) => d.state === 'RESOLVED_DEBITED').length;
  const resolvedOutcomesCount = creditedCount + debitedCount;
  const liveWinRatePct =
    resolvedOutcomesCount > 0
      ? Number(((creditedCount / resolvedOutcomesCount) * 100).toFixed(1))
      : 0;

  const resolvedDurations = disputes
    .filter((d) => d.resolvedAt)
    .map((d) =>
      Math.max(1, (new Date(d.resolvedAt!).getTime() - new Date(d.raisedAt).getTime()) / 86_400_000)
    )
    .sort((a, b) => a - b);
  const liveMedianResolutionDays =
    resolvedDurations.length > 0
      ? Math.round(resolvedDurations[Math.floor(resolvedDurations.length / 2)]!)
      : 0;
  const agentTouchCount = disputes.reduce((s, d) => s + d.agentTouches, 0) + agentRuns.length;

  const stateCounts = new Map<string, number>();
  for (const d of disputes) {
    stateCounts.set(d.state, (stateCounts.get(d.state) ?? 0) + 1);
  }
  const queueChartData = Array.from(stateCounts.entries()).map(([state, count]) => ({
    state: state.replace(/_/g, ' ').slice(0, 14),
    count,
  }));

  const monthlyPortfolioTrend = useMemo(() => {
    const byWeek = new Map<
      string,
      { month: string; raised: number; rbiWatchlist: number; missedCutoff: number }
    >();
    for (const d of disputes) {
      const dt = new Date(d.raisedAt);
      // Group into weekly cohort buckets (Monday start YYYY-MM-DD) for clear chronological trend
      const day = dt.getUTCDay();
      const diffToMonday = day === 0 ? -6 : 1 - day;
      const weekStart = new Date(dt.getTime() + diffToMonday * 86_400_000);
      const bucket = weekStart.toISOString().slice(5, 10); // MM-DD
      const entry = byWeek.get(bucket) ?? {
        month: bucket,
        raised: 0,
        rbiWatchlist: 0,
        missedCutoff: 0,
      };
      entry.raised += 1;
      const c = evaluateDualClocks(d, settings.simulatedNowIso, rules);
      if (isOnRbiBreachWatchlist(c)) entry.rbiWatchlist += 1;
      if (c.networkAlert === 'MISSED' || d.missedDeadline) entry.missedCutoff += 1;
      byWeek.set(bucket, entry);
    }
    return Array.from(byWeek.values()).sort((a, b) => a.month.localeCompare(b.month));
  }, [disputes, rules, settings.simulatedNowIso]);

  // Dynamic Network Deadline Hit Map computed from actual disputes + evaluateDualClocks
  const heatmap = useMemo(() => {
    return NETWORKS.map((net) => {
      const netDisputes = disputes.filter((d) => d.network === net);
      let amber = 0;
      let red = 0;
      let missed = 0;
      let ok = 0;
      let atRiskExposureInr = 0;
      let openHoursSum = 0;
      let openCount = 0;

      for (const d of netDisputes) {
        const c = evaluateDualClocks(d, settings.simulatedNowIso, rules);
        if (c.networkAlert === 'AMBER') {
          amber += 1;
          atRiskExposureInr += d.amountInr;
        } else if (c.networkAlert === 'RED') {
          red += 1;
          atRiskExposureInr += d.amountInr;
        } else if (c.networkAlert === 'MISSED') {
          missed += 1;
          atRiskExposureInr += d.amountInr;
        } else {
          ok += 1;
        }
        if (!c.networkFilingStopped) {
          openHoursSum += Math.max(0, c.hoursToCutoff);
          openCount += 1;
        }
      }

      const avgHoursLeft = openCount > 0 ? Math.round(openHoursSum / openCount) : 0;
      return {
        network: net,
        total: netDisputes.length,
        amber,
        red,
        missed,
        ok,
        atRiskExposureInr,
        avgHoursLeft,
      };
    });
  }, [disputes, rules, settings.simulatedNowIso]);

  const totalMissedExposureInr = heatmap.reduce((s, h) => s + h.atRiskExposureInr, 0);
  const totalPortfolioExposureInr = disputes.reduce((s, d) => s + d.amountInr, 0);
  const atRiskSharePct =
    totalPortfolioExposureInr > 0
      ? Number(((totalMissedExposureInr / totalPortfolioExposureInr) * 100).toFixed(1))
      : 0;

  const handleRunExecutiveBrief = async () => {
    if (execBriefLoading) return;
    setExecBriefLoading(true);
    try {
      const agent = agents.find((a) => a.id === 'reason_code_agent')!;
      const topAtRisk = disputes.find((d) => d.missedDeadline || d.deadlineAlerts.includes('RED')) ?? disputes[0];
      await agentRunner.runAgent({
        agent,
        dispute: topAtRisk,
        rules,
        settings,
        callbacks: { onUpdate: upsertAgentRun },
      });
    } finally {
      setExecBriefLoading(false);
    }
  };

  const latestExecRun = agentRuns[0];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Executive Business Dashboard
          </h1>
          <p className="text-xs text-slate-500">
            All KPIs, charts, and Network Deadline Hit Maps below are computed directly from the{' '}
            {disputes.length} synthetic cohort disputes in live state.
          </p>
        </div>
        <button
          type="button"
          disabled={execBriefLoading}
          onClick={handleRunExecutiveBrief}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-blue-800 hover:bg-blue-900 disabled:opacity-50 text-xs font-semibold text-white transition-colors"
        >
          {execBriefLoading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin-fast" />
          ) : (
            <Sparkles className="w-3.5 h-3.5" />
          )}
          Run Critic-Verified Risk Brief
        </button>
      </div>

      {latestExecRun && <InlineAgentStatus run={latestExecRun} />}

      {/* Executive Agentic System Picture */}
      <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="text-xs font-bold uppercase tracking-wider text-indigo-900">
            Agentic Operations Snapshot (Live Store)
          </div>
          <div className="flex flex-wrap gap-4 text-xs text-slate-700 tabular-nums">
            <span>
              <strong>{agents.filter((a) => a.enabled).length}</strong>/{agents.length} Agents Active
            </span>
            <span>
              <strong>{disputes.filter((d) => d.clarityPacket).length}</strong> Clarity Packets Sent
            </span>
            <span>
              <strong>{agentRuns.filter((r) => r.criticReview?.passed).length}</strong> Critic-Verified Runs
            </span>
            <span>
              <strong>{traces.filter((t) => t.injectionBlocked || t.status === 'BLOCKED').length}</strong>{' '}
              Guardrail Blocks ({traces.reduce((s, t) => s + t.panRedactedCount, 0)} PANs redacted)
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => navigate('/architecture')}
          className="px-3.5 py-2 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-xs font-semibold text-white transition-colors"
        >
          View Live Architecture Diagram →
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
          <div className="text-[11px] font-medium text-slate-500">At-Risk Deadline Exposure</div>
          <div className="text-xl font-bold text-red-700 mt-1 tabular-nums">
            ₹{(totalMissedExposureInr / 100_000).toFixed(2)} L
          </div>
          <div className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5 tabular-nums">
            <TrendingDown className="w-3 h-3 text-red-600" /> {atRiskSharePct}% of portfolio exposure
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
          <div className="text-[11px] font-medium text-slate-500">Resolved Credit Rate</div>
          <div className="text-xl font-bold text-blue-800 mt-1 tabular-nums">
            {liveWinRatePct}%
          </div>
          <div className="text-[11px] text-emerald-700 flex items-center gap-1 mt-0.5 tabular-nums">
            <TrendingUp className="w-3 h-3" /> {creditedCount} credited / {resolvedOutcomesCount}{' '}
            resolved
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
          <div className="text-[11px] font-medium text-slate-500">Median Resolution Time</div>
          <div className="text-xl font-bold text-slate-900 mt-1 tabular-nums">
            {liveMedianResolutionDays} days
          </div>
          <div className="text-[11px] text-emerald-700 flex items-center gap-1 mt-0.5 tabular-nums">
            <TrendingDown className="w-3 h-3" /> -{Math.max(0, 34 - liveMedianResolutionDays)}d vs 34d
            baseline
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
          <div className="text-[11px] font-medium text-slate-500">Clarity Gate Deflections</div>
          <div className="text-xl font-bold text-emerald-700 mt-1 tabular-nums">
            {deflectionCount}
          </div>
          <div className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
            <ShieldCheck className="w-3 h-3 text-emerald-600" /> Targets 31% unrecognised
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
          <div className="text-[11px] font-medium text-slate-500">Human Touches / Dispute</div>
          <div className="text-xl font-bold text-blue-800 mt-1 tabular-nums">{avgHumanTouches}</div>
          <div className="text-[11px] text-emerald-700 flex items-center gap-1 mt-0.5">
            <TrendingDown className="w-3 h-3" /> vs 3.4 baseline
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
          <div className="text-[11px] font-medium text-slate-500">Repeat Contacts / Dispute</div>
          <div className="text-xl font-bold text-slate-900 mt-1 tabular-nums">
            {avgRepeatContacts}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
            {totalRepeatContacts} logged across {disputes.length} cases ({agentTouchCount} AI runs)
          </div>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 shadow-xs">
          <h2 className="text-sm font-semibold text-slate-900">Queue Distribution by State</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={queueChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="state" tick={{ fill: '#64748b', fontSize: 10 }} />
                <YAxis tick={{ fill: '#64748b', fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#ffffff',
                    borderColor: '#e2e8f0',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#0f172a',
                  }}
                />
                <Bar dataKey="count" fill="#1e40af" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 shadow-xs">
          <h2 className="text-sm font-semibold text-slate-900">
            Weekly Cohort Volume, RBI Watchlist &amp; Missed Cut-Offs (Live Computed)
          </h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={monthlyPortfolioTrend}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="month" tick={{ fill: '#64748b', fontSize: 11 }} />
                <YAxis tick={{ fill: '#64748b', fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#ffffff',
                    borderColor: '#e2e8f0',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#0f172a',
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="raised"
                  name="Disputes Raised"
                  stroke="#1e40af"
                  strokeWidth={2}
                />
                <Line
                  type="monotone"
                  dataKey="rbiWatchlist"
                  name="RBI Watchlist"
                  stroke="#d97706"
                  strokeWidth={2}
                />
                <Line
                  type="monotone"
                  dataKey="missedCutoff"
                  name="Missed 17:00 IST"
                  stroke="#dc2626"
                  strokeWidth={2}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Dynamic Network Deadline Hit Map */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900">
            Network Deadline Hit Map (17:00 IST Cut-Offs — Live Computed)
          </h2>
          <span className="text-xs text-slate-500 tabular-nums">
            Total At-Risk Exposure: ₹{totalMissedExposureInr.toLocaleString('en-IN')}
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {heatmap.map((h) => (
            <div
              key={h.network}
              className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5"
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-slate-900">{h.network}</span>
                <span className="text-[11px] font-medium text-slate-500 tabular-nums">
                  {h.total} cases • avg {h.avgHoursLeft}h left
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1 text-center text-xs tabular-nums">
                <div className="rounded bg-white border border-slate-200 p-1.5">
                  <div className="font-bold text-slate-800">{h.ok}</div>
                  <div className="text-[10px] text-slate-500">OK</div>
                </div>
                <div className="rounded bg-amber-50 border border-amber-200 p-1.5">
                  <div className="font-bold text-amber-800">{h.amber}</div>
                  <div className="text-[10px] text-amber-700">72h</div>
                </div>
                <div className="rounded bg-red-50 border border-red-200 p-1.5">
                  <div className="font-bold text-red-700">{h.red}</div>
                  <div className="text-[10px] text-red-600">24h</div>
                </div>
                <div className="rounded bg-rose-100 border border-rose-300 p-1.5">
                  <div className="font-bold text-rose-900">{h.missed}</div>
                  <div className="text-[10px] text-rose-800">Missed</div>
                </div>
              </div>
              <div className="text-[11px] text-slate-600 flex items-center justify-between pt-1 border-t border-slate-200/80 tabular-nums">
                <span>At-Risk Exposure</span>
                <span className="font-semibold text-slate-900">
                  ₹{h.atRiskExposureInr.toLocaleString('en-IN')}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
