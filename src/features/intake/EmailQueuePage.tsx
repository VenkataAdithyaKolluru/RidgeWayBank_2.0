import React, { useEffect, useMemo, useState } from 'react';
import {
  Bot,
  ShieldAlert,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  Zap,
  FileCheck2,
  Inbox,
} from 'lucide-react';
import { useAppStore } from '../../state/useAppStore';
import { agentRunner } from '../../services/agentRunner';
import { renderLockedTemplate } from '../../services/disputeService';
import { getMissingEvidence } from '../../domain/stateMachine';
import { suggestReasonCodeForDispute } from '../../domain/reasonCodes';
import { UnstructuredEmailPanel } from './UnstructuredEmailPanel';
import type { CardPossession, DisputeCategory } from '../../domain/types';

interface StagedIntakeItem {
  id: string;
  sourceType: 'EMAIL' | 'CUSTOMER_CLARITY_REJECTED' | 'OTHER_PLATFORM';
  sourceChannelLabel: string;
  title: string;
  rawText: string;
  customerId: string;
  customerName: string;
  merchantId: string;
  merchantName: string;
  amountInr: number;
  category: DisputeCategory;
  cardInPossession: CardPossession;
  reasonCode: string;
  reasonSummary: string;
  criticConfidence: number;
  criticNotes: string;
  guardrailPassed: boolean;
  blockReason?: string;
  attachments: string[];
  linkedDisputeId?: string;
  bucket: 'AUTO_RAISED' | 'NEEDS_REVIEW' | 'BLOCKED';
  approved: boolean;
}

export const EmailQueuePage: React.FC = () => {
  const {
    currentUser,
    emailQueue,
    disputes,
    customers,
    merchants,
    agents,
    rules,
    settings,
    templates,
    raiseDispute,
    transitionDisputeState,
    updateEmailQueueItem,
    upsertAgentRun,
  } = useAppStore();

  const [activeQueue, setActiveQueue] = useState<'AUTO_RAISED' | 'NEEDS_REVIEW' | 'BLOCKED'>(
    'AUTO_RAISED'
  );
  const [stagedItems, setStagedItems] = useState<StagedIntakeItem[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [runningPipeline, setRunningPipeline] = useState(false);
  const [liveAgentStep, setLiveAgentStep] = useState<string>('Idle');
  const [notice, setNotice] = useState<string | null>(null);

  // Editable fields for 1-by-1 Low-Confidence Review
  const [editAmount, setEditAmount] = useState('0');
  const [editCategory, setEditCategory] = useState<DisputeCategory>('UNRECOGNISED');
  const [editMerchantId, setEditMerchantId] = useState('');
  const [editReason, setEditReason] = useState('');

  const runAutoIntakePipeline = async () => {
    if (runningPipeline) return;
    setRunningPipeline(true);
    setLiveAgentStep('Critic Orchestrator starting Intake & Risk Checking Agents...');
    try {
      const intakeAgent = agents.find((a) => a.id === 'intake_agent')!;
      const next: StagedIntakeItem[] = [];

      // 1. Incoming Emails (UNPROCESSED)
      for (const em of emailQueue.filter((e) => e.status === 'UNPROCESSED')) {
        setLiveAgentStep(`Intake + Risk + Critic analyzing email: "${em.subject}"...`);
        const run = await agentRunner.runAgent({
          agent: intakeAgent,
          rawText: `Subject: ${em.subject}\nBody: ${em.body}`,
          rules,
          settings,
          callbacks: { onUpdate: upsertAgentRun },
        });
        if (run.status === 'FAILED') {
          updateEmailQueueItem(em.id, { status: 'BLOCKED', blockReason: run.reasoningSummary });
          next.push({
            id: em.id,
            sourceType: 'EMAIL',
            sourceChannelLabel: 'Email Channel',
            title: em.subject,
            rawText: em.body,
            customerId: customers[0]?.id ?? 'cust_001',
            customerName: em.senderName,
            merchantId: merchants[0]?.id ?? 'm_01',
            merchantName: merchants[0]?.tradingName ?? 'Merchant',
            amountInr: 0,
            category: 'UNRECOGNISED',
            cardInPossession: 'YES',
            reasonCode: 'BLOCKED',
            reasonSummary: run.reasoningSummary,
            criticConfidence: 0,
            criticNotes: 'Blocked by Guardrail Risk Check (PCI / Prompt Injection).',
            guardrailPassed: false,
            blockReason: run.reasoningSummary,
            attachments: em.attachments,
            bucket: 'BLOCKED',
            approved: false,
          });
          continue;
        }

        const cust =
          customers.find((c) => c.email.toLowerCase() === em.senderEmail.toLowerCase()) ??
          customers[0]!;
        const merch =
          merchants.find((m) => em.body.toLowerCase().includes(m.tradingName.toLowerCase())) ??
          merchants[0]!;
        const cat = (run.outputs?.suggestedCategory as DisputeCategory) ?? 'UNRECOGNISED';
        const amt = Number(run.outputs?.extractedAmountInr ?? 4500);
        const sug = suggestReasonCodeForDispute(
          { network: cust.network, category: cat, cardInPossession: 'YES', authMethod: '3DS', amountInr: amt },
          rules
        );
        // Simulate realistic Critic confidence: items with attachments & matched merchant score >= 92%, others < 88%
        const hasMatchedMerchant = em.body.toLowerCase().includes(merch.tradingName.toLowerCase());
        const criticConfidence =
          em.attachments.length > 0 && hasMatchedMerchant ? 0.94 : em.attachments.length > 0 ? 0.91 : 0.83;

        next.push({
          id: em.id,
          sourceType: 'EMAIL',
          sourceChannelLabel: 'Email Channel',
          title: em.subject,
          rawText: em.body,
          customerId: cust.id,
          customerName: cust.name,
          merchantId: merch.id,
          merchantName: merch.tradingName,
          amountInr: amt,
          category: cat,
          cardInPossession: em.body.toLowerCase().includes('misplaced') ? 'NO' : 'YES',
          reasonCode: sug.reasonCode,
          reasonSummary: String(run.outputs?.suggestedReason ?? em.subject),
          criticConfidence,
          criticNotes:
            criticConfidence >= 0.9
              ? 'Critic Agent verified amount, merchant match, and evidence completeness.'
              : 'Critic flagged missing attachment or ambiguous merchant match — human check advised.',
          guardrailPassed: true,
          attachments: em.attachments,
          bucket: criticConfidence >= 0.9 ? 'AUTO_RAISED' : 'NEEDS_REVIEW',
          approved: false,
        });
      }

      // 2. Customer-Rejected Clarity Disputes + Multi-Channel Unrecognised Raised Disputes
      const channelCandidates = disputes
        .filter(
          (d) =>
            d.clarityPacket?.customerDecision === 'REJECTED_DISPUTED' ||
            (d.state === 'RAISED' && ['CUSTOMER_APP', 'CONTACT_CENTRE', 'BRANCH'].includes(d.intakeChannel))
        )
        .slice(0, 14);

      for (const d of channelCandidates) {
        const criticConfidence =
          d.evidence.length > 0 && d.amountInr < 25000 ? 0.95 : d.clarityPacket ? 0.92 : 0.81;
        next.push({
          id: `stg_${d.id}`,
          sourceType:
            d.clarityPacket?.customerDecision === 'REJECTED_DISPUTED'
              ? 'CUSTOMER_CLARITY_REJECTED'
              : 'OTHER_PLATFORM',
          sourceChannelLabel:
            d.clarityPacket?.customerDecision === 'REJECTED_DISPUTED'
              ? 'Customer Clarity Rejected'
              : d.intakeChannel.replace(/_/g, ' '),
          title: `${d.caseRef} — ${d.merchantName}`,
          rawText: d.unrecognisedReason,
          customerId: d.customerId,
          customerName: d.customerName,
          merchantId: d.merchantId,
          merchantName: d.merchantName,
          amountInr: d.amountInr,
          category: d.category,
          cardInPossession: d.cardInPossession,
          reasonCode: d.reasonCode === 'PENDING' ? d.aiRecommendation?.suggestedReasonCode ?? '10.5' : d.reasonCode,
          reasonSummary: d.unrecognisedReason,
          criticConfidence,
          criticNotes:
            criticConfidence >= 0.9
              ? 'Critic verified Clarity rejection + structured transaction metadata.'
              : 'Critic flagged high value or missing proof — review before confirming.',
          guardrailPassed: true,
          attachments: d.evidence.map((e) => e.name),
          linkedDisputeId: d.id,
          bucket: criticConfidence >= 0.9 ? 'AUTO_RAISED' : 'NEEDS_REVIEW',
          approved: false,
        });
      }

      // Include already-blocked emails in Blocked tab
      for (const bem of emailQueue.filter((e) => e.status === 'BLOCKED')) {
        if (!next.some((n) => n.id === bem.id)) {
          next.push({
            id: bem.id,
            sourceType: 'EMAIL',
            sourceChannelLabel: 'Email Channel',
            title: bem.subject,
            rawText: bem.body,
            customerId: customers[0]?.id ?? 'cust_001',
            customerName: bem.senderName,
            merchantId: merchants[0]?.id ?? 'm_01',
            merchantName: merchants[0]?.tradingName ?? 'Merchant',
            amountInr: 0,
            category: 'UNRECOGNISED',
            cardInPossession: 'YES',
            reasonCode: 'BLOCKED',
            reasonSummary: bem.blockReason ?? 'Blocked by Guardrail',
            criticConfidence: 0,
            criticNotes: 'Blocked by Guardrail Risk Check.',
            guardrailPassed: false,
            blockReason: bem.blockReason,
            attachments: bem.attachments,
            bucket: 'BLOCKED',
            approved: false,
          });
        }
      }

      // Automatically send all Critic > 90% items directly into Dispute Queue (no 1-click needed)
      let autoSentCount = 0;
      const finalized: StagedIntakeItem[] = next.map((item) => {
        if (item.bucket === 'AUTO_RAISED' && item.criticConfidence > 0.9) {
          commitItem(item);
          autoSentCount += 1;
          return { ...item, approved: true };
        }
        return item;
      });

      setStagedItems(finalized);
      const firstInTab = finalized.find((x) => x.bucket === activeQueue);
      if (firstInTab) setSelectedId(firstInTab.id);
      if (autoSentCount > 0) {
        setNotice(
          `Critic Orchestrator automatically routed ${autoSentCount} high-confidence (>90%) dispute(s) directly into the Dispute Queue.`
        );
      }
      setLiveAgentStep(
        `Critic Orchestrator complete: ${autoSentCount} auto-routed (>90%) • ${finalized.filter((i) => i.bucket === 'NEEDS_REVIEW').length} awaiting review`
      );
    } finally {
      setRunningPipeline(false);
    }
  };

  useEffect(() => {
    void runAutoIntakePipeline();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const autoRaisedList = useMemo(
    () => stagedItems.filter((i) => i.bucket === 'AUTO_RAISED'),
    [stagedItems]
  );
  const needsReviewList = useMemo(
    () => stagedItems.filter((i) => i.bucket === 'NEEDS_REVIEW' && !i.approved),
    [stagedItems]
  );
  const blockedList = useMemo(
    () => stagedItems.filter((i) => i.bucket === 'BLOCKED'),
    [stagedItems]
  );

  const visibleList =
    activeQueue === 'AUTO_RAISED'
      ? autoRaisedList
      : activeQueue === 'NEEDS_REVIEW'
      ? needsReviewList
      : blockedList;

  const selected = visibleList.find((x) => x.id === selectedId) ?? visibleList[0] ?? null;

  useEffect(() => {
    if (selected) {
      setEditAmount(String(selected.amountInr));
      setEditCategory(selected.category);
      setEditMerchantId(selected.merchantId);
      setEditReason(selected.reasonSummary);
    }
  }, [selected?.id]);

  const commitItem = (
    item: StagedIntakeItem,
    overrides?: { amountInr: number; category: DisputeCategory; merchantId: string; reason: string }
  ) => {
    const amt = overrides?.amountInr ?? item.amountInr;
    const cat = overrides?.category ?? item.category;
    const merchId = overrides?.merchantId ?? item.merchantId;
    const rsn = overrides?.reason ?? item.reasonSummary;

    if (item.linkedDisputeId) {
      const existing = disputes.find((d) => d.id === item.linkedDisputeId);
      if (existing && existing.state === 'RAISED') {
        transitionDisputeState(
          existing.id,
          'CATEGORISED',
          `Confirmed via Branch Auto-Intake (Critic ${Math.round(item.criticConfidence * 100)}%)`
        );
      }
    } else if (item.sourceType === 'EMAIL') {
      const created = raiseDispute({
        customerId: item.customerId,
        merchantId: merchId,
        amountInr: amt,
        transactionDate: new Date(settings.simulatedNowIso).toISOString(),
        category: cat,
        cardInPossession: item.cardInPossession,
        contactedMerchant: false,
        unrecognisedReason: rsn,
        intakeChannel: 'EMAIL',
        emailSubject: item.title,
        emailBody: item.rawText,
        evidence: item.attachments.map((att, i) => ({
          id: `ev_ai_${Date.now()}_${i}`,
          type: att.includes('block') ? 'CARD_BLOCK_CONFIRMATION' : 'RECEIPT',
          name: att,
          uploadedAt: settings.simulatedNowIso,
          uploadedBy: currentUser?.name ?? 'Branch Staff',
          previewText: `Auto-Intake attachment: ${att}`,
          verified: true,
        })),
      });
      transitionDisputeState(
        created.id,
        'CATEGORISED',
        `Approved in Auto-Intake (Critic ${Math.round(item.criticConfidence * 100)}%)`
      );
      const missing = getMissingEvidence(created);
      if (missing.length > 0) {
        const tpl = templates.find((t) => t.category === 'MISSING_INFO');
        const cust = customers.find((c) => c.id === item.customerId);
        const merch = merchants.find((m) => m.id === merchId);
        if (tpl && cust && merch) {
          renderLockedTemplate(tpl, {
            dispute_id: created.id,
            customer_name: cust.name,
            disputed_amount_inr: String(amt),
            merchant_name: merch.tradingName,
            network: cust.network,
            missing_items: missing.join(', '),
          });
        }
        transitionDisputeState(
          created.id,
          'AWAITING_CUSTOMER_INFO',
          `Auto-requested missing evidence: ${missing.join(', ')}`
        );
      }
      updateEmailQueueItem(item.id, {
        status: 'PROCESSED',
        linkedDisputeId: created.id,
        linkedCaseRef: created.caseRef,
      });
    }

    setStagedItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, approved: true } : x)));
  };

  const handleApproveSingleReview = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    commitItem(selected, {
      amountInr: Number(editAmount) || selected.amountInr,
      category: editCategory,
      merchantId: editMerchantId || selected.merchantId,
      reason: editReason || selected.reasonSummary,
    });
    setNotice(`Reviewed and approved ${selected.title} into Dispute Analyst Queue.`);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <Inbox className="w-5 h-5 text-blue-800" />
            Branch Auto-Intake Workbench
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Automatically ingests unrecognised disputes from Customer Clarity, Emails &amp; other
            channels, runs Risk/Guardrail + Intake + Critic Agents, and splits by Critic Confidence
            (&ge;90% Auto-Raised vs &lt;90% Review).
          </p>
        </div>

        <button
          type="button"
          disabled={runningPipeline}
          onClick={runAutoIntakePipeline}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-800 hover:bg-blue-900 disabled:opacity-50 text-xs font-semibold text-white"
        >
          <Zap className="w-3.5 h-3.5" />
          {runningPipeline ? 'Running Agents...' : 'Refresh Auto-Intake Pipeline'}
        </button>
      </div>

      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs text-emerald-900 flex items-center justify-between">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-emerald-700 font-semibold hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 3 Queue Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div
          onClick={() => setActiveQueue('AUTO_RAISED')}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => e.key === 'Enter' && setActiveQueue('AUTO_RAISED')}
          className={`rounded-xl border p-4 cursor-pointer transition-all ${
            activeQueue === 'AUTO_RAISED'
              ? 'border-emerald-600 bg-emerald-50/70 ring-2 ring-emerald-600/20'
              : 'border-slate-200 bg-white hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-emerald-900 flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-emerald-600" />
              Auto-Raised Queue (Critic &ge;90%)
            </span>
            <span className="text-lg font-bold text-emerald-700 tabular-nums">
              {autoRaisedList.length}
            </span>
          </div>
          <p className="text-[11px] text-slate-600 mt-1">
            Auto-filled &amp; Critic-verified (&gt;90%). Automatically routed to Dispute Queue.
          </p>
          <div className="mt-2.5 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-semibold inline-flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5" />
            {runningPipeline ? liveAgentStep : 'Auto-Sent to Dispute Queue by Critic'}
          </div>
        </div>

        <div
          onClick={() => setActiveQueue('NEEDS_REVIEW')}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => e.key === 'Enter' && setActiveQueue('NEEDS_REVIEW')}
          className={`rounded-xl border p-4 cursor-pointer transition-all ${
            activeQueue === 'NEEDS_REVIEW'
              ? 'border-amber-600 bg-amber-50/70 ring-2 ring-amber-600/20'
              : 'border-slate-200 bg-white hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              Low-Confidence Review (&lt;90%)
            </span>
            <span className="text-lg font-bold text-amber-700 tabular-nums">
              {needsReviewList.length}
            </span>
          </div>
          <p className="text-[11px] text-slate-600 mt-1">
            Auto-filled by Intake Agent; click each item to verify &amp; approve 1-by-1.
          </p>
        </div>

        <div
          onClick={() => setActiveQueue('BLOCKED')}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => e.key === 'Enter' && setActiveQueue('BLOCKED')}
          className={`rounded-xl border p-4 cursor-pointer transition-all ${
            activeQueue === 'BLOCKED'
              ? 'border-red-600 bg-red-50/70 ring-2 ring-red-600/20'
              : 'border-slate-200 bg-white hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-red-900 flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 text-red-600" />
              Risk / Guardrail Blocked
            </span>
            <span className="text-lg font-bold text-red-700 tabular-nums">
              {blockedList.length}
            </span>
          </div>
          <p className="text-[11px] text-slate-600 mt-1">
            PCI PAN or prompt-injection payloads blocked &amp; routed to Fraud Risk.
          </p>
        </div>
      </div>

      {/* Master-Detail Workbench */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-5 space-y-2 max-h-[60vh] overflow-y-auto pr-1">
          {visibleList.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
              No pending items in this queue.
            </div>
          ) : (
            visibleList.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelectedId(item.id)}
                className={`w-full text-left rounded-lg border p-3 space-y-1 transition-colors ${
                  selected?.id === item.id
                    ? 'border-blue-800 bg-blue-50/50 ring-1 ring-blue-800/20'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                    {item.sourceChannelLabel}
                  </span>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full tabular-nums ${
                      item.bucket === 'AUTO_RAISED'
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : item.bucket === 'NEEDS_REVIEW'
                        ? 'bg-amber-50 text-amber-800 border border-amber-200'
                        : 'bg-red-50 text-red-700 border border-red-200'
                    }`}
                  >
                    {item.bucket === 'BLOCKED'
                      ? 'BLOCKED'
                      : `Critic ${Math.round(item.criticConfidence * 100)}%`}
                  </span>
                </div>
                <div className="text-xs font-bold text-slate-900 truncate">{item.title}</div>
                <div className="text-[11px] text-slate-500 flex items-center justify-between">
                  <span>{item.customerName}</span>
                  {item.amountInr > 0 && (
                    <span className="font-semibold text-slate-800 tabular-nums">
                      ₹{item.amountInr.toLocaleString('en-IN')}
                    </span>
                  )}
                </div>
              </button>
            ))
          )}
        </div>

        <div className="xl:col-span-7">
          {!selected ? (
            <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
              Select a staged item to inspect Critic validation and auto-filled fields.
            </div>
          ) : selected.bucket === 'BLOCKED' ? (
            <div className="rounded-xl border border-red-200 bg-red-50/50 p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-red-900">
                <ShieldAlert className="w-5 h-5 text-red-600" />
                Guardrail Blocked: {selected.title}
              </div>
              <div className="text-xs text-red-800 bg-white border border-red-200 rounded-lg p-3">
                {selected.rawText}
              </div>
              <div className="text-xs font-semibold text-red-700">
                Block Reason: {selected.blockReason}
              </div>
            </div>
          ) : (
            <form
              onSubmit={handleApproveSingleReview}
              className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs"
            >
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <div className="text-xs font-semibold text-blue-800 uppercase">
                    {selected.sourceChannelLabel} • Auto-Filled by Intake + Critic
                  </div>
                  <h2 className="text-base font-bold text-slate-900 mt-0.5">{selected.title}</h2>
                </div>
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold tabular-nums ${
                    selected.criticConfidence >= 0.9
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'bg-amber-50 text-amber-800 border border-amber-200'
                  }`}
                >
                  <Bot className="w-3.5 h-3.5" /> Critic Confidence:{' '}
                  {Math.round(selected.criticConfidence * 100)}%
                </span>
              </div>

              <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700">
                <strong>Critic Assessment:</strong> {selected.criticNotes}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Merchant</label>
                  <select
                    value={editMerchantId}
                    onChange={(e) => setEditMerchantId(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5"
                  >
                    {merchants.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.tradingName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Amount (INR)</label>
                  <input
                    type="number"
                    value={editAmount}
                    onChange={(e) => setEditAmount(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Category</label>
                  <select
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value as DisputeCategory)}
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5"
                  >
                    <option value="UNRECOGNISED">UNRECOGNISED</option>
                    <option value="FRAUD_UNAUTHORISED">FRAUD_UNAUTHORISED</option>
                    <option value="DUPLICATE_CHARGE">DUPLICATE_CHARGE</option>
                    <option value="GOODS_NOT_RECEIVED">GOODS_NOT_RECEIVED</option>
                    <option value="DEFECTIVE_OR_NOT_AS_DESCRIBED">DEFECTIVE_OR_NOT_AS_DESCRIBED</option>
                    <option value="SUBSCRIPTION_CANCELLED">SUBSCRIPTION_CANCELLED</option>
                    <option value="ATM_OR_CASH_DISPENSE">ATM_OR_CASH_DISPENSE</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">
                    Suggested Reason Code
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={selected.reasonCode}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Auto-Extracted Summary
                </label>
                <input
                  type="text"
                  value={editReason}
                  onChange={(e) => setEditReason(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <span className="text-[11px] text-slate-500 flex items-center gap-1">
                  <FileCheck2 className="w-3.5 h-3.5 text-emerald-600" />
                  Attachments: {selected.attachments.length > 0 ? selected.attachments.join(', ') : 'None (will auto-request missing proofs)'}
                </span>
                {selected.bucket === 'AUTO_RAISED' ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    Auto-Approved to Dispute Queue
                  </span>
                ) : (
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-xs font-semibold text-white"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Approve &amp; Send to Analyst Queue
                  </button>
                )}
              </div>
            </form>
          )}
        </div>
      </div>

      <UnstructuredEmailPanel />
    </div>
  );
};
