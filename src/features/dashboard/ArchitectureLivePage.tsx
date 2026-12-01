import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Activity, ArrowRight, Bot, Cpu, ShieldCheck } from 'lucide-react';
import { useAppStore } from '../../state/useAppStore';

type NodeKey =
  | 'customer'
  | 'branch'
  | 'gateway'
  | 'analyst'
  | 'supervisor'
  | 'batch'
  | 'governance';

export const ArchitectureLivePage: React.FC = () => {
  const { disputes, emailQueue, agents, traces, agentRuns, batchExports, mcpConnections, deflectionCount } =
    useAppStore();
  const navigate = useNavigate();
  const [selected, setSelected] = useState<NodeKey>('gateway');

  const counts = useMemo(() => {
    const raised = disputes.filter((d) => d.state === 'RAISED').length;
    const clarityPackets = disputes.filter((d) => d.clarityPacket).length;
    const awaiting = disputes.filter((d) => d.state === 'AWAITING_CUSTOMER_INFO').length;
    const analystStage = disputes.filter((d) =>
      ['CATEGORISED', 'EVIDENCE_GATHERING'].includes(d.state)
    ).length;
    const supStage = disputes.filter((d) =>
      ['PROVISIONAL_CREDIT_DECISION', 'READY_TO_FILE'].includes(d.state)
    ).length;
    const queued = disputes.filter((d) => d.state === 'QUEUED_FOR_DAILY_BATCH').length;
    const filed = disputes.filter((d) => d.state === 'FILED_WITH_NETWORK').length;
    const blocked = traces.filter((t) => t.injectionBlocked || t.status === 'BLOCKED').length;
    const panRedacted = traces.reduce((s, t) => s + t.panRedactedCount, 0);
    const activeAgents = agents.filter((a) => a.enabled).length;
    const criticPassed = agentRuns.filter((r) => r.criticReview?.passed).length;

    return {
      raised,
      clarityPackets,
      awaiting,
      analystStage,
      supStage,
      queued,
      filed,
      blocked,
      panRedacted,
      activeAgents,
      criticPassed,
    };
  }, [disputes, traces, agents, agentRuns]);

  const NODE_DETAILS: Record<
    NodeKey,
    { title: string; role: string; status: string; metrics: string; desc: string }
  > = {
    customer: {
      title: '1. Customer Portal & Clarity Verification',
      role: 'CUSTOMER (/customer)',
      status: `${counts.clarityPackets} clarity packets • ${deflectionCount} deflected`,
      metrics: `Active RAISED: ${counts.raised} • Freeform AI Chat: DISABLED`,
      desc: 'Customers flag unrecognised charges. Merchant Clarity Agent automatically sends full merchant legal name, brand, address, MCC, and IST time for approval or rejection.',
    },
    branch: {
      title: '2. Branch Staff Email & Clarity Hub',
      role: 'BRANCH_STAFF (/email-queue, /intake)',
      status: `${emailQueue.filter((e) => e.status === 'UNPROCESSED').length} unprocessed emails • ${counts.awaiting} awaiting proofs`,
      metrics: `Auto-triage >=90% Final Approve • <90% Human Review`,
      desc: 'Auto-triages unstructured emails through Guardrail + Intake Agent + Critic, routes high-confidence cases to 1-click Final Approve, and auto-sends locked Missing-Info checklists.',
    },
    gateway: {
      title: '3. BankAIGateway, Guardrail & Critic Layer',
      role: 'CORE AI LAYER (src/services/aiGateway.ts)',
      status: `${counts.activeAgents} agents enabled • ${counts.criticPassed} Critic-verified runs`,
      metrics: `${counts.blocked} injections blocked • ${counts.panRedacted} PANs redacted • ${mcpConnections.filter((m) => m.status === 'CONNECTED').length} MCP connected`,
      desc: 'Enforces Luhn PAN/CVV redaction, prompt-injection blocking, per-agent tool allowlists, Critic validation, and automatic fallback model switching.',
    },
    analyst: {
      title: '4. Dispute Operator Review Queue',
      role: 'DISPUTE_OPERATOR (/queue)',
      status: `${counts.analystStage} cases in Categorisation / Evidence`,
      metrics: `Critic Gate: >90% Auto-Route / ≤90% Operator Review`,
      desc: 'Critic-orchestrated 4-stage pipeline auto-routes >90% auto-batch cases to Daily Batch Exporter and gated >90% cases to Stage-4 Ops Governance Approver; Dispute Operators handle ≤90% review cases.',
    },
    supervisor: {
      title: '5. Ops Governance Approver (Stage-4 Gate)',
      role: 'OPS_GOVERNANCE_APPROVER (/queue, /home)',
      status: `${counts.supStage} cases awaiting Stage-4 Governance Approval`,
      metrics: `Maker-Checker enforced: preparedByUserId !== approvedByUserId`,
      desc: 'Handles gated reason codes, overrides, low-confidence escalations, and RBI watchlist cases with 1-click Approve & Send to Batch Queue.',
    },
    batch: {
      title: '6. Daily 17:00 IST Network Batch Exporter',
      role: 'OPS_SUPERVISOR (/batch)',
      status: `${counts.queued} queued • ${counts.filed} filed • ${batchExports.length} CSV exports`,
      metrics: `Business-day 17:00 IST cut-offs (Visa / MC / RuPay / Amex)`,
      desc: 'Stages READY_TO_FILE disputes into QUEUED_FOR_DAILY_BATCH, previews per-network CSV rows, and simulates daily network filing.',
    },
    governance: {
      title: '7. Executive, Governance & Admin Telemetry',
      role: 'EXECUTIVE (/dashboard), COMPLIANCE (/governance), ADMIN (/admin)',
      status: `${disputes.length} total cohort disputes • ${traces.length} audit traces`,
      metrics: `Live KPIs, T+10/T+90 RBI Clocks, Cost Projection (52k/mo)`,
      desc: 'Provides real-time P&L exposure, dynamic Network Deadline Hit Map, RBI compliance oversight, and AI cost/tracing governance.',
    },
  };

  const info = NODE_DETAILS[selected];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Activity className="w-5 h-5 text-blue-800" />
            Live Agentic Architecture &amp; End-to-End Workflow Map
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Pictorial, live-wired topology of roles, AI agents, guardrails, and operational queues.
            Click any node to inspect live counts and responsibilities.
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/dashboard')}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-800 hover:bg-blue-900 text-xs font-semibold text-white"
        >
          Back to Business Dashboard <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Interactive Graphical SVG Diagram */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs overflow-x-auto">
        <svg viewBox="0 0 980 340" className="w-full min-w-[760px]">
          <defs>
            <marker id="archArrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#64748b" />
            </marker>
          </defs>

          {/* Arrows */}
          <line x1="175" y1="80" x2="225" y2="80" stroke="#64748b" strokeWidth="2" markerEnd="url(#archArrow)" />
          <line x1="405" y1="80" x2="455" y2="80" stroke="#64748b" strokeWidth="2" markerEnd="url(#archArrow)" />
          <line x1="635" y1="80" x2="685" y2="80" stroke="#64748b" strokeWidth="2" markerEnd="url(#archArrow)" />
          <line x1="775" y1="130" x2="775" y2="195" stroke="#64748b" strokeWidth="2" markerEnd="url(#archArrow)" />
          <line x1="685" y1="245" x2="635" y2="245" stroke="#64748b" strokeWidth="2" markerEnd="url(#archArrow)" />
          <line x1="455" y1="245" x2="405" y2="245" stroke="#64748b" strokeWidth="2" markerEnd="url(#archArrow)" />
          <line x1="315" y1="130" x2="315" y2="195" stroke="#4f46e5" strokeWidth="1.8" strokeDasharray="4,3" markerEnd="url(#archArrow)" />

          {[
            { k: 'customer' as NodeKey, x: 20, y: 30, w: 155, h: 100, title: '1. Customer Portal', sub: `${counts.clarityPackets} Clarity Packets`, stat: `${deflectionCount} Deflected`, fill: '#eff6ff', stroke: '#1e3a8a' },
            { k: 'branch' as NodeKey, x: 225, y: 30, w: 180, h: 100, title: '2. Branch Email & Clarity', sub: `${emailQueue.length} Emails`, stat: `${counts.awaiting} Awaiting Proofs`, fill: '#ecfdf5', stroke: '#059669' },
            { k: 'analyst' as NodeKey, x: 455, y: 30, w: 180, h: 100, title: '4. Dispute Analyst Queue', sub: `${counts.analystStage} Active Cases`, stat: '5-Step Banking Flow', fill: '#eff6ff', stroke: '#1e3a8a' },
            { k: 'supervisor' as NodeKey, x: 685, y: 30, w: 180, h: 100, title: '5. Ops Supervisor Gate', sub: `${counts.supStage} Approval / Ready`, stat: 'Maker-Checker >=₹5k', fill: '#fffbeb', stroke: '#d97706' },
            { k: 'batch' as NodeKey, x: 685, y: 195, w: 180, h: 100, title: '6. 17:00 IST Batch CSV', sub: `${counts.queued} Queued`, stat: `${counts.filed} Filed w/ Network`, fill: '#ecfdf5', stroke: '#059669' },
            { k: 'governance' as NodeKey, x: 455, y: 195, w: 180, h: 100, title: '7. Exec & Governance', sub: `${disputes.length} Cohort Cases`, stat: 'Live KPIs & RBI Clocks', fill: '#f8fafc', stroke: '#334155' },
            { k: 'gateway' as NodeKey, x: 225, y: 195, w: 180, h: 100, title: '3. AI Gateway & Critic', sub: `${counts.activeAgents} Agents • Luhn PCI`, stat: `${counts.blocked} Blocked • ${counts.criticPassed} Critic`, fill: '#eef2ff', stroke: '#4f46e5' },
          ].map((n) => (
            <g key={n.k} onClick={() => setSelected(n.k)} style={{ cursor: 'pointer' }}>
              <rect
                x={n.x}
                y={n.y}
                width={n.w}
                height={n.h}
                rx={12}
                fill={n.fill}
                stroke={selected === n.k ? '#0f172a' : n.stroke}
                strokeWidth={selected === n.k ? 3 : 1.8}
              />
              <text x={n.x + 12} y={n.y + 28} fontSize="12" fontWeight="700" fill="#0f172a">
                {n.title}
              </text>
              <text x={n.x + 12} y={n.y + 52} fontSize="11" fontWeight="600" fill={n.stroke}>
                {n.sub}
              </text>
              <text x={n.x + 12} y={n.y + 74} fontSize="10" fill="#475569">
                {n.stat}
              </text>
            </g>
          ))}
        </svg>
      </div>

      {/* Selected Node Telemetry */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Cpu className="w-4 h-4 text-blue-800" />
            {info.title}
          </h2>
          <span className="text-xs font-mono font-semibold px-2.5 py-1 rounded bg-blue-50 text-blue-800 border border-blue-200">
            {info.role}
          </span>
        </div>
        <div className="flex flex-wrap gap-3 text-xs font-semibold text-emerald-800">
          <span className="inline-flex items-center gap-1">
            <Bot className="w-3.5 h-3.5" /> {info.status}
          </span>
          <span className="inline-flex items-center gap-1 text-slate-600">
            <ShieldCheck className="w-3.5 h-3.5 text-blue-700" /> {info.metrics}
          </span>
        </div>
        <p className="text-xs text-slate-600 leading-relaxed">{info.desc}</p>
      </div>
    </div>
  );
};
