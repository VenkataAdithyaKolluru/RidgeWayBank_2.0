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
  Sparkles,
  Zap,
  AlertTriangle,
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
    disputes,
    updateEmailQueueItem,
    customers,
    merchants,
    agents,
    rules,
    settings,
    templates,
    agentRuns,
    raiseDispute,
    attachClarityPacket,
    transitionDisputeState,
    upsertAgentRun,
  } = useAppStore();

  const [hubTab, setHubTab] = useState<'EMAIL' | 'CLARITY'>('EMAIL');
  const [filter, setFilter] = useState<'ALL' | 'UNPROCESSED' | 'PROCESSED' | 'BLOCKED'>('ALL');
  const [selectedId, setSelectedId] = useState<string>(emailQueue[0]?.id ?? '');
  const [processing, setProcessing] = useState(false);
  const [batchTriaging, setBatchTriaging] = useState(false);
  const [autoStaged, setAutoStaged] = useState<
    Record<
      string,
      {
        confidence: number;
        criticPassed: boolean;
        customerId: string;
        merchantId: string;
        amountInr: number;
        category: DisputeCategory;
        cardInPossession: CardPossession;
        reason: string;
        bucket: 'HIGH_CONF' | 'NEEDS_REVIEW';
      }
    >
  >({});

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

  const highConfIds = Object.entries(autoStaged)
    .filter(([, v]) => v.bucket === 'HIGH_CONF')
    .map(([id]) => id);
  const reviewIds = Object.entries(autoStaged)
    .filter(([, v]) => v.bucket === 'NEEDS_REVIEW')
    .map(([id]) => id);

  const clarityDisputes = disputes.filter(
    (d) => d.clarityPacket || d.category === 'UNRECOGNISED'
  );

  const handleAutoTriageAll = async () => {
    if (batchTriaging) return;
    setBatchTriaging(true);
    setStatusBanner(null);
    try {
      const intakeAgent = agents.find((a) => a.id === 'intake_agent')!;
      const nextStaged = { ...autoStaged };
      let blockedCount = 0;
      let highCount = 0;
      let reviewCount = 0;

      for (const item of emailQueue.filter((e) => e.status === 'UNPROCESSED')) {
        const run = await agentRunner.runAgent({
          agent: intakeAgent,
          rawText: `Subject: ${item.subject}\nBody: ${item.body}`,
          rules,
          settings,
          callbacks: { onUpdate: upsertAgentRun },
        });
        if (run.status === 'FAILED') {
          updateEmailQueueItem(item.id, {
            status: 'BLOCKED',
            blockReason: run.reasoningSummary,
          });
          blockedCount += 1;
          continue;
        }
        const matchedCust =
          customers.find((c) => c.email.toLowerCase() === item.senderEmail.toLowerCase()) ??
          customers[0]!;
        const matchedMerch =
          merchants.find((m) =>
            item.body.toLowerCase().includes(m.tradingName.toLowerCase())
          ) ?? merchants[0]!;
        const conf = run.criticReview?.passed === false ? 0.74 : (run.confidence ?? 0.91);
        const bucket = conf >= 0.9 ? 'HIGH_CONF' : 'NEEDS_REVIEW';
        if (bucket === 'HIGH_CONF') highCount += 1;
        else reviewCount += 1;

        nextStaged[item.id] = {
          confidence: conf,
          criticPassed: run.criticReview?.passed ?? true,
          customerId: matchedCust.id,
          merchantId: matchedMerch.id,
          amountInr: Number(run.outputs?.extractedAmountInr ?? 4500),
          category: (run.outputs?.suggestedCategory as DisputeCategory) ?? 'UNRECOGNISED',
          cardInPossession:
            item.body.toLowerCase().includes('not in possession') ||
            item.body.toLowerCase().includes('misplaced')
              ? 'NO'
              : 'YES',
          reason: String(run.outputs?.suggestedReason ?? item.subject),
          bucket,
        };
      }
      setAutoStaged(nextStaged);
      setStatusBanner({
        type: 'OK',
        text: `Auto-triage complete: ${highCount} High-Confidence (>=90% ready for Final Approve), ${reviewCount} Needs Human Review (<90%), ${blockedCount} Blocked by Guardrail.`,
      });
    } finally {
      setBatchTriaging(false);
    }
  };

  const handleFinalApproveHighConfidence = () => {
    let createdCount = 0;
    let missingSentCount = 0;
    const nextStaged = { ...autoStaged };

    for (const itemId of highConfIds) {
      const staged = autoStaged[itemId];
      const item = emailQueue.find((e) => e.id === itemId);
      if (!staged || !item || item.status !== 'UNPROCESSED') continue;

      const created = raiseDispute({
        customerId: staged.customerId,
        merchantId: staged.merchantId,
        amountInr: staged.amountInr,
        transactionDate: new Date(transactionDate).toISOString(),
        category: staged.category,
        cardInPossession: staged.cardInPossession,
        contactedMerchant: false,
        unrecognisedReason: staged.reason,
        intakeChannel: 'EMAIL',
        emailSubject: item.subject,
        emailBody: item.body,
        evidence: item.attachments.map((att, i) => ({
          id: `ev_auto_${Date.now()}_${i}`,
          type: att.includes('block') ? 'CARD_BLOCK_CONFIRMATION' : 'RECEIPT',
          name: att,
          uploadedAt: settings.simulatedNowIso,
          uploadedBy: currentUser?.name ?? 'Branch Staff',
          previewText: `Attachment from customer email: ${att}`,
          verified: true,
        })),
      });
      transitionDisputeState(
        created.id,
        'CATEGORISED',
        `Auto-approved by Branch Staff (${Math.round(staged.confidence * 100)}% Critic-verified)`
      );
      const missing = getMissingEvidence(created);
      if (missing.length > 0) {
        const tpl = templates.find((t) => t.category === 'MISSING_INFO');
        const cust = customers.find((c) => c.id === staged.customerId);
        const merch = merchants.find((m) => m.id === staged.merchantId);
        if (tpl && cust && merch) {
          renderLockedTemplate(tpl, {
            dispute_id: created.id,
            customer_name: cust.name,
            disputed_amount_inr: String(staged.amountInr),
            merchant_name: merch.tradingName,
            network: cust.network,
            missing_items: missing.join(', '),
          });
        }
        transitionDisputeState(
          created.id,
          'AWAITING_CUSTOMER_INFO',
          `Auto-sent locked Missing-Info Checklist (${missing.join(', ')})`
        );
        missingSentCount += 1;
      }
      updateEmailQueueItem(item.id, {
        status: 'PROCESSED',
        linkedDisputeId: created.id,
        linkedCaseRef: created.caseRef,
      });
      delete nextStaged[itemId];
      createdCount += 1;
    }
    setAutoStaged(nextStaged);
    setStatusBanner({
      type: 'OK',
      text: `Final Approved ${createdCount} high-confidence disputes (${missingSentCount} automatically sent locked Missing-Info proofs request).`,
    });
  };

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
            Branch Email &amp; Customer Clarity Hub
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Automated Guardrail + Intake + Critic routing (&ge;90% Final Approve vs &lt;90% Review)
            and Customer Clarity Agent verification dashboard.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setHubTab('EMAIL')}
              className={`px-3 py-1.5 rounded-md font-semibold ${
                hubTab === 'EMAIL' ? 'bg-white text-blue-800 shadow-xs' : 'text-slate-600'
              }`}
            >
              Email Intake ({emailQueue.length})
            </button>
            <button
              type="button"
              onClick={() => setHubTab('CLARITY')}
              className={`px-3 py-1.5 rounded-md font-semibold ${
                hubTab === 'CLARITY' ? 'bg-white text-blue-800 shadow-xs' : 'text-slate-600'
              }`}
            >
              Customer Clarity Agent ({clarityDisputes.length})
            </button>
          </div>
          {hubTab === 'EMAIL' && (
            <button
              type="button"
              disabled={batchTriaging}
              onClick={handleAutoTriageAll}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-800 hover:bg-blue-900 disabled:opacity-50 text-xs font-semibold text-white"
            >
              <Zap className="w-3.5 h-3.5" />
              {batchTriaging ? 'Auto-Triaging...' : 'Auto-Triage Unprocessed'}
            </button>
          )}
        </div>
      </div>

      {/* High-Confidence Final Approve vs Needs Review Strip */}
      {hubTab === 'EMAIL' && (highConfIds.length > 0 || reviewIds.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-bold text-emerald-900">
                High-Confidence Ready (&ge;90% Critic Verified): {highConfIds.length}
              </div>
              <div className="text-[11px] text-emerald-800 mt-0.5">
                Auto-checks evidence &amp; sends locked Missing-Info checklist if incomplete.
              </div>
            </div>
            <button
              type="button"
              disabled={highConfIds.length === 0}
              onClick={handleFinalApproveHighConfidence}
              className="shrink-0 px-3 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 text-xs font-semibold text-white"
            >
              Final Approve ({highConfIds.length})
            </button>
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                Needs Human Review (&lt;90% Confidence): {reviewIds.length}
              </div>
              <div className="text-[11px] text-amber-800 mt-0.5">
                Select each item below to verify extracted amount, merchant, or category.
              </div>
            </div>
          </div>
        </div>
      )}

      {hubTab === 'CLARITY' ? (
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-blue-800" />
                Customer Clarity Agent Verification Dashboard
              </h2>
              <p className="text-xs text-slate-500">
                Tracks automatic merchant verification packets sent to customers when unrecognised
                disputes arrive, plus customer approval/rejection decisions.
              </p>
            </div>
          </div>
          <div className="divide-y divide-slate-100 max-h-[65vh] overflow-y-auto">
            {clarityDisputes.slice(0, 25).map((d) => (
              <div key={d.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-semibold text-blue-800">{d.caseRef}</span>
                    <span className="font-semibold text-slate-900">{d.customerName}</span>
                    <span className="text-slate-500 tabular-nums">
                      ₹{d.amountInr.toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {d.merchantName} ({d.rawDescriptor}) • {d.merchantCity} • {d.authMethod}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {d.clarityPacket ? (
                    <span
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                        d.clarityPacket.customerDecision === 'APPROVED_RECOGNISED'
                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                          : d.clarityPacket.customerDecision === 'REJECTED_DISPUTED'
                          ? 'bg-red-50 text-red-700 border border-red-200'
                          : 'bg-amber-50 text-amber-800 border border-amber-200'
                      }`}
                    >
                      Packet: {d.clarityPacket.customerDecision.replace(/_/g, ' ')}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        attachClarityPacket(d.id, {
                          sentAt: settings.simulatedNowIso,
                          brandName: d.merchantName,
                          registeredName: `${d.merchantName} Commerce Pvt. Ltd.`,
                          rawDescriptor: d.rawDescriptor,
                          address: `${d.merchantCity}, India`,
                          mcc: '5999',
                          terminalId: 'TID-PORTAL',
                          paymentChannel: d.authMethod.replace(/_/g, ' '),
                          transactionDateIst: new Date(d.transactionDate).toLocaleString('en-IN', {
                            timeZone: 'Asia/Kolkata',
                          }),
                          customerDecision: 'PENDING',
                        });
                      }}
                      className="px-2.5 py-1 rounded-md bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 text-[11px] font-semibold"
                    >
                      Auto-Send Clarity Packet
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <>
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
      </>
      )}
    </div>
  );
};
