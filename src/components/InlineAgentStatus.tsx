import React, { useState } from 'react';
import {
  CheckCircle2,
  AlertCircle,
  Loader2,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  Bot,
} from 'lucide-react';
import type { AgentRun } from '../domain/types';

export interface AgentReasoningToggleProps {
  title?: string;
  reasoning: string;
  badges?: string[];
  details?: { label: string; value: string }[];
}

export const AgentReasoningToggle: React.FC<AgentReasoningToggleProps> = ({
  title = 'Agent Decision Reasoning',
  reasoning,
  badges,
  details,
}) => {
  const [open, setOpen] = useState(false);

  return (
    <div className="space-y-1.5">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-800 hover:text-blue-900 hover:underline"
      >
        <Bot className="w-3 h-3 shrink-0" />
        {open ? 'Hide Agent Reasoning' : 'View Agent Reasoning'}
        {open ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
      </button>

      {open && (
        <div className="rounded-lg border border-blue-200 bg-blue-50/50 p-2.5 text-[11px] text-slate-700 space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="font-bold text-slate-900">{title}</span>
            {badges && badges.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {badges.map((b) => (
                  <span
                    key={b}
                    className="px-1.5 py-0.5 rounded bg-white border border-blue-200 text-[10px] font-semibold text-blue-900"
                  >
                    {b}
                  </span>
                ))}
              </div>
            )}
          </div>
          <p className="leading-relaxed text-slate-700">{reasoning}</p>
          {details && details.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1 border-t border-blue-200/70">
              {details.map((d) => (
                <div key={d.label} className="text-[10px]">
                  <span className="text-slate-500">{d.label}:</span>{' '}
                  <span className="font-semibold text-slate-900">{d.value}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const InlineAgentStatus: React.FC<{ run: AgentRun | undefined }> = ({ run }) => {
  const [expanded, setExpanded] = useState(false);

  if (!run) return null;

  if (run.status === 'RUNNING') {
    const activeStep = run.steps.find((s) => s.status === 'RUNNING') ?? run.steps[0];
    return (
      <div className="relative overflow-hidden rounded-xl border border-[#C4B5FD] bg-[#F5F3FF] px-3 py-2 text-[11px] text-[#4C1D95] shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="relative flex h-2 w-2 shrink-0">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#7C3AED] opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-[#7C3AED]" />
            </span>
            <Loader2 className="w-3.5 h-3.5 animate-spin-fast text-[#7C3AED] shrink-0" />
            <span className="font-bold text-[#1E1B3A]">{run.agentName}:</span>
            <span className="truncate text-[#6D28D9] font-medium">
              {activeStep?.label ?? 'Running live…'}
            </span>
          </div>
          <span className="px-1.5 py-0.5 rounded-full bg-[#7C3AED] text-white text-[9px] font-bold tracking-wide shrink-0">
            LIVE
          </span>
        </div>
        <div className="mt-1.5 h-1 w-full rounded-full bg-[#DDD6FE] overflow-hidden">
          <div className="h-full w-2/5 rounded-full bg-gradient-to-r from-[#7C3AED] via-[#8B5CF6] to-[#6D28D9] animate-agent-shimmer" />
        </div>
      </div>
    );
  }

  return (
    <div
      className={`rounded-md border px-2.5 py-1.5 text-[11px] ${
        run.status === 'FAILED'
          ? 'border-red-200 bg-red-50/70 text-red-800'
          : 'border-slate-200 bg-slate-50/80 text-slate-600'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          {run.status === 'FAILED' ? (
            <AlertCircle className="w-3 h-3 text-red-600 shrink-0" />
          ) : (
            <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" />
          )}
          <span className="font-medium text-slate-800">{run.agentName}</span>
          <span className="text-slate-400">•</span>
          <span className="truncate">{run.reasoningSummary}</span>
          {run.criticReview && (
            <span
              className={`inline-flex items-center gap-1 px-1.5 py-0.2 rounded text-[10px] font-semibold shrink-0 ${
                run.criticReview.passed
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : 'bg-amber-100 text-amber-800 border border-amber-200'
              }`}
              title={run.criticReview.summary}
            >
              Critic {Math.round(run.criticReview.groundednessScore * 100)}%
              {run.criticReview.fallbackTriggered ? ' (Fallback)' : ''}
            </span>
          )}
          {run.usedFallback && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 text-[10px] font-semibold shrink-0">
              <AlertTriangle className="w-2.5 h-2.5" /> Fallback
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-blue-800 hover:underline shrink-0"
        >
          {expanded ? 'Hide Reasoning' : 'View Reasoning'}
          {expanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
        </button>
      </div>

      {expanded && (
        <div className="mt-2 pt-2 border-t border-slate-200 space-y-2">
          <div className="rounded bg-white border border-slate-200 p-2 text-[11px] text-slate-700 space-y-1">
            <div className="font-bold text-slate-900">Agent Decision Reasoning</div>
            <p className="leading-relaxed">{run.reasoningSummary}</p>
            {run.criticReview && (
              <div className="pt-1 border-t border-slate-100 text-[10.5px] text-slate-600">
                <span className="font-semibold text-slate-800">
                  Critic Review ({Math.round(run.criticReview.groundednessScore * 100)}% grounded):
                </span>{' '}
                {run.criticReview.summary}
              </div>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {run.steps.map((s) => (
              <span
                key={s.id}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-slate-200 text-[10px] text-slate-700"
              >
                {s.status === 'COMPLETE' && <CheckCircle2 className="w-2.5 h-2.5 text-emerald-600" />}
                {s.status === 'FAILED' && <AlertCircle className="w-2.5 h-2.5 text-red-600" />}
                {s.label}
              </span>
            ))}
            <span className="font-mono text-[10px] text-slate-400 self-center ml-auto">
              {run.id} • {run.modelUsed}
            </span>
          </div>
          {run.outputs && (
            <pre className="text-[10px] font-mono bg-white border border-slate-200 rounded p-2 overflow-x-auto text-slate-800">
              {JSON.stringify(run.outputs, null, 2)}
            </pre>
          )}
        </div>
      )}
    </div>
  );
};
