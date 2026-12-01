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
import { ActionButton, CardWrapper, PillTabs } from '../../components/ui';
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

  const hasText = inputText.trim().length > 0;

  return (
    <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-4 lg:h-[calc(100vh-5.5rem)] items-stretch">
      {/* Left Column (~60%): Welcome Card + Transaction History / My Disputes */}
      <div className="lg:col-span-7 flex flex-col gap-4 min-h-0 lg:h-full">
        <CardWrapper className="shrink-0 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#7C3AED] text-white flex items-center justify-center shrink-0 shadow-sm shadow-[#7C3AED]/25">
              <CreditCard className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base font-bold text-[#1E1B3A] dark:text-[#F5F3FF] truncate">
                Welcome back, {currentUser?.name ?? 'Cardholder'}
              </h1>
              <p className="text-xs text-[#7A7596] dark:text-[#A199C2] truncate">
                {myTransactions.length} transactions on statement • Ask the AI Assistant for help.
              </p>
            </div>
          </div>

          <PillTabs
            active={viewTab}
            onChange={setViewTab}
            tabs={[
              { id: 'TRANSACTIONS', label: `Transactions (${myTransactions.length})` },
              { id: 'DISPUTES', label: `My Disputes (${myDisputes.length})` },
            ]}
          />
        </CardWrapper>

        {viewTab === 'TRANSACTIONS' ? (
          <CardWrapper className="flex-1 min-h-0 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
              <h2 className="text-sm font-bold text-[#1E1B3A] dark:text-[#F5F3FF]">
                Transaction History
              </h2>
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-[#7A7596] absolute left-3 top-2.5" />
                <input
                  type="text"
                  aria-label="Search transactions"
                  value={txSearch}
                  onChange={(e) => setTxSearch(e.target.value)}
                  placeholder="Search merchant, city, or ID..."
                  className="w-full rounded-xl bg-[#FAF9FF] dark:bg-[#0F0C1F] border border-[#E4DFFC] dark:border-[#3C336B] pl-8 pr-3 py-1.5 text-xs text-[#1E1B3A] dark:text-[#F5F3FF] focus:outline-none focus:border-[#7C3AED]"
                />
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto space-y-2 pr-1">
              {filteredTransactions.map((tx) => {
                const isSelected = selectedTx?.id === tx.id;
                return (
                  <div
                    key={tx.id}
                    className={`rounded-xl border p-3 flex items-center justify-between gap-3 text-xs transition-colors ${
                      isSelected
                        ? 'border-[#E4DFFC] dark:border-[#2B244D] border-l-4 border-l-[#7C3AED] bg-[#F5F3FF]/80 dark:bg-[#221B42]'
                        : 'border-[#E4DFFC] dark:border-[#2B244D] bg-white dark:bg-[#16132B] hover:bg-[#F5F3FF] dark:hover:bg-[#201B3D]'
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-bold text-[#1E1B3A] dark:text-[#F5F3FF]">
                          {tx.merchantName}
                        </span>
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white dark:bg-[#110E22] text-[#4B4766] dark:text-[#D6D1EB] border border-[#E4DFFC] dark:border-[#3C336B]">
                          {tx.network} • {tx.authMethod.replace(/_/g, ' ')}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#4B4766] dark:text-[#D6D1EB] flex items-center gap-1.5 flex-wrap">
                        <span className="truncate">
                          {tx.merchantRegisteredName ?? tx.rawDescriptor}
                        </span>
                        <span className="text-[#7A7596]">•</span>
                        <span className="inline-flex items-center gap-0.5 text-[#7A7596] dark:text-[#A199C2]">
                          <MapPin className="w-3 h-3 shrink-0" /> {tx.merchantCity}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#7A7596] dark:text-[#A199C2] flex items-center gap-2 flex-wrap">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {formatTransactionTimeIst(tx.transactionDate)}
                        </span>
                        <span className="font-mono">Ref: {tx.id}</span>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-bold text-[#1E1B3A] dark:text-[#F5F3FF] tabular-nums">
                        ₹{tx.amountInr.toLocaleString('en-IN')}
                      </div>
                      <div className="text-[10px] font-medium text-[#7A7596] dark:text-[#A199C2]">
                        INR
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </CardWrapper>
        ) : (
          <div className="flex-1 min-h-0 overflow-y-auto space-y-3 pr-1">
            {myDisputes.length === 0 ? (
              <CardWrapper className="p-8 text-center text-xs text-[#7A7596]">
                No disputes on file. Use the AI Dispute Assistant on the right if you need to raise
                a dispute.
              </CardWrapper>
            ) : (
              myDisputes.map((d) => (
                <CardWrapper key={d.id} className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-xs font-mono font-semibold text-[#7C3AED] dark:text-[#C4B5FD]">
                        {d.caseRef}
                      </span>
                      <div className="text-sm font-bold text-[#1E1B3A] dark:text-[#F5F3FF]">
                        {d.merchantName} — ₹{d.amountInr.toLocaleString('en-IN')}
                      </div>
                    </div>
                    <StatusBadge state={d.state} />
                  </div>
                  <div className="text-xs text-[#4B4766] dark:text-[#D6D1EB]">
                    {d.unrecognisedReason}
                  </div>
                  <DisputeTimeline dispute={d} />
                </CardWrapper>
              ))
            )}
          </div>
        )}
      </div>

      {/* Right Column (~40%): Equal-Height Agentic AI Dispute Assistant */}
      <div className="lg:col-span-5 rounded-2xl border border-[#E4DFFC] dark:border-[#2B244D] bg-white dark:bg-[#16132B] shadow-[0_8px_28px_rgba(124,58,237,0.06)] flex flex-col h-[540px] lg:h-full min-h-0 overflow-hidden">
        {/* Chat Header */}
        <div className="px-4 py-3 border-b border-[#E4DFFC] dark:border-[#2B244D] bg-[#FAF9FF] dark:bg-[#110E22] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#7C3AED] text-white flex items-center justify-center shrink-0 shadow-xs">
              <Bot className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-[#1E1B3A] dark:text-[#F5F3FF] flex items-center gap-1.5 flex-wrap">
                <span className="truncate">Agentic AI Dispute Assistant</span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#ECFDF5] dark:bg-[#0E241E] text-[#059669] dark:text-[#6EE7B7] border border-emerald-200 dark:border-[#1F5948] text-[10px] font-semibold">
                  <Sparkles className="w-2.5 h-2.5" /> Live
                </span>
              </div>
              <div className="mt-0.5 flex items-center gap-1.5">
                <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#F5F3FF] dark:bg-[#221B42] text-[#6D28D9] dark:text-[#C4B5FD] border border-[#DDD6FE] dark:border-[#4C3B8F] text-[10px] font-semibold">
                  Phase: {phase.replace(/_/g, ' ')}
                </span>
              </div>
            </div>
          </div>
          <ActionButton
            type="button"
            variant="secondary"
            onClick={resetChatWorkflow}
            className="!px-2.5 !py-1 !text-[11px] shrink-0"
            aria-label="Start a new chat"
          >
            <RotateCcw className="w-3 h-3" /> New Chat
          </ActionButton>
        </div>

        {/* Quick Action Row */}
        {phase === 'IDLE' && (
          <div className="px-3.5 py-2.5 border-b border-[#E4DFFC] dark:border-[#2B244D] bg-[#FAF9FF]/70 dark:bg-[#110E22]/70 flex flex-wrap gap-2 shrink-0">
            <ActionButton
              type="button"
              variant="primary"
              onClick={startDisputeSelection}
              className="!px-3 !py-1.5 !text-[11px]"
            >
              + Raise a Dispute
            </ActionButton>
            <ActionButton
              type="button"
              variant="secondary"
              onClick={() => {
                appendMessage({ sender: 'CUSTOMER', text: 'Check my dispute status' });
                appendMessage({
                  sender: 'BOT',
                  text: formatDisputeStatusSummary(myDisputes, 'status'),
                });
              }}
              className="!px-3 !py-1.5 !text-[11px]"
            >
              Check Dispute Status
            </ActionButton>
          </div>
        )}

        {/* Scrollable Chat Messages Area */}
        <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-3">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex flex-col ${m.sender === 'CUSTOMER' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`flex items-start gap-2 max-w-[92%] ${
                  m.sender === 'CUSTOMER' ? 'flex-row-reverse' : 'flex-row'
                }`}
              >
                {m.sender === 'BOT' && (
                  <div
                    className="w-6 h-6 rounded-full bg-[#F5F3FF] dark:bg-[#221B42] border border-[#DDD6FE] dark:border-[#4C3B8F] text-[#7C3AED] dark:text-[#C4B5FD] flex items-center justify-center shrink-0 mt-0.5"
                    aria-hidden="true"
                  >
                    <Bot className="w-3.5 h-3.5" />
                  </div>
                )}
                <div
                  className={`rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-line ${
                    m.sender === 'CUSTOMER'
                      ? 'bg-[#7C3AED] text-white'
                      : 'bg-[#FAF9FF] dark:bg-[#110E22] border border-[#E4DFFC] dark:border-[#2B244D] text-[#1E1B3A] dark:text-[#F5F3FF]'
                  }`}
                >
                  {m.text}
                </div>
              </div>

              {/* Inline Widgets */}
              {m.sender === 'BOT' && m.widget === 'TX_PICKER' && phase === 'SELECT_TRANSACTION' && (
                <div className="mt-2 w-full space-y-1.5 max-h-56 overflow-y-auto pr-1">
                  {myTransactions.map((tx) => (
                    <button
                      key={tx.id}
                      type="button"
                      onClick={() => handleSelectTransaction(tx)}
                      className="w-full text-left rounded-xl border border-[#E4DFFC] dark:border-[#2B244D] bg-white dark:bg-[#16132B] hover:border-[#7C3AED] hover:bg-[#F5F3FF] dark:hover:bg-[#201B3D] p-2.5 transition-colors flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-[#1E1B3A] dark:text-[#F5F3FF] truncate">
                          {tx.merchantName}
                        </div>
                        <div className="text-[11px] text-[#7A7596] dark:text-[#A199C2] truncate">
                          {formatTransactionTimeIst(tx.transactionDate)} • {tx.merchantCity}
                        </div>
                      </div>
                      <span className="font-bold text-[#7C3AED] dark:text-[#C4B5FD] shrink-0 tabular-nums">
                        ₹{tx.amountInr.toLocaleString('en-IN')}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {m.sender === 'BOT' && m.widget === 'REASON_PICKER' && phase === 'ASK_REASON' && (
                <div className="mt-2 flex flex-wrap gap-1.5 pl-8">
                  {(Object.keys(CATEGORY_LABELS) as DisputeCategory[]).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => handleChooseCategory(cat)}
                      className="px-3 py-1 rounded-full bg-white dark:bg-[#16132B] hover:bg-[#F5F3FF] dark:hover:bg-[#201B3D] border border-[#E4DFFC] dark:border-[#2B244D] hover:border-[#7C3AED] text-[11px] font-medium text-[#4B4766] dark:text-[#D6D1EB] transition-colors"
                    >
                      {CATEGORY_LABELS[cat]}
                    </button>
                  ))}
                </div>
              )}

              {m.sender === 'BOT' && m.widget === 'POSSESSION_PICKER' && phase === 'ASK_DETAILS' && (
                <div className="mt-2 flex flex-wrap gap-1.5 pl-8">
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
                      className="px-3 py-1.5 rounded-full bg-white dark:bg-[#16132B] hover:bg-[#F5F3FF] dark:hover:bg-[#201B3D] border border-[#E4DFFC] dark:border-[#2B244D] hover:border-[#7C3AED] text-[11px] font-semibold text-[#1E1B3A] dark:text-[#F5F3FF]"
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}

              {m.sender === 'BOT' && m.widget === 'DOC_UPLOADER' && phase === 'UPLOAD_DOCUMENTS' && (
                <div className="mt-2 w-full rounded-2xl border border-[#E4DFFC] dark:border-[#2B244D] bg-white dark:bg-[#16132B] p-3 space-y-2.5 text-xs">
                  {requiredEvidence.map((evType) => {
                    const existing = uploadedDocs.find((d) => d.type === evType && d.verified);
                    return (
                      <div
                        key={evType}
                        className="rounded-xl border border-[#E4DFFC] dark:border-[#2B244D] bg-[#FAF9FF] dark:bg-[#110E22] p-2.5 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-[#1E1B3A] dark:text-[#F5F3FF] flex items-center gap-1.5">
                            {existing ? (
                              <FileCheck2 className="w-3.5 h-3.5 text-[#059669] shrink-0" />
                            ) : (
                              <Upload className="w-3.5 h-3.5 text-[#B45309] shrink-0" />
                            )}
                            {EVIDENCE_LABELS[evType]}
                          </div>
                          {existing && (
                            <div className="text-[11px] text-[#059669] dark:text-[#6EE7B7] truncate">
                              Uploaded: {existing.name}
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <label className="cursor-pointer px-2.5 py-1 rounded-full bg-white dark:bg-[#201B3D] border border-[#E4DFFC] dark:border-[#3C336B] hover:bg-[#F5F3FF] text-[11px] font-medium text-[#4B4766] dark:text-[#D6D1EB]">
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
                            className="px-2.5 py-1 rounded-full bg-[#F5F3FF] dark:bg-[#221B42] hover:bg-[#EDE9FE] border border-[#DDD6FE] dark:border-[#4C3B8F] text-[11px] font-semibold text-[#7C3AED] dark:text-[#C4B5FD]"
                          >
                            + Sample
                          </button>
                        </div>
                      </div>
                    );
                  })}

                  {docError && (
                    <div className="rounded-xl bg-[#FEF2F2] dark:bg-[#291519] border border-red-200 dark:border-[#6E2832] px-2.5 py-1.5 text-[11px] text-[#DC2626] dark:text-[#FCA5A5] flex items-start gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{docError}</span>
                    </div>
                  )}

                  <ActionButton
                    type="button"
                    variant="primary"
                    disabled={isThinking}
                    onClick={handleValidateDocumentsAndSummarize}
                    className="w-full"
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
                  </ActionButton>
                </div>
              )}

              {m.sender === 'BOT' &&
                m.widget === 'VERIFICATION_SUMMARY' &&
                phase === 'VERIFICATION_SUMMARY' &&
                selectedTx &&
                selectedCategory && (
                  <div className="mt-2 w-full rounded-2xl border border-[#DDD6FE] dark:border-[#4C3B8F] bg-white dark:bg-[#16132B] p-3.5 space-y-3 text-xs shadow-xs">
                    <div className="font-bold text-[#1E1B3A] dark:text-[#F5F3FF] flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-[#7C3AED] dark:text-[#C4B5FD]" />
                      Dispute Verification Summary
                    </div>

                    <div className="rounded-xl bg-[#FAF9FF] dark:bg-[#110E22] border border-[#E4DFFC] dark:border-[#2B244D] p-2.5 space-y-1">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-[#7A7596]">
                        Transaction Details
                      </div>
                      <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-[#4B4766] dark:text-[#D6D1EB]">
                        <div>
                          <span className="text-[#7A7596]">Brand Name:</span>{' '}
                          <strong className="text-[#1E1B3A] dark:text-[#F5F3FF]">
                            {selectedTx.merchantBrandName ?? selectedTx.merchantName}
                          </strong>
                        </div>
                        <div>
                          <span className="text-[#7A7596]">Registered Name:</span>{' '}
                          <strong className="text-[#1E1B3A] dark:text-[#F5F3FF]">
                            {selectedTx.merchantRegisteredName ?? selectedTx.rawDescriptor}
                          </strong>
                        </div>
                        <div>
                          <span className="text-[#7A7596]">Amount:</span>{' '}
                          <strong className="text-[#1E1B3A] dark:text-[#F5F3FF]">
                            ₹{selectedTx.amountInr.toLocaleString('en-IN')} INR
                          </strong>
                        </div>
                        <div>
                          <span className="text-[#7A7596]">Date &amp; Time:</span>{' '}
                          <strong className="text-[#1E1B3A] dark:text-[#F5F3FF]">
                            {formatTransactionTimeIst(selectedTx.transactionDate)}
                          </strong>
                        </div>
                        <div>
                          <span className="text-[#7A7596]">Location:</span>{' '}
                          <strong className="text-[#1E1B3A] dark:text-[#F5F3FF]">
                            {selectedTx.merchantAddress ?? selectedTx.merchantCity}
                          </strong>
                        </div>
                        <div>
                          <span className="text-[#7A7596]">Ref ID:</span>{' '}
                          <strong className="font-mono text-[#1E1B3A] dark:text-[#F5F3FF]">
                            {selectedTx.id}
                          </strong>
                        </div>
                        <div>
                          <span className="text-[#7A7596]">Category / MCC:</span>{' '}
                          <strong className="text-[#1E1B3A] dark:text-[#F5F3FF]">
                            {selectedTx.merchantCategory} ({selectedTx.mcc ?? '5999'})
                          </strong>
                        </div>
                        <div>
                          <span className="text-[#7A7596]">Channel:</span>{' '}
                          <strong className="text-[#1E1B3A] dark:text-[#F5F3FF]">
                            {selectedTx.paymentChannel ?? selectedTx.authMethod.replace(/_/g, ' ')}
                          </strong>
                        </div>
                      </div>
                    </div>

                    <div className="rounded-xl bg-[#FAF9FF] dark:bg-[#110E22] border border-[#E4DFFC] dark:border-[#2B244D] p-2.5 space-y-1">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-[#7A7596]">
                        Dispute &amp; Document Details
                      </div>
                      <div className="text-[11px] text-[#4B4766] dark:text-[#D6D1EB] space-y-0.5">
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
                        <div className="text-[#059669] dark:text-[#6EE7B7] font-semibold">
                          Document Status: All Mandatory Documents Validated ✓
                        </div>
                      </div>
                    </div>

                    <div className="pt-1 space-y-2">
                      <div className="font-semibold text-[#1E1B3A] dark:text-[#F5F3FF]">
                        Do you recognize this transaction?
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <ActionButton
                          type="button"
                          variant="success"
                          onClick={() => handleRecognitionDecision('RECOGNIZED')}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Recognized
                        </ActionButton>
                        <ActionButton
                          type="button"
                          variant="danger"
                          onClick={() => handleRecognitionDecision('NOT_RECOGNIZED')}
                        >
                          <XCircle className="w-3.5 h-3.5" /> Not Recognized
                        </ActionButton>
                      </div>
                    </div>
                  </div>
                )}
            </div>
          ))}

          {isThinking && (
            <div className="flex items-center gap-2 text-xs text-[#7A7596] px-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#7C3AED]" />
              Agent is analyzing your request...
            </div>
          )}
          <div ref={chatEndRef} />
        </div>

        {/* Bottom-Pinned Chat Input */}
        <form
          onSubmit={handleSendChat}
          className="p-3 border-t border-[#E4DFFC] dark:border-[#2B244D] bg-[#FAF9FF] dark:bg-[#110E22] flex items-center gap-2 shrink-0"
        >
          <input
            type="text"
            aria-label="Message AI Dispute Assistant"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder="Ask to raise a dispute or check status..."
            className="flex-1 rounded-xl bg-white dark:bg-[#0F0C1F] border border-[#E4DFFC] dark:border-[#3C336B] px-3 py-2 text-xs text-[#1E1B3A] dark:text-[#F5F3FF] focus:outline-none focus:border-[#7C3AED]"
          />
          <button
            type="submit"
            disabled={!hasText || isThinking}
            className={`px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
              hasText && !isThinking
                ? 'bg-[#7C3AED] hover:bg-[#6D28D9] text-white shadow-sm shadow-[#7C3AED]/25'
                : 'bg-[#EDE9FE] dark:bg-[#221B42] text-[#7A7596] dark:text-[#A199C2] border border-[#DDD6FE] dark:border-[#3C336B] cursor-not-allowed'
            }`}
          >
            <Send className="w-3.5 h-3.5" /> Send
          </button>
        </form>
      </div>
    </div>
  );
};
