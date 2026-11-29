import React, { useState } from 'react';
import { FlaskConical, Play, TrendingUp, CheckCircle2, Info } from 'lucide-react';
import { useAppStore } from '../../state/useAppStore';
import { scoreBacktest, type BacktestScorecard } from '../../domain/reasonCodes';

export const BacktestPage: React.FC = () => {
  const { backtestCases, rules } = useAppStore();
  const [scorecard, setScorecard] = useState<BacktestScorecard | null>(null);

  const handleRun = () => {
    const res = scoreBacktest(backtestCases, rules);
    setScorecard(res);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <FlaskConical className="w-5 h-5 text-blue-800" />
            Reason-Code Backtest Runner (60 Synthetic Cases)
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Synthetic Rule-Alignment Benchmark against 60 seeded cases (not an independent live AI
            evaluation — ground-truth labels and suggestions share seeded rule mappings).
          </p>
        </div>

        <button
          type="button"
          onClick={handleRun}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-800 hover:bg-blue-900 text-xs font-semibold text-white transition-colors"
        >
          <Play className="w-3.5 h-3.5" /> Run Backtest (60 Historical Cases)
        </button>
      </div>

      {!scorecard ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          Click &ldquo;Run Backtest (60 Historical Cases)&rdquo; to compare the human baseline
          against Reason-Code Agent recommendations.
        </div>
      ) : (
        <div className="space-y-5">
          <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-3.5 flex items-start gap-2.5 text-xs text-blue-900">
            <Info className="w-4 h-4 text-blue-800 shrink-0 mt-0.5" />
            <span>{scorecard.baselineNote}</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="text-xs text-slate-500">Human Baseline Win Rate</div>
              <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                {scorecard.humanWinRatePct}%
              </div>
              <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {scorecard.humanWins} / {scorecard.totalCases} won
              </div>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 shadow-xs">
              <div className="text-xs font-medium text-emerald-800">Agent-Assisted Win Rate</div>
              <div className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
                {scorecard.agentWinRatePct}%
              </div>
              <div className="text-xs text-emerald-700 mt-0.5 flex items-center gap-1 tabular-nums">
                <TrendingUp className="w-3.5 h-3.5" /> +{scorecard.liftPct}% lift
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="text-xs text-slate-500">Losses Prevented</div>
              <div className="text-2xl font-bold text-blue-800 mt-1 tabular-nums">
                {scorecard.lossesPreventedCount}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">Wrong reason-code recoveries</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="text-xs text-slate-500">Chargeback Value Saved</div>
              <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                ₹{scorecard.totalValueSavedInr.toLocaleString('en-IN')}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">Across 60-case sample</div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 shadow-xs">
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              Specific Cases Where Agent Correction Would Have Prevented Loss (
              {scorecard.preventedLossCases.length})
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-2 pr-3">Case Ref</th>
                    <th className="py-2 pr-3">Network</th>
                    <th className="py-2 pr-3">Human Code</th>
                    <th className="py-2 pr-3">Agent Suggested</th>
                    <th className="py-2">Loss Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {scorecard.preventedLossCases.map((c) => (
                    <tr key={c.caseId}>
                      <td className="py-2 pr-3 font-mono font-semibold text-blue-800">{c.caseRef}</td>
                      <td className="py-2 pr-3">{c.network}</td>
                      <td className="py-2 pr-3 text-red-700 font-mono">{c.humanChosenReasonCode}</td>
                      <td className="py-2 pr-3 text-emerald-700 font-mono font-semibold">
                        {c.agentSuggestedReasonCode}
                      </td>
                      <td className="py-2 text-slate-500">{c.lossReason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
