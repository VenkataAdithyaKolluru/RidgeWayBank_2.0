import React, { useState } from 'react';
import {
  Mail,
  Bot,
  ShieldAlert,
  CheckCircle2,
  Send,
  Paperclip,
  Inbox,
  FilePlus2,
} from 'lucide-react';
import { useAppStore } from '../../state/useAppStore';
import { agentRunner } from '../../services/agentRunner';
import { IntakeSchema, renderLockedTemplate } from '../../services/disputeService';
import { getMissingEvidence } from '../../domain/stateMachine';
import { InlineAgentStatus } from '../../components/InlineAgentStatus';
import { UnstructuredEmailPanel } from './UnstructuredEmailPanel';
import type { CardPossession, DisputeCategory, EvidenceType } from '../../domain/types';

export const EmailQueuePage: React.FC = () => {
  const {
    currentUser,
    emailQueue,
    updateEmailQueueItem,
    customers,
    merchants,
    agents,
    rules,
    settings,
    templates,
    agentRuns,
    raiseDispute,
    transitionDisputeState,
    upsertAgentRun,
  } = useAppStore();

  const [filter, setFilter] = useState<'ALL' | 'UNPROCESSED' | 'PROCESSED' | 'BLOCKED'>('ALL');
  const [selectedId, setSelectedId] = useState<string>(emailQueue[0]?.id ?? '');
  const [processing, setProcessing] = useState(false);

  // Editable complaint form autofilled by Intake Agent
  const [formOpen, setFormOpen] = useState(false);
  const [customerId, setCustomerId] = useState(customers[0]?.id ?? 'cust_001');
  const [merchantId, setMerchantId] = useState(merchants[0]?.id ?? 'm_01');
  const [amountInr, setAmountInr] = useState('6400');
  const [transactionDate] = useState('2026-11-25');
  const [category, setCategory] = useState<DisputeCategory>('UNRECOGNISED');
  const [cardInPossession, setCardInPossession] = useState<CardPossession>('YES');
  const [reason, setReason] = useState('');
  const [statusBanner, setStatusBanner] = useState<{
    type: 'OK' | 'BLOCKED' | 'AWAITING_INFO';
    text: string;
    disputeId?: string;
    missing?: EvidenceType[];
  } | null>(null);

  const filtered = emailQueue.filter((e) => (filter === 'ALL' ? true : e.status === filter));
  const selected = emailQueue.find((e) => e.id === selectedId) ?? filtered[0] ?? null;

  const handleProcessEmail = async () => {
    if (!selected || processing) return;
    setProcessing(true);
    setStatusBanner(null);
    try {
      const intakeAgent = agents.find((a) => a.id === 'intake_agent')!;
      const run = await agentRunner.runAgent({
        agent: intakeAgent,
        rawText: `Subject: ${selected.subject}\nBody: ${selected.body}`,
        rules,
        settings,
        callbacks: { onUpdate: upsertAgentRun },
      });

      if (run.status === 'FAILED') {
        updateEmailQueueItem(selected.id, {
          status: 'BLOCKED',
          blockReason: run.reasoningSummary,
        });
        setFormOpen(false);
        setStatusBanner({
          type: 'BLOCKED',
          text: `Blocked by Guardrail: ${run.reasoningSummary}. Logged to Tracing Panel.`,
        });
        return;
      }

      const matchedCust =
        customers.find((c) => c.email.toLowerCase() === selected.senderEmail.toLowerCase()) ??
        customers[0]!;
      const matchedMerch =
        merchants.find((m) =>
          selected.body.toLowerCase().includes(m.tradingName.toLowerCase())
        ) ?? merchants[0]!;

      setCustomerId(matchedCust.id);
      setMerchantId(matchedMerch.id);
      setAmountInr(String(run.outputs?.extractedAmountInr ?? 4500));
      setCategory((run.outputs?.suggestedCategory as DisputeCategory) ?? 'UNRECOGNISED');
      setCardInPossession(
        selected.body.toLowerCase().includes('not in possession') ||
          selected.body.toLowerCase().includes('misplaced')
          ? 'NO'
          : 'YES'
      );
      setReason(String(run.outputs?.suggestedReason ?? selected.subject));
      setFormOpen(true);
    } finally {
      setProcessing(false);
    }
  };

  const handleCreateDisputeFromEmail = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    const parsed = IntakeSchema.safeParse({
      amountInr: Number(amountInr),
      transactionDate,
      merchantId,
      unrecognisedReason: reason,
      cardInPossession,
      contactedMerchant: false,
      category,
    });
    if (!parsed.success) {
      setStatusBanner({
        type: 'BLOCKED',
        text: parsed.error.issues[0]?.message ?? 'Validation failed',
      });
      return;
    }

    const created = raiseDispute({
      customerId,
      merchantId: parsed.data.merchantId,
      amountInr: parsed.data.amountInr,
      transactionDate: new Date(parsed.data.transactionDate).toISOString(),
      category: parsed.data.category,
      cardInPossession: parsed.data.cardInPossession,
      contactedMerchant: parsed.data.contactedMerchant,
      unrecognisedReason: parsed.data.unrecognisedReason,
      intakeChannel: 'EMAIL',
      emailSubject: selected.subject,
      emailBody: selected.body,
      evidence: selected.attachments.map((att, i) => ({
        id: `ev_eml_${Date.now()}_${i}`,
        type: att.includes('block') ? 'CARD_BLOCK_CONFIRMATION' : 'RECEIPT',
        name: att,
        uploadedAt: settings.simulatedNowIso,
        uploadedBy: currentUser?.name ?? 'Branch Staff',
        previewText: `Attachment from customer email: ${att}`,
        verified: true,
      })),
    });

    const missing = getMissingEvidence(created);
    transitionDisputeState(created.id, 'CATEGORISED', 'Branch Staff processed email complaint');
    if (missing.length > 0) {
      transitionDisputeState(
        created.id,
        'AWAITING_CUSTOMER_INFO',
        `Missing mandatory evidence: ${missing.join(', ')}`
      );
      setStatusBanner({
        type: 'AWAITING_INFO',
        text: `Created ${created.caseRef} -> moved to AWAITING_CUSTOMER_INFO (missing: ${missing.join(', ')}).`,
        disputeId: created.id,
        missing,
      });
    } else {
      setStatusBanner({
        type: 'OK',
        text: `Created ${created.caseRef} from email with complete evidence.`,
        disputeId: created.id,
      });
    }

    updateEmailQueueItem(selected.id, {
      status: 'PROCESSED',
      linkedDisputeId: created.id,
      linkedCaseRef: created.caseRef,
    });
    setFormOpen(false);
  };

  const handleSendMissingInfoTemplate = () => {
    if (!statusBanner?.disputeId) return;
    const tpl = templates.find((t) => t.category === 'MISSING_INFO')!;
    const cust = customers.find((c) => c.id === customerId)!;
    const merch = merchants.find((m) => m.id === merchantId)!;
    const rendered = renderLockedTemplate(tpl, {
      dispute_id: statusBanner.disputeId,
      customer_name: cust.name,
      disputed_amount_inr: amountInr,
      merchant_name: merch.tradingName,
      network: cust.network,
      missing_items: (statusBanner.missing ?? ['RECEIPT']).join(', '),
    });
    if (rendered.ok) {
      setStatusBanner({
        type: 'OK',
        text: `Sent locked Compliance template "${tpl.name}" to ${cust.email}.`,
      });
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <Inbox className="w-5 h-5 text-blue-800" />
            Branch Email Queue ({filtered.length})
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Review incoming customer complaint emails, run Guardrail + Intake Agent + Critic checks,
            and raise structured disputes directly.
          </p>
        </div>
      </div>

      <UnstructuredEmailPanel />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left Email List */}
        <div className="xl:col-span-5 space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {(['ALL', 'UNPROCESSED', 'PROCESSED', 'BLOCKED'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium border ${
                  filter === f
                    ? 'bg-blue-800 text-white border-blue-800'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {f}
              </button>
            ))}
          </div>

          <div className="space-y-2 max-h-[70vh] overflow-y-auto pr-1">
            {filtered.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSelectedId(item.id);
                  setFormOpen(false);
                  setStatusBanner(null);
                }}
                className={`w-full text-left rounded-lg border p-3 space-y-1 transition-colors ${
                  selected?.id === item.id
                    ? 'border-blue-800 bg-blue-50/50 ring-1 ring-blue-800/20'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900 truncate">
                    {item.senderName}
                  </span>
                  <span
                    className={`text-[10px] font-semibold px-2 py-0.5 rounded border ${
                      item.status === 'BLOCKED'
                        ? 'bg-red-50 text-red-700 border-red-200'
                        : item.status === 'PROCESSED'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-amber-50 text-amber-800 border-amber-200'
                    }`}
                  >
                    {item.status}
                  </span>
                </div>
                <div className="text-xs font-medium text-blue-900 truncate">{item.subject}</div>
                <div className="text-[11px] text-slate-500 line-clamp-1">{item.body}</div>
              </button>
            ))}
          </div>
        </div>

        {/* Right Email Detail & Processing */}
        <div className="xl:col-span-7 space-y-4">
          {!selected ? (
            <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
              Select an email from the queue to inspect and process.
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900">{selected.subject}</h2>
                  <div className="text-xs text-slate-500 mt-1">
                    From: <span className="font-medium text-slate-700">{selected.senderEmail}</span> •{' '}
                    {new Date(selected.receivedAt).toLocaleString('en-IN')}
                  </div>
                </div>
                {selected.linkedCaseRef && (
                  <span className="text-xs font-mono font-semibold px-2.5 py-1 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                    Linked: {selected.linkedCaseRef}
                  </span>
                )}
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-800 whitespace-pre-wrap leading-relaxed">
                {selected.body}
              </div>

              {selected.attachments.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                  <Paperclip className="w-3.5 h-3.5 text-slate-500" />
                  {selected.attachments.map((att) => (
                    <span
                      key={att}
                      className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[11px]"
                    >
                      {att}
                    </span>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={processing || selected.status === 'PROCESSED'}
                  onClick={handleProcessEmail}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-800 hover:bg-blue-900 disabled:opacity-40 text-xs font-semibold text-white transition-colors"
                >
                  <Bot className="w-4 h-4" />
                  {processing ? 'Running Guardrail + Intake + Critic…' : 'Process Complaint via Intake Agent'}
                </button>
              </div>

              <InlineAgentStatus run={agentRuns.find((r) => r.agentId === 'intake_agent')} />

              {statusBanner && (
                <div
                  className={`rounded-lg border p-3.5 text-xs space-y-2 ${
                    statusBanner.type === 'BLOCKED'
                      ? 'border-red-200 bg-red-50 text-red-900'
                      : statusBanner.type === 'AWAITING_INFO'
                      ? 'border-amber-200 bg-amber-50 text-amber-900'
                      : 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  }`}
                >
                  <div className="flex items-center gap-2 font-semibold">
                    {statusBanner.type === 'BLOCKED' ? (
                      <ShieldAlert className="w-4 h-4 text-red-600 shrink-0" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    )}
                    {statusBanner.text}
                  </div>
                  {statusBanner.type === 'AWAITING_INFO' && (
                    <button
                      type="button"
                      onClick={handleSendMissingInfoTemplate}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-amber-600 hover:bg-amber-700 text-xs font-semibold text-white"
                    >
                      <Send className="w-3.5 h-3.5" /> Send Approved Missing-Info Checklist
                    </button>
                  )}
                </div>
              )}

              {formOpen && (
                <form
                  onSubmit={handleCreateDisputeFromEmail}
                  className="rounded-lg border border-blue-200 bg-blue-50/40 p-4 space-y-3"
                >
                  <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <FilePlus2 className="w-4 h-4 text-blue-800" />
                    Review &amp; Confirm Extracted Complaint Fields
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="block text-xs font-medium text-slate-700">
                      Customer
                      <select
                        value={customerId}
                        onChange={(e) => setCustomerId(e.target.value)}
                        className="mt-1 w-full rounded-md bg-white border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
                      >
                        {customers.slice(0, 20).map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name} ({c.network} {c.maskedPan})
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block text-xs font-medium text-slate-700">
                      Merchant
                      <select
                        value={merchantId}
                        onChange={(e) => setMerchantId(e.target.value)}
                        className="mt-1 w-full rounded-md bg-white border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
                      >
                        {merchants.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.tradingName} ({m.city})
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block text-xs font-medium text-slate-700">
                      Amount (₹)
                      <input
                        type="number"
                        value={amountInr}
                        onChange={(e) => setAmountInr(e.target.value)}
                        className="mt-1 w-full rounded-md bg-white border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
                        required
                      />
                    </label>
                    <label className="block text-xs font-medium text-slate-700">
                      Category
                      <select
                        value={category}
                        onChange={(e) => setCategory(e.target.value as DisputeCategory)}
                        className="mt-1 w-full rounded-md bg-white border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
                      >
                        <option value="UNRECOGNISED">Unrecognised</option>
                        <option value="FRAUD_UNAUTHORISED">Fraud / Unauthorised</option>
                        <option value="DUPLICATE_CHARGE">Duplicate Charge</option>
                        <option value="GOODS_NOT_RECEIVED">Goods Not Received</option>
                        <option value="DEFECTIVE_OR_NOT_AS_DESCRIBED">Defective / Not as Described</option>
                        <option value="SUBSCRIPTION_CANCELLED">Cancelled Subscription</option>
                      </select>
                    </label>
                  </div>
                  <label className="block text-xs font-medium text-slate-700">
                    Complaint Summary
                    <textarea
                      rows={2}
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      className="mt-1 w-full rounded-md bg-white border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900"
                      required
                    />
                  </label>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-xs font-semibold text-white"
                  >
                    <Mail className="w-3.5 h-3.5" /> Raise Dispute from Email
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
