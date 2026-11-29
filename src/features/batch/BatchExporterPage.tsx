import React, { useState } from 'react';
import { FileSpreadsheet, Download, CheckCircle2, Clock } from 'lucide-react';
import { useAppStore } from '../../state/useAppStore';
import type { BatchExportRecord, CardNetwork } from '../../domain/types';

const NETWORKS: CardNetwork[] = ['VISA', 'MASTERCARD', 'RUPAY', 'AMEX'];

export const BatchExporterPage: React.FC = () => {
  const { disputes, batchExports, exportBatchForNetwork, settings } = useAppStore();
  const [lastExport, setLastExport] = useState<BatchExportRecord | null>(null);

  const handleExport = (network: CardNetwork) => {
    const rec = exportBatchForNetwork(network);
    setLastExport(rec);
  };

  const handleDownloadCsv = (rec: BatchExportRecord) => {
    const blob = new Blob([rec.csvPreview], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = rec.filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Daily Network Batch Exporter (17:00 IST — Simulated)
          </h1>
          <p className="text-xs text-slate-500">
            Simulated Local Batch Export: generates &amp; downloads a local per-network CSV and
            moves queued disputes to FILED_WITH_NETWORK in prototype state (no live network SFTP
            upload).
          </p>
        </div>
        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white border border-slate-200 text-xs text-slate-700">
          <Clock className="w-3.5 h-3.5 text-blue-800" />
          Simulated IST: {new Date(settings.simulatedNowIso).toLocaleString('en-IN')}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {NETWORKS.map((net) => {
          const queued = disputes.filter(
            (d) => d.network === net && d.state === 'QUEUED_FOR_DAILY_BATCH'
          );
          const totalInr = queued.reduce((s, d) => s + d.amountInr, 0);

          return (
            <div
              key={net}
              className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col justify-between space-y-4 shadow-xs"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-slate-900">{net}</span>
                  <span className="text-xs font-semibold px-2 py-0.5 rounded bg-teal-50 text-teal-800 border border-teal-200 tabular-nums">
                    {queued.length} queued
                  </span>
                </div>
                <div className="text-2xl font-bold text-blue-800 mt-2 tabular-nums">
                  ₹{totalInr.toLocaleString('en-IN')}
                </div>
                <div className="text-xs text-slate-500 mt-0.5">Total queued batch value</div>
              </div>

              <button
                type="button"
                disabled={queued.length === 0}
                onClick={() => handleExport(net)}
                className="w-full inline-flex items-center justify-center gap-2 py-2 rounded-lg bg-blue-800 hover:bg-blue-900 disabled:opacity-40 text-xs font-semibold text-white transition-colors"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Generate &amp; Upload Daily Bulk File (.CSV)
              </button>
            </div>
          );
        })}
      </div>

      {lastExport && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-emerald-900">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              Uploaded {lastExport.filename} ({lastExport.disputeIds.length} disputes moved to
              FILED_WITH_NETWORK)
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
                <span className="text-slate-500">
                  By {b.exportedBy} at {new Date(b.exportedAt).toLocaleString('en-IN')}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
