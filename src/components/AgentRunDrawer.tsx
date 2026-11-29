import React from 'react';
import { X, Bot, CheckCircle2, AlertCircle, Loader2, StopCircle, AlertTriangle } from 'lucide-react';
import { useAppStore } from '../state/useAppStore';

export const AgentRunDrawer: React.FC = () => {
  const { agentRuns, agentDrawerOpen, setAgentDrawerOpen, upsertAgentRun } = useAppStore();

  if (!agentDrawerOpen) return null;

  return (
    <aside
      aria-label="Agent Run Panel"
      className="fixed inset-y-0 right-0 z-40 w-full max-w-md bg-white border-l border-slate-200 shadow-2xl flex flex-col"
    >
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 bg-slate-50">
        <div className="flex items-center gap-2">
          <Bot className="w-4 h-4 text-blue-800" />
          <h2 className="text-sm font-semibold text-slate-900">
            Agent Run Monitor ({agentRuns.length})
          </h2>
        </div>
        <button
          type="button"
          onClick={() => setAgentDrawerOpen(false)}
          className="p-1 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-200/60"
          aria-label="Close Agent Run Panel"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#f5f7fa]">
        {agentRuns.length === 0 ? (
          <div className="text-center py-12 text-sm text-slate-500">
            No agent runs yet. Trigger an agent assist (e.g. Suggest Reason Code, Evidence Review,
            or Intake Parse) to inspect live steps here.
          </div>
        ) : (
          agentRuns.map((run) => (
            <div
              key={run.id}
              className="rounded-lg border border-slate-200 bg-white p-3.5 space-y-2.5 shadow-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold text-slate-900">{run.agentName}</div>
                  <div className="text-xs font-mono text-slate-500">{run.id}</div>
                </div>
                <span
                  className={`text-[11px] px-2 py-0.5 rounded font-semibold border ${
                    run.status === 'FAILED'
                      ? 'bg-red-50 text-red-700 border-red-200'
                      : run.status === 'WAITING_FOR_HUMAN'
                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                      : run.status === 'RUNNING'
                      ? 'bg-blue-50 text-blue-800 border-blue-200'
                      : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  }`}
                >
                  {run.status.replace(/_/g, ' ')}
                </span>
              </div>

              {run.usedFallback && (
                <div className="flex items-center gap-1.5 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded px-2.5 py-1">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                  Fallback active: {run.modelUsed}
                </div>
              )}

              <div className="space-y-1.5">
                {run.steps.map((step) => (
                  <div key={step.id} className="flex items-center gap-2 text-xs">
                    {step.status === 'COMPLETE' && (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    )}
                    {step.status === 'RUNNING' && (
                      <Loader2 className="w-3.5 h-3.5 text-blue-800 animate-spin shrink-0" />
                    )}
                    {step.status === 'FAILED' && (
                      <AlertCircle className="w-3.5 h-3.5 text-red-600 shrink-0" />
                    )}
                    {step.status === 'PENDING' && (
                      <span className="w-3.5 h-3.5 rounded-full border border-slate-300 shrink-0" />
                    )}
                    <span className="text-slate-700">{step.label}</span>
                  </div>
                ))}
              </div>

              <div className="text-xs text-slate-700 bg-slate-50 rounded p-2 border border-slate-200">
                <div className="text-slate-500 text-[10px] font-semibold uppercase tracking-wider mb-0.5">
                  Reasoning Summary
                </div>
                {run.reasoningSummary}
              </div>

              {run.outputs && (
                <pre className="text-[11px] font-mono text-slate-800 bg-slate-50 p-2 rounded border border-slate-200 overflow-x-auto">
                  {JSON.stringify(run.outputs, null, 2)}
                </pre>
              )}

              <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
                <span>Model: {run.modelUsed}</span>
                {run.confidence !== undefined && (
                  <span className="tabular-nums">Confidence: {Math.round(run.confidence * 100)}%</span>
                )}
                {run.status === 'RUNNING' && (
                  <button
                    type="button"
                    onClick={() => upsertAgentRun({ ...run, status: 'STOPPED' })}
                    className="inline-flex items-center gap-1 text-red-600 hover:text-red-700 font-medium"
                  >
                    <StopCircle className="w-3.5 h-3.5" /> Stop
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </aside>
  );
};
