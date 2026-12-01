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
import {
  TrendingDown,
  TrendingUp,
  ShieldCheck,
  CreditCard,
  Clock,
  Users,
  AlertTriangle,
  Layers,
} from 'lucide-react';
import { useAppStore } from '../../state/useAppStore';
import { evaluateDualClocks, isOnRbiBreachWatchlist } from '../../domain/deadlines';
import type { CardNetwork } from '../../domain/types';

const NETWORKS: CardNetwork[] = ['VISA', 'MASTERCARD', 'RUPAY', 'AMEX'];

const CHANNEL_BASELINE = [
  { channel: 'Phone', sharePct: 38, monthlyVol: 19760, key: 'PHONE' },
  { channel: 'Mobile App', sharePct: 27, monthlyVol: 14040, key: 'CUSTOMER_APP' },
  { channel: 'Email', sharePct: 20, monthlyVol: 10400, key: 'EMAIL' },
  { channel: 'Branch', sharePct: 15, monthlyVol: 7800, key: 'BRANCH' },
] as const;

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
    ombudsmanRecords,
  } = useAppStore();

  const [selectedNetwork, setSelectedNetwork] = useState<CardNetwork | 'ALL'>('ALL');
  const [selectedView, setSelectedView] = useState<'LIVE' | 'BASELINE'>('LIVE');

  const scopedDisputes = useMemo(
    () =>
      selectedNetwork === 'ALL'
        ? disputes
        : disputes.filter((d) => d.network === selectedNetwork),
    [disputes, selectedNetwork]
  );

  const totalTouches = scopedDisputes.reduce((s, d) => s + d.humanTouches, 0);
  const avgHumanTouches = scopedDisputes.length
    ? Number((totalTouches / scopedDisputes.length).toFixed(2))
    : 0;
  const totalRepeatContacts = scopedDisputes.reduce((s, d) => s + (d.repeatContactCount ?? 0), 0);
  const avgRepeatContacts = scopedDisputes.length
    ? Number((totalRepeatContacts / scopedDisputes.length).toFixed(2))
    : 0;

  const creditedCount = scopedDisputes.filter((d) => d.state === 'RESOLVED_CREDITED').length;
  const debitedCount = scopedDisputes.filter((d) => d.state === 'RESOLVED_DEBITED').length;
  const resolvedOutcomesCount = creditedCount + debitedCount;
  const liveWinRatePct =
    resolvedOutcomesCount > 0
      ? Number(((creditedCount / resolvedOutcomesCount) * 100).toFixed(1))
      : 0;

  const resolvedDurations = scopedDisputes
    .filter((d) => d.resolvedAt)
    .map((d) =>
      Math.max(1, (new Date(d.resolvedAt!).getTime() - new Date(d.raisedAt).getTime()) / 86_400_000)
    )
    .sort((a, b) => a - b);
  const liveMedianResolutionDays =
    resolvedDurations.length > 0
      ? Math.round(resolvedDurations[Math.floor(resolvedDurations.length / 2)]!)
      : 0;
  const agentTouchCount =
    scopedDisputes.reduce((s, d) => s + d.agentTouches, 0) + agentRuns.length;

  const rbiWatchlistCount = useMemo(
    () =>
      scopedDisputes.filter((d) =>
        isOnRbiBreachWatchlist(evaluateDualClocks(d, settings.simulatedNowIso, rules))
      ).length,
    [scopedDisputes, settings.simulatedNowIso, rules]
  );

  const queueChartData = useMemo(() => {
    const stateCounts = new Map<string, number>();
    for (const d of scopedDisputes) {
      stateCounts.set(d.state, (stateCounts.get(d.state) ?? 0) + 1);
    }
    return Array.from(stateCounts.entries()).map(([state, count]) => ({
      state: state.replace(/_/g, ' ').slice(0, 14),
      count,
    }));
  }, [scopedDisputes]);

  const channelChartData = useMemo(
    () =>
      CHANNEL_BASELINE.map((c) => {
        const liveCount = scopedDisputes.filter((d) => d.intakeChannel === c.key).length;
        return {
          channel: c.channel,
          baselineSharePct: c.sharePct,
          monthlyVolK: Number((c.monthlyVol / 1000).toFixed(1)),
          liveCount,
        };
      }),
    [scopedDisputes]
  );

  const monthlyPortfolioTrend = useMemo(() => {
    const byWeek = new Map<
      string,
      { month: string; raised: number; rbiWatchlist: number; missedCutoff: number }
    >();
    for (const d of scopedDisputes) {
      const dt = new Date(d.raisedAt);
      const day = dt.getUTCDay();
      const diffToMonday = day === 0 ? -6 : 1 - day;
      const weekStart = new Date(dt.getTime() + diffToMonday * 86_400_000);
      const bucket = weekStart.toISOString().slice(5, 10);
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
  }, [scopedDisputes, rules, settings.simulatedNowIso]);

  const heatmap = useMemo(() => {
    const nets = selectedNetwork === 'ALL' ? NETWORKS : [selectedNetwork];
    return nets.map((net) => {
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
  }, [disputes, rules, settings.simulatedNowIso, selectedNetwork]);

  const totalMissedExposureInr = heatmap.reduce((s, h) => s + h.atRiskExposureInr, 0);
  const totalPortfolioExposureInr = scopedDisputes.reduce((s, d) => s + d.amountInr, 0);
  const atRiskSharePct =
    totalPortfolioExposureInr > 0
      ? Number(((totalMissedExposureInr / totalPortfolioExposureInr) * 100).toFixed(1))
      : 0;

  return (
    <div className="space-y-5">
      {/* Header + Interactive Network & Mode Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#1E1B3A] tracking-tight">
            Executive Business Dashboard
          </h1>
          <p className="text-xs text-[#7A7596]">
            Interactive telemetry comparing Ridgeway Bank&apos;s 6.2M-card baseline against{' '}
            {scopedDisputes.length} live cohort disputes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-[#E4DFFC] bg-[#F5F3FF] p-1 text-xs">
            {(['ALL', ...NETWORKS] as const).map((net) => (
              <button
                key={net}
                type="button"
                onClick={() => setSelectedNetwork(net)}
                className={`px-2.5 py-1 rounded-lg font-semibold transition-colors ${
                  selectedNetwork === net
                    ? 'bg-[#7C3AED] text-white shadow-xs'
                    : 'text-[#4B4766] hover:text-[#1E1B3A]'
                }`}
              >
                {net}
              </button>
            ))}
          </div>

          <div className="inline-flex rounded-xl border border-[#E4DFFC] bg-white p-1 text-xs">
            <button
              type="button"
              onClick={() => setSelectedView('LIVE')}
              className={`px-2.5 py-1 rounded-lg font-semibold transition-colors ${
                selectedView === 'LIVE'
                  ? 'bg-[#7C3AED] text-white'
                  : 'text-[#4B4766] hover:text-[#1E1B3A]'
              }`}
            >
              Live Cohort
            </button>
            <button
              type="button"
              onClick={() => setSelectedView('BASELINE')}
              className={`px-2.5 py-1 rounded-lg font-semibold transition-colors ${
                selectedView === 'BASELINE'
                  ? 'bg-[#7C3AED] text-white'
                  : 'text-[#4B4766] hover:text-[#1E1B3A]'
              }`}
            >
              Bank Baseline
            </button>
          </div>
        </div>
      </div>

      {/* Problem Statement Scale Strip (6.2M cards, 52k/mo, ₹19 Cr write-off, 1,900 Ombudsman/qtr) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-[#E4DFFC] bg-white p-3.5 shadow-xs">
          <div className="text-[11px] font-medium text-[#7A7596] flex items-center gap-1.5">
            <CreditCard className="w-3.5 h-3.5 text-[#7C3AED]" /> Card Portfolio &amp; Volume
          </div>
          <div className="text-lg font-bold text-[#1E1B3A] mt-1 tabular-nums">
            6.2M Cards • 52k/mo
          </div>
          <div className="text-[11px] text-[#7A7596] mt-0.5">
            Live cohort: {scopedDisputes.length} disputes
          </div>
        </div>

        <div className="rounded-2xl border border-[#E4DFFC] bg-white p-3.5 shadow-xs">
          <div className="text-[11px] font-medium text-[#7A7596] flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-red-600" /> Missed-Deadline Write-Offs
          </div>
          <div className="text-lg font-bold text-red-700 mt-1 tabular-nums">
            {selectedView === 'BASELINE' ? '₹19 Cr/yr (9%)' : `${atRiskSharePct}% At-Risk`}
          </div>
          <div className="text-[11px] text-[#7A7596] mt-0.5 tabular-nums">
            {selectedView === 'BASELINE'
              ? 'Filed after 17:00 IST cut-off'
              : `₹${(totalMissedExposureInr / 100_000).toFixed(2)} L live exposure`}
          </div>
        </div>

        <div className="rounded-2xl border border-[#E4DFFC] bg-white p-3.5 shadow-xs">
          <div className="text-[11px] font-medium text-[#7A7596] flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-amber-600" /> RBI Ombudsman Watch
          </div>
          <div className="text-lg font-bold text-[#1E1B3A] mt-1 tabular-nums">
            {selectedView === 'BASELINE' ? '1,900/qtr (+40% YoY)' : `${rbiWatchlistCount} Watchlist`}
          </div>
          <div className="text-[11px] text-[#7A7596] mt-0.5">
            {ombudsmanRecords.length} logged ombudsman records
          </div>
        </div>

        <div className="rounded-2xl border border-[#E4DFFC] bg-white p-3.5 shadow-xs">
          <div className="text-[11px] font-medium text-[#7A7596] flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-[#7C3AED]" /> Ops Capacity (120 Staff)
          </div>
          <div className="text-lg font-bold text-[#6D28D9] mt-1 tabular-nums">
            {selectedView === 'BASELINE' ? '3.4 touches/case' : `${avgHumanTouches} touches/case`}
          </div>
          <div className="text-[11px] text-emerald-700 mt-0.5 tabular-nums">
            {agentTouchCount} autonomous agent runs
          </div>
        </div>
      </div>

      {/* Executive Agentic System Picture */}
      <div className="rounded-2xl border border-[#DDD6FE] bg-[#F5F3FF]/70 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="text-xs font-bold uppercase tracking-wider text-[#6D28D9] flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5" /> Agentic Operations Snapshot (Live Store)
          </div>
          <div className="flex flex-wrap gap-4 text-xs text-[#4B4766] tabular-nums">
            <span>
              <strong className="text-[#1E1B3A]">{agents.filter((a) => a.enabled).length}</strong>/
              {agents.length} Agents Active
            </span>
            <span>
              <strong className="text-[#1E1B3A]">
                {scopedDisputes.filter((d) => d.clarityPacket).length}
              </strong>{' '}
              Clarity Packets Sent
            </span>
            <span>
              <strong className="text-[#1E1B3A]">
                {agentRuns.filter((r) => r.criticReview?.passed).length}
              </strong>{' '}
              Critic-Verified Runs
            </span>
            <span>
              <strong className="text-[#1E1B3A]">
                {traces.filter((t) => t.injectionBlocked || t.status === 'BLOCKED').length}
              </strong>{' '}
              Guardrail Blocks ({traces.reduce((s, t) => s + t.panRedactedCount, 0)} PANs redacted)
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => navigate('/architecture')}
          className="px-3.5 py-2 rounded-xl bg-[#7C3AED] hover:bg-[#6D28D9] text-xs font-semibold text-white transition-colors"
        >
          View Live Architecture Diagram →
        </button>
      </div>

      {/* 6 Problem-Statement Outcome KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
        <div className="rounded-2xl border border-[#E4DFFC] bg-white p-3.5 shadow-xs">
          <div className="text-[11px] font-medium text-[#7A7596]">At-Risk Deadline Exposure</div>
          <div className="text-xl font-bold text-red-700 mt-1 tabular-nums">
            ₹{(totalMissedExposureInr / 100_000).toFixed(2)} L
          </div>
          <div className="text-[11px] text-[#7A7596] flex items-center gap-1 mt-0.5 tabular-nums">
            <TrendingDown className="w-3 h-3 text-red-600" /> {atRiskSharePct}% vs 9% baseline
          </div>
        </div>

        <div className="rounded-2xl border border-[#E4DFFC] bg-white p-3.5 shadow-xs">
          <div className="text-[11px] font-medium text-[#7A7596]">Resolved Credit Rate</div>
          <div className="text-xl font-bold text-[#6D28D9] mt-1 tabular-nums">
            {liveWinRatePct}%
          </div>
          <div className="text-[11px] text-emerald-700 flex items-center gap-1 mt-0.5 tabular-nums">
            <TrendingUp className="w-3 h-3" /> {creditedCount}/{resolvedOutcomesCount} (22% wrong-code loss baseline)
          </div>
        </div>

        <div className="rounded-2xl border border-[#E4DFFC] bg-white p-3.5 shadow-xs">
          <div className="text-[11px] font-medium text-[#7A7596]">Median Resolution Time</div>
          <div className="text-xl font-bold text-[#1E1B3A] mt-1 tabular-nums">
            {liveMedianResolutionDays} days
          </div>
          <div className="text-[11px] text-emerald-700 flex items-center gap-1 mt-0.5 tabular-nums">
            <TrendingDown className="w-3 h-3" /> -{Math.max(0, 34 - liveMedianResolutionDays)}d vs 34d baseline
          </div>
        </div>

        <div className="rounded-2xl border border-[#E4DFFC] bg-white p-3.5 shadow-xs">
          <div className="text-[11px] font-medium text-[#7A7596]">Clarity Gate Deflections</div>
          <div className="text-xl font-bold text-emerald-700 mt-1 tabular-nums">
            {deflectionCount}
          </div>
          <div className="text-[11px] text-[#7A7596] flex items-center gap-1 mt-0.5">
            <ShieldCheck className="w-3 h-3 text-emerald-600" /> Targets 31% unrecognised
          </div>
        </div>

        <div className="rounded-2xl border border-[#E4DFFC] bg-white p-3.5 shadow-xs">
          <div className="text-[11px] font-medium text-[#7A7596]">Human Touches / Dispute</div>
          <div className="text-xl font-bold text-[#6D28D9] mt-1 tabular-nums">
            {avgHumanTouches}
          </div>
          <div className="text-[11px] text-emerald-700 flex items-center gap-1 mt-0.5">
            <TrendingDown className="w-3 h-3" /> vs 3.4 baseline
          </div>
        </div>

        <div className="rounded-2xl border border-[#E4DFFC] bg-white p-3.5 shadow-xs">
          <div className="text-[11px] font-medium text-[#7A7596]">Repeat Contacts / Dispute</div>
          <div className="text-xl font-bold text-[#1E1B3A] mt-1 tabular-nums">
            {avgRepeatContacts}
          </div>
          <div className="text-[11px] text-[#7A7596] mt-0.5 tabular-nums">
            Targets 40% incomplete emails
          </div>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="rounded-2xl border border-[#E4DFFC] bg-white p-4 space-y-3 shadow-xs">
          <h2 className="text-sm font-semibold text-[#1E1B3A]">Queue Distribution by State</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={queueChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="state" tick={{ fill: '#64748b', fontSize: 10 }} />
                <YAxis tick={{ fill: '#64748b', fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#ffffff',
                    borderColor: '#E4DFFC',
                    borderRadius: '10px',
                    fontSize: '12px',
                    color: '#1E1B3A',
                  }}
                />
                <Bar dataKey="count" fill="#7C3AED" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-[#E4DFFC] bg-white p-4 space-y-3 shadow-xs">
          <h2 className="text-sm font-semibold text-[#1E1B3A]">
            Intake Channel Mix (52k/mo Baseline vs Live)
          </h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={channelChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="channel" tick={{ fill: '#64748b', fontSize: 11 }} />
                <YAxis tick={{ fill: '#64748b', fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#ffffff',
                    borderColor: '#E4DFFC',
                    borderRadius: '10px',
                    fontSize: '12px',
                    color: '#1E1B3A',
                  }}
                />
                <Bar
                  dataKey={selectedView === 'BASELINE' ? 'baselineSharePct' : 'liveCount'}
                  name={selectedView === 'BASELINE' ? 'Baseline Share (%)' : 'Live Cohort Disputes'}
                  fill="#7C3AED"
                  radius={[6, 6, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-[#E4DFFC] bg-white p-4 space-y-3 shadow-xs">
          <h2 className="text-sm font-semibold text-[#1E1B3A]">
            Weekly Cohort, RBI Watchlist &amp; Cut-Offs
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
                    borderColor: '#E4DFFC',
                    borderRadius: '10px',
                    fontSize: '12px',
                    color: '#1E1B3A',
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="raised"
                  name="Disputes Raised"
                  stroke="#7C3AED"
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
      <div className="rounded-2xl border border-[#E4DFFC] bg-white p-4 space-y-3 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[#1E1B3A]">
            Network Deadline Hit Map (17:00 IST Cut-Offs — Live Computed)
          </h2>
          <span className="text-xs text-[#7A7596] tabular-nums">
            Total At-Risk Exposure: ₹{totalMissedExposureInr.toLocaleString('en-IN')}
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {heatmap.map((h) => (
            <div
              key={h.network}
              onClick={() =>
                setSelectedNetwork((prev) => (prev === h.network ? 'ALL' : h.network))
              }
              role="button"
              tabIndex={0}
              onKeyDown={(e) =>
                e.key === 'Enter' &&
                setSelectedNetwork((prev) => (prev === h.network ? 'ALL' : h.network))
              }
              className={`rounded-xl border p-3.5 space-y-2.5 cursor-pointer transition-all ${
                selectedNetwork === h.network
                  ? 'border-[#7C3AED] bg-[#F5F3FF]/60 ring-1 ring-[#7C3AED]/20'
                  : 'border-[#E4DFFC] bg-[#FAF9FF] hover:border-[#C4B5FD]'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-[#1E1B3A]">{h.network}</span>
                <span className="text-[11px] font-medium text-[#7A7596] tabular-nums">
                  {h.total} cases • avg {h.avgHoursLeft}h left
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1 text-center text-xs tabular-nums">
                <div className="rounded-lg bg-white border border-[#E4DFFC] p-1.5">
                  <div className="font-bold text-[#1E1B3A]">{h.ok}</div>
                  <div className="text-[10px] text-[#7A7596]">OK</div>
                </div>
                <div className="rounded-lg bg-amber-50 border border-amber-200 p-1.5">
                  <div className="font-bold text-amber-800">{h.amber}</div>
                  <div className="text-[10px] text-amber-700">72h</div>
                </div>
                <div className="rounded-lg bg-red-50 border border-red-200 p-1.5">
                  <div className="font-bold text-red-700">{h.red}</div>
                  <div className="text-[10px] text-red-600">24h</div>
                </div>
                <div className="rounded-lg bg-red-50 border border-red-200 p-1.5">
                  <div className="font-bold text-red-700">{h.missed}</div>
                  <div className="text-[10px] text-red-700">Missed</div>
                </div>
              </div>
              <div className="text-[11px] text-[#4B4766] flex items-center justify-between pt-1 border-t border-[#E4DFFC] tabular-nums">
                <span>At-Risk Exposure</span>
                <span className="font-semibold text-[#1E1B3A]">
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
