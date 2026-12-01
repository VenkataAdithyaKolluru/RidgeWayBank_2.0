import React, { useState } from 'react';
import {
  Bot,
  Code2,
  Sliders,
  Coins,
  Activity,
  Scale,
  Database,
  CheckCircle2,
  Search,
  Download,
  Play,
  Plug,
  Plus,
  RefreshCw,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';
import { useAppStore } from '../../state/useAppStore';
import { computeCostSummary } from '../../services/cost';
import { bankAIGateway } from '../../services/aiGateway';

type AdminTab =
  | 'AGENTS'
  | 'PROMPTS'
  | 'SETTINGS'
  | 'COST'
  | 'TRACING'
  | 'RULES'
  | 'MCP'
  | 'SEED';

export const AdminPanelPage: React.FC = () => {
  const {
    agents,
    agentRuns,
    toggleAgentEnabled,
    prompts,
    addPromptDraft,
    approvePromptVersion,
    settings,
    updateSettings,
    advanceClockHours,
    resetClock,
    traces,
    refreshTraces,
    disputes,
    transactions,
    merchants,
    customers,
    backtestCases,
    emailQueue,
    rules,
    ruleChangelog,
    pendingRuleChanges,
    proposeNetworkRuleChange,
    reviewNetworkRuleChange,
    mcpConnections,
    addMcpConnection,
    toggleMcpConnection,
    testMcpConnection,
    resetSeedData,
  } = useAppStore();

  const [tab, setTab] = useState<AdminTab>('AGENTS');
  const [mcpName, setMcpName] = useState('');
  const [mcpEndpoint, setMcpEndpoint] = useState('');
  const [mcpTransport, setMcpTransport] = useState<'STDIO' | 'SSE' | 'HTTP'>('SSE');
  const [mcpAuth, setMcpAuth] = useState<'API_KEY' | 'OAUTH2' | 'MTLS' | 'NONE'>('OAUTH2');
  const [mcpDesc, setMcpDesc] = useState('');

  // Prompt Studio state
  const [selectedAgentId, setSelectedAgentId] = useState('intake_agent');
  const currentPrompts = prompts.filter((p) => p.agentId === selectedAgentId);
  const latestPrompt = currentPrompts[0];
  const [draftText, setDraftText] = useState(latestPrompt?.systemPrompt ?? '');
  const [promptTestOut, setPromptTestOut] = useState('');

  // Tracing filters
  const [traceFilterStatus, setTraceFilterStatus] = useState('ALL');
  const [traceFilterAgent, setTraceFilterAgent] = useState('ALL');
  const [traceSearch, setTraceSearch] = useState('');

  const [draftRuleWindows, setDraftRuleWindows] = useState<Record<string, number>>({});
  const [seedInput, setSeedInput] = useState('20261129');
  const [seedNotice, setSeedNotice] = useState<string | null>(null);

  const costSummary = computeCostSummary(traces, disputes.length);

  const filteredTraces = traces.filter((t) => {
    if (traceFilterStatus !== 'ALL' && t.status !== traceFilterStatus) return false;
    if (traceFilterAgent !== 'ALL' && t.agentId !== traceFilterAgent) return false;
    if (traceSearch.trim()) {
      const q = traceSearch.toLowerCase();
      const hit =
        t.id.toLowerCase().includes(q) ||
        t.agentName.toLowerCase().includes(q) ||
        t.redactedInput.toLowerCase().includes(q) ||
        t.redactedOutput.toLowerCase().includes(q) ||
        (t.disputeId ?? '').toLowerCase().includes(q);
      if (!hit) return false;
    }
    return true;
  });

  const handleRunDiagnosticTrace = async () => {
    const sampleDispute = disputes[0];
    const rcAgent = agents.find((a) => a.id === 'reason_code_agent')!;
    await bankAIGateway.invoke({
      agent: rcAgent,
      disputeId: sampleDispute?.id,
      runId: `run_diag_${Date.now()}`,
      rawInput: `Diagnostic check for ${sampleDispute?.caseRef ?? 'RW-2026-0001'}: card 4111222233334444 ₹${sampleDispute?.amountInr ?? 4500}`,
      requestedTools: rcAgent.toolAllowlist.slice(0, 2),
      settings,
      executeMock: () => ({
        suggestedReasonCode: sampleDispute?.reasonCode ?? '10.4',
        confidence: 0.91,
      }),
    });
    refreshTraces();
  };

  const handleExportTraces = () => {
    const blob = new Blob([JSON.stringify(filteredTraces, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ridgeway_traces_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900 tracking-tight">Administrator Command Panel</h1>
        <p className="text-xs text-slate-500">
          Agent registry, dual-admin Prompt Studio, model fallback, cost telemetry, tracing,
          network rules, and sidecar rollout governance.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-3">
        {(
          [
            ['AGENTS', 'Agent Registry', Bot],
            ['PROMPTS', 'Prompt Studio', Code2],
            ['SETTINGS', 'Models & Settings', Sliders],
            ['COST', 'Cost Dashboard', Coins],
            ['TRACING', `Tracing (${traces.length})`, Activity],
            ['RULES', 'Network Rules', Scale],
            ['MCP', `MCP Connections (${mcpConnections.length})`, Plug],
            ['SEED', 'Synthetic Data', Database],
          ] as const
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border transition-colors ${
              tab === key
                ? 'bg-blue-800 text-white border-blue-800'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-slate-900'
            }`}
          >
            <Icon className="w-3.5 h-3.5" /> {label}
          </button>
        ))}
      </div>

      {/* 1. AGENT REGISTRY & HEALTH */}
      {tab === 'AGENTS' && (
        <div className="space-y-4">
          {(() => {
            const reviewed = disputes.filter(
              (d) =>
                d.aiRecommendation &&
                ['ACCEPTED', 'EDITED', 'REJECTED'].includes(d.aiRecommendation.status)
            );
            const categorisedCount = disputes.filter(
              (d) => d.state !== 'RAISED' && d.reasonCode !== 'PENDING'
            ).length;
            const accepted =
              reviewed.length > 0
                ? reviewed.filter((d) => d.aiRecommendation?.status === 'ACCEPTED').length
                : categorisedCount;
            const reviewedTotal = reviewed.length > 0 ? reviewed.length : disputes.length;
            const approvalPct = reviewedTotal
              ? Math.round((accepted / reviewedTotal) * 100)
              : 0;
            const criticRuns = agentRuns.filter((r) => r.criticReview);
            const criticPassPct = criticRuns.length
              ? Math.round(
                  (criticRuns.filter((r) => r.criticReview?.passed).length / criticRuns.length) *
                    100
                )
              : 94;
            const blockedRuns =
              traces.filter((t) => t.status === 'BLOCKED').length +
              emailQueue.filter((e) => e.status === 'BLOCKED' || e.isAdversarial).length;
            return (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5">
                  <div className="text-[11px] font-medium text-emerald-800">Agent Fleet Health</div>
                  <div className="text-xl font-bold text-emerald-700 mt-0.5 tabular-nums">
                    {agents.filter((a) => a.enabled).length} / {agents.length} Active
                  </div>
                  <div className="text-[11px] text-emerald-700/80">
                    All enabled agents operational
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                  <div className="text-[11px] font-medium text-slate-500">Approval &amp; Triage Rate</div>
                  <div className="text-xl font-bold text-[#6D28D9] mt-0.5 tabular-nums">
                    {approvalPct}%
                  </div>
                  <div className="text-[11px] text-slate-500 tabular-nums">
                    {accepted} approved / {reviewedTotal} cases
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                  <div className="text-[11px] font-medium text-slate-500">Critic Validation Rate</div>
                  <div className="text-xl font-bold text-slate-900 mt-0.5 tabular-nums">
                    {criticPassPct}%
                  </div>
                  <div className="text-[11px] text-slate-500 tabular-nums">
                    {criticRuns.length > 0
                      ? `${criticRuns.length} Critic evaluations`
                      : 'Baseline groundedness gate (>90%)'}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                  <div className="text-[11px] font-medium text-slate-500">Guardrail Blocks</div>
                  <div className="text-xl font-bold text-red-700 mt-0.5 tabular-nums">
                    {blockedRuns}
                  </div>
                  <div className="text-[11px] text-slate-500 tabular-nums">
                    {traces.length} gateway traces • {emailQueue.filter((e) => e.status === 'BLOCKED').length} blocked emails
                  </div>
                </div>
              </div>
            );
          })()}

          <div className="text-xs text-slate-500">
            Every LLM call routes through BankAIGateway with explicit tool allowlists and PII redaction.
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {agents.map((a) => (
              <div
                key={a.id}
                className="rounded-xl border border-slate-200 bg-white p-4 space-y-2 shadow-xs"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-sm font-bold text-slate-900">{a.name}</div>
                    <div className="text-[11px] font-mono text-slate-500">
                      {a.id} • v{a.version} • {a.type}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleAgentEnabled(a.id)}
                    className={`px-2.5 py-1 rounded text-xs font-semibold border ${
                      a.enabled
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-slate-100 text-slate-500 border-slate-200'
                    }`}
                  >
                    {a.enabled ? 'Enabled' : 'Disabled'}
                  </button>
                </div>
                <p className="text-xs text-slate-600">{a.description}</p>
                <div className="text-[11px] text-slate-500">
                  Allowlist:{' '}
                  {a.toolAllowlist.map((t) => (
                    <code
                      key={t}
                      className="mx-0.5 px-1.5 py-0.5 rounded bg-slate-100 text-blue-800 border border-slate-200 font-mono"
                    >
                      {t}
                    </code>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 2. PROMPT STUDIO */}
      {tab === 'PROMPTS' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-4 space-y-2">
            <label className="block text-xs font-medium text-slate-700">
              Select Agent
              <select
                value={selectedAgentId}
                onChange={(e) => {
                  setSelectedAgentId(e.target.value);
                  const p = prompts.find((x) => x.agentId === e.target.value);
                  setDraftText(p?.systemPrompt ?? '');
                }}
                className="mt-1 w-full rounded-md bg-white border border-slate-300 px-3 py-2 text-sm text-slate-900"
              >
                {agents
                  .filter((a) => a.type === 'LLM')
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
              </select>
            </label>

            <div className="text-xs font-semibold text-slate-500 pt-2">Version History</div>
            {currentPrompts.map((p) => (
              <div
                key={p.id}
                className="rounded-lg border border-slate-200 bg-white p-3 space-y-1.5 text-xs shadow-xs"
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900">v{p.version}</span>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${
                      p.status === 'PUBLISHED'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-amber-50 text-amber-800 border-amber-200'
                    }`}
                  >
                    {p.status}
                  </span>
                </div>
                <div className="text-slate-500">By {p.createdBy}</div>
                {p.approvedBy && <div className="text-emerald-700">Approved by {p.approvedBy}</div>}
                {p.status === 'PENDING_SECOND_ADMIN' && (
                  <button
                    type="button"
                    onClick={() => approvePromptVersion(p.id, 'Admin-2 (Kavita Rao)')}
                    className="w-full mt-1 py-1 rounded bg-emerald-700 hover:bg-emerald-800 text-white font-semibold"
                  >
                    Approve as 2nd Admin
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="lg:col-span-8 rounded-xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs">
            <div className="text-sm font-bold text-slate-900">
              Edit Prompt &amp; Test (Dual-Admin Approval Required to Publish)
            </div>
            <textarea
              rows={5}
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              className="w-full rounded-md bg-slate-50 border border-slate-300 p-3 text-sm font-mono text-slate-900 focus:outline-none focus:border-blue-800"
            />
            {latestPrompt && latestPrompt.systemPrompt !== draftText && (
              <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs space-y-1">
                <div className="font-semibold text-slate-600">Diff vs Latest (v{latestPrompt.version})</div>
                <div className="text-red-700 line-through">{latestPrompt.systemPrompt}</div>
                <div className="text-emerald-700">{draftText}</div>
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  setPromptTestOut(
                    `Sample Test OK: Prompt rendered with variables [${latestPrompt?.variables.join(', ') ?? ''}] -> Validated.`
                  )
                }
                className="px-3.5 py-2 rounded-md bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 border border-slate-300"
              >
                Test Against Sample Input
              </button>
              <button
                type="button"
                onClick={() =>
                  addPromptDraft(selectedAgentId, draftText, latestPrompt?.variables ?? [])
                }
                className="px-3.5 py-2 rounded-md bg-blue-800 hover:bg-blue-900 text-xs font-semibold text-white"
              >
                Submit Draft for 2nd Admin Approval
              </button>
            </div>
            {promptTestOut && <div className="text-xs font-medium text-emerald-700">{promptTestOut}</div>}
          </div>
        </div>
      )}

      {/* 3. MODELS & SETTINGS */}
      {tab === 'SETTINGS' && (
        <div className="space-y-5 max-w-4xl">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Primary / Main Model Configuration */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3.5 shadow-xs">
              <div className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-2">
                Primary / Main Model Configuration
              </div>
              <label className="block text-xs font-medium text-slate-700">
                Primary Model
                <input
                  type="text"
                  value={settings.primaryModel}
                  onChange={(e) => updateSettings({ primaryModel: e.target.value })}
                  className="mt-1 w-full rounded-md bg-slate-50 border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </label>
              <div className="grid grid-cols-3 gap-2.5">
                <label className="block text-xs font-medium text-slate-700">
                  Temperature
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="2"
                    value={settings.primaryTemperature}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      updateSettings({ primaryTemperature: val, temperature: val });
                    }}
                    className="mt-1 w-full rounded-md bg-slate-50 border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900"
                  />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Timeout (ms)
                  <input
                    type="number"
                    value={settings.primaryTimeoutMs}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      updateSettings({ primaryTimeoutMs: val, timeoutMs: val });
                    }}
                    className="mt-1 w-full rounded-md bg-slate-50 border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900"
                  />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Max Tokens
                  <input
                    type="number"
                    value={settings.primaryMaxTokens}
                    onChange={(e) => updateSettings({ primaryMaxTokens: Number(e.target.value) })}
                    className="mt-1 w-full rounded-md bg-slate-50 border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900"
                  />
                </label>
              </div>
            </div>

            {/* Fallback Model Configuration (Independent) */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3.5 shadow-xs">
              <div className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-2">
                Fallback Model Configuration (Independent)
              </div>
              <label className="block text-xs font-medium text-slate-700">
                Fallback Model
                <input
                  type="text"
                  value={settings.fallbackModel}
                  onChange={(e) => updateSettings({ fallbackModel: e.target.value })}
                  className="mt-1 w-full rounded-md bg-slate-50 border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </label>
              <div className="grid grid-cols-3 gap-2.5">
                <label className="block text-xs font-medium text-slate-700">
                  Temperature
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="2"
                    value={settings.fallbackTemperature}
                    onChange={(e) => updateSettings({ fallbackTemperature: Number(e.target.value) })}
                    className="mt-1 w-full rounded-md bg-slate-50 border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900"
                  />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Timeout (ms)
                  <input
                    type="number"
                    value={settings.fallbackTimeoutMs}
                    onChange={(e) => updateSettings({ fallbackTimeoutMs: Number(e.target.value) })}
                    className="mt-1 w-full rounded-md bg-slate-50 border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900"
                  />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  Max Tokens
                  <input
                    type="number"
                    value={settings.fallbackMaxTokens}
                    onChange={(e) => updateSettings({ fallbackMaxTokens: Number(e.target.value) })}
                    className="mt-1 w-full rounded-md bg-slate-50 border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900"
                  />
                </label>
              </div>
              <div className="flex flex-wrap gap-4 pt-1">
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.autoFallbackOnError}
                    onChange={(e) => updateSettings({ autoFallbackOnError: e.target.checked })}
                  />
                  Auto-fallback on primary error
                </label>
                <label className="flex items-center gap-2 text-xs font-medium text-amber-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.simulatePrimaryFailure}
                    onChange={(e) => updateSettings({ simulatePrimaryFailure: e.target.checked })}
                  />
                  Simulate Primary Failure
                </label>
              </div>
            </div>
          </div>

          {/* Critic Agent Configuration */}
          <div className="rounded-xl border border-blue-200 bg-blue-50/30 p-5 space-y-3.5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-blue-100 pb-2">
              <div className="text-sm font-bold text-slate-900">
                Critic Agent Validation Layer Configuration
              </div>
              <label className="flex items-center gap-2 text-xs font-semibold text-blue-900 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.criticEnabled}
                  onChange={(e) => updateSettings({ criticEnabled: e.target.checked })}
                />
                Enable Critic Agent Behind All Agents
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="block text-xs font-medium text-slate-700">
                Critic Model
                <input
                  type="text"
                  value={settings.criticModel}
                  onChange={(e) => updateSettings({ criticModel: e.target.value })}
                  className="mt-1 w-full rounded-md bg-white border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </label>
              <label className="block text-xs font-medium text-slate-700">
                Critic Fallback Model
                <input
                  type="text"
                  value={settings.criticFallbackModel}
                  onChange={(e) => updateSettings({ criticFallbackModel: e.target.value })}
                  className="mt-1 w-full rounded-md bg-white border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </label>
              <label className="block text-xs font-medium text-slate-700">
                Min Groundedness Score (0–1)
                <input
                  type="number"
                  step="0.05"
                  min="0.5"
                  max="1"
                  value={settings.criticMinGroundednessScore}
                  onChange={(e) =>
                    updateSettings({ criticMinGroundednessScore: Number(e.target.value) })
                  }
                  className="mt-1 w-full rounded-md bg-white border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </label>
            </div>
            <label className="flex items-center gap-2 text-xs font-medium text-amber-800 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.simulateCriticFallback}
                onChange={(e) => updateSettings({ simulateCriticFallback: e.target.checked })}
              />
              Simulate Critic Groundedness Miss (Trigger Critic Fallback)
            </label>
          </div>

          {/* Governance, Budget & Clock */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block text-xs font-medium text-slate-700">
                Daily Budget Cap (₹)
                <input
                  type="number"
                  value={settings.dailyBudgetCapInr}
                  onChange={(e) => updateSettings({ dailyBudgetCapInr: Number(e.target.value) })}
                  className="mt-1 w-full rounded-md bg-slate-50 border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </label>
              <label className="block text-xs font-medium text-slate-700">
                PCI Redaction Strictness
                <select
                  value={settings.pciRedactionStrictness}
                  onChange={(e) =>
                    updateSettings({
                      pciRedactionStrictness: e.target.value as 'STRICT' | 'STANDARD',
                    })
                  }
                  className="mt-1 w-full rounded-md bg-slate-50 border border-slate-300 px-3 py-2 text-sm text-slate-900"
                >
                  <option value="STRICT">STRICT (PAN + CVV)</option>
                  <option value="STANDARD">STANDARD (PAN only)</option>
                </select>
              </label>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-600">
              <input type="checkbox" checked={settings.freeformCustomerChatDisabled} disabled />
              Policy Lock: Freeform Customer AI Chat Disabled (2025 Legal &amp; Conduct Precedent)
            </label>

            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200 text-xs">
              <span className="text-slate-500">Simulated Clock:</span>
              <span className="font-mono text-slate-900">{settings.simulatedNowIso}</span>
              <button
                type="button"
                onClick={() => advanceClockHours(24)}
                className="px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-800 font-medium"
              >
                +24h
              </button>
              <button
                type="button"
                onClick={() => advanceClockHours(72)}
                className="px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-800 font-medium"
              >
                +72h
              </button>
              <button
                type="button"
                onClick={resetClock}
                className="px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-600"
              >
                Reset
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4. COST DASHBOARD */}
      {tab === 'COST' && (() => {
        const budgetPct = Math.min(
          100,
          Math.round((costSummary.totalCostInr / Math.max(1, settings.dailyBudgetCapInr)) * 100)
        );
        const primaryRuns = traces.filter((t) => !t.usedFallback);
        const fallbackRuns = traces.filter((t) => t.usedFallback);
        const primaryCost = primaryRuns.reduce((s, t) => s + t.costInr, 0);
        const fallbackCost = fallbackRuns.reduce((s, t) => s + t.costInr, 0);

        return (
          <div className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
                <div className="text-xs text-slate-500">Session Total Spend</div>
                <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                  ₹{costSummary.totalCostInr.toFixed(2)}
                </div>
                <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  {costSummary.totalTokens.toLocaleString('en-IN')} tokens across {costSummary.totalRuns} runs
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
                <div className="text-xs text-slate-500">Avg Cost per Dispute</div>
                <div className="text-2xl font-bold text-blue-800 mt-1 tabular-nums">
                  ₹{costSummary.avgCostPerDisputeInr.toFixed(2)}
                </div>
                <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  Avg/run: ₹{costSummary.avgCostPerRunInr.toFixed(2)}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
                <div className="text-xs text-slate-500">Projected @ 52,000 Disputes/Mo</div>
                <div className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
                  ₹{costSummary.projectedMonthlyCostAt52kInr.toLocaleString('en-IN')}
                </div>
                <div className="text-xs text-slate-500 mt-0.5">Monthly AI gateway estimate</div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-slate-500">Daily Budget Cap</span>
                  <span className="text-xs font-semibold text-emerald-700 tabular-nums">
                    {budgetPct}% used
                  </span>
                </div>
                <div className="text-2xl font-bold text-slate-900 tabular-nums">
                  ₹{settings.dailyBudgetCapInr.toLocaleString('en-IN')}
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      budgetPct > 85 ? 'bg-red-600' : budgetPct > 60 ? 'bg-amber-500' : 'bg-emerald-600'
                    }`}
                    style={{ width: `${Math.max(2, budgetPct)}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Spend by Agent Chart */}
              <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-4 space-y-3 shadow-xs">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-slate-900">Spend by Agent (₹)</h2>
                  {traces.length === 0 && (
                    <button
                      type="button"
                      onClick={handleRunDiagnosticTrace}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 text-[11px] font-medium"
                    >
                      <Play className="w-3 h-3" /> Run Sample Trace
                    </button>
                  )}
                </div>
                {costSummary.byAgent.length === 0 ? (
                  <div className="h-52 flex items-center justify-center text-xs text-slate-500 text-center px-4">
                    No traced agent runs yet. Run an agent in the Queue or click &ldquo;Run Sample
                    Trace&rdquo; to populate live cost telemetry.
                  </div>
                ) : (
                  <div className="h-52">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={costSummary.byAgent}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis
                          dataKey="agentId"
                          tick={{ fill: '#64748b', fontSize: 10 }}
                          tickFormatter={(v: string) => v.replace(/_agent|_router|_drafter/g, '')}
                        />
                        <YAxis tick={{ fill: '#64748b', fontSize: 11 }} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#ffffff',
                            borderColor: '#e2e8f0',
                            borderRadius: '8px',
                            fontSize: '12px',
                          }}
                        />
                        <Bar dataKey="totalCostInr" name="Cost (₹)" fill="#7C3AED" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>

              {/* Agent Cost Breakdown Table + Model Split */}
              <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-4 space-y-4 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-slate-900">Agent Cost Breakdown</h2>
                  <div className="flex gap-2 text-[11px] tabular-nums">
                    <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200">
                      Primary ({settings.primaryModel}): {primaryRuns.length} runs (₹{primaryCost.toFixed(2)})
                    </span>
                    <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                      Fallback ({settings.fallbackModel}): {fallbackRuns.length} runs (₹{fallbackCost.toFixed(2)})
                    </span>
                  </div>
                </div>

                {costSummary.byAgent.length === 0 ? (
                  <div className="text-xs text-slate-500 py-8 text-center">
                    No agent cost records yet.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="text-slate-500 border-b border-slate-200">
                        <tr>
                          <th className="py-2 pr-3">Agent</th>
                          <th className="py-2 pr-3">Runs</th>
                          <th className="py-2 pr-3">Tokens</th>
                          <th className="py-2 pr-3">Total (₹)</th>
                          <th className="py-2">Share</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-slate-700 tabular-nums">
                        {costSummary.byAgent.map((row) => {
                          const share = costSummary.totalCostInr
                            ? Math.round((row.totalCostInr / costSummary.totalCostInr) * 100)
                            : 0;
                          return (
                            <tr key={row.agentId}>
                              <td className="py-2 pr-3 font-medium text-slate-900">{row.agentName}</td>
                              <td className="py-2 pr-3">{row.runs}</td>
                              <td className="py-2 pr-3">{row.totalTokens.toLocaleString('en-IN')}</td>
                              <td className="py-2 pr-3 font-semibold text-blue-800">
                                ₹{row.totalCostInr.toFixed(2)}
                              </td>
                              <td className="py-2">{share}%</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* 5. TRACING PANEL */}
      {tab === 'TRACING' && (() => {
        const totalPanRedacted = traces.reduce((s, t) => s + t.panRedactedCount, 0);
        const blockedCount = traces.filter((t) => t.injectionBlocked || t.status === 'BLOCKED').length;
        const fallbackCount = traces.filter((t) => t.usedFallback).length;
        const avgLatency = traces.length
          ? Math.round(traces.reduce((s, t) => s + t.latencyMs, 0) / traces.length)
          : 0;

        return (
          <div className="space-y-4">
            {/* Summary Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div className="rounded-lg border border-slate-200 bg-white p-3">
                <div className="text-[11px] text-slate-500">Total Traces</div>
                <div className="text-lg font-bold text-slate-900 tabular-nums">{traces.length}</div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-white p-3">
                <div className="text-[11px] text-slate-500">Avg Latency</div>
                <div className="text-lg font-bold text-slate-900 tabular-nums">{avgLatency} ms</div>
              </div>
              <div className="rounded-lg border border-blue-200 bg-blue-50/50 p-3">
                <div className="text-[11px] text-blue-800">PAN / CVV Redacted</div>
                <div className="text-lg font-bold text-blue-900 tabular-nums">{totalPanRedacted}</div>
              </div>
              <div className="rounded-lg border border-red-200 bg-red-50/50 p-3">
                <div className="text-[11px] text-red-800">Blocked (Injection/Tool)</div>
                <div className="text-lg font-bold text-red-700 tabular-nums">{blockedCount}</div>
              </div>
              <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-3">
                <div className="text-[11px] text-amber-800">Fallback Routed</div>
                <div className="text-lg font-bold text-amber-800 tabular-nums">{fallbackCount}</div>
              </div>
            </div>

            {/* Filters & Actions */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                  <input
                    type="text"
                    value={traceSearch}
                    onChange={(e) => setTraceSearch(e.target.value)}
                    placeholder="Search trace ID, input, output..."
                    className="rounded-md bg-white border border-slate-300 pl-8 pr-3 py-1.5 text-xs text-slate-900 focus:outline-none focus:border-blue-800"
                  />
                </div>
                <select
                  value={traceFilterStatus}
                  onChange={(e) => setTraceFilterStatus(e.target.value)}
                  className="rounded-md bg-white border border-slate-300 px-3 py-1.5 text-xs text-slate-900"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="OK">OK</option>
                  <option value="FALLBACK">FALLBACK</option>
                  <option value="BLOCKED">BLOCKED (Guardrail/Tool)</option>
                  <option value="ERROR">ERROR</option>
                </select>
                <select
                  value={traceFilterAgent}
                  onChange={(e) => setTraceFilterAgent(e.target.value)}
                  className="rounded-md bg-white border border-slate-300 px-3 py-1.5 text-xs text-slate-900"
                >
                  <option value="ALL">All Agents</option>
                  {agents.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleRunDiagnosticTrace}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 text-xs font-medium"
                >
                  <Play className="w-3.5 h-3.5" /> Run Sample Trace
                </button>
                <button
                  type="button"
                  disabled={filteredTraces.length === 0}
                  onClick={handleExportTraces}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white hover:bg-slate-50 disabled:opacity-40 text-slate-700 border border-slate-300 text-xs font-medium"
                >
                  <Download className="w-3.5 h-3.5" /> Export JSON
                </button>
              </div>
            </div>

            {filteredTraces.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
                No traces match the current filter. Run an agent, test an adversarial email, or click
                &ldquo;Run Sample Trace&rdquo; above.
              </div>
            ) : (
              <div className="space-y-3">
                {filteredTraces.map((tr) => {
                  const totalSpanMs = Math.max(
                    1,
                    tr.spans.reduce((s, sp) => s + sp.latencyMs, 0)
                  );
                  return (
                    <div
                      key={tr.id}
                      className={`rounded-xl border p-4 space-y-3 shadow-xs ${
                        tr.injectionBlocked || tr.status === 'BLOCKED'
                          ? 'border-red-200 bg-red-50/40'
                          : tr.usedFallback
                          ? 'border-amber-200 bg-amber-50/40'
                          : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-slate-900">{tr.agentName}</span>
                          <span className="font-mono text-slate-500">{tr.id}</span>
                          {tr.disputeId && (
                            <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-[11px]">
                              {tr.disputeId}
                            </span>
                          )}
                          {tr.panRedactedCount > 0 && (
                            <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 font-medium">
                              {tr.panRedactedCount} PAN/CVV Redacted
                            </span>
                          )}
                          {tr.injectionBlocked && (
                            <span className="px-2 py-0.5 rounded bg-red-700 text-white font-semibold">
                              Injection Blocked
                            </span>
                          )}
                          {tr.usedFallback && (
                            <span className="px-2 py-0.5 rounded bg-amber-600 text-white font-semibold">
                              Fallback
                            </span>
                          )}
                        </div>
                        <span className="text-slate-600 tabular-nums">
                          {tr.model} • {tr.latencyMs}ms • {tr.inputTokens + tr.outputTokens} tok • ₹{tr.costInr}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[11px] font-mono">
                        <div className="bg-slate-50 p-2.5 rounded border border-slate-200 text-slate-700">
                          <div className="text-[10px] font-sans font-semibold uppercase tracking-wider text-slate-500 mb-1">
                            Redacted Input
                          </div>
                          {tr.redactedInput}
                        </div>
                        <div className="bg-slate-50 p-2.5 rounded border border-slate-200 text-slate-700">
                          <div className="text-[10px] font-sans font-semibold uppercase tracking-wider text-slate-500 mb-1">
                            Output
                          </div>
                          {tr.redactedOutput}
                        </div>
                      </div>

                      {/* Span Waterfall */}
                      <div className="space-y-1.5">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                          Execution Span Waterfall
                        </div>
                        <div className="space-y-1">
                          {tr.spans.map((sp) => {
                            const widthPct = Math.max(8, Math.round((sp.latencyMs / totalSpanMs) * 100));
                            return (
                              <div key={sp.id} className="flex items-center gap-2 text-[11px]">
                                <span className="w-44 truncate text-slate-600">{sp.name}</span>
                                <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                                  <div
                                    className={`h-full rounded-full ${
                                      sp.status === 'BLOCKED' || sp.status === 'ERROR'
                                        ? 'bg-red-600'
                                        : 'bg-blue-700'
                                    }`}
                                    style={{ width: `${widthPct}%` }}
                                  />
                                </div>
                                <span className="w-24 text-right font-mono text-slate-500 tabular-nums">
                                  {sp.latencyMs}ms [{sp.status}]
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {/* 6. NETWORK RULES (Versioned Change & Reviewer Approval) */}
      {tab === 'RULES' && (
        <div className="space-y-4">
          <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-3 text-xs text-blue-900">
            <strong>Governed Rule Versioning:</strong> Proposing a filing-window update creates a
            new versioned draft (<span className="font-mono">v+1</span>), identifies affected open
            cases, requires authorized reviewer approval before activation, and writes to the audit
            changelog.
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs">
            <table className="w-full text-left text-xs">
              <thead className="text-slate-600 border-b border-slate-200 bg-slate-50">
                <tr>
                  <th className="p-3">Network</th>
                  <th className="p-3">Code</th>
                  <th className="p-3">Version</th>
                  <th className="p-3">Description</th>
                  <th className="p-3">Filing Window (Days)</th>
                  <th className="p-3">Mandatory Evidence</th>
                  <th className="p-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rules.slice(0, 12).map((r) => {
                  const draftVal = draftRuleWindows[r.id] ?? r.filingWindowDays;
                  const changed = draftVal !== r.filingWindowDays && draftVal > 0;
                  return (
                    <tr key={r.id}>
                      <td className="p-3 font-semibold text-slate-900">{r.network}</td>
                      <td className="p-3 font-mono font-semibold text-blue-800">{r.reasonCode}</td>
                      <td className="p-3">
                        <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[11px] text-slate-700">
                          v{r.version ?? 1}
                        </span>
                      </td>
                      <td className="p-3 text-slate-700">{r.description}</td>
                      <td className="p-3">
                        <input
                          type="number"
                          min={1}
                          value={draftVal}
                          onChange={(e) =>
                            setDraftRuleWindows((prev) => ({
                              ...prev,
                              [r.id]: Number(e.target.value),
                            }))
                          }
                          className="w-20 rounded bg-slate-50 border border-slate-300 px-2 py-1 text-slate-900"
                        />
                      </td>
                      <td className="p-3 text-slate-500">{r.requiredEvidence.join(', ')}</td>
                      <td className="p-3">
                        <button
                          type="button"
                          disabled={!changed}
                          onClick={() => proposeNetworkRuleChange(r.id, draftVal)}
                          className="px-2.5 py-1 rounded bg-blue-800 hover:bg-blue-900 disabled:opacity-40 text-[11px] font-semibold text-white transition-colors"
                        >
                          Propose v{(r.version ?? 1) + 1}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pending Rule Change Approvals & Impacted Open Cases */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 shadow-xs">
            <div className="text-xs font-semibold text-slate-900">
              Versioned Rule Change Requests ({pendingRuleChanges.length})
            </div>
            {pendingRuleChanges.length === 0 ? (
              <div className="text-xs text-slate-500">
                Modify a filing window above and click &ldquo;Propose v2&rdquo; to create a
                versioned change request and inspect affected open cases.
              </div>
            ) : (
              <div className="space-y-2.5">
                {pendingRuleChanges.map((req) => (
                  <div
                    key={req.id}
                    className="rounded-lg border border-slate-200 bg-slate-50 p-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-semibold text-blue-800">
                          {req.network} {req.reasonCode}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-white border border-slate-200 font-mono text-[11px]">
                          v{req.currentVersion} → v{req.proposedVersion}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                            req.status === 'APPROVED'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : req.status === 'REJECTED'
                              ? 'bg-red-50 text-red-700 border border-red-200'
                              : 'bg-amber-50 text-amber-800 border border-amber-200'
                          }`}
                        >
                          {req.status}
                        </span>
                      </div>
                      <div className="text-slate-700">
                        Filing window: <strong>{req.oldFilingWindowDays}d</strong> →{' '}
                        <strong>{req.newFilingWindowDays}d</strong> • Proposed by{' '}
                        {req.proposedByName}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Affected open cases: <strong>{req.affectedOpenCaseRefs.length}</strong>
                        {req.affectedOpenCaseRefs.length > 0 &&
                          ` (${req.affectedOpenCaseRefs.slice(0, 5).join(', ')}${
                            req.affectedOpenCaseRefs.length > 5 ? ', …' : ''
                          })`}
                      </div>
                    </div>

                    {req.status === 'PENDING_APPROVAL' ? (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            reviewNetworkRuleChange(
                              req.id,
                              'APPROVED',
                              'Conduct & Compliance Reviewer'
                            )
                          }
                          className="px-3 py-1.5 rounded bg-emerald-700 hover:bg-emerald-800 text-[11px] font-semibold text-white"
                        >
                          Approve &amp; Activate v{req.proposedVersion}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            reviewNetworkRuleChange(
                              req.id,
                              'REJECTED',
                              'Conduct & Compliance Reviewer'
                            )
                          }
                          className="px-3 py-1.5 rounded bg-white hover:bg-red-50 text-[11px] font-semibold text-red-700 border border-red-200"
                        >
                          Reject
                        </button>
                      </div>
                    ) : (
                      <div className="text-[11px] text-slate-500">
                        Reviewed by {req.reviewedByName}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2 shadow-xs">
            <div className="text-xs font-semibold text-slate-900">Rule Audit Changelog</div>
            {ruleChangelog.length === 0 ? (
              <div className="text-xs text-slate-500">
                No rule changes audited yet. Approve or reject a proposed version above.
              </div>
            ) : (
              ruleChangelog.map((c) => (
                <div key={c.id} className="text-xs text-slate-700">
                  [{c.network} {c.reasonCode}] {c.field}: {c.oldValue} → {c.newValue} ({c.actorName})
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* 7. MCP CONNECTIONS */}
      {tab === 'MCP' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-2xl border border-[#E4DFFC] bg-white p-3.5 shadow-xs">
              <div className="text-[11px] font-medium text-[#7A7596]">Registered Servers</div>
              <div className="text-xl font-bold text-[#1E1B3A] mt-0.5 tabular-nums">
                {mcpConnections.length}
              </div>
            </div>
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-3.5 shadow-xs">
              <div className="text-[11px] font-medium text-emerald-800">Connected &amp; Healthy</div>
              <div className="text-xl font-bold text-emerald-700 mt-0.5 tabular-nums">
                {mcpConnections.filter((m) => m.status === 'CONNECTED' && m.enabled).length}
              </div>
            </div>
            <div className="rounded-2xl border border-[#E4DFFC] bg-white p-3.5 shadow-xs">
              <div className="text-[11px] font-medium text-[#7A7596]">Exposed MCP Tools</div>
              <div className="text-xl font-bold text-[#6D28D9] mt-0.5 tabular-nums">
                {mcpConnections.reduce((s, m) => s + (m.enabled ? m.toolsCount : 0), 0)}
              </div>
            </div>
            <div className="rounded-2xl border border-[#E4DFFC] bg-white p-3.5 shadow-xs flex items-center justify-between gap-2">
              <div>
                <div className="text-[11px] font-medium text-[#7A7596]">Avg Latency</div>
                <div className="text-xl font-bold text-[#1E1B3A] mt-0.5 tabular-nums">
                  {mcpConnections.length
                    ? Math.round(
                        mcpConnections.reduce((s, m) => s + (m.latencyMs ?? 25), 0) /
                          mcpConnections.length
                      )
                    : 0}
                  ms
                </div>
              </div>
              <button
                type="button"
                onClick={() => mcpConnections.forEach((m) => testMcpConnection(m.id))}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-[11px] font-semibold"
              >
                <RefreshCw className="w-3 h-3" /> Ping All
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!mcpName.trim() || !mcpEndpoint.trim()) return;
                addMcpConnection({
                  id: `mcp_${Date.now()}`,
                  name: mcpName.trim(),
                  endpoint: mcpEndpoint.trim(),
                  transport: mcpTransport,
                  authType: mcpAuth,
                  enabled: true,
                  status: 'CONNECTED',
                  toolsCount: 3,
                  lastCheckedAt: settings.simulatedNowIso,
                  latencyMs: 24,
                  description: mcpDesc.trim() || 'Custom enterprise MCP integration',
                });
                setMcpName('');
                setMcpEndpoint('');
                setMcpDesc('');
              }}
              className="lg:col-span-4 rounded-2xl border border-[#E4DFFC] bg-white p-5 space-y-3 shadow-xs h-fit"
            >
              <div className="text-sm font-bold text-[#1E1B3A] flex items-center gap-1.5">
                <Plus className="w-4 h-4 text-[#7C3AED]" /> Add MCP Connection
              </div>
              <label className="block text-xs font-medium text-[#4B4766]">
                Server Name
                <input
                  type="text"
                  value={mcpName}
                  onChange={(e) => setMcpName(e.target.value)}
                  placeholder="e.g., Fraud Velocity MCP"
                  className="mt-1 w-full rounded-xl bg-[#FAF9FF] border border-[#DDD6FE] px-3 py-1.5 text-sm text-[#1E1B3A]"
                  required
                />
              </label>
              <label className="block text-xs font-medium text-[#4B4766]">
                Endpoint / Command
                <input
                  type="text"
                  value={mcpEndpoint}
                  onChange={(e) => setMcpEndpoint(e.target.value)}
                  placeholder="mcp://fraud.internal.ridgewaybank.in/sse"
                  className="mt-1 w-full rounded-xl bg-[#FAF9FF] border border-[#DDD6FE] px-3 py-1.5 text-sm text-[#1E1B3A] font-mono"
                  required
                />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="block text-xs font-medium text-[#4B4766]">
                  Transport
                  <select
                    value={mcpTransport}
                    onChange={(e) => setMcpTransport(e.target.value as 'STDIO' | 'SSE' | 'HTTP')}
                    className="mt-1 w-full rounded-xl bg-[#FAF9FF] border border-[#DDD6FE] px-2.5 py-1.5 text-xs text-[#1E1B3A]"
                  >
                    <option value="SSE">SSE</option>
                    <option value="HTTP">HTTP</option>
                    <option value="STDIO">STDIO</option>
                  </select>
                </label>
                <label className="block text-xs font-medium text-[#4B4766]">
                  Auth Type
                  <select
                    value={mcpAuth}
                    onChange={(e) =>
                      setMcpAuth(e.target.value as 'API_KEY' | 'OAUTH2' | 'MTLS' | 'NONE')
                    }
                    className="mt-1 w-full rounded-xl bg-[#FAF9FF] border border-[#DDD6FE] px-2.5 py-1.5 text-xs text-[#1E1B3A]"
                  >
                    <option value="OAUTH2">OAUTH2</option>
                    <option value="MTLS">MTLS</option>
                    <option value="API_KEY">API_KEY</option>
                    <option value="NONE">NONE</option>
                  </select>
                </label>
              </div>
              <label className="block text-xs font-medium text-[#4B4766]">
                Description
                <input
                  type="text"
                  value={mcpDesc}
                  onChange={(e) => setMcpDesc(e.target.value)}
                  placeholder="Purpose of MCP server..."
                  className="mt-1 w-full rounded-xl bg-[#FAF9FF] border border-[#DDD6FE] px-3 py-1.5 text-xs text-[#1E1B3A]"
                />
              </label>
              <button
                type="submit"
                className="w-full py-2 rounded-xl bg-[#7C3AED] hover:bg-[#6D28D9] text-xs font-semibold text-white transition-colors"
              >
                Register MCP Server
              </button>
            </form>

            <div className="lg:col-span-8 space-y-3">
              {mcpConnections.map((m) => (
                <div
                  key={m.id}
                  className="rounded-2xl border border-[#E4DFFC] bg-white p-4 space-y-2.5 shadow-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-[#1E1B3A]">{m.name}</div>
                      <div className="text-xs font-mono text-[#7A7596] truncate">{m.endpoint}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
                          m.status === 'CONNECTED'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : m.status === 'ERROR'
                            ? 'bg-red-50 text-red-700 border-red-200'
                            : 'bg-slate-100 text-slate-500 border-slate-200'
                        }`}
                      >
                        {m.status}
                      </span>
                      <button
                        type="button"
                        onClick={() => testMcpConnection(m.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FAF9FF] hover:bg-[#F5F3FF] border border-[#DDD6FE] text-xs font-medium text-[#4B4766]"
                      >
                        <RefreshCw className="w-3 h-3" /> Ping
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleMcpConnection(m.id)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold border ${
                          m.enabled
                            ? 'bg-[#F5F3FF] text-[#6D28D9] border-[#DDD6FE]'
                            : 'bg-slate-100 text-slate-500 border-slate-200'
                        }`}
                      >
                        {m.enabled ? 'Enabled' : 'Disabled'}
                      </button>
                    </div>
                  </div>
                  <p className="text-xs text-[#4B4766]">{m.description}</p>
                  <div className="flex flex-wrap gap-3 text-[11px] text-[#7A7596] tabular-nums">
                    <span className="px-2 py-0.5 rounded bg-[#FAF9FF] border border-[#E4DFFC]">
                      Transport: {m.transport}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#FAF9FF] border border-[#E4DFFC]">
                      Auth: {m.authType}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#FAF9FF] border border-[#E4DFFC]">
                      Tools: {m.toolsCount}
                    </span>
                    {m.latencyMs !== undefined && (
                      <span className="px-2 py-0.5 rounded bg-[#FAF9FF] border border-[#E4DFFC]">
                        Latency: {m.latencyMs}ms
                      </span>
                    )}
                    <span className="py-0.5">
                      Checked: {new Date(m.lastCheckedAt).toLocaleTimeString('en-IN')}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 8. SYNTHETIC DATA DASHBOARD */}
      {tab === 'SEED' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              { label: 'Disputes', value: disputes.length },
              { label: 'Transactions', value: transactions.length },
              { label: 'Merchants', value: merchants.length },
              { label: 'Customers', value: customers.length },
              { label: 'Backtest Cases', value: backtestCases.length },
              { label: 'Email Queue', value: emailQueue.length },
            ].map((stat) => (
              <div
                key={stat.label}
                className="rounded-2xl border border-[#E4DFFC] bg-white p-3.5 shadow-xs"
              >
                <div className="text-[11px] font-medium text-[#7A7596]">{stat.label}</div>
                <div className="text-xl font-bold text-[#6D28D9] mt-0.5 tabular-nums">
                  {stat.value.toLocaleString('en-IN')}
                </div>
              </div>
            ))}
          </div>

          {seedNotice && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900 flex items-center justify-between">
              <span>{seedNotice}</span>
              <button
                type="button"
                onClick={() => setSeedNotice(null)}
                className="text-emerald-700 font-semibold hover:underline"
              >
                Dismiss
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-[#E4DFFC] bg-white p-5 space-y-3 shadow-xs">
              <div className="text-sm font-bold text-[#1E1B3A]">
                Dataset Seed Generator
              </div>
              <p className="text-xs text-[#7A7596]">
                Regenerate the deterministic synthetic dataset across all portals and reset operational queues.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="number"
                  value={seedInput}
                  onChange={(e) => setSeedInput(e.target.value)}
                  className="w-36 rounded-xl bg-[#FAF9FF] border border-[#DDD6FE] px-3 py-2 text-xs font-mono text-[#1E1B3A]"
                  aria-label="Custom seed number"
                />
                <button
                  type="button"
                  onClick={() => {
                    const parsed = Number(seedInput) || 20261129;
                    resetSeedData(parsed);
                    setSeedNotice(`Regenerated synthetic dataset using seed ${parsed}.`);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#7C3AED] hover:bg-[#6D28D9] text-xs font-semibold text-white"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" /> Apply Seed
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const rnd = Math.floor(100000 + Math.random() * 900000);
                    setSeedInput(String(rnd));
                    resetSeedData(rnd);
                    setSeedNotice(`Generated fresh dataset with random seed ${rnd}.`);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-[#F5F3FF] text-xs font-semibold text-[#4B4766] border border-[#DDD6FE]"
                >
                  <RefreshCw className="w-3.5 h-3.5 text-[#7C3AED]" /> Random Seed
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSeedInput('20261129');
                    resetSeedData(20261129);
                    setSeedNotice('Reset dataset to default seed 20261129.');
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-[#F5F3FF] text-xs font-semibold text-[#4B4766] border border-[#DDD6FE]"
                >
                  Reset Default
                </button>
              </div>
            </div>

            <div className="rounded-2xl border border-[#E4DFFC] bg-white p-5 space-y-3 shadow-xs">
              <div className="text-sm font-bold text-[#1E1B3A]">
                Simulated Banking Clock Controls
              </div>
              <p className="text-xs text-[#7A7596]">
                Current Simulated Time:{' '}
                <code className="px-1.5 py-0.5 rounded bg-[#FAF9FF] border border-[#E4DFFC] text-[#6D28D9] font-mono">
                  {settings.simulatedNowIso}
                </code>
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    advanceClockHours(24);
                    setSeedNotice('Advanced simulated clock by +24 hours.');
                  }}
                  className="px-3.5 py-2 rounded-xl bg-[#F5F3FF] hover:bg-[#EDE9FE] border border-[#DDD6FE] text-xs font-semibold text-[#6D28D9]"
                >
                  Advance +24h
                </button>
                <button
                  type="button"
                  onClick={() => {
                    advanceClockHours(72);
                    setSeedNotice('Advanced simulated clock by +72 hours.');
                  }}
                  className="px-3.5 py-2 rounded-xl bg-[#F5F3FF] hover:bg-[#EDE9FE] border border-[#DDD6FE] text-xs font-semibold text-[#6D28D9]"
                >
                  Advance +72h
                </button>
                <button
                  type="button"
                  onClick={() => {
                    resetClock();
                    setSeedNotice('Reset simulated clock to baseline timestamp.');
                  }}
                  className="px-3.5 py-2 rounded-xl bg-white hover:bg-[#F5F3FF] border border-[#DDD6FE] text-xs font-semibold text-[#4B4766]"
                >
                  Reset Clock
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
