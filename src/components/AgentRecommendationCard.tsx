import React, { useState } from 'react';
import { Bot, Check, Edit3, X, Loader2, AlertTriangle } from 'lucide-react';
import type { AgentRecommendation, NetworkRule } from '../domain/types';
import { AgentReasoningToggle } from './InlineAgentStatus';

export const AgentRecommendationCard: React.FC<{
  recommendation: AgentRecommendation;
  networkRules: NetworkRule[];
  disabled?: boolean;
  onAccept: () => void;
  onEdit: (newReasonCode: string, description: string, justification: string) => void;
  onReject: () => void;
}> = ({ recommendation, networkRules, disabled, onAccept, onEdit, onReject }) => {
  const [editing, setEditing] = useState(false);
  const [selectedCode, setSelectedCode] = useState(recommendation.suggestedReasonCode);
  const [justification, setJustification] = useState('');
  const [error, setError] = useState('');
  const [accepting, setAccepting] = useState(false);

  const handleSaveEdit = () => {
    if (justification.trim().length < 8) {
      setError('Reason-code override requires a justification (min 8 characters).');
      return;
    }
    const rule = networkRules.find((r) => r.reasonCode === selectedCode);
    onEdit(selectedCode, rule?.description ?? recommendation.suggestedReasonDescription, justification.trim());
    setEditing(false);
    setError('');
  };

  const handleAccept = async () => {
    setAccepting(true);
    try {
      await onAccept();
    } finally {
      setAccepting(false);
    }
  };

  // Compact view once accepted, edited, or rejected (unless user clicks Edit)
  if (!editing && recommendation.status !== 'PENDING') {
    const isRejected = recommendation.status === 'REJECTED';
    return (
      <div
        className={`rounded-lg border px-3.5 py-2.5 space-y-2 text-xs ${
          isRejected
            ? 'border-slate-200 bg-slate-50 text-slate-500'
            : 'border-emerald-200 bg-emerald-50/50 text-slate-800'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {isRejected ? (
              <X className="w-3.5 h-3.5 text-slate-400" />
            ) : (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            )}
            <span className="font-semibold">
              {isRejected
                ? 'Agent reason-code suggestion rejected'
                : `Reason Code ${recommendation.suggestedReasonCode} — ${recommendation.suggestedReasonDescription}`}
            </span>
            <span className="text-[11px] px-1.5 py-0.2 rounded bg-white border border-slate-200 text-slate-600 font-medium">
              {recommendation.status}
            </span>
          </div>
          {!disabled && (
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-800 hover:underline"
            >
              <Edit3 className="w-3 h-3" /> Override Code
            </button>
          )}
        </div>
        <AgentReasoningToggle
          title="Reason-Code Agent Reasoning"
          reasoning={recommendation.clarityExplanation}
          badges={[
            `${Math.round(recommendation.confidence * 100)}% confidence`,
            recommendation.status,
          ]}
          details={[
            { label: 'Agent', value: recommendation.agentId },
            { label: 'Run ID', value: recommendation.runId },
            ...(recommendation.overrideJustification
              ? [{ label: 'Override Justification', value: recommendation.overrideJustification }]
              : []),
          ]}
        />
      </div>
    );
  }

  const confidenceColor =
    recommendation.confidence >= 0.85
      ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
      : recommendation.confidence >= 0.65
      ? 'text-amber-800 bg-amber-50 border-amber-200'
      : 'text-red-700 bg-red-50 border-red-200';

  return (
    <div className="rounded-lg border border-blue-200 bg-blue-50/35 p-3.5 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Bot className="w-4 h-4 text-blue-800" />
          <span className="text-xs font-semibold text-slate-900">
            Suggested Reason Code: {recommendation.suggestedReasonCode} —{' '}
            {recommendation.suggestedReasonDescription}
          </span>
        </div>
        <span
          className={`text-[11px] px-2 py-0.5 rounded border font-semibold tabular-nums shrink-0 ${confidenceColor}`}
        >
          {Math.round(recommendation.confidence * 100)}% conf
        </span>
      </div>

      {recommendation.missingEvidence.length > 0 ? (
        <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5 flex items-center gap-2">
          <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
          <span>
            Missing Evidence:{' '}
            <span className="font-semibold">{recommendation.missingEvidence.join(', ')}</span>
          </span>
        </div>
      ) : (
        <div className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md px-2.5 py-1.5 flex items-center gap-2">
          <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          All mandatory evidence attached (Ready to File).
        </div>
      )}

      <AgentReasoningToggle
        title="Why did Reason-Code Agent suggest this?"
        reasoning={recommendation.clarityExplanation}
        badges={[`${Math.round(recommendation.confidence * 100)}% confidence`]}
        details={[
          { label: 'Agent', value: recommendation.agentId },
          { label: 'Run ID', value: recommendation.runId },
        ]}
      />

      {editing ? (
        <div className="space-y-2.5 bg-white p-3 rounded-md border border-slate-200">
          <label className="block text-xs font-medium text-slate-700">
            Select Override Reason Code
            <select
              value={selectedCode}
              onChange={(e) => setSelectedCode(e.target.value)}
              className="mt-1 w-full rounded-md bg-slate-50 border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900 focus:outline-none focus:border-blue-800"
            >
              {networkRules.map((r) => (
                <option key={r.id} value={r.reasonCode}>
                  {r.reasonCode} — {r.description}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs font-medium text-slate-700">
            Override Justification (Required)
            <input
              type="text"
              value={justification}
              onChange={(e) => setJustification(e.target.value)}
              placeholder="e.g., Customer confirmed card was stolen prior to tx"
              className="mt-1 w-full rounded-md bg-slate-50 border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900 focus:outline-none focus:border-blue-800"
            />
          </label>
          {error && <p className="text-xs text-red-600">{error}</p>}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleSaveEdit}
              className="px-3 py-1.5 rounded-md bg-blue-800 hover:bg-blue-900 text-xs font-medium text-white transition-colors"
            >
              Save Override
            </button>
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="px-3 py-1.5 rounded-md bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-700 transition-colors"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={disabled || accepting}
            onClick={handleAccept}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 text-xs font-medium text-white transition-colors"
          >
            {accepting ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
            Accept
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => setEditing(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-white hover:bg-slate-50 disabled:opacity-40 text-xs font-medium text-slate-700 border border-slate-300 transition-colors"
          >
            <Edit3 className="w-3 h-3" /> Edit (Override)
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={onReject}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-white hover:bg-red-50 disabled:opacity-40 text-xs font-medium text-red-700 border border-red-200 transition-colors"
          >
            <X className="w-3 h-3" /> Reject
          </button>
        </div>
      )}
    </div>
  );
};
