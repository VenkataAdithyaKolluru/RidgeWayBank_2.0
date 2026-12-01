import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Clock,
  Expand,
  FastForward,
  Loader2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Route,
  Search,
  SkipForward,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useAppStore } from '../../state/useAppStore';
import { evaluateDualClocks } from '../../domain/deadlines';
import { StatusBadge } from '../../components/StatusBadge';
import {
  ARCH_NODES,
  WORKFLOW_SCENARIOS,
  computeLiveDisputeNodeStates,
  type NodeExecStatus,
} from './architectureModel';
import { ArchitectureGraphCanvas } from './ArchitectureGraphCanvas';

type ExploreMode = 'LIVE' | 'SIMULATION';

interface PathProgressStep {
  stepNumber: number;
  title: string;
  detail: string;
  status: 'COMPLETED' | 'EXECUTING' | 'PENDING' | 'BLOCKED' | 'INACTIVE';
  payload?: string;
}

const STATUS_DOT: Record<NodeExecStatus, { dot: string; label: string }> = {
  COMPLETED: { dot: 'bg-emerald-500', label: 'Completed' },
  EXECUTING: { dot: 'bg-blue-600', label: 'Executing' },
  PENDING: { dot: 'bg-amber-500', label: 'Pending' },
  BLOCKED: { dot: 'bg-red-600', label: 'Blocked / Alert' },
  INACTIVE: { dot: 'bg-slate-400', label: 'Inactive' },
};

export const ArchitectureLivePage: React.FC = () => {
  const { disputes, traces, agentRuns, rules, settings } = useAppStore();

  const [mode, setMode] = useState<ExploreMode>('SIMULATION');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [zoomPct, setZoomPct] = useState(100);
  const [selectedNodeId, setSelectedNodeId] = useState<string>('orchestrator_agent');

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

  // Read-only playback timer for Simulation Mode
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

  // Step-by-step path progress for the right panel
  const pathProgressSteps = useMemo<PathProgressStep[]>(() => {
    if (mode === 'SIMULATION') {
      return activeScenario.steps.map((s, idx) => ({
        stepNumber: s.stepNumber,
        title: s.title,
        detail: s.description,
        payload: s.dataPayload,
        status:
          idx < simStepIdx ? 'COMPLETED' : idx === simStepIdx ? 'EXECUTING' : 'INACTIVE',
      }));
    }

    if (!activeDispute) return [];
    const st = activeDispute.state;
    const stageOrder = [
      'RAISED',
      'CATEGORISED',
      'PROVISIONAL_CREDIT_DECISION',
      'EVIDENCE_GATHERING',
      'READY_TO_FILE',
      'QUEUED_FOR_DAILY_BATCH',
      'FILED_WITH_NETWORK',
      'REPRESENTMENT',
      'PRE_ARBITRATION',
      'RESOLVED_CREDITED',
      'RESOLVED_DEBITED',
      'CUSTOMER_LETTER_SENT',
      'CLOSED',
    ];
    const rank = stageOrder.indexOf(st);

    return [
      {
        stepNumber: 1,
        title: 'Dispute Raised & Intake',
        detail: `Channel: ${activeDispute.intakeChannel} • ${activeDispute.caseRef}`,
        status: 'COMPLETED',
      },
      {
        stepNumber: 2,
        title: 'Orchestrator & Clarity Gate',
        detail:
          st === 'DEFLECTED_BY_MERCHANT_CLARITY'
            ? 'Customer recognised merchant — deflected'
            : activeDispute.clarityPacket
            ? 'Clarity packet verified'
            : 'Routed through Orchestrator Agent',
        status:
          st === 'DEFLECTED_BY_MERCHANT_CLARITY'
            ? 'COMPLETED'
            : st === 'RAISED'
            ? 'EXECUTING'
            : 'COMPLETED',
      },
      {
        stepNumber: 3,
        title: 'Critic & Reason Code',
        detail:
          activeDispute.reasonCode === 'PENDING'
            ? 'Awaiting reason-code assignment'
            : `${activeDispute.network} ${activeDispute.reasonCode} applied`,
        status:
          st === 'FRAUD_HANDOFF'
            ? 'BLOCKED'
            : rank >= 1
            ? 'COMPLETED'
            : st === 'RAISED'
            ? 'PENDING'
            : 'INACTIVE',
      },
      {
        stepNumber: 4,
        title: 'Temp Credit & Stage-4 Governance',
        detail: `Temp Credit: ${activeDispute.provisionalCredit.status}`,
        status:
          st === 'PROVISIONAL_CREDIT_DECISION' || st === 'READY_TO_FILE'
            ? 'EXECUTING'
            : rank >= 3
            ? 'COMPLETED'
            : 'INACTIVE',
      },
      {
        stepNumber: 5,
        title: 'Daily Batch & Network Filing',
        detail:
          st === 'QUEUED_FOR_DAILY_BATCH'
            ? 'Queued for 17:00 IST CSV export'
            : rank >= 6
            ? 'Filed with card network'
            : 'Pending batch queue',
        status:
          st === 'QUEUED_FOR_DAILY_BATCH'
            ? 'EXECUTING'
            : rank >= 6
            ? 'COMPLETED'
            : 'INACTIVE',
      },
      {
        stepNumber: 6,
        title: 'Final Resolution & Locked Letter',
        detail:
          st === 'RESOLVED_CREDITED' || st === 'RESOLVED_DEBITED'
            ? `Resolved (${st}) — Locked Letter pending`
            : rank >= 11
            ? 'Zod-validated Locked Customer Letter sent'
            : 'Awaiting network outcome',
        status:
          st === 'RESOLVED_CREDITED' || st === 'RESOLVED_DEBITED'
            ? 'EXECUTING'
            : rank >= 11
            ? 'COMPLETED'
            : 'INACTIVE',
      },
      {
        stepNumber: 7,
        title: 'Dispute Closed',
        detail: st === 'CLOSED' ? 'Closed & synced to Customer Portal' : 'Pending closure',
        status: st === 'CLOSED' ? 'COMPLETED' : 'INACTIVE',
      },
    ];
  }, [mode, activeScenario, simStepIdx, activeDispute]);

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
              Pictorial topology of Ridgeway Bank&apos;s Orchestrator Agent, specialized agents,
              BankAIGateway, MCP servers, services, and governance gates.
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
          </div>
        )}

        {/* Color Legend */}
        <div className="flex flex-wrap items-center gap-4 text-[11px] text-[#4B4766] pt-1">
          {(['COMPLETED', 'EXECUTING', 'PENDING', 'BLOCKED', 'INACTIVE'] as const).map((st) => (
            <span key={st} className="inline-flex items-center gap-1.5">
              <span
                className={`w-2.5 h-2.5 rounded-full ${STATUS_DOT[st].dot} ${
                  st === 'EXECUTING' ? 'animate-pulse' : ''
                }`}
              />
              {STATUS_DOT[st].label}
            </span>
          ))}
        </div>
      </div>

      {/* Main Split: Pictorial Graphical Canvas + Step-by-Step Path Progress */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-8">
          <ArchitectureGraphCanvas
            zoomPct={zoomPct}
            nodeStatuses={nodeStatuses}
            selectedNodeId={selectedNodeId}
            onSelectNode={setSelectedNodeId}
          />
        </div>

        {/* Right Panel: Step-by-Step Path Progress */}
        <div className="xl:col-span-4 rounded-2xl border border-[#E4DFFC] bg-white p-5 space-y-4 shadow-xs xl:sticky xl:top-4">
          <div className="border-b border-[#EFEAFF] pb-3">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#7C3AED] flex items-center gap-1.5">
              <Route className="w-3.5 h-3.5" />
              {mode === 'SIMULATION' ? 'Execution Path Progress' : 'Live Dispute Path Progress'}
            </div>
            <h2 className="text-base font-bold text-[#1E1B3A] mt-0.5">
              {mode === 'SIMULATION'
                ? activeScenario.label
                : activeDispute
                ? `${activeDispute.caseRef} — ${activeDispute.merchantName}`
                : 'Select a Dispute'}
            </h2>
            <p className="text-xs text-[#7A7596] mt-0.5">
              {mode === 'SIMULATION'
                ? activeScenario.summary
                : 'Real-time step-by-step progression from intake through closure.'}
            </p>
          </div>

          <div className="space-y-2.5">
            {pathProgressSteps.map((step) => {
              const isDone = step.status === 'COMPLETED';
              const isExec = step.status === 'EXECUTING';
              const isBlocked = step.status === 'BLOCKED';
              const isPending = step.status === 'PENDING';
              return (
                <div
                  key={step.stepNumber}
                  onClick={() => {
                    if (mode === 'SIMULATION') {
                      setIsPlaying(false);
                      setSimStepIdx(step.stepNumber - 1);
                    }
                  }}
                  role={mode === 'SIMULATION' ? 'button' : undefined}
                  tabIndex={mode === 'SIMULATION' ? 0 : undefined}
                  className={`rounded-xl border p-3 transition-all ${
                    isExec
                      ? 'border-blue-500 bg-blue-50/70 ring-2 ring-blue-500/20'
                      : isDone
                      ? 'border-emerald-200 bg-emerald-50/50'
                      : isBlocked
                      ? 'border-red-200 bg-red-50/60'
                      : isPending
                      ? 'border-amber-200 bg-amber-50/60'
                      : 'border-[#E4DFFC] bg-[#FAF9FF]'
                  } ${mode === 'SIMULATION' ? 'cursor-pointer hover:border-[#7C3AED]' : ''}`}
                >
                  <div className="flex items-start gap-2.5">
                    <div className="mt-0.5 shrink-0">
                      {isDone ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      ) : isExec ? (
                        <Loader2 className="w-4 h-4 text-blue-600 animate-spin-fast" />
                      ) : isPending ? (
                        <Clock className="w-4 h-4 text-amber-600" />
                      ) : (
                        <span className="inline-flex items-center justify-center w-4 h-4 rounded-full border border-slate-300 bg-white text-[10px] font-bold text-slate-500">
                          {step.stepNumber}
                        </span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#1E1B3A]">
                          {step.stepNumber}. {step.title}
                        </span>
                        {isExec && (
                          <span className="px-1.5 py-0.5 rounded-full bg-blue-600 text-white text-[9px] font-bold">
                            ACTIVE
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[#4B4766] leading-snug">{step.detail}</p>
                      {step.payload && (isExec || isDone) && (
                        <code className="block px-2 py-1 rounded bg-white border border-[#E4DFFC] text-[10px] font-mono text-[#6D28D9]">
                          {step.payload}
                        </code>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
