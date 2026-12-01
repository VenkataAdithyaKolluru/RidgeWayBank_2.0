import React, { useMemo, useState } from 'react';
import {
  FileSpreadsheet,
  Download,
  CheckCircle2,
  Clock,
  FastForward,
  RotateCcw,
  PlusCircle,
  Eye,
  AlertTriangle,
} from 'lucide-react';
import { useAppStore } from '../../state/useAppStore';
import { evaluateDualClocks } from '../../domain/deadlines';
import type { BatchExportRecord, CardNetwork } from '../../domain/types';

const NETWORKS: CardNetwork[] = ['VISA', 'MASTERCARD', 'RUPAY', 'AMEX'];

export const BatchExporterPage: React.FC = () => {
  const {
    disputes,
    rules,
    batchExports,
    exportBatchForNetwork,
    transitionDisputeState,
    advanceClockHours,
    resetClock,
    settings,
  } = useAppStore();

  const [selectedNetwork, setSelectedNetwork] = useState<CardNetwork>('VISA');
  const [lastExport, setLastExport] = useState<BatchExportRecord | null>(null);
  const [showPreCsv, setShowPreCsv] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const handleExport = (network: CardNetwork) => {
    const rec = exportBatchForNetwork(network);
    setLastExport(rec);
    setNotice(
      `Export Preview Generated: ${rec.filename} (${rec.disputeIds.length} disputes moved to FILED_WITH_NETWORK in sandbox).`
    );
  };

  const handleDownloadCsv = (rec: BatchExportRecord) => {
    const blob = new Blob(['\uFEFF' + rec.csvPreview], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = rec.filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const selectedQueued = useMemo(
    () =>
      disputes.filter(
        (d) => d.network === selectedNetwork && d.state === 'QUEUED_FOR_DAILY_BATCH'
      ),
    [disputes, selectedNetwork]
  );

  const selectedReady = useMemo(
    () =>
      disputes.filter(
        (d) => d.network === selectedNetwork && d.state === 'READY_TO_FILE'
      ),
    [disputes, selectedNetwork]
  );

  const livePreCsv = useMemo(() => {
    const header = 'case_ref,network,reason_code,amount_inr,tokenised_card,masked_pan,cutoff_ist';
    const rows = selectedQueued.map((d) => {
      const c = evaluateDualClocks(d, settings.simulatedNowIso, rules);
      return `${d.caseRef},${d.network},${d.reasonCode},${d.amountInr},${d.tokenisedCard},${d.maskedPan},${c.effectiveCutoffIso}`;
    });
    return [header, ...rows].join('\n');
  }, [selectedQueued, settings.simulatedNowIso, rules]);

  const handleQueueSingle = (disputeId: string, caseRef: string) => {
    try {
      transitionDisputeState(
        disputeId,
        'QUEUED_FOR_DAILY_BATCH',
        'Staged into 17:00 IST Daily Network Batch from Batch Exporter'
      );
      setNotice(`Added ${caseRef} to ${selectedNetwork} daily batch queue.`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Unable to queue dispute');
    }
  };

  const handleQueueAllReady = () => {
    let count = 0;
    for (const d of selectedReady) {
      try {
        transitionDisputeState(
          d.id,
          'QUEUED_FOR_DAILY_BATCH',
          'Bulk-staged into 17:00 IST Daily Network Batch'
        );
        count += 1;
      } catch {
        // skip if blocked by deadline/evidence
      }
    }
    setNotice(`Queued ${count} ${selectedNetwork} READY_TO_FILE disputes for 17:00 IST export.`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Daily Network Batch Exporter (17:00 IST — Simulated)
          </h1>
          <p className="text-xs text-slate-500">
            Stage <code>READY_TO_FILE</code> disputes into each network&apos;s daily queue, inspect
            cut-off urgency, preview CSV rows, and run simulated local batch filing.
          </p>
        </div>
        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs text-slate-700">
          <Clock className="w-3.5 h-3.5 text-blue-800" />
          <span className="font-mono tabular-nums">
            {new Date(settings.simulatedNowIso).toLocaleString('en-IN', {
              day: '2-digit',
              month: 'short',
              hour: '2-digit',
              minute: '2-digit',
              timeZone: 'Asia/Kolkata',
            })}{' '}
            IST
          </span>
          <button
            type="button"
            onClick={() => advanceClockHours(24)}
            className="ml-1 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-[11px] font-semibold"
          >
            <FastForward className="w-3 h-3" /> +24h
          </button>
          <button
            type="button"
            onClick={() => resetClock()}
            className="p-1 rounded hover:bg-slate-100 text-slate-500"
            title="Reset clock"
          >
            <RotateCcw className="w-3 h-3" />
          </button>
        </div>
      </div>

      {notice && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs text-blue-900 flex items-center justify-between gap-2">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-blue-700 font-semibold hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Network Selector Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {NETWORKS.map((net) => {
          const queued = disputes.filter(
            (d) => d.network === net && d.state === 'QUEUED_FOR_DAILY_BATCH'
          );
          const ready = disputes.filter(
            (d) => d.network === net && d.state === 'READY_TO_FILE'
          );
          const totalInr = queued.reduce((s, d) => s + d.amountInr, 0);
          const isSelected = selectedNetwork === net;

          return (
            <div
              key={net}
              onClick={() => setSelectedNetwork(net)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => e.key === 'Enter' && setSelectedNetwork(net)}
              className={`rounded-2xl border p-4 flex flex-col justify-between gap-4 shadow-xs cursor-pointer transition-all min-w-0 ${
                isSelected
                  ? 'border-[#7C3AED] bg-[#F5F3FF]/60 ring-2 ring-[#7C3AED]/15'
                  : 'border-[#E4DFFC] bg-white hover:border-[#C4B5FD]'
              }`}
            >
              <div className="space-y-2 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="text-sm font-bold text-[#1E1B3A]">{net}</span>
                  <div className="flex flex-wrap items-center gap-1">
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-teal-50 text-teal-800 border border-teal-200 tabular-nums">
                      {queued.length} queued
                    </span>
                    {ready.length > 0 && (
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 tabular-nums">
                        {ready.length} ready
                      </span>
                    )}
                  </div>
                </div>
                <div>
                  <div className="text-2xl font-bold text-[#6D28D9] tabular-nums truncate">
                    ₹{totalInr.toLocaleString('en-IN')}
                  </div>
                  <div className="text-[11px] text-[#7A7596] mt-0.5">Queued batch exposure</div>
                </div>
              </div>

              <button
                type="button"
                disabled={queued.length === 0}
                onClick={(e) => {
                  e.stopPropagation();
                  handleExport(net);
                }}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-40 text-xs font-semibold text-white text-center leading-tight transition-colors"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Export {net} .CSV</span>
              </button>
            </div>
          );
        })}
      </div>

      {/* Selected Network Batch Workbench */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-4 space-y-3 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900">
              {selectedNetwork} Queued Batch Manifest ({selectedQueued.length})
            </h2>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={selectedQueued.length === 0}
                onClick={() => setShowPreCsv((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 disabled:opacity-40 text-xs font-semibold text-slate-700"
              >
                <Eye className="w-3.5 h-3.5" /> {showPreCsv ? 'Hide CSV Preview' : 'Preview CSV'}
              </button>
            </div>
          </div>

          {showPreCsv && selectedQueued.length > 0 && (
            <pre className="text-[11px] font-mono text-slate-800 bg-slate-50 p-3 rounded-lg border border-slate-200 overflow-x-auto max-h-44">
              {livePreCsv}
            </pre>
          )}

          {selectedQueued.length === 0 ? (
            <div className="text-xs text-slate-500 py-8 text-center">
              No {selectedNetwork} disputes currently queued. Stage cases from the{' '}
              <code>READY_TO_FILE</code> panel on the right.
            </div>
          ) : (
            <div className="overflow-x-auto max-h-72 overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500 text-[11px] uppercase">
                  <tr>
                    <th className="py-2 px-2 text-left">Case</th>
                    <th className="py-2 px-2 text-left">Merchant</th>
                    <th className="py-2 px-2 text-left">Code</th>
                    <th className="py-2 px-2 text-left">Temp Credit</th>
                    <th className="py-2 px-2 text-right">Amount</th>
                    <th className="py-2 px-2 text-right">17:00 IST Clock</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {selectedQueued.map((d) => {
                    const c = evaluateDualClocks(d, settings.simulatedNowIso, rules);
                    return (
                      <tr key={d.id} className="hover:bg-slate-50">
                        <td className="py-2 px-2 font-mono font-semibold text-blue-800">
                          {d.caseRef}
                        </td>
                        <td className="py-2 px-2 text-slate-700 truncate max-w-[160px]">
                          {d.merchantName}
                        </td>
                        <td className="py-2 px-2 font-mono text-slate-600">{d.reasonCode}</td>
                        <td className="py-2 px-2">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                              d.provisionalCredit.status === 'APPLIED'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : d.provisionalCredit.status === 'REVERSED'
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : 'bg-slate-100 text-slate-500 border-slate-200'
                            }`}
                          >
                            {d.provisionalCredit.status === 'APPLIED'
                              ? `APPLIED (₹${d.provisionalCredit.amountInr.toLocaleString('en-IN')})`
                              : d.provisionalCredit.status}
                          </span>
                        </td>
                        <td className="py-2 px-2 text-right font-semibold tabular-nums">
                          ₹{d.amountInr.toLocaleString('en-IN')}
                        </td>
                        <td className="py-2 px-2 text-right tabular-nums">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                              c.networkAlert === 'RED' || c.networkAlert === 'MISSED'
                                ? 'bg-red-50 text-red-700'
                                : c.networkAlert === 'AMBER'
                                ? 'bg-amber-50 text-amber-800'
                                : 'bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            {c.hoursToCutoff > 0 ? `${c.hoursToCutoff}h left` : 'Overdue'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Ready to File Staging */}
        <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-4 space-y-3 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              Ready to Queue ({selectedReady.length})
            </h2>
            {selectedReady.length > 0 && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleQueueAllReady}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-teal-700 hover:bg-teal-800 text-white text-[11px] font-semibold"
                >
                  <PlusCircle className="w-3 h-3" /> Queue All Ready
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleQueueAllReady();
                    setTimeout(() => handleExport(selectedNetwork), 50);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-blue-800 hover:bg-blue-900 text-white text-[11px] font-semibold"
                >
                  <FileSpreadsheet className="w-3 h-3" /> 1-Click Stage &amp; Export
                </button>
              </div>
            )}
          </div>

          {selectedReady.length === 0 ? (
            <div className="text-xs text-slate-500 py-8 text-center">
              No {selectedNetwork} disputes waiting in <code>READY_TO_FILE</code>.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto pr-1">
              {selectedReady.map((d) => {
                const c = evaluateDualClocks(d, settings.simulatedNowIso, rules);
                return (
                  <div key={d.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-mono font-semibold text-slate-900">
                        {d.caseRef}{' '}
                        <span className="text-slate-500 font-sans font-normal">
                          • ₹{d.amountInr.toLocaleString('en-IN')}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {d.merchantName} •{' '}
                        {c.hoursToCutoff > 0 ? `${c.hoursToCutoff}h to cut-off` : 'Missed cut-off'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleQueueSingle(d.id, d.caseRef)}
                      className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 text-[11px] font-semibold"
                    >
                      <PlusCircle className="w-3 h-3" /> Stage
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {lastExport && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-emerald-900">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              Simulated Export: {lastExport.filename} ({lastExport.disputeIds.length} disputes moved
              to FILED_WITH_NETWORK)
            </div>
            <button
              type="button"
              onClick={() => handleDownloadCsv(lastExport)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-emerald-700 hover:bg-emerald-800 text-xs font-semibold text-white"
            >
              <Download className="w-3.5 h-3.5" /> Download .CSV
            </button>
          </div>
          <pre className="text-xs font-mono text-slate-800 bg-white p-3 rounded-lg border border-emerald-200 overflow-x-auto max-h-48">
            {lastExport.csvPreview}
          </pre>
        </div>
      )}

      {/* Batch Export History */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 shadow-xs">
        <h2 className="text-sm font-semibold text-slate-900">Recent Batch Exports</h2>
        {batchExports.length === 0 ? (
          <div className="text-xs text-slate-500 py-4">No batches exported yet in this session.</div>
        ) : (
          <div className="space-y-2">
            {batchExports.map((b) => (
              <div
                key={b.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-mono font-semibold text-blue-800">{b.filename}</span>
                  <span className="text-slate-600 ml-2 tabular-nums">
                    ({b.disputeIds.length} cases • ₹{b.totalAmountInr.toLocaleString('en-IN')})
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-slate-500">
                    By {b.exportedBy} at {new Date(b.exportedAt).toLocaleString('en-IN')}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDownloadCsv(b)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white border border-slate-200 hover:bg-slate-100 text-[11px] font-semibold text-slate-700"
                  >
                    <Download className="w-3 h-3" /> .CSV
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
