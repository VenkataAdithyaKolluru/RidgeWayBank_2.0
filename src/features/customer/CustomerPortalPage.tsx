import React, { useMemo, useRef, useState } from 'react';
import {
  Bot,
  Send,
  Search,
  CreditCard,
  MapPin,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Upload,
  FileCheck2,
  Sparkles,
  ShieldCheck,
  XCircle,
  Loader2,
  RotateCcw,
} from 'lucide-react';
import { useAppStore } from '../../state/useAppStore';
import { agentRunner } from '../../services/agentRunner';
import { StatusBadge } from '../../components/StatusBadge';
import { DisputeTimeline } from '../../components/DisputeTimeline';
import {
  CATEGORY_LABELS,
  EVIDENCE_LABELS,
  detectCustomerIntent,
  formatDisputeStatusSummary,
  formatTransactionTimeIst,
  getMandatoryDocumentsForDispute,
  inferDisputeCategory,
  validateUploadedDocuments,
  type CustomerWorkflowPhase,
} from '../../services/customerAgentWorkflow';
import type {
  CardPossession,
  DisputeCategory,
  EvidenceItem,
  EvidenceType,
  Transaction,
} from '../../domain/types';

interface ChatMessage {
  id: string;
  sender: 'BOT' | 'CUSTOMER';
  text: string;
  timestamp: string;
  widget?: 'TX_PICKER' | 'REASON_PICKER' | 'POSSESSION_PICKER' | 'DOC_UPLOADER' | 'VERIFICATION_SUMMARY';
}

export const CustomerPortalPage: React.FC = () => {
  const {
    currentUser,
    transactions,
    disputes,
    agents,
    rules,
    settings,
    upsertAgentRun,
    raiseDispute,
    attachEvidenceToDispute,
    attachClarityPacket,
    respondToClarityPacket,
  } = useAppStore();

  const customerId = currentUser?.customerId ?? 'cust_001';
  const myTransactions = useMemo(
    () => transactions.filter((t) => t.customerId === customerId),
    [transactions, customerId]
  );
  const myDisputes = useMemo(
    () => disputes.filter((d) => d.customerId === customerId),
    [disputes, customerId]
  );

  // Simplified Dashboard view state
  const [txSearch, setTxSearch] = useState('');
  const [viewTab, setViewTab] = useState<'TRANSACTIONS' | 'DISPUTES'>('TRANSACTIONS');

  const filteredTransactions = useMemo(() => {
    const q = txSearch.trim().toLowerCase();
    if (!q) return myTransactions;
    return myTransactions.filter(
      (t) =>
        t.merchantName.toLowerCase().includes(q) ||
        t.rawDescriptor.toLowerCase().includes(q) ||
        t.merchantCity.toLowerCase().includes(q) ||
        t.id.toLowerCase().includes(q)
    );
  }, [myTransactions, txSearch]);

  // Agentic Chatbot state
  const [phase, setPhase] = useState<CustomerWorkflowPhase>('IDLE');
  const [inputText, setInputText] = useState('');
  const [isThinking, setIsThinking] = useState(false);
  const [selectedTx, setSelectedTx] = useState<Transaction | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<DisputeCategory | null>(null);
  const [statedReason, setStatedReason] = useState('');
  const [cardInPossession, setCardInPossession] = useState<CardPossession>('YES');
  const [requiredEvidence, setRequiredEvidence] = useState<EvidenceType[]>([]);
  const [reasonCodeInfo, setReasonCodeInfo] = useState<{ code: string; desc: string } | null>(null);
  const [uploadedDocs, setUploadedDocs] = useState<EvidenceItem[]>([]);
  const [docError, setDocError] = useState<string | null>(null);
  const [activeAgentRunId, setActiveAgentRunId] = useState<string | undefined>(undefined);

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'msg_welcome',
      sender: 'BOT',
      text: `Hi ${currentUser?.name?.split(' ')[0] ?? 'there'}! I'm your Ridgeway Disputes AI Assistant. I can help you raise a dispute, validate supporting documents, verify merchant details, or check the status of an existing dispute.`,
      timestamp: 'Now',
    },
  ]);

  const chatEndRef = useRef<HTMLDivElement>(null);

  const appendMessage = (msg: Omit<ChatMessage, 'id' | 'timestamp'>) => {
    setMessages((prev) => [
      ...prev,
      {
        ...msg,
        id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
      },
    ]);
    setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
  };

  const resetChatWorkflow = () => {
    setPhase('IDLE');
    setSelectedTx(null);
    setSelectedCategory(null);
    setStatedReason('');
    setCardInPossession('YES');
    setRequiredEvidence([]);
    setReasonCodeInfo(null);
    setUploadedDocs([]);
    setDocError(null);
    setActiveAgentRunId(undefined);
    appendMessage({
      sender: 'BOT',
      text: 'Workflow reset. How can I help you today? You can ask to raise a dispute or check an existing dispute status.',
    });
  };

  const startDisputeSelection = () => {
    setPhase('SELECT_TRANSACTION');
    appendMessage({
      sender: 'BOT',
      text: 'Sure — please select the transaction from your recent history below that you would like to dispute:',
      widget: 'TX_PICKER',
    });
  };

  const handleSelectTransaction = (tx: Transaction) => {
    setSelectedTx(tx);
    appendMessage({
      sender: 'CUSTOMER',
      text: `Selected ${tx.merchantName} — ₹${tx.amountInr.toLocaleString('en-IN')} (${tx.id})`,
    });
    setPhase('ASK_REASON');
    appendMessage({
      sender: 'BOT',
      text: `Got it. Tell me why you are disputing **${tx.merchantName}** (₹${tx.amountInr.toLocaleString('en-IN')}), or choose a reason below:`,
      widget: 'REASON_PICKER',
    });
  };

  const proceedToDocumentStep = (
    tx: Transaction,
    category: DisputeCategory,
    _reason: string,
    possession: CardPossession
  ) => {
    const docPlan = getMandatoryDocumentsForDispute(tx, category, rules);
    setRequiredEvidence(docPlan.requiredEvidence);
    setReasonCodeInfo({ code: docPlan.reasonCode, desc: docPlan.reasonDescription });
    setCardInPossession(possession);
    setPhase('UPLOAD_DOCUMENTS');
    setDocError(null);

    appendMessage({
      sender: 'BOT',
      text: `Based on **${CATEGORY_LABELS[category]}** (${tx.network} rule ${docPlan.reasonCode}), the following supporting documents are **mandatory** before we proceed:\n${docPlan.requiredEvidence
        .map((e) => `• ${EVIDENCE_LABELS[e]}`)
        .join('\n')}\n\nPlease upload or attach all required documents below, then click **Validate & Continue**.`,
      widget: 'DOC_UPLOADER',
    });
  };

  const handleChooseCategory = (cat: DisputeCategory, customReason?: string) => {
    if (!selectedTx) return;
    const reasonText = customReason?.trim() || CATEGORY_LABELS[cat];
    setSelectedCategory(cat);
    setStatedReason(reasonText);
    if (!customReason) {
      appendMessage({ sender: 'CUSTOMER', text: CATEGORY_LABELS[cat] });
    }

    if (cat === 'UNRECOGNISED' || cat === 'FRAUD_UNAUTHORISED') {
      setPhase('ASK_DETAILS');
      appendMessage({
        sender: 'BOT',
        text: 'To determine the exact evidence and liability rules, is your physical card still in your possession?',
        widget: 'POSSESSION_PICKER',
      });
    } else {
      proceedToDocumentStep(selectedTx, cat, reasonText, 'YES');
    }
  };

  const handleChoosePossession = (possession: CardPossession) => {
    if (!selectedTx || !selectedCategory) return;
    appendMessage({
      sender: 'CUSTOMER',
      text:
        possession === 'YES'
          ? 'Yes, my card is in my possession'
          : possession === 'NO'
          ? 'No, my card is lost or stolen'
          : 'Not sure',
    });
    proceedToDocumentStep(selectedTx, selectedCategory, statedReason, possession);
  };

  const handleRealFileUpload = (type: EvidenceType, file: File | null) => {
    if (!file) return;
    const isValidSize = file.size > 0;
    const doc: EvidenceItem = {
      id: `ev_cust_${Date.now()}_${type}`,
      type,
      name: file.name,
      uploadedAt: settings.simulatedNowIso,
      uploadedBy: customerId,
      previewText: `Customer uploaded ${file.name} (${Math.max(1, Math.round(file.size / 1024))} KB) via AI Dispute Assistant.`,
      verified: isValidSize,
    };
    setUploadedDocs((prev) => [...prev.filter((d) => d.type !== type), doc]);
    setDocError(null);
  };

  const handleSyntheticDocAttach = (type: EvidenceType) => {
    const doc: EvidenceItem = {
      id: `ev_cust_${Date.now()}_${type}`,
      type,
      name: `${type.toLowerCase()}_verified_upload.pdf`,
      uploadedAt: settings.simulatedNowIso,
      uploadedBy: customerId,
      previewText: `Validated ${EVIDENCE_LABELS[type]} submitted by ${currentUser?.name ?? 'Customer'}.`,
      verified: true,
    };
    setUploadedDocs((prev) => [...prev.filter((d) => d.type !== type), doc]);
    setDocError(null);
  };

  const handleValidateDocumentsAndSummarize = async () => {
    if (!selectedTx || !selectedCategory) return;
    const validation = validateUploadedDocuments(requiredEvidence, uploadedDocs);
    if (!validation.valid) {
      setDocError(validation.summary);
      appendMessage({
        sender: 'BOT',
        text: `Document validation failed — we cannot proceed until all mandatory documents are provided.\n**${validation.summary}**\nPlease upload the missing/corrected document(s) above and retry.`,
      });
      return;
    }

    setDocError(null);
    setIsThinking(true);
    try {
      const clarityAgent = agents.find((a) => a.id === 'merchant_clarity_agent');
      if (clarityAgent) {
        const previewDispute = {
          ...(disputes[0] ?? {}),
          id: `preview_${selectedTx.id}`,
          caseRef: 'PREVIEW',
          customerId,
          customerName: currentUser?.name ?? 'Customer',
          transactionId: selectedTx.id,
          tokenisedCard: selectedTx.tokenisedCard,
          maskedPan: selectedTx.maskedPan,
          network: selectedTx.network,
          amountInr: selectedTx.amountInr,
          transactionDate: selectedTx.transactionDate,
          raisedAt: settings.simulatedNowIso,
          merchantId: selectedTx.merchantId,
          merchantName: selectedTx.merchantName,
          merchantRegisteredName: selectedTx.merchantRegisteredName,
          merchantBrandName: selectedTx.merchantBrandName,
          merchantAddress: selectedTx.merchantAddress,
          mcc: selectedTx.mcc,
          terminalId: selectedTx.terminalId,
          paymentChannel: selectedTx.paymentChannel,
          merchantCity: selectedTx.merchantCity,
          merchantCategory: selectedTx.merchantCategory,
          rawDescriptor: selectedTx.rawDescriptor,
          category: selectedCategory,
          reasonCode: reasonCodeInfo?.code ?? 'PENDING',
          reasonCodeDescription: reasonCodeInfo?.desc ?? 'Pending review',
          state: 'RAISED' as const,
          cardInPossession,
          authMethod: selectedTx.authMethod,
          contactedMerchant: false,
          unrecognisedReason: statedReason,
          evidence: uploadedDocs,
          requiredEvidence,
          missingEvidence: [],
          rbiCompensationFlag: false,
          intakeChannel: 'CUSTOMER_APP' as const,
          notes: [],
          timeline: [],
        } as unknown as typeof disputes[number];
        const run = await agentRunner.runAgent({
          agent: clarityAgent,
          dispute: previewDispute,
          rules,
          settings,
          callbacks: { onUpdate: upsertAgentRun },
        });
        setActiveAgentRunId(run.id);
      }

      setPhase('VERIFICATION_SUMMARY');
      appendMessage({
        sender: 'BOT',
        text: 'All mandatory documents are validated. Please review the complete **Dispute Verification Summary** below and confirm whether you recognize this transaction:',
        widget: 'VERIFICATION_SUMMARY',
      });
    } finally {
      setIsThinking(false);
    }
  };

  const handleRecognitionDecision = (decision: 'RECOGNIZED' | 'NOT_RECOGNIZED') => {
    if (!selectedTx || !selectedCategory) return;

    const txTimeIst = formatTransactionTimeIst(selectedTx.transactionDate);
    const packetBase = {
      sentAt: settings.simulatedNowIso,
      agentRunId: activeAgentRunId,
      brandName: selectedTx.merchantBrandName ?? selectedTx.merchantName,
      registeredName:
        selectedTx.merchantRegisteredName ?? `${selectedTx.merchantName} Commerce Pvt. Ltd.`,
      rawDescriptor: selectedTx.rawDescriptor,
      address: selectedTx.merchantAddress ?? `${selectedTx.merchantCity}, India`,
      mcc: selectedTx.mcc ?? '5999',
      terminalId: selectedTx.terminalId ?? 'TID-ONLINE',
      paymentChannel: selectedTx.paymentChannel ?? selectedTx.authMethod.replace(/_/g, ' '),
      transactionDateIst: txTimeIst,
      transactionRefId: selectedTx.id,
      merchantCategory: selectedTx.merchantCategory,
      statedReason,
      cardInPossession,
      additionalDetails: `Category: ${CATEGORY_LABELS[selectedCategory]} | Docs validated: ${uploadedDocs.length}`,
    };

    if (decision === 'RECOGNIZED') {
      appendMessage({ sender: 'CUSTOMER', text: 'Recognized — I recognize this transaction.' });

      const created = raiseDispute({
        customerId,
        transactionId: selectedTx.id,
        merchantId: selectedTx.merchantId,
        amountInr: selectedTx.amountInr,
        transactionDate: selectedTx.transactionDate,
        category: selectedCategory,
        cardInPossession,
        contactedMerchant: false,
        unrecognisedReason: statedReason,
        intakeChannel: 'CUSTOMER_APP',
      });
      uploadedDocs.forEach((doc) => attachEvidenceToDispute(created.id, doc));
      attachClarityPacket(created.id, {
        ...packetBase,
        customerDecision: 'PENDING',
      });
      respondToClarityPacket(created.id, 'APPROVED_RECOGNISED');

      setPhase('COMPLETED');
      appendMessage({
        sender: 'BOT',
        text:
          selectedCategory === 'UNRECOGNISED' || selectedCategory === 'FRAUD_UNAUTHORISED'
            ? `Thank you for confirming! **${selectedTx.merchantName}** (${created.caseRef}) has been marked as **Recognized & Deflected** and logged in Clarity Agent Hub—no unauthorized dispute escalation is needed.`
            : `Got it—you recognize **${selectedTx.merchantName}**, so we won't escalate this as an unauthorized transaction (${created.caseRef} logged as Recognized). **Next steps:** For ${CATEGORY_LABELS[selectedCategory].toLowerCase()}, please retain your uploaded receipt/communication and allow 3–5 business days for merchant refund processing.`,
      });
      return;
    }

    // NOT_RECOGNIZED -> Automatically route to Dispute Operator workflow + Clarity Agent Hub
    appendMessage({
      sender: 'CUSTOMER',
      text: 'Not Recognized — Please escalate this dispute for investigation.',
    });

    const created = raiseDispute({
      customerId,
      transactionId: selectedTx.id,
      merchantId: selectedTx.merchantId,
      amountInr: selectedTx.amountInr,
      transactionDate: selectedTx.transactionDate,
      category: selectedCategory,
      cardInPossession,
      contactedMerchant: false,
      unrecognisedReason: statedReason,
      intakeChannel: 'CUSTOMER_APP',
    });
    uploadedDocs.forEach((doc) => attachEvidenceToDispute(created.id, doc));
    attachClarityPacket(created.id, {
      ...packetBase,
      customerDecision: 'PENDING',
    });
    respondToClarityPacket(created.id, 'REJECTED_DISPUTED');

    setPhase('COMPLETED');
    appendMessage({
      sender: 'BOT',
      text: `Dispute **${created.caseRef}** has been created and automatically routed to **Clarity Agent Hub** and the **Dispute Operator** queue with all transaction details, your responses, and ${uploadedDocs.length} validated document(s).`,
    });
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = inputText.trim();
    if (!raw || isThinking) return;
    setInputText('');
    appendMessage({ sender: 'CUSTOMER', text: raw });

    setIsThinking(true);
    try {
      await new Promise((r) => setTimeout(r, 180));
      const { intent, safeInput, blocked, blockReason } = detectCustomerIntent(raw);
      if (blocked) {
        appendMessage({ sender: 'BOT', text: blockReason ?? 'Input blocked by security guardrail.' });
        return;
      }

      if (phase === 'ASK_REASON' && selectedTx) {
        const inferred = inferDisputeCategory(safeInput);
        if (inferred) {
          handleChooseCategory(inferred, safeInput);
        } else {
          setStatedReason(safeInput);
          appendMessage({
            sender: 'BOT',
            text: 'Thanks for the details. Please also select the closest dispute category below so I can verify the exact mandatory documents:',
            widget: 'REASON_PICKER',
          });
        }
        return;
      }

      if (phase === 'ASK_DETAILS' && selectedTx && selectedCategory) {
        const lower = safeInput.toLowerCase();
        const possession: CardPossession = /\b(no|lost|stolen|missing)\b/.test(lower)
          ? 'NO'
          : /\b(yes|have|with me|wallet)\b/.test(lower)
          ? 'YES'
          : 'NOT_SURE';
        proceedToDocumentStep(selectedTx, selectedCategory, `${statedReason} — ${safeInput}`, possession);
        return;
      }

      if (intent === 'CHECK_STATUS') {
        appendMessage({ sender: 'BOT', text: formatDisputeStatusSummary(myDisputes, safeInput) });
        return;
      }

      if (intent === 'RAISE_DISPUTE') {
        startDisputeSelection();
        return;
      }

      appendMessage({
        sender: 'BOT',
        text: 'I can help you **raise a new dispute** (with guided document validation and merchant verification) or **check the status** of an existing dispute. What would you like to do?',
      });
    } finally {
      setIsThinking(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Left/Main Column: Simplified Customer Dashboard (Transaction History) */}
      <div className="lg:col-span-7 space-y-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-blue-800 text-white flex items-center justify-center">
              <CreditCard className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base font-bold text-slate-900">
                Welcome back, {currentUser?.name ?? 'Cardholder'}
              </h1>
              <p className="text-xs text-slate-500">
                {myTransactions.length} transactions on statement • Need help with a charge? Ask
                the AI Assistant.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setViewTab('TRANSACTIONS')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                viewTab === 'TRANSACTIONS'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              Transactions ({myTransactions.length})
            </button>
            <button
              type="button"
              onClick={() => setViewTab('DISPUTES')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                viewTab === 'DISPUTES'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              My Disputes ({myDisputes.length})
            </button>
          </div>
        </div>

        {viewTab === 'TRANSACTIONS' ? (
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900">Transaction History</h2>
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={txSearch}
                  onChange={(e) => setTxSearch(e.target.value)}
                  placeholder="Search merchant, city, or ID..."
                  className="w-full rounded-lg bg-slate-50 border border-slate-200 pl-8 pr-3 py-1.5 text-xs text-slate-900 focus:outline-none focus:border-blue-800"
                />
              </div>
            </div>

            <div className="divide-y divide-slate-100 max-h-[68vh] overflow-y-auto pr-1">
              {filteredTransactions.map((tx) => (
                <div
                  key={tx.id}
                  className="py-3 flex items-center justify-between gap-3 text-xs hover:bg-slate-50/70 rounded-lg px-2 transition-colors"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold text-slate-900">
                        {tx.merchantName}
                      </span>
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                        {tx.network} • {tx.authMethod.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {tx.merchantRegisteredName ?? tx.rawDescriptor} •{' '}
                      <span className="inline-flex items-center gap-0.5">
                        <MapPin className="w-3 h-3 inline" /> {tx.merchantCity}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 flex items-center gap-2">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {formatTransactionTimeIst(tx.transactionDate)}
                      </span>
                      <span className="font-mono">Ref: {tx.id}</span>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-sm font-bold text-slate-900 tabular-nums">
                      ₹{tx.amountInr.toLocaleString('en-IN')}
                    </div>
                    <div className="text-[10px] text-slate-400">INR</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-3 max-h-[72vh] overflow-y-auto pr-1">
            {myDisputes.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
                No disputes on file. Use the AI Dispute Assistant on the right if you need to raise
                a dispute.
              </div>
            ) : (
              myDisputes.map((d) => (
                <div
                  key={d.id}
                  className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5 shadow-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-xs font-mono font-semibold text-blue-800">
                        {d.caseRef}
                      </span>
                      <div className="text-sm font-bold text-slate-900">
                        {d.merchantName} — ₹{d.amountInr.toLocaleString('en-IN')}
                      </div>
                    </div>
                    <StatusBadge state={d.state} />
                  </div>
                  <div className="text-xs text-slate-600">{d.unrecognisedReason}</div>
                  <DisputeTimeline dispute={d} />
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Right Column: Interactive Agentic AI Dispute Chatbot */}
      <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white shadow-sm flex flex-col h-[78vh] lg:sticky lg:top-16 overflow-hidden">
        {/* Chat Header */}
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-800 text-white flex items-center justify-center">
              <Bot className="w-4 h-4" />
            </div>
            <div>
              <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                Agentic AI Dispute Assistant
                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px]">
                  <Sparkles className="w-2.5 h-2.5" /> Live
                </span>
              </div>
              <div className="text-[11px] text-slate-500">
                Phase: <span className="font-semibold">{phase.replace(/_/g, ' ')}</span>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={resetChatWorkflow}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-medium text-slate-600"
            title="Start a new conversation"
          >
            <RotateCcw className="w-3 h-3" /> New Chat
          </button>
        </div>

        {/* Quick Intent Bar */}
        {phase === 'IDLE' && (
          <div className="px-3 py-2 border-b border-slate-100 bg-slate-50/60 flex flex-wrap gap-1.5 shrink-0">
            <button
              type="button"
              onClick={startDisputeSelection}
              className="px-2.5 py-1 rounded-full bg-blue-800 hover:bg-blue-900 text-white text-[11px] font-semibold transition-colors"
            >
              + Raise a Dispute
            </button>
            <button
              type="button"
              onClick={() => {
                appendMessage({ sender: 'CUSTOMER', text: 'Check my dispute status' });
                appendMessage({
                  sender: 'BOT',
                  text: formatDisputeStatusSummary(myDisputes, 'status'),
                });
              }}
              className="px-2.5 py-1 rounded-full bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-medium"
            >
              Check Dispute Status
            </button>
          </div>
        )}

        {/* Messages Feed */}
        <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex flex-col ${m.sender === 'CUSTOMER' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[92%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-line ${
                  m.sender === 'CUSTOMER'
                    ? 'bg-blue-800 text-white'
                    : 'bg-slate-50 border border-slate-200 text-slate-800'
                }`}
              >
                {m.text}
              </div>

              {/* Interactive Inline Widgets */}
              {m.sender === 'BOT' && m.widget === 'TX_PICKER' && phase === 'SELECT_TRANSACTION' && (
                <div className="mt-2 w-full space-y-1.5 max-h-56 overflow-y-auto pr-1">
                  {myTransactions.map((tx) => (
                    <button
                      key={tx.id}
                      type="button"
                      onClick={() => handleSelectTransaction(tx)}
                      className="w-full text-left rounded-lg border border-slate-200 bg-white hover:border-blue-600 hover:bg-blue-50/40 p-2.5 transition-colors flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 truncate">
                          {tx.merchantName}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {formatTransactionTimeIst(tx.transactionDate)} • {tx.merchantCity}
                        </div>
                      </div>
                      <span className="font-bold text-blue-800 shrink-0 tabular-nums">
                        ₹{tx.amountInr.toLocaleString('en-IN')}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {m.sender === 'BOT' && m.widget === 'REASON_PICKER' && phase === 'ASK_REASON' && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {(Object.keys(CATEGORY_LABELS) as DisputeCategory[]).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => handleChooseCategory(cat)}
                      className="px-2.5 py-1 rounded-full bg-white hover:bg-blue-50 border border-slate-200 hover:border-blue-600 text-[11px] font-medium text-slate-700 transition-colors"
                    >
                      {CATEGORY_LABELS[cat]}
                    </button>
                  ))}
                </div>
              )}

              {m.sender === 'BOT' && m.widget === 'POSSESSION_PICKER' && phase === 'ASK_DETAILS' && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {(
                    [
                      ['YES', 'Yes — Card in Possession'],
                      ['NO', 'No — Card Lost / Stolen'],
                      ['NOT_SURE', 'Not Sure'],
                    ] as [CardPossession, string][]
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => handleChoosePossession(val)}
                      className="px-3 py-1.5 rounded-lg bg-white hover:bg-blue-50 border border-slate-200 hover:border-blue-600 text-[11px] font-semibold text-slate-800"
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}

              {m.sender === 'BOT' && m.widget === 'DOC_UPLOADER' && phase === 'UPLOAD_DOCUMENTS' && (
                <div className="mt-2 w-full rounded-lg border border-slate-200 bg-white p-3 space-y-2.5 text-xs">
                  {requiredEvidence.map((evType) => {
                    const existing = uploadedDocs.find((d) => d.type === evType && d.verified);
                    return (
                      <div
                        key={evType}
                        className="rounded-md border border-slate-200 bg-slate-50 p-2 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                            {existing ? (
                              <FileCheck2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            ) : (
                              <Upload className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                            )}
                            {EVIDENCE_LABELS[evType]}
                          </div>
                          {existing && (
                            <div className="text-[11px] text-emerald-700 truncate">
                              Uploaded: {existing.name}
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <label className="cursor-pointer px-2 py-1 rounded bg-white border border-slate-300 hover:bg-slate-100 text-[11px] font-medium text-slate-700">
                            Upload File
                            <input
                              type="file"
                              className="hidden"
                              onChange={(e) =>
                                handleRealFileUpload(evType, e.target.files?.[0] ?? null)
                              }
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() => handleSyntheticDocAttach(evType)}
                            className="px-2 py-1 rounded bg-blue-50 hover:bg-blue-100 border border-blue-200 text-[11px] font-medium text-blue-800"
                          >
                            + Sample
                          </button>
                        </div>
                      </div>
                    );
                  })}

                  {docError && (
                    <div className="rounded-md bg-red-50 border border-red-200 px-2.5 py-1.5 text-[11px] text-red-700 flex items-start gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{docError}</span>
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={isThinking}
                    onClick={handleValidateDocumentsAndSummarize}
                    className="w-full py-2 rounded-lg bg-blue-800 hover:bg-blue-900 disabled:opacity-50 text-xs font-semibold text-white flex items-center justify-center gap-1.5"
                  >
                    {isThinking ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" /> Validating &amp; Running
                        Clarity Agent...
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="w-3.5 h-3.5" /> Validate &amp; Continue
                      </>
                    )}
                  </button>
                </div>
              )}

              {m.sender === 'BOT' &&
                m.widget === 'VERIFICATION_SUMMARY' &&
                phase === 'VERIFICATION_SUMMARY' &&
                selectedTx &&
                selectedCategory && (
                  <div className="mt-2 w-full rounded-xl border border-blue-200 bg-white p-3.5 space-y-3 text-xs shadow-xs">
                    <div className="font-bold text-slate-900 flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-blue-800" />
                      Dispute Verification Summary
                    </div>

                    <div className="rounded-lg bg-slate-50 border border-slate-200 p-2.5 space-y-1">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        Transaction Details
                      </div>
                      <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
                        <div>
                          <span className="text-slate-500">Brand Name:</span>{' '}
                          <strong className="text-slate-900">
                            {selectedTx.merchantBrandName ?? selectedTx.merchantName}
                          </strong>
                        </div>
                        <div>
                          <span className="text-slate-500">Registered Name:</span>{' '}
                          <strong className="text-slate-900">
                            {selectedTx.merchantRegisteredName ?? selectedTx.rawDescriptor}
                          </strong>
                        </div>
                        <div>
                          <span className="text-slate-500">Amount:</span>{' '}
                          <strong className="text-slate-900">
                            ₹{selectedTx.amountInr.toLocaleString('en-IN')} INR
                          </strong>
                        </div>
                        <div>
                          <span className="text-slate-500">Date &amp; Time:</span>{' '}
                          <strong className="text-slate-900">
                            {formatTransactionTimeIst(selectedTx.transactionDate)}
                          </strong>
                        </div>
                        <div>
                          <span className="text-slate-500">Location:</span>{' '}
                          <strong className="text-slate-900">
                            {selectedTx.merchantAddress ?? selectedTx.merchantCity}
                          </strong>
                        </div>
                        <div>
                          <span className="text-slate-500">Ref ID:</span>{' '}
                          <strong className="font-mono text-slate-900">{selectedTx.id}</strong>
                        </div>
                        <div>
                          <span className="text-slate-500">Category / MCC:</span>{' '}
                          <strong className="text-slate-900">
                            {selectedTx.merchantCategory} ({selectedTx.mcc ?? '5999'})
                          </strong>
                        </div>
                        <div>
                          <span className="text-slate-500">Channel:</span>{' '}
                          <strong className="text-slate-900">
                            {selectedTx.paymentChannel ?? selectedTx.authMethod.replace(/_/g, ' ')}
                          </strong>
                        </div>
                      </div>
                    </div>

                    <div className="rounded-lg bg-slate-50 border border-slate-200 p-2.5 space-y-1">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        Dispute &amp; Document Details
                      </div>
                      <div className="text-[11px] text-slate-700 space-y-0.5">
                        <div>
                          <strong>Category:</strong> {CATEGORY_LABELS[selectedCategory]}
                        </div>
                        <div>
                          <strong>Stated Reason:</strong> {statedReason}
                        </div>
                        <div>
                          <strong>Card in Possession:</strong> {cardInPossession}
                        </div>
                        <div>
                          <strong>Uploaded Documents ({uploadedDocs.length}):</strong>{' '}
                          {uploadedDocs.map((d) => d.name).join(', ')}
                        </div>
                        <div className="text-emerald-700 font-semibold">
                          Document Status: All Mandatory Documents Validated ✓
                        </div>
                      </div>
                    </div>

                    <div className="pt-1 space-y-2">
                      <div className="font-semibold text-slate-900">
                        Do you recognize this transaction?
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => handleRecognitionDecision('RECOGNIZED')}
                          className="py-2 px-3 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-xs flex items-center justify-center gap-1.5"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Recognized
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRecognitionDecision('NOT_RECOGNIZED')}
                          className="py-2 px-3 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold text-xs flex items-center justify-center gap-1.5"
                        >
                          <XCircle className="w-3.5 h-3.5" /> Not Recognized
                        </button>
                      </div>
                    </div>
                  </div>
                )}
            </div>
          ))}

          {isThinking && (
            <div className="flex items-center gap-2 text-xs text-slate-500 px-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-800" />
              Agent is analyzing your request...
            </div>
          )}
          <div ref={chatEndRef} />
        </div>

        {/* Chat Input */}
        <form
          onSubmit={handleSendChat}
          className="p-3 border-t border-slate-200 bg-white flex items-center gap-2 shrink-0"
        >
          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder="Ask to raise a dispute or check status..."
            className="flex-1 rounded-lg bg-slate-50 border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-blue-800"
          />
          <button
            type="submit"
            disabled={!inputText.trim() || isThinking}
            className="px-3.5 py-2 rounded-lg bg-blue-800 hover:bg-blue-900 disabled:opacity-40 text-xs font-semibold text-white inline-flex items-center gap-1.5"
          >
            <Send className="w-3.5 h-3.5" /> Send
          </button>
        </form>
      </div>
    </div>
  );
};
