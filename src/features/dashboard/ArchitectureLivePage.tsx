import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Bot,
  ChevronDown,
  ChevronRight,
  Cpu,
  Database,
  Expand,
  FastForward,
  Layers,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Search,
  ShieldCheck,
  SkipForward,
  Sparkles,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useAppStore } from '../../state/useAppStore';
import { evaluateDualClocks } from '../../domain/deadlines';
import { StatusBadge } from '../../components/StatusBadge';
import {
  ARCH_LAYERS,
  ARCH_NODES,
  WORKFLOW_SCENARIOS,
  computeLiveDisputeNodeStates,
  type ArchLayerId,
  type ArchNodeMeta,
  type NodeExecStatus,
} from './architectureModel';

type ExploreMode = 'LIVE' | 'SIMULATION';
type ViewDensity = 'OVERVIEW' | 'DETAILED';

const STATUS_STYLE: Record<
  NodeExecStatus,
  { card: string; badge: string; label: string; dot: string }
> = {
  COMPLETED: {
    card: 'border-emerald-300 bg-emerald-50/70 hover:border-emerald-400',
    badge: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    label: 'Completed',
    dot: 'bg-emerald-500',
  },
  EXECUTING: {
    card: 'border-blue-500 bg-blue-50/80 ring-2 ring-blue-500/20 shadow-sm',
    badge: 'bg-blue-600 text-white border-blue-600',
    label: 'Executing',
    dot: 'bg-blue-600',
  },
  PENDING: {
    card: 'border-amber-300 bg-amber-50/70 hover:border-amber-400',
    badge: 'bg-amber-100 text-amber-800 border-amber-200',
    label: 'Pending',
    dot: 'bg-amber-500',
  },
  BLOCKED: {
    card: 'border-red-300 bg-red-50/70 hover:border-red-400',
    badge: 'bg-red-100 text-red-800 border-red-200',
    label: 'Blocked / Alert',
    dot: 'bg-red-600',
  },
  INACTIVE: {
    card: 'border-slate-200 bg-white hover:border-[#C4B5FD]',
    badge: 'bg-slate-100 text-slate-600 border-slate-200',
    label: 'Inactive',
    dot: 'bg-slate-400',
  },
};

export const ArchitectureLivePage: React.FC = () => {
  const {
    disputes,
    agents,
    traces,
    agentRuns,
    mcpConnections,
    rules,
    settings,
  } = useAppStore();

  const [mode, setMode] = useState<ExploreMode>('LIVE');
  const [density, setDensity] = useState<ViewDensity>('DETAILED');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [zoomPct, setZoomPct] = useState(100);
  const [collapsedLayers, setCollapsedLayers] = useState<Record<string, boolean>>({});
  const [selectedNodeId, setSelectedNodeId] = useState<string>('phase2_critic_orch');

  // Live Dispute Tracking state
  const [disputeSearch, setDisputeSearch] = useState('');
  const [selectedDisputeId, setSelectedDisputeId] = useState<string>(disputes[0]?.id ?? '');

  // Simulation Mode state
  const [scenarioId, setScenarioId] = useState<string>(WORKFLOW_SCENARIOS[4]!.id);
  const [simStepIdx, setSimStepIdx] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [speedMultiplier, setSpeedMultiplier] = useState<0.5 | 1 | 2>(1);

  const matchingDisputes = useMemo(() => {
    const q = disputeSearch.trim().toLowerCase();
    if (!q) return disputes.slice(0, 40);
    return disputes
      .filter(
        (d) =>
          d.caseRef.toLowerCase().includes(q) ||
          d.merchantName.toLowerCase().includes(q) ||
          d.state.toLowerCase().includes(q)
      )
      .slice(0, 40);
  }, [disputes, disputeSearch]);

  const activeDispute = useMemo(
    () => disputes.find((d) => d.id === selectedDisputeId) ?? disputes[0] ?? null,
    [disputes, selectedDisputeId]
  );

  const activeClocks = useMemo(
    () => (activeDispute ? evaluateDualClocks(activeDispute, settings.simulatedNowIso, rules) : null),
    [activeDispute, settings.simulatedNowIso, rules]
  );

  const activeScenario = useMemo(
    () => WORKFLOW_SCENARIOS.find((s) => s.id === scenarioId) ?? WORKFLOW_SCENARIOS[0]!,
    [scenarioId]
  );

  const currentSimStep = activeScenario.steps[simStepIdx] ?? activeScenario.steps[0]!;

  // Playback timer for Simulation Mode (read-only replay)
  useEffect(() => {
    if (mode !== 'SIMULATION' || !isPlaying) return;
    const intervalMs = Math.round(1600 / speedMultiplier);
    const timer = window.setInterval(() => {
      setSimStepIdx((prev) => {
        if (prev >= activeScenario.steps.length - 1) {
          setIsPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [mode, isPlaying, speedMultiplier, activeScenario.steps.length]);

  const nodeStatuses = useMemo<Record<string, NodeExecStatus>>(() => {
    if (mode === 'LIVE') {
      return computeLiveDisputeNodeStates({
        dispute: activeDispute,
        agentRuns,
        traces,
        clocks: activeClocks,
      });
    }
    const map: Record<string, NodeExecStatus> = {};
    for (const n of ARCH_NODES) map[n.id] = 'INACTIVE';
    for (const id of currentSimStep.completedNodeIds) map[id] = 'COMPLETED';
    for (const id of currentSimStep.activeNodeIds) map[id] = 'EXECUTING';
    return map;
  }, [mode, activeDispute, agentRuns, traces, activeClocks, currentSimStep]);

  const selectedNode: ArchNodeMeta =
    ARCH_NODES.find((n) => n.id === selectedNodeId) ?? ARCH_NODES[0]!;

  const selectedNodeTelemetry = useMemo(() => {
    const status = nodeStatuses[selectedNode.id] ?? 'INACTIVE';
    const matchingRun = selectedNode.agentId
      ? agentRuns.find((r) => r.agentId === selectedNode.agentId)
      : undefined;
    const matchingTrace = selectedNode.agentId
      ? traces.find((t) => t.agentId === selectedNode.agentId)
      : traces[0];
    const matchingMcp =
      selectedNode.id === 'mcp_vault'
        ? mcpConnections.find((m) => m.id === 'mcp_vault')
        : selectedNode.id === 'mcp_rbi_ledger'
        ? mcpConnections.find((m) => m.id === 'mcp_rbi_ledger')
        : selectedNode.id === 'mcp_network_rules'
        ? mcpConnections.find((m) => m.id === 'mcp_network_rules')
        : undefined;
    const registryAgent = selectedNode.agentId
      ? agents.find((a) => a.id === selectedNode.agentId)
      : undefined;

    return {
      status,
      latestTimestamp:
        matchingRun?.startedAt ??
        matchingTrace?.timestamp ??
        matchingMcp?.lastCheckedAt ??
        activeDispute?.timeline[activeDispute.timeline.length - 1]?.timestamp ??
        'Unavailable (no run yet)',
      latencyMs:
        matchingTrace?.latencyMs ?? matchingMcp?.latencyMs ?? undefined,
      errorMsg:
        (matchingTrace?.injectionBlocked ? 'Prompt injection blocked by Guardrail' : undefined) ??
        (matchingRun?.status === 'FAILED' ? matchingRun.reasoningSummary : undefined),
      registryAgent,
      matchingMcp,
    };
  }, [selectedNode, nodeStatuses, agentRuns, traces, mcpConnections, agents, activeDispute]);

  const toggleLayer = (layerId: ArchLayerId) => {
    setCollapsedLayers((prev) => ({ ...prev, [layerId]: !prev[layerId] }));
  };

  const handleRunSimulation = () => {
    setMode('SIMULATION');
    if (simStepIdx >= activeScenario.steps.length - 1) {
      setSimStepIdx(0);
    }
    setIsPlaying(true);
  };

  return (
    <div
      className={
        isFullscreen
          ? 'fixed inset-0 z-50 bg-[#F5F3FF] p-4 overflow-y-auto space-y-4'
          : 'space-y-4'
      }
    >
      {/* Top Header & Global Controls */}
      <div className="rounded-2xl border border-[#E4DFFC] bg-white p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-[#1E1B3A] flex items-center gap-2">
              <Activity className="w-5 h-5 text-[#7C3AED]" />
              Live Architecture &amp; Workflow Execution Explorer
            </h1>
            <p className="text-xs text-[#7A7596] mt-0.5">
              9-layer interactive topology of Ridgeway Bank&apos;s actual agents, BankAIGateway, MCP
              servers, services, state store, and governance gates.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Live vs Simulation Mode */}
            <div className="inline-flex rounded-xl border border-[#E4DFFC] bg-[#F5F3FF] p-1 text-xs">
              <button
                type="button"
                onClick={() => {
                  setIsPlaying(false);
                  setMode('LIVE');
                }}
                className={`px-3 py-1 rounded-lg font-semibold transition-colors ${
                  mode === 'LIVE' ? 'bg-[#7C3AED] text-white shadow-xs' : 'text-[#4B4766]'
                }`}
              >
                Live Dispute Tracking
              </button>
              <button
                type="button"
                onClick={() => setMode('SIMULATION')}
                className={`px-3 py-1 rounded-lg font-semibold transition-colors ${
                  mode === 'SIMULATION' ? 'bg-[#7C3AED] text-white shadow-xs' : 'text-[#4B4766]'
                }`}
              >
                Workflow Simulation
              </button>
            </div>

            {/* Overview vs Detailed */}
            <div className="inline-flex rounded-xl border border-[#E4DFFC] bg-white p-1 text-xs">
              <button
                type="button"
                onClick={() => setDensity('OVERVIEW')}
                className={`px-2.5 py-1 rounded-lg font-semibold ${
                  density === 'OVERVIEW' ? 'bg-[#1E1B3A] text-white' : 'text-[#4B4766]'
                }`}
              >
                Overview
              </button>
              <button
                type="button"
                onClick={() => setDensity('DETAILED')}
                className={`px-2.5 py-1 rounded-lg font-semibold ${
                  density === 'DETAILED' ? 'bg-[#1E1B3A] text-white' : 'text-[#4B4766]'
                }`}
              >
                Detailed
              </button>
            </div>

            {/* Zoom & Fullscreen */}
            <div className="inline-flex items-center gap-1 rounded-xl border border-[#E4DFFC] bg-white px-2 py-1 text-xs">
              <button
                type="button"
                onClick={() => setZoomPct((z) => Math.max(75, z - 10))}
                className="p-1 rounded hover:bg-[#F5F3FF] text-[#4B4766]"
                title="Zoom Out"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="font-mono text-[11px] text-[#1E1B3A] w-10 text-center tabular-nums">
                {zoomPct}%
              </span>
              <button
                type="button"
                onClick={() => setZoomPct((z) => Math.min(125, z + 10))}
                className="p-1 rounded hover:bg-[#F5F3FF] text-[#4B4766]"
                title="Zoom In"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setIsFullscreen((v) => !v)}
              className="p-2 rounded-xl border border-[#E4DFFC] bg-white hover:bg-[#F5F3FF] text-[#4B4766]"
              title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Expand className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Mode-Specific Toolbar */}
        {mode === 'LIVE' ? (
          <div className="rounded-xl border border-[#E4DFFC] bg-[#FAF9FF] p-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#7A7596] absolute left-2.5 top-2" />
                  <input
                    type="text"
                    value={disputeSearch}
                    onChange={(e) => setDisputeSearch(e.target.value)}
                    placeholder="Filter case ref (e.g. RW-2026)..."
                    className="pl-8 pr-3 py-1.5 rounded-xl bg-white border border-[#DDD6FE] text-xs text-[#1E1B3A] w-56"
                  />
                </div>
                <select
                  aria-label="Select Live Dispute"
                  value={activeDispute?.id ?? ''}
                  onChange={(e) => setSelectedDisputeId(e.target.value)}
                  className="rounded-xl bg-white border border-[#DDD6FE] px-3 py-1.5 text-xs font-semibold text-[#1E1B3A] min-w-[260px]"
                >
                  {matchingDisputes.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.caseRef} — {d.merchantName} (₹{d.amountInr.toLocaleString('en-IN')}) [{d.state}]
                    </option>
                  ))}
                </select>
              </div>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-semibold">
                <span className="w-2 h-2 rounded-full bg-emerald-500" /> Live Store State (Read-Only)
              </span>
            </div>

            {activeDispute && (
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2 text-[11px]">
                <div className="rounded-lg bg-white border border-[#E4DFFC] p-2">
                  <span className="text-[#7A7596] block">Current Stage</span>
                  <div className="mt-0.5">
                    <StatusBadge state={activeDispute.state} />
                  </div>
                </div>
                <div className="rounded-lg bg-white border border-[#E4DFFC] p-2">
                  <span className="text-[#7A7596] block">Reason Code</span>
                  <span className="font-mono font-bold text-[#6D28D9]">
                    {activeDispute.network} {activeDispute.reasonCode}
                  </span>
                </div>
                <div className="rounded-lg bg-white border border-[#E4DFFC] p-2">
                  <span className="text-[#7A7596] block">Evidence</span>
                  <span className="font-semibold text-[#1E1B3A]">
                    {activeDispute.evidence.length}/{activeDispute.requiredEvidence.length} attached
                  </span>
                </div>
                <div className="rounded-lg bg-white border border-[#E4DFFC] p-2">
                  <span className="text-[#7A7596] block">Temp Credit (PC)</span>
                  <span className="font-bold text-emerald-700">
                    {activeDispute.provisionalCredit.status}
                  </span>
                </div>
                <div className="rounded-lg bg-white border border-[#E4DFFC] p-2">
                  <span className="text-[#7A7596] block">17:00 IST Cut-Off</span>
                  <span className="font-semibold text-[#1E1B3A]">
                    {activeClocks ? `${activeClocks.networkAlert} (${activeClocks.hoursToCutoff}h)` : 'N/A'}
                  </span>
                </div>
                <div className="rounded-lg bg-white border border-[#E4DFFC] p-2">
                  <span className="text-[#7A7596] block">Approval / Fraud</span>
                  <span className="font-semibold text-[#1E1B3A]">
                    {activeDispute.state === 'FRAUD_HANDOFF'
                      ? 'Fraud Handoff'
                      : activeDispute.provisionalCredit.approvedByUserId
                      ? 'Approved'
                      : 'Pending / Auto'}
                  </span>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-xl border border-[#DDD6FE] bg-[#F5F3FF]/60 p-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Select Workflow Scenario"
                  value={scenarioId}
                  onChange={(e) => {
                    setIsPlaying(false);
                    setScenarioId(e.target.value);
                    setSimStepIdx(0);
                  }}
                  className="rounded-xl bg-white border border-[#DDD6FE] px-3 py-1.5 text-xs font-semibold text-[#1E1B3A]"
                >
                  {WORKFLOW_SCENARIOS.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
                <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-semibold">
                  Safe Read-Only Simulation
                </span>
              </div>

              {/* Playback Controls */}
              <div className="flex flex-wrap items-center gap-1.5">
                {!isPlaying ? (
                  <button
                    type="button"
                    onClick={handleRunSimulation}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-xs font-semibold"
                  >
                    <Play className="w-3.5 h-3.5" />{' '}
                    {simStepIdx > 0 && simStepIdx < activeScenario.steps.length - 1
                      ? 'Resume'
                      : 'Run Workflow'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setIsPlaying(false)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold"
                  >
                    <Pause className="w-3.5 h-3.5" /> Pause
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setIsPlaying(false);
                    setSimStepIdx((i) => Math.min(activeScenario.steps.length - 1, i + 1));
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-white border border-[#DDD6FE] text-xs font-semibold text-[#4B4766]"
                >
                  <SkipForward className="w-3.5 h-3.5" /> Step
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSimStepIdx(0);
                    setIsPlaying(true);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-white border border-[#DDD6FE] text-xs font-semibold text-[#4B4766]"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Replay
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsPlaying(false);
                    setSimStepIdx(0);
                  }}
                  className="px-2.5 py-1.5 rounded-full bg-white border border-[#DDD6FE] text-xs font-semibold text-[#7A7596]"
                >
                  Reset
                </button>
                <div className="inline-flex items-center gap-1 ml-1 bg-white border border-[#DDD6FE] rounded-full px-2 py-1 text-[11px]">
                  <FastForward className="w-3 h-3 text-[#7C3AED]" />
                  {([0.5, 1, 2] as const).map((sp) => (
                    <button
                      key={sp}
                      type="button"
                      onClick={() => setSpeedMultiplier(sp)}
                      className={`px-1.5 rounded-full font-bold ${
                        speedMultiplier === sp ? 'bg-[#7C3AED] text-white' : 'text-[#4B4766]'
                      }`}
                    >
                      {sp}x
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Active Step Banner */}
            <div className="rounded-xl border border-[#DDD6FE] bg-white p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <span className="font-bold text-[#6D28D9]">
                  Step {currentSimStep.stepNumber}/{activeScenario.steps.length}:{' '}
                  {currentSimStep.title}
                </span>
                <p className="text-[#4B4766] mt-0.5">{currentSimStep.description}</p>
              </div>
              <code className="px-2.5 py-1 rounded-lg bg-[#FAF9FF] border border-[#E4DFFC] text-[#1E1B3A] text-[11px] font-mono">
                {currentSimStep.dataPayload}
              </code>
            </div>
          </div>
        )}

        {/* Color Legend */}
        <div className="flex flex-wrap items-center gap-4 text-[11px] text-[#4B4766] pt-1">
          {(['COMPLETED', 'EXECUTING', 'PENDING', 'BLOCKED', 'INACTIVE'] as const).map((st) => (
            <span key={st} className="inline-flex items-center gap-1.5">
              <span
                className={`w-2.5 h-2.5 rounded-full ${STATUS_STYLE[st].dot} ${
                  st === 'EXECUTING' ? 'animate-pulse' : ''
                }`}
              />
              {STATUS_STYLE[st].label}
            </span>
          ))}
        </div>
      </div>

      {/* Main Split: 9-Layer Canvas + Contextual Side Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* 9-Layer Architecture Canvas */}
        <div className="xl:col-span-8 overflow-auto rounded-2xl border border-[#E4DFFC] bg-[#FAF9FF] p-4 max-h-[78vh]">
          <div
            className="space-y-3 origin-top-left transition-transform duration-150"
            style={{ transform: `scale(${zoomPct / 100})`, width: `${Math.round(10000 / zoomPct)}%` }}
          >
            {ARCH_LAYERS.map((layer, idx) => {
              const layerNodes = ARCH_NODES.filter(
                (n) => n.layer === layer.id && (density === 'DETAILED' || n.overviewVisible)
              );
              const isCollapsed = Boolean(collapsedLayers[layer.id]);
              return (
                <React.Fragment key={layer.id}>
                  <div className="rounded-2xl border border-[#E4DFFC] bg-white p-3.5 shadow-xs space-y-2.5">
                    <button
                      type="button"
                      onClick={() => toggleLayer(layer.id)}
                      className="w-full flex items-center justify-between gap-2 text-left"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {isCollapsed ? (
                          <ChevronRight className="w-4 h-4 text-[#7C3AED] shrink-0" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-[#7C3AED] shrink-0" />
                        )}
                        <div>
                          <div className="text-xs font-bold text-[#1E1B3A]">{layer.title}</div>
                          <div className="text-[11px] text-[#7A7596]">
                            {isCollapsed ? layer.overviewSummary : layer.subtitle}
                          </div>
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded-full bg-[#F5F3FF] text-[#6D28D9] border border-[#DDD6FE] text-[10px] font-bold shrink-0">
                        {layerNodes.length} components
                      </span>
                    </button>

                    {!isCollapsed && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-1">
                        {layerNodes.map((node) => {
                          const st = nodeStatuses[node.id] ?? 'INACTIVE';
                          const style = STATUS_STYLE[st];
                          const isSelected = selectedNodeId === node.id;
                          return (
                            <button
                              key={node.id}
                              type="button"
                              onClick={() => setSelectedNodeId(node.id)}
                              className={`text-left rounded-xl border p-3 transition-all relative ${
                                style.card
                              } ${isSelected ? 'ring-2 ring-[#7C3AED] border-[#7C3AED]' : ''}`}
                            >
                              <div className="flex items-center justify-between gap-1.5">
                                <span className="text-xs font-bold text-[#1E1B3A] truncate">
                                  {node.title}
                                </span>
                                <span
                                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-bold border shrink-0 ${style.badge}`}
                                >
                                  {st === 'EXECUTING' && (
                                    <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping" />
                                  )}
                                  {style.label}
                                </span>
                              </div>
                              <div className="text-[10px] font-mono text-[#7A7596] mt-0.5 truncate">
                                {node.shortRole}
                              </div>
                              <p className="text-[11px] text-[#4B4766] mt-1.5 line-clamp-2">
                                {node.responsibility}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Animated Layer Connector */}
                  {idx < ARCH_LAYERS.length - 1 && (
                    <div className="flex justify-center py-0.5">
                      <div
                        className={`h-4 w-0.5 rounded-full ${
                          mode === 'SIMULATION' && isPlaying
                            ? 'bg-gradient-to-b from-[#7C3AED] to-blue-500 animate-pulse'
                            : 'bg-[#DDD6FE]'
                        }`}
                      />
                    </div>
                  )}
                </React.Fragment>
              );
            })}
          </div>
        </div>

        {/* Contextual Side Inspector Panel */}
        <div className="xl:col-span-4 rounded-2xl border border-[#E4DFFC] bg-white p-5 space-y-4 shadow-xs xl:sticky xl:top-4">
          <div className="flex items-start justify-between gap-2 border-b border-[#EFEAFF] pb-3">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#7C3AED] flex items-center gap-1">
                <Layers className="w-3.5 h-3.5" /> Component Inspector
              </div>
              <h2 className="text-base font-bold text-[#1E1B3A] mt-0.5">{selectedNode.title}</h2>
              <div className="text-[11px] font-mono text-[#7A7596]">{selectedNode.shortRole}</div>
            </div>
            <span
              className={`px-2.5 py-1 rounded-full text-[10px] font-bold border shrink-0 ${
                STATUS_STYLE[selectedNodeTelemetry.status].badge
              }`}
            >
              {STATUS_STYLE[selectedNodeTelemetry.status].label}
            </span>
          </div>

          <p className="text-xs text-[#4B4766] leading-relaxed">{selectedNode.responsibility}</p>

          <div className="grid grid-cols-2 gap-2 text-[11px]">
            <div className="rounded-xl bg-[#FAF9FF] border border-[#E4DFFC] p-2.5">
              <span className="text-[#7A7596] block">Latest Timestamp</span>
              <span className="font-mono font-semibold text-[#1E1B3A] break-all">
                {selectedNodeTelemetry.latestTimestamp}
              </span>
            </div>
            <div className="rounded-xl bg-[#FAF9FF] border border-[#E4DFFC] p-2.5">
              <span className="text-[#7A7596] block">Latency</span>
              <span className="font-mono font-semibold text-[#6D28D9]">
                {selectedNodeTelemetry.latencyMs !== undefined
                  ? `${selectedNodeTelemetry.latencyMs} ms`
                  : mode === 'SIMULATION'
                  ? 'Simulated'
                  : 'Unavailable'}
              </span>
            </div>
          </div>

          <div>
            <div className="text-[11px] font-bold text-[#1E1B3A] mb-1 flex items-center gap-1">
              <Cpu className="w-3.5 h-3.5 text-[#7C3AED]" /> Technologies
            </div>
            <div className="flex flex-wrap gap-1.5">
              {selectedNode.technologies.map((t) => (
                <span
                  key={t}
                  className="px-2 py-0.5 rounded-full bg-[#F5F3FF] text-[#6D28D9] border border-[#DDD6FE] text-[10px] font-semibold"
                >
                  {t}
                </span>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 text-[11px]">
            <div className="rounded-xl border border-[#E4DFFC] p-2.5">
              <div className="font-bold text-[#1E1B3A] mb-1">Inputs</div>
              <ul className="list-disc pl-4 space-y-0.5 text-[#4B4766]">
                {selectedNode.inputs.map((i) => (
                  <li key={i}>{i}</li>
                ))}
              </ul>
            </div>
            <div className="rounded-xl border border-[#E4DFFC] p-2.5">
              <div className="font-bold text-[#1E1B3A] mb-1">Outputs</div>
              <ul className="list-disc pl-4 space-y-0.5 text-[#4B4766]">
                {selectedNode.outputs.map((o) => (
                  <li key={o}>{o}</li>
                ))}
              </ul>
            </div>
          </div>

          {selectedNode.registeredTools && selectedNode.registeredTools.length > 0 && (
            <div className="rounded-xl border border-[#DDD6FE] bg-[#F5F3FF]/50 p-3 space-y-1.5">
              <div className="text-[11px] font-bold text-[#1E1B3A] flex items-center gap-1">
                <Bot className="w-3.5 h-3.5 text-[#7C3AED]" /> Registered Tools
              </div>
              <div className="flex flex-wrap gap-1">
                {selectedNode.registeredTools.map((tool) => (
                  <code
                    key={tool}
                    className="px-1.5 py-0.5 rounded bg-white border border-[#DDD6FE] text-[#6D28D9] text-[10px] font-mono"
                  >
                    {tool}
                  </code>
                ))}
              </div>
              {selectedNode.routingConditions && (
                <div className="text-[11px] text-[#4B4766] pt-1">
                  <strong>Routing:</strong> {selectedNode.routingConditions}
                </div>
              )}
            </div>
          )}

          {selectedNode.mcpFlow && (
            <div className="rounded-xl border border-[#DDD6FE] bg-[#FAF9FF] p-3 space-y-1.5">
              <div className="text-[11px] font-bold text-[#1E1B3A] flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5 text-[#7C3AED]" /> MCP Client ↔ Server Flow
              </div>
              <ol className="space-y-1 text-[11px] text-[#4B4766]">
                {selectedNode.mcpFlow.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </div>
          )}

          {(selectedNode.apiOrMcp || selectedNode.dbInteractions) && (
            <div className="rounded-xl border border-[#E4DFFC] p-3 space-y-1.5 text-[11px]">
              <div className="font-bold text-[#1E1B3A] flex items-center gap-1">
                <Database className="w-3.5 h-3.5 text-[#7C3AED]" /> API / MCP / Database Interactions
              </div>
              {selectedNode.apiOrMcp?.map((a) => (
                <div key={a} className="font-mono text-[#6D28D9]">
                  • {a}
                </div>
              ))}
              {selectedNode.dbInteractions?.map((d) => (
                <div key={d} className="text-[#4B4766]">
                  • {d}
                </div>
              ))}
            </div>
          )}

          {selectedNodeTelemetry.errorMsg && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-2.5 text-[11px] text-red-800">
              <strong>Latest Block / Error:</strong> {selectedNodeTelemetry.errorMsg}
            </div>
          )}

          <div>
            <div className="text-[11px] font-bold text-[#1E1B3A] mb-1">Connected Components</div>
            <div className="flex flex-wrap gap-1.5">
              {selectedNode.connectedTo.map((cid) => {
                const target = ARCH_NODES.find((n) => n.id === cid);
                if (!target) return null;
                return (
                  <button
                    key={cid}
                    type="button"
                    onClick={() => setSelectedNodeId(cid)}
                    className="px-2 py-1 rounded-lg bg-[#FAF9FF] hover:bg-[#F5F3FF] border border-[#DDD6FE] text-[10px] font-semibold text-[#6D28D9]"
                  >
                    → {target.title}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-2.5 text-[11px] text-emerald-900 flex items-start gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <span>
              <strong>Security Boundary:</strong> {selectedNode.securityBoundary}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
