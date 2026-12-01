import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FastForward,
  FileWarning,
  Inbox,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { useAppStore } from '../../state/useAppStore';
import { evaluateDualClocks, isOnRbiBreachWatchlist } from '../../domain/deadlines';
import { StatusBadge } from '../../components/StatusBadge';
import { GovernanceClosurePanel } from './GovernanceClosurePanel';
import type { CardNetwork, DisputeState } from '../../domain/types';

const TERMINAL_STATES: DisputeState[] = [
  'CLOSED',
  'DEFLECTED_BY_MERCHANT_CLARITY',
  'RESOLVED_CREDITED',
  'RESOLVED_DEBITED',
  'CUSTOMER_LETTER_SENT',
];

export const OperationsHomePage: React.FC = () => {
  const {
    currentUser,
    disputes,
    emailQueue,
    agents,
    mcpConnections,
    rules,
    settings,
    setSelectedDisputeId,
    advanceClockHours,
    resetClock,
    transitionDisputeState,
  } = useAppStore();
  const navigate = useNavigate();

  const [alertFilter, setAlertFilter] = useState<'ALL' | 'MISSED' | 'RED' | 'AMBER'>('ALL');
  const [networkFilter, setNetworkFilter] = useState<'ALL' | CardNetwork>('ALL');
  const [rbiFilter, setRbiFilter] = useState<'ALL' | 'PC_T10' | 'RES_T90'>('ALL');
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const summary = useMemo(() => {
    const remaining = disputes.filter((d) => !TERMINAL_STATES.includes(d.state));
    const urgentNetwork: { dispute: (typeof disputes)[number]; clocks: ReturnType<typeof evaluateDualClocks> }[] = [];
    const rbiWatchlist: { dispute: (typeof disputes)[number]; clocks: ReturnType<typeof evaluateDualClocks> }[] = [];

    let amberCount = 0;
    let redCount = 0;
    let missedCount = 0;
    let t8WatchCount = 0;
    let t10BreachCount = 0;
    let t75WatchCount = 0;
    let t90BreachCount = 0;
    let zeroLiabilityCount = 0;

    for (const d of remaining) {
      const c = evaluateDualClocks(d, settings.simulatedNowIso, rules);
      if (c.networkAlert === 'AMBER') amberCount += 1;
      if (c.networkAlert === 'RED') redCount += 1;
      if (c.networkAlert === 'MISSED') missedCount += 1;

      if (c.networkAlert === 'RED' || c.networkAlert === 'MISSED' || c.networkAlert === 'AMBER') {
        urgentNetwork.push({ dispute: d, clocks: c });
      }

      if (c.rbiProvisionalCreditWatchlist) t8WatchCount += 1;
      if (c.rbiProvisionalCreditBreached) t10BreachCount += 1;
      if (c.rbiResolutionWatchlist) t75WatchCount += 1;
      if (c.rbiCompensationFlag) t90BreachCount += 1;
      if (c.reportedWithin3WorkingDays) zeroLiabilityCount += 1;

      if (isOnRbiBreachWatchlist(c)) {
        rbiWatchlist.push({ dispute: d, clocks: c });
      }
    }

    urgentNetwork.sort((a, b) => a.clocks.hoursToCutoff - b.clocks.hoursToCutoff);
    rbiWatchlist.sort((a, b) => b.clocks.daysSinceRaised - a.clocks.daysSinceRaised);

    const recentEvents = disputes
      .flatMap((d) =>
        d.timeline.map((evt) => ({
          ...evt,
          caseRef: d.caseRef,
          disputeId: d.id,
          merchantName: d.merchantName,
          amountInr: d.amountInr,
        }))
      )
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .slice(0, 10);

    return {
      totalDisputes: disputes.length,
      remainingCount: remaining.length,
      totalExposureInr: remaining.reduce((s, d) => s + d.amountInr, 0),
      amberCount,
      redCount,
      missedCount,
      t8WatchCount,
      t10BreachCount,
      t75WatchCount,
      t90BreachCount,
      zeroLiabilityCount,
      urgentNetwork,
      rbiWatchlist,
      recentEvents,
    };
  }, [disputes, rules, settings.simulatedNowIso]);

  const filteredUrgent = useMemo(() => {
    return summary.urgentNetwork
      .filter(({ dispute, clocks }) => {
        if (networkFilter !== 'ALL' && dispute.network !== networkFilter) return false;
        if (alertFilter !== 'ALL' && clocks.networkAlert !== alertFilter) return false;
        return true;
      })
      .slice(0, 12);
  }, [summary.urgentNetwork, networkFilter, alertFilter]);

  const filteredRbi = useMemo(() => {
    return summary.rbiWatchlist
      .filter(({ clocks }) => {
        if (rbiFilter === 'PC_T10')
          return clocks.rbiProvisionalCreditWatchlist || clocks.rbiProvisionalCreditBreached;
        if (rbiFilter === 'RES_T90')
          return clocks.rbiResolutionWatchlist || clocks.rbiCompensationFlag;
        return true;
      })
      .slice(0, 12);
  }, [summary.rbiWatchlist, rbiFilter]);

  const canQueueBatch =
    currentUser && ['DISPUTE_OPERATOR', 'OPS_GOVERNANCE_APPROVER'].includes(currentUser.role);

  const handleQuickQueue = (e: React.MouseEvent, disputeId: string, caseRef: string) => {
    e.stopPropagation();
    try {
      transitionDisputeState(
        disputeId,
        'QUEUED_FOR_DAILY_BATCH',
        'Queued from Operations SLA Command Home before 17:00 IST cut-off'
      );
      setActionNotice(`Queued ${caseRef} into today's 17:00 IST Daily Network Batch.`);
    } catch (err) {
      setActionNotice(err instanceof Error ? err.message : 'Unable to queue dispute');
    }
  };

  const canOpenQueue =
    currentUser &&
    ['DISPUTE_OPERATOR', 'OPS_GOVERNANCE_APPROVER'].includes(
      currentUser.role
    );

  const openCaseInQueue = (disputeId: string) => {
    setSelectedDisputeId(disputeId);
    if (canOpenQueue) {
      navigate('/queue');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#1E1B3A] tracking-tight">
            {currentUser?.role === 'DISPUTE_OPERATOR'
              ? 'Dispute Operator — Operations Home'
              : currentUser?.role === 'OPS_GOVERNANCE_APPROVER'
              ? 'Ops Governance Approver — Command Home'
              : currentUser?.role === 'PLATFORM_OWNER'
              ? 'Platform Owner — Operations & SLA Home'
              : 'Customer — Disputes Home'}
          </h1>
          <p className="text-xs text-[#7A7596]">
            {currentUser?.role === 'DISPUTE_OPERATOR'
              ? 'Monitor Auto-Intake, Clarity Agent Hub, and ≤90% Critic Review Queue cases.'
              : currentUser?.role === 'OPS_GOVERNANCE_APPROVER'
              ? 'Approve Stage-4 disputes, export Daily 17:00 IST Batches, and review Fraud Handoffs.'
              : currentUser?.role === 'PLATFORM_OWNER'
              ? 'Portfolio SLA health, RBI cut-offs, and platform-wide agent operations.'
              : 'Track your active disputes and open Clarity AI Assistant.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs">
            <Clock className="w-3.5 h-3.5 text-blue-800" />
            <span className="font-mono text-slate-700 tabular-nums">
              {new Date(settings.simulatedNowIso).toLocaleString('en-IN', {
                day: '2-digit',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit',
                timeZone: 'Asia/Kolkata',
              })}{' '}
              IST
            </span>
            <button
              type="button"
              onClick={() => advanceClockHours(24)}
              className="ml-1 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-[11px] font-semibold text-slate-800"
              title="Advance simulated clock by 24 hours to test Red/Missed/RBI alerts"
            >
              <FastForward className="w-3 h-3" /> +24h
            </button>
            <button
              type="button"
              onClick={() => advanceClockHours(72)}
              className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-[11px] font-semibold text-slate-800"
            >
              +72h
            </button>
            <button
              type="button"
              onClick={() => {
                resetClock();
                setActionNotice('Simulated clock reset to baseline IST timestamp.');
              }}
              className="p-1 rounded hover:bg-slate-100 text-slate-500"
              title="Reset simulated clock"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          </div>
          {canOpenQueue && (
            <button
              type="button"
              onClick={() => navigate('/queue')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-800 hover:bg-blue-900 text-xs font-semibold text-white transition-colors"
            >
              <Inbox className="w-3.5 h-3.5" />
              Open Disputes Queue
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {actionNotice && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs text-blue-900 flex items-center justify-between gap-2">
          <span>{actionNotice}</span>
          <button
            type="button"
            onClick={() => setActionNotice(null)}
            className="text-blue-700 font-semibold hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Role-Specific Command Strip (Tailored for all 4 roles) */}
      {currentUser && (
        <div className="rounded-2xl border border-[#DDD6FE] bg-[#F5F3FF]/70 p-4 flex flex-wrap items-center justify-between gap-3">
          {currentUser.role === 'DISPUTE_OPERATOR' && (
            <>
              <div className="flex flex-wrap gap-4 text-xs text-[#4B4766] tabular-nums">
                <span>
                  <strong className="text-[#1E1B3A]">
                    {disputes.filter((d) => ['RAISED', 'CATEGORISED', 'EVIDENCE_GATHERING'].includes(d.state)).length}
                  </strong>{' '}
                  Operator Queue
                </span>
                <span>
                  <strong className="text-[#1E1B3A]">
                    {disputes.filter((d) => d.clarityPacket?.customerDecision === 'PENDING').length}
                  </strong>{' '}
                  Clarity Pending
                </span>
                <span>
                  <strong className="text-[#1E1B3A]">
                    {emailQueue.filter((e) => e.status === 'UNPROCESSED').length}
                  </strong>{' '}
                  Incoming Emails
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => navigate('/email-queue')} className="px-3 py-1.5 rounded-full bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-xs font-semibold">
                  Auto-Intake
                </button>
                <button type="button" onClick={() => navigate('/queue')} className="px-3 py-1.5 rounded-full bg-white border border-[#DDD6FE] text-[#6D28D9] text-xs font-semibold">
                  Disputes Queue
                </button>
                <button type="button" onClick={() => navigate('/clarity-agent')} className="px-3 py-1.5 rounded-full bg-white border border-[#DDD6FE] text-[#6D28D9] text-xs font-semibold">
                  Clarity Hub
                </button>
              </div>
            </>
          )}

          {currentUser.role === 'OPS_GOVERNANCE_APPROVER' && (
            <>
              <div className="flex flex-wrap gap-4 text-xs text-[#4B4766] tabular-nums">
                <span>
                  <strong className="text-[#1E1B3A]">
                    {disputes.filter((d) => ['PROVISIONAL_CREDIT_DECISION', 'READY_TO_FILE'].includes(d.state)).length}
                  </strong>{' '}
                  Stage-4 Approval Queue
                </span>
                <span>
                  <strong className="text-[#1E1B3A]">
                    {disputes.filter((d) => d.state === 'QUEUED_FOR_DAILY_BATCH').length}
                  </strong>{' '}
                  Queued for Daily Batch
                </span>
                <span>
                  <strong className="text-red-700">
                    {disputes.filter((d) => d.state === 'FRAUD_HANDOFF').length}
                  </strong>{' '}
                  Fraud Handoffs
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => navigate('/queue')} className="px-3 py-1.5 rounded-full bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-xs font-semibold">
                  Approval Queue
                </button>
                <button type="button" onClick={() => navigate('/batch')} className="px-3 py-1.5 rounded-full bg-white border border-[#DDD6FE] text-[#6D28D9] text-xs font-semibold">
                  Daily Batch Exporter
                </button>
                <button type="button" onClick={() => navigate('/fraud')} className="px-3 py-1.5 rounded-full bg-white border border-[#DDD6FE] text-[#6D28D9] text-xs font-semibold">
                  Fraud Handoff
                </button>
              </div>
            </>
          )}

          {currentUser.role === 'PLATFORM_OWNER' && (
            <>
              <div className="flex flex-wrap gap-4 text-xs text-[#4B4766] tabular-nums">
                <span>
                  <strong className="text-[#1E1B3A]">
                    {agents.filter((a) => a.enabled).length}/{agents.length}
                  </strong>{' '}
                  Active Agents
                </span>
                <span>
                  <strong className="text-[#1E1B3A]">
                    {mcpConnections.filter((m) => m.status === 'CONNECTED').length}/{mcpConnections.length}
                  </strong>{' '}
                  MCP Connected
                </span>
                <span>
                  <strong className="text-[#1E1B3A]">{disputes.length}</strong> Cohort Disputes
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => navigate('/dashboard')} className="px-3 py-1.5 rounded-full bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-xs font-semibold">
                  Business Dashboard
                </button>
                <button type="button" onClick={() => navigate('/architecture')} className="px-3 py-1.5 rounded-full bg-white border border-[#DDD6FE] text-[#6D28D9] text-xs font-semibold">
                  Live Architecture
                </button>
                <button type="button" onClick={() => navigate('/admin')} className="px-3 py-1.5 rounded-full bg-white border border-[#DDD6FE] text-[#6D28D9] text-xs font-semibold">
                  Admin Command
                </button>
              </div>
            </>
          )}

          {currentUser.role === 'CUSTOMER' && (
            <>
              <div className="text-xs text-[#4B4766]">
                <strong className="text-[#1E1B3A]">
                  {disputes.filter((d) => d.customerId === (currentUser.customerId ?? 'cust_001')).length}
                </strong>{' '}
                disputes on your account. Use Clarity AI Assistant to raise or track a dispute.
              </div>
              <button type="button" onClick={() => navigate('/customer')} className="px-3.5 py-1.5 rounded-full bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-xs font-semibold">
                Open Customer Portal
              </button>
            </>
          )}
        </div>
      )}

      {currentUser?.role === 'OPS_GOVERNANCE_APPROVER' && (
        <GovernanceClosurePanel onStatusMsg={(msg) => setActionNotice(msg)} />
      )}

      {/* Top Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs font-medium text-slate-500">Remaining Open Disputes</div>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {summary.remainingCount}
            <span className="text-xs font-normal text-slate-500 ml-1.5">
              / {summary.totalDisputes} total
            </span>
          </div>
          <div className="text-xs text-slate-500 mt-1 tabular-nums">
            Active exposure: ₹{summary.totalExposureInr.toLocaleString('en-IN')}
          </div>
        </div>

        <div className="rounded-xl border border-red-200 bg-red-50/50 p-4 shadow-xs">
          <div className="text-xs font-medium text-red-800 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-red-600" />
            Urgent Network Cut-Offs
          </div>
          <div className="text-2xl font-bold text-red-700 mt-1 tabular-nums">
            {summary.redCount + summary.missedCount}
          </div>
          <div className="text-xs text-red-700/80 mt-1 tabular-nums">
            {summary.redCount} Red (&le;24h) • {summary.missedCount} Missed • {summary.amberCount} Amber (72h)
          </div>
        </div>

        <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4 shadow-xs">
          <div className="text-xs font-medium text-amber-900 flex items-center gap-1.5">
            <ShieldAlert className="w-3.5 h-3.5 text-amber-600" />
            RBI T+10 Provisional Credit SLA
          </div>
          <div className="text-2xl font-bold text-amber-800 mt-1 tabular-nums">
            {summary.t8WatchCount + summary.t10BreachCount}
          </div>
          <div className="text-xs text-amber-800/80 mt-1 tabular-nums">
            {summary.t8WatchCount} at T+8 Watchlist • {summary.t10BreachCount} Breached (&gt;10d)
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
            <FileWarning className="w-3.5 h-3.5 text-blue-800" />
            RBI T+90 Resolution &amp; Zero-Liability
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {summary.t75WatchCount + summary.t90BreachCount}
          </div>
          <div className="text-xs text-slate-500 mt-1 tabular-nums">
            {summary.t75WatchCount} at T+75 • {summary.t90BreachCount} Compensation Flag •{' '}
            {summary.zeroLiabilityCount} &le;3d
          </div>
        </div>
      </div>

      {/* RBI Guidelines Reference Strip */}
      <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-4">
        <div className="text-xs font-bold uppercase tracking-wider text-blue-900 mb-2.5 flex items-center gap-1.5">
          <ShieldCheck className="w-4 h-4 text-blue-800" />
          RBI Statutory Guidelines &amp; Dual-Clock SLA Rules
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="rounded-lg bg-white border border-blue-100 p-3">
            <div className="font-semibold text-slate-900">1. Zero-Liability Window (3 Working Days)</div>
            <p className="text-slate-600 mt-1">
              Customer reporting within 3 working days of unauthorised transaction qualifies for
              zero-liability assessment.
            </p>
          </div>
          <div className="rounded-lg bg-white border border-blue-100 p-3">
            <div className="font-semibold text-slate-900">2. Shadow Reversal (T+10 Business Days)</div>
            <p className="text-slate-600 mt-1">
              Provisional credit must be applied within T+10 Indian banking business days. Auto-escalates
              to Watchlist at T+8 business days.
            </p>
          </div>
          <div className="rounded-lg bg-white border border-blue-100 p-3">
            <div className="font-semibold text-slate-900">3. Final Resolution (T+90 Days) &amp; 17:00 IST</div>
            <p className="text-slate-600 mt-1">
              Cases unresolved at T+75 escalate; T+90 breach triggers statutory compensation flag.
              Network batch cut-off is 17:00 IST daily.
            </p>
          </div>
        </div>
      </div>

      {/* Recommended Next Case (Urgency Picker) */}
      {summary.urgentNetwork.length > 0 && (() => {
        const top = summary.urgentNetwork[0]!;
        return (
          <div className="rounded-md border border-[#d1d9e0] dark:border-[#30363d] border-l-4 border-l-[#cf222e] dark:border-l-[#da3633] bg-white dark:bg-[#161b22] p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#cf222e] dark:text-[#ff7b72] flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5" />
                Recommended Next Case (Highest RBI &amp; 17:00 IST Urgency)
              </div>
              <div className="text-sm font-semibold text-slate-900 dark:text-[#f0f6fc]">
                {top.dispute.caseRef} — {top.dispute.merchantName} (₹
                {top.dispute.amountInr.toLocaleString('en-IN')})
              </div>
              <div className="text-xs text-slate-600 dark:text-[#8b949e]">
                {top.dispute.network} •{' '}
                {top.clocks.networkAlert === 'MISSED'
                  ? `Missed 17:00 IST cut-off (${Math.abs(top.clocks.hoursToCutoff)}h ago)`
                  : `${top.clocks.hoursToCutoff}h remaining to 17:00 IST`}{' '}
                • Day {Math.round(top.clocks.daysSinceRaised)} RBI Clock
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => openCaseInQueue(top.dispute.id)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#cf222e] hover:bg-[#a40e26] dark:bg-[#da3633] dark:hover:bg-[#b62324] text-xs font-semibold text-white transition-colors"
              >
                Action Now <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        );
      })()}

      {/* Urgent Deadlines + RBI Watchlist */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Urgent Network Cut-Offs */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-red-600" />
              Urgent Network Deadlines (17:00 IST Cut-Off)
            </h2>
            <select
              aria-label="Filter urgent deadlines by network"
              value={networkFilter}
              onChange={(e) => setNetworkFilter(e.target.value as 'ALL' | CardNetwork)}
              className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700"
            >
              <option value="ALL">All Networks</option>
              <option value="VISA">VISA</option>
              <option value="MASTERCARD">MASTERCARD</option>
              <option value="RUPAY">RUPAY</option>
              <option value="AMEX">AMEX</option>
            </select>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(['ALL', 'MISSED', 'RED', 'AMBER'] as const).map((sev) => (
              <button
                key={sev}
                type="button"
                onClick={() => setAlertFilter(sev)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                  alertFilter === sev
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {sev === 'ALL'
                  ? `All (${summary.urgentNetwork.length})`
                  : sev === 'MISSED'
                  ? `Missed (${summary.missedCount})`
                  : sev === 'RED'
                  ? `Red ≤24h (${summary.redCount})`
                  : `Amber ≤72h (${summary.amberCount})`}
              </button>
            ))}
          </div>
          {filteredUrgent.length === 0 ? (
            <div className="text-xs text-slate-500 py-6 text-center">
              No matching Amber, Red, or Missed network deadlines right now.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto pr-1">
              {filteredUrgent.map(({ dispute: d, clocks: c }) => (
                <div
                  key={d.id}
                  onClick={() => openCaseInQueue(d.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === 'Enter' && openCaseInQueue(d.id)}
                  className="w-full py-2.5 px-2 rounded-md hover:bg-slate-50 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-mono font-semibold text-blue-800">{d.caseRef}</span>
                      <span className="text-[11px] font-medium text-slate-500">{d.network}</span>
                      <StatusBadge state={d.state} />
                    </div>
                    <div className="text-xs text-slate-700 truncate mt-0.5">
                      {d.merchantName} • {d.customerName}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {canQueueBatch && d.state === 'READY_TO_FILE' && (
                      <button
                        type="button"
                        onClick={(e) => handleQuickQueue(e, d.id, d.caseRef)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 text-[11px] font-semibold"
                        title="Queue directly for today's 17:00 IST Daily Network Batch"
                      >
                        <Send className="w-3 h-3" /> Queue
                      </button>
                    )}
                    <div className="text-right">
                      <div className="text-xs font-bold text-slate-900 tabular-nums">
                        ₹{d.amountInr.toLocaleString('en-IN')}
                      </div>
                      <div
                      className={`text-[11px] font-semibold tabular-nums ${
                        c.networkAlert === 'MISSED' || c.networkAlert === 'RED'
                          ? 'text-red-700'
                          : 'text-amber-700'
                      }`}
                    >
                      {c.hoursToCutoff > 0
                        ? `${c.hoursToCutoff}h left`
                        : `Missed (${Math.abs(c.hoursToCutoff)}h)`}
                    </div>
                  </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* RBI Statutory Watchlist */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 text-amber-600" />
              RBI Breach &amp; Watchlist Queue (T+8 / T+75)
            </h2>
            <div className="flex gap-1">
              {(['ALL', 'PC_T10', 'RES_T90'] as const).map((rf) => (
                <button
                  key={rf}
                  type="button"
                  onClick={() => setRbiFilter(rf)}
                  className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                    rbiFilter === rf
                      ? 'bg-amber-700 text-white border-amber-700'
                      : 'bg-slate-50 text-slate-600 border-slate-200'
                  }`}
                >
                  {rf === 'ALL'
                    ? `All (${summary.rbiWatchlist.length})`
                    : rf === 'PC_T10'
                    ? 'T+8/10 PC'
                    : 'T+75/90 Res'}
                </button>
              ))}
            </div>
          </div>
          {filteredRbi.length === 0 ? (
            <div className="text-xs text-slate-500 py-6 text-center flex items-center justify-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              No disputes currently match this RBI Breach Watchlist filter.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto pr-1">
              {filteredRbi.map(({ dispute: d, clocks: c }) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => openCaseInQueue(d.id)}
                  className="w-full py-2.5 px-2 -mx-2 rounded-md hover:bg-slate-50 flex items-center justify-between gap-3 text-left transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono font-semibold text-blue-800">{d.caseRef}</span>
                      <StatusBadge state={d.state} />
                    </div>
                    <div className="text-xs text-slate-700 truncate mt-0.5">
                      {d.merchantName} • Day {Math.round(c.daysSinceRaised)} since raised
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-xs font-bold text-slate-900 tabular-nums">
                      ₹{d.amountInr.toLocaleString('en-IN')}
                    </div>
                    <div className="text-[11px] font-semibold text-amber-800">
                      {c.rbiCompensationFlag
                        ? 'T+90 Breached'
                        : c.rbiProvisionalCreditBreached
                        ? 'T+10 PC Breached'
                        : c.rbiProvisionalCreditWatchlist
                        ? 'T+8 PC Watchlist'
                        : 'T+75 Resolution Watch'}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Live Timeline Activity Feed */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 shadow-xs">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900">Recent Dispute Timeline Activity</h2>
          <span className="text-xs text-slate-500">Latest 10 lifecycle events</span>
        </div>
        <div className="divide-y divide-slate-100">
          {summary.recentEvents.map((evt) => (
            <div
              key={evt.id}
              className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
            >
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => openCaseInQueue(evt.disputeId)}
                  className="font-mono font-semibold text-blue-800 hover:underline"
                >
                  {evt.caseRef}
                </button>
                <StatusBadge state={evt.toState} />
                <span className="text-slate-700 truncate">{evt.reason}</span>
              </div>
              <div className="text-slate-500 shrink-0 tabular-nums">
                {evt.actorName} •{' '}
                {new Date(evt.timestamp).toLocaleString('en-IN', {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
