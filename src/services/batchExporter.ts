import type { BatchExportRecord, CardNetwork, Dispute, Role } from '../domain/types';
import { transitionDispute } from '../domain/stateMachine';

export function exportNetworkBatch(params: {
  network: CardNetwork;
  disputes: Dispute[];
  actorId: string;
  actorName: string;
  actorRole: Role;
  nowIso: string;
}): {
  updatedDisputes: Dispute[];
  batchRecord: BatchExportRecord;
} {
  const { network, disputes, actorId, actorName, actorRole, nowIso } = params;
  const queued = disputes.filter(
    (d) => d.network === network && d.state === 'QUEUED_FOR_DAILY_BATCH'
  );

  const header = 'case_ref,network,reason_code,amount_inr,tokenised_card,merchant_name,raised_at';
  const rows = queued.map(
    (d) =>
      `${d.caseRef},${d.network},${d.reasonCode},${d.amountInr},${d.tokenisedCard},"${d.merchantName}",${d.raisedAt}`
  );
  const csvPreview = [header, ...rows].join('\n');

  const queuedIds = new Set(queued.map((q) => q.id));
  const updatedDisputes = disputes.map((d) => {
    if (!queuedIds.has(d.id)) return d;
    return transitionDispute({
      dispute: d,
      toState: 'FILED_WITH_NETWORK',
      actorId,
      actorName,
      actorRole,
      reason: `Exported in daily 17:00 IST ${network} bulk CSV batch`,
      timestamp: nowIso,
    });
  });

  const dateTag = nowIso.slice(0, 10);
  const batchRecord: BatchExportRecord = {
    id: `batch_${network}_${Date.now()}`,
    network,
    exportedAt: nowIso,
    exportedBy: actorName,
    disputeIds: queued.map((q) => q.id),
    totalAmountInr: queued.reduce((s, q) => s + q.amountInr, 0),
    filename: `ridgeway_${network.toLowerCase()}_batch_${dateTag}.csv`,
    csvPreview,
  };

  return { updatedDisputes, batchRecord };
}
