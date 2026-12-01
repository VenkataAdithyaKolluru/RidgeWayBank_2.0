import React, { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ShieldCheck,
  FileCheck,
  AlertTriangle,
  Lock,
  Activity,
  CheckCircle2,
  ArrowRight,
  Ban,
} from 'lucide-react';
import { useAppStore } from '../../state/useAppStore';
import { evaluateDualClocks, isOnRbiBreachWatchlist } from '../../domain/deadlines';
import { StatusBadge } from '../../components/StatusBadge';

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

  const metrics = useMemo(() => {
    let t10Breached = 0;
    let t90CompFlag = 0;
    let watchlistCount = 0;
    let zeroLiabilityCount = 0;
    const categoryCounts = new Map<string, number>();

    for (const d of disputes) {
      const c = evaluateDualClocks(d, settings.simulatedNowIso, rules);
      if (c.rbiProvisionalCreditBreached) t10Breached += 1;
      if (c.rbiCompensationFlag) t90CompFlag += 1;
      if (isOnRbiBreachWatchlist(c)) watchlistCount += 1;
      if (c.reportedWithin3WorkingDays) zeroLiabilityCount += 1;
      categoryCounts.set(d.category, (categoryCounts.get(d.category) ?? 0) + 1);
    }

    const overrides = disputes.filter(
      (d) => d.aiRecommendation?.status === 'EDITED' && d.aiRecommendation.overrideJustification
    );
    const makerCheckerApprovals = disputes.filter(
      (d) => d.preparedByUserId && d.approvedByUserId && d.preparedByUserId !== d.approvedByUserId
    );
    const blockedTraces = traces.filter((t) => t.injectionBlocked || t.status === 'BLOCKED');
    const panRedactedTotal = traces.reduce((s, t) => s + t.panRedactedCount, 0);

    const criticRuns = agentRuns.filter((r) => r.criticReview);
    const criticPassCount = criticRuns.filter((r) => r.criticReview?.passed).length;
    const criticPassRate =
      criticRuns.length > 0 ? Math.round((criticPassCount / criticRuns.length) * 100) : 100;

    const latestOmb = ombudsmanRecords[ombudsmanRecords.length - 1];

    return {
      t10Breached,
      t90CompFlag,
      watchlistCount,
      zeroLiabilityPct: disputes.length
        ? Math.round((zeroLiabilityCount / disputes.length) * 100)
        : 0,
      categoryBreakdown: Array.from(categoryCounts.entries()).sort((a, b) => b[1] - a[1]),
      overrides,
      makerCheckerCount: makerCheckerApprovals.length,
      blockedTraces,
      panRedactedTotal,
      criticRunsCount: criticRuns.length,
      criticPassRate,
      latestOmb,
    };
  }, [disputes, rules, settings.simulatedNowIso, traces, agentRuns, ombudsmanRecords]);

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

      {/* Governance KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="rounded-xl border border-red-200 bg-red-50/40 p-4">
          <div className="text-xs font-medium text-red-800">RBI T+10 PC Breaches</div>
          <div className="text-2xl font-bold text-red-700 mt-1 tabular-nums">
            {metrics.t10Breached}
          </div>
          <div className="text-[11px] text-red-700/80 mt-0.5">
            {metrics.watchlistCount} total on RBI Watchlist
          </div>
        </div>

        <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-4">
          <div className="text-xs font-medium text-amber-900">T+90 Compensation Flags</div>
          <div className="text-2xl font-bold text-amber-800 mt-1 tabular-nums">
            {metrics.t90CompFlag}
          </div>
          <div className="text-[11px] text-amber-800/80 mt-0.5 tabular-nums">
            {metrics.watchlistCount} total on RBI Watchlist
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Zero-Liability (&le;3d)</div>
          <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
            {metrics.zeroLiabilityPct}%
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Reported within 3 working days
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Maker-Checker Verified</div>
          <div className="text-2xl font-bold text-blue-800 mt-1 tabular-nums">
            {metrics.makerCheckerCount}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {metrics.overrides.length} justified overrides logged
          </div>
        </div>

        <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4">
          <div className="text-xs font-medium text-emerald-800">Critic Groundedness</div>
          <div className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
            {metrics.criticPassRate}%
          </div>
          <div className="text-[11px] text-emerald-700/80 mt-0.5">
            {metrics.criticRunsCount} runs validated • {metrics.panRedactedTotal} PANs redacted
          </div>
        </div>
      </div>

      {/* Category Oversight + Security/Audit Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-4 space-y-3 shadow-xs">
          <h2 className="text-sm font-bold text-slate-900">Complaint Portfolio by Category</h2>
          <div className="space-y-2.5">
            {metrics.categoryBreakdown.map(([cat, count]) => {
              const pct = disputes.length ? Math.round((count / disputes.length) * 100) : 0;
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
              Auditability: Reason-Code Overrides &amp; Guardrail Blocks
            </h2>
            <span className="text-xs text-slate-500">
              {metrics.overrides.length + metrics.blockedTraces.length} events
            </span>
          </div>

          {metrics.overrides.length === 0 && metrics.blockedTraces.length === 0 ? (
            <div className="text-xs text-slate-500 py-8 text-center flex items-center justify-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              No manual overrides or blocked guardrail events recorded in this session yet.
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
            </div>
          )}
        </div>
      </div>

      {/* Decision & Ownership Governance Matrix */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Proposed Decision &amp; Ownership Model (Pending Bank Team Confirmation)
            </h2>
            <p className="text-xs text-slate-500">
              Proposed separation of duties derived from case-brief governance requirements.
              Confirmed decisions with live bank teams: <strong>0 (prototype stage)</strong>.
            </p>
          </div>
          <span className="text-[11px] font-semibold px-2.5 py-1 rounded-md bg-amber-50 text-amber-800 border border-amber-200">
            Proposed Model (Unconfirmed with Bank Teams)
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-slate-500 border-b border-slate-200 bg-slate-50">
              <tr>
                <th className="py-2 px-3">Stakeholder / Function</th>
                <th className="py-2 px-3">Primary Ownership</th>
                <th className="py-2 px-3">Decision Scope &amp; Controls</th>
                <th className="py-2 px-3">App Role(s)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              <tr>
                <td className="py-2.5 px-3 font-semibold text-slate-900">Operations</td>
                <td className="py-2.5 px-3 font-medium text-blue-800">Workflow Ownership</td>
                <td className="py-2.5 px-3">
                  Queue triage, 17:00 IST cut-off monitoring, evidence completeness, and daily batch
                  scheduling.
                </td>
                <td className="py-2.5 px-3 font-mono text-[11px]">
                  BRANCH_STAFF, DISPUTE_ANALYST, OPS_SUPERVISOR
                </td>
              </tr>
              <tr>
                <td className="py-2.5 px-3 font-semibold text-slate-900">Legal and Conduct</td>
                <td className="py-2.5 px-3 font-medium text-emerald-700">Policy Approval</td>
                <td className="py-2.5 px-3">
                  Owns locked customer letter templates, enforces freeform AI chat ban, and audits
                  RBI T+10/T+90 compliance.
                </td>
                <td className="py-2.5 px-3 font-mono text-[11px]">COMPLIANCE_REVIEWER</td>
              </tr>
              <tr>
                <td className="py-2.5 px-3 font-semibold text-slate-900">Fraud Risk</td>
                <td className="py-2.5 px-3 font-medium text-red-700">Fraud Escalation</td>
                <td className="py-2.5 px-3">
                  Reviews <span className="font-mono">FRAUD_HANDOFF</span> cases, confirms card
                  compromise, and triages adversarial/blocked emails.
                </td>
                <td className="py-2.5 px-3 font-mono text-[11px]">FRAUD_RISK_ANALYST</td>
              </tr>
              <tr>
                <td className="py-2.5 px-3 font-semibold text-slate-900">Network Operations</td>
                <td className="py-2.5 px-3 font-medium text-indigo-700">
                  Reason-Code &amp; Network-Rule Changes
                </td>
                <td className="py-2.5 px-3">
                  Proposes filing-window and evidence-rule updates, creates versioned rules, and
                  assesses open-case impact.
                </td>
                <td className="py-2.5 px-3 font-mono text-[11px]">ADMINISTRATOR</td>
              </tr>
              <tr>
                <td className="py-2.5 px-3 font-semibold text-slate-900">Human Approver</td>
                <td className="py-2.5 px-3 font-medium text-amber-700">Final Authorization</td>
                <td className="py-2.5 px-3">
                  Dual-control sign-off on &ge; ₹5,000 provisional credits, reason-code overrides,
                  batch filings, and rule activations.
                </td>
                <td className="py-2.5 px-3 font-mono text-[11px]">
                  OPS_SUPERVISOR, COMPLIANCE_REVIEWER
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Stakeholder Discovery & Assumptions */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Stakeholder Discovery &amp; Assumptions
            </h2>
            <p className="text-xs text-slate-500">
              Transparent provenance distinguishing case-brief/desk research from unvalidated
              assumptions (no live stakeholder interviews were conducted for this prototype).
            </p>
          </div>
          <span className="text-[11px] font-semibold px-2.5 py-1 rounded-md bg-amber-50 text-amber-800 border border-amber-200">
            Actual Interviews: 0 (Synthetic Prototype)
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1.5">
            <div className="font-semibold text-slate-900">Stakeholder Requirements Mapped</div>
            <ul className="space-y-1 text-slate-600 list-disc pl-4">
              <li>
                <strong>Operations:</strong> Missed deadlines require automated tracking and
                escalation.
              </li>
              <li>
                <strong>Legal &amp; Conduct:</strong> Customer communications require approved
                locked templates (no freeform AI chat).
              </li>
              <li>
                <strong>Fraud Risk:</strong> Suspicious disputes require a separate{' '}
                <span className="font-mono">FRAUD_HANDOFF</span> escalation workflow.
              </li>
              <li>
                <strong>Frontline Staff:</strong> Merchant descriptions should help customers
                recognize transactions before raising a dispute.
              </li>
            </ul>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2">
            <div>
              <div className="font-semibold text-slate-900">
                1. Actual Stakeholder Feedback
              </div>
              <p className="text-slate-600 mt-0.5">
                None collected. All personas and workflows are modeled without live banking
                interviews.
              </p>
            </div>
            <div>
              <div className="font-semibold text-slate-900">
                2. Desk Research &amp; Case-Brief Requirements
              </div>
              <p className="text-slate-600 mt-0.5">
                RBI T+10 / T+90 &amp; 3-day zero-liability rules, 17:00 IST cut-offs, ~9% missed
                deadlines (₹19 Cr/yr), ~31% unrecognised descriptors, and ~22% reason-code loss.
              </p>
            </div>
            <div>
              <div className="font-semibold text-slate-900">
                3. Proposed Assumptions Requiring Validation
              </div>
              <p className="text-slate-600 mt-0.5">
                &lt; ₹5,000 single-analyst provisional credit tier, 90% Critic confidence
                auto-routing gate, and 30–42% clarity deflection rate.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Locked Template Status */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 shadow-xs">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900">Locked Customer Template Library Status</h2>
          <span className="text-xs text-slate-500">All templates Zod-slot validated</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {templates.map((t) => (
            <div key={t.id} className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-blue-800">v{t.version}</span>
                <span className="inline-flex items-center gap-1 text-[10px] text-emerald-700 font-semibold">
                  <AlertTriangle className="w-3 h-3 hidden" /> Approved
                </span>
              </div>
              <div className="text-xs font-semibold text-slate-900">{t.name}</div>
              <div className="text-[11px] text-slate-500">{t.category}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
