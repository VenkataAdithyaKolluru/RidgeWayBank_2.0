import React, { useState } from 'react';
import {
  FlaskConical,
  Play,
  TrendingUp,
  CheckCircle2,
  Info,
  AlertTriangle,
  BarChart3,
} from 'lucide-react';
import { useAppStore } from '../../state/useAppStore';
import {
  evaluateIndependentDataset,
  scoreBacktest,
  type BacktestScorecard,
  type IndependentEvalScorecard,
} from '../../domain/reasonCodes';

export const BacktestPage: React.FC = () => {
  const { backtestCases, rules } = useAppStore();
  const [tab, setTab] = useState<'INDEPENDENT' | 'HISTORICAL'>('INDEPENDENT');
  const [evalCard, setEvalCard] = useState<IndependentEvalScorecard>(() =>
    evaluateIndependentDataset(rules)
  );
  const [scorecard, setScorecard] = useState<BacktestScorecard | null>(null);

  const handleRunBoth = () => {
    setEvalCard(evaluateIndependentDataset(rules));
    setScorecard(scoreBacktest(backtestCases, rules));
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <FlaskConical className="w-5 h-5 text-blue-800" />
            Synthetic Evaluation &ndash; Deterministic Reasoning Engine (24 Cases)
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Prototype evaluation against 24 curated synthetic cases (with edge-case failures,
            accuracy, precision, and recall) plus the 60-case historical rule-alignment benchmark.
          </p>
        </div>

        <button
          type="button"
          onClick={handleRunBoth}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-800 hover:bg-blue-900 text-xs font-semibold text-white transition-colors"
        >
          <Play className="w-3.5 h-3.5" /> Re-run Evaluations
        </button>
      </div>

      {/* Mode Switcher */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        <button
          type="button"
          onClick={() => setTab('INDEPENDENT')}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
            tab === 'INDEPENDENT'
              ? 'bg-blue-800 text-white'
              : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
          }`}
        >
          <BarChart3 className="w-3.5 h-3.5" />
          Synthetic Deterministic Evaluation (24 Cases)
        </button>
        <button
          type="button"
          onClick={() => {
            setTab('HISTORICAL');
            if (!scorecard) setScorecard(scoreBacktest(backtestCases, rules));
          }}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
            tab === 'HISTORICAL'
              ? 'bg-blue-800 text-white'
              : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
          }`}
        >
          <TrendingUp className="w-3.5 h-3.5" />
          Historical Rule Benchmark (60 Cases)
        </button>
      </div>

      {tab === 'INDEPENDENT' ? (
        <div className="space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
            <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
              <div className="text-[10px] uppercase tracking-wider text-slate-500">Dataset</div>
              <div className="font-semibold text-slate-900 mt-0.5">Synthetic</div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
              <div className="text-[10px] uppercase tracking-wider text-slate-500">
                Evaluation Cases
              </div>
              <div className="font-semibold text-slate-900 mt-0.5 tabular-nums">24</div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
              <div className="text-[10px] uppercase tracking-wider text-slate-500">Engine</div>
              <div className="font-semibold text-slate-900 mt-0.5">Deterministic</div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
              <div className="text-[10px] uppercase tracking-wider text-slate-500">
                Live LLM Inference
              </div>
              <div className="font-semibold text-amber-800 mt-0.5">Not connected</div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 col-span-2 sm:col-span-1">
              <div className="text-[10px] uppercase tracking-wider text-slate-500">Results</div>
              <div className="font-semibold text-slate-900 mt-0.5">
                Prototype evaluation, not production
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-3.5 flex items-start gap-2.5 text-xs text-blue-900">
            <Info className="w-4 h-4 text-blue-800 shrink-0 mt-0.5" />
            <span>{evalCard.datasetNote}</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="text-xs text-slate-500">Overall Accuracy</div>
              <div className="text-2xl font-bold text-blue-800 mt-1 tabular-nums">
                {evalCard.accuracyPct}%
              </div>
              <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {evalCard.correctCount} correct / {evalCard.incorrectCount} incorrect (n=
                {evalCard.totalCases})
              </div>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 shadow-xs">
              <div className="text-xs font-medium text-emerald-800">Macro Precision</div>
              <div className="text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
                {evalCard.macroPrecisionPct}%
              </div>
              <div className="text-xs text-emerald-700 mt-0.5">
                Across {new Set(evalCard.correctExamples.concat(evalCard.failureExamples).map((r) => r.groundTruthCode)).size} reason-code classes
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="text-xs text-slate-500">Macro Recall</div>
              <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                {evalCard.macroRecallPct}%
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                True-positive class coverage
              </div>
            </div>
            <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4 shadow-xs">
              <div className="text-xs font-medium text-amber-800">Failure Examples</div>
              <div className="text-2xl font-bold text-amber-700 mt-1 tabular-nums">
                {evalCard.incorrectCount}
              </div>
              <div className="text-xs text-amber-800 mt-0.5">
                Edge cases requiring human override
              </div>
            </div>
          </div>

          {/* Failure Examples Table */}
          <div className="rounded-xl border border-red-200 bg-white p-4 space-y-3 shadow-xs">
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              Model Prediction Failure Examples ({evalCard.failureExamples.length})
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-2 pr-3">Case</th>
                    <th className="py-2 pr-3">Network</th>
                    <th className="py-2 pr-3">Scenario</th>
                    <th className="py-2 pr-3">Engine Predicted</th>
                    <th className="py-2 pr-3">Ground Truth</th>
                    <th className="py-2">Why Engine Missed</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {evalCard.failureExamples.map((row) => (
                    <tr key={row.caseRef}>
                      <td className="py-2 pr-3 font-mono font-semibold text-blue-800">
                        {row.caseRef}
                      </td>
                      <td className="py-2 pr-3">{row.network}</td>
                      <td className="py-2 pr-3 max-w-xs">{row.scenario}</td>
                      <td className="py-2 pr-3 font-mono text-red-700 font-semibold">
                        {row.predictedCode}
                      </td>
                      <td className="py-2 pr-3 font-mono text-emerald-700 font-semibold">
                        {row.groundTruthCode}
                      </td>
                      <td className="py-2 text-slate-500">{row.groundTruthRationale}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Correct Predictions Sample */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 shadow-xs">
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              Verified Correct Predictions ({evalCard.correctExamples.length})
            </h2>
            <div className="overflow-x-auto max-h-64 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-2 pr-3">Case</th>
                    <th className="py-2 pr-3">Network</th>
                    <th className="py-2 pr-3">Scenario</th>
                    <th className="py-2 pr-3">Predicted</th>
                    <th className="py-2 pr-3">Ground Truth</th>
                    <th className="py-2">Confidence</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {evalCard.correctExamples.map((row) => (
                    <tr key={row.caseRef}>
                      <td className="py-2 pr-3 font-mono font-semibold text-blue-800">
                        {row.caseRef}
                      </td>
                      <td className="py-2 pr-3">{row.network}</td>
                      <td className="py-2 pr-3">{row.scenario}</td>
                      <td className="py-2 pr-3 font-mono text-emerald-700 font-semibold">
                        {row.predictedCode}
                      </td>
                      <td className="py-2 pr-3 font-mono text-slate-800">{row.groundTruthCode}</td>
                      <td className="py-2 tabular-nums">{Math.round(row.confidence * 100)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : !scorecard ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          Click &ldquo;Re-run Evaluations&rdquo; to compare the human baseline against Reason-Code
          Agent recommendations.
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

      {/* Next Validation Step (Pilot & Historical Outcome Tracking) */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Next Validation Step: Historical Test &amp; Live Outcome Tracking Plan
            </h2>
            <p className="text-xs text-slate-500">
              How the team will move from synthetic prototype benchmarks to empirical bank
              validation before production rollout.
            </p>
          </div>
          <span className="text-[11px] font-semibold px-2.5 py-1 rounded-md bg-blue-50 text-blue-800 border border-blue-200">
            Pre-Pilot Validation Protocol
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1">
            <div className="font-semibold text-slate-900">
              1. Independently Labelled Historical Test
            </div>
            <p className="text-slate-600 leading-relaxed">
              Sample 500&ndash;1,000 closed Ridgeway Bank disputes labelled blind by senior
              chargeback specialists (independent of engine rules) to measure true out-of-sample
              precision, recall, and analyst override rate.
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1">
            <div className="font-semibold text-slate-900">2. Track Deadline Write-Offs</div>
            <p className="text-slate-600 leading-relaxed">
              Measure missed <span className="font-mono">17:00 IST</span> network cut-offs and
              unrecoverable ₹ write-offs in shadow mode against the 9% (₹19 Cr/yr) baseline.
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1">
            <div className="font-semibold text-slate-900">3. Track Representment Outcomes</div>
            <p className="text-slate-600 leading-relaxed">
              Compare final network win/loss rates for assistant-guided reason codes against the
              ~78% human baseline (~22% wrong-code loss rate).
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1">
            <div className="font-semibold text-slate-900">4. Track Complaint Rates</div>
            <p className="text-slate-600 leading-relaxed">
              Monitor RBI T+10 provisional credit breaches, T+90 closures, and quarterly Ombudsman
              complaint volume against the ~1,900/qtr baseline.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
