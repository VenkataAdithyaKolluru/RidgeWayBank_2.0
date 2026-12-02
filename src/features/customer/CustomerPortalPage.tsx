import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  Maximize2,
  Minimize2,
  Trash2,
  Headphones,
  BookmarkCheck,
} from 'lucide-react';
import { useAppStore } from '../../state/useAppStore';
import { agentRunner } from '../../services/agentRunner';
import { cardPlatformService } from '../../services/cardPlatform';
import { StatusBadge } from '../../components/StatusBadge';
import { DisputeTimeline } from '../../components/DisputeTimeline';
import { AgentReasoningToggle } from '../../components/InlineAgentStatus';
import { ActionButton, CardWrapper, PillTabs } from '../../components/ui';
import {
  CATEGORY_LABELS,
  CUSTOMER_FRIENDLY_STATUS,
  EVIDENCE_LABELS,
  clearClaritySession,
  detectCustomerIntent,
  enrichMerchantDetails,
  formatDisputeStatusSummary,
  formatTransactionTimeIst,
  getMandatoryDocumentsForDispute,
  inferDisputeCategory,
  restoreClaritySession,
  saveClaritySession,
  searchCustomerTransactions,
  validateSingleDocumentFile,
  validateUploadedDocuments,
  verifyTransactionEligibility,
  type CustomerChatIntent,
  type CustomerWorkflowPhase,
} from '../../services/customerAgentWorkflow';
import type {
  CardPossession,
  Dispute,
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
  widget?:
    | 'TX_PICKER'
    | 'MERCHANT_CLARITY'
    | 'RECOGNIZED_FOLLOWUP'
    | 'REASON_PICKER'
    | 'POSSESSION_PICKER'
    | 'DOC_UPLOADER'
    | 'VERIFICATION_SUMMARY'
    | 'HUMAN_HANDOFF';
}

export const CustomerPortalPage: React.FC = () => {
  const {
    currentUser,
    transactions,
    disputes,
    merchants,
    agents,
    rules,
    settings,
    customerUpdates,
    upsertAgentRun,
    raiseDispute,
    attachEvidenceToDispute,
    attachClarityPacket,
    respondToClarityPacket,
    deflectByMerchantClarity,
    withdrawDispute,
  } = useAppStore();

  const [withdrawConfirmDispute, setWithdrawConfirmDispute] = useState<Dispute | null>(null);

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

  // Clarity AI Assistant Supervisor State
  const [isExpanded, setIsExpanded] = useState(false);
  const [phase, setPhase] = useState<CustomerWorkflowPhase>('IDLE');
  const [activeIntent, setActiveIntent] = useState<CustomerChatIntent>('GENERAL_DISPUTE_GUIDANCE');
  const [inputText, setInputText] = useState('');
  const [isThinking, setIsThinking] = useState(false);
  const [matchedTxList, setMatchedTxList] = useState<Transaction[]>([]);
  const [selectedTx, setSelectedTx] = useState<Transaction | null>(null);
  const [activeDisputeId, setActiveDisputeId] = useState<string | null>(null);
  const [merchantRecognition, setMerchantRecognition] = useState<
    'PENDING' | 'RECOGNIZED' | 'NOT_RECOGNIZED' | 'UNSURE'
  >('PENDING');
  const [selectedCategory, setSelectedCategory] = useState<DisputeCategory | null>(null);
  const [statedReason, setStatedReason] = useState('');
  const [cardInPossession, setCardInPossession] = useState<CardPossession>('YES');
  const [requiredEvidence, setRequiredEvidence] = useState<EvidenceType[]>([]);
  const [reasonCodeInfo, setReasonCodeInfo] = useState<{
    code: string;
    desc: string;
    windowDays: number;
  } | null>(null);
  const [uploadedDocs, setUploadedDocs] = useState<EvidenceItem[]>([]);
  const [unavailableDocReason, setUnavailableDocReason] = useState('');
  const [docError, setDocError] = useState<string | null>(null);
  const [fraudSignals, setFraudSignals] = useState<string[]>([]);
  const [activeAgentRunId, setActiveAgentRunId] = useState<string | undefined>(undefined);
  const [hasSavedSession, setHasSavedSession] = useState(false);

  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    const pendingActionDisputes = disputes.filter(
      (d) => d.customerId === customerId && d.state === 'AWAITING_CUSTOMER_INFO'
    ).length;
    const saved = restoreClaritySession(customerId);
    const introExtra =
      pendingActionDisputes > 0
        ? ` You have ${pendingActionDisputes} dispute(s) awaiting your information or documents.`
        : '';
    const savedExtra =
      saved && saved.phase !== 'IDLE' && saved.phase !== 'COMPLETED'
        ? ' You also have an unfinished dispute draft saved — click "Continue Previous Dispute" to resume.'
        : '';
    return [
      {
        id: 'msg_welcome',
        sender: 'BOT',
        text: `Hi ${currentUser?.name?.split(' ')[0] ?? 'there'}! I'm **Clarity AI Assistant**. I can help you identify transactions, prevent unnecessary disputes, validate documents, track status or temporary credit, or connect you with a human specialist.${introExtra}${savedExtra}`,
        timestamp: 'Now',
      },
    ];
  });

  useEffect(() => {
    const saved = restoreClaritySession(customerId);
    setHasSavedSession(Boolean(saved && saved.phase !== 'IDLE' && saved.phase !== 'COMPLETED'));
  }, [customerId]);

  useEffect(() => {
    if (phase !== 'IDLE' && phase !== 'COMPLETED') {
      saveClaritySession({
        customerId,
        phase,
        intent: activeIntent,
        selectedTxId: selectedTx?.id ?? null,
        activeDisputeId,
        selectedCategory,
        statedReason,
        cardInPossession,
        merchantRecognition,
        uploadedDocs,
        unavailableDocReason,
        lastUpdatedIso: settings.simulatedNowIso,
      });
      setHasSavedSession(true);
    }
  }, [
    customerId,
    phase,
    activeIntent,
    selectedTx,
    activeDisputeId,
    selectedCategory,
    statedReason,
    cardInPossession,
    merchantRecognition,
    uploadedDocs,
    unavailableDocReason,
    settings.simulatedNowIso,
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
    clearClaritySession(customerId);
    setHasSavedSession(false);
    setPhase('IDLE');
    setActiveIntent('GENERAL_DISPUTE_GUIDANCE');
    setInputText('');
    setIsThinking(false);
    setMatchedTxList([]);
    setSelectedTx(null);
    setActiveDisputeId(null);
    setMerchantRecognition('PENDING');
    setSelectedCategory(null);
    setStatedReason('');
    setCardInPossession('YES');
    setRequiredEvidence([]);
    setReasonCodeInfo(null);
    setUploadedDocs([]);
    setUnavailableDocReason('');
    setDocError(null);
    setFraudSignals([]);
    setActiveAgentRunId(undefined);
    setMessages([
      {
        id: `msg_welcome_${Date.now()}`,
        sender: 'BOT',
        text: `Hi ${currentUser?.name?.split(' ')[0] ?? 'there'}! I'm **Clarity AI Assistant**. I can help you identify transactions, prevent unnecessary disputes, validate documents, track status or temporary credit, or connect you with a human specialist.`,
        timestamp: 'Now',
      },
    ]);
  };

  const handleRestorePreviousSession = () => {
    const saved = restoreClaritySession(customerId);
    if (!saved) return;
    const tx = myTransactions.find((t) => t.id === saved.selectedTxId) ?? null;
    setActiveIntent(saved.intent);
    setSelectedTx(tx);
    setActiveDisputeId(saved.activeDisputeId);
    setMerchantRecognition(saved.merchantRecognition);
    setSelectedCategory(saved.selectedCategory);
    setStatedReason(saved.statedReason);
    setCardInPossession(saved.cardInPossession);
    setUploadedDocs(saved.uploadedDocs);
    setUnavailableDocReason(saved.unavailableDocReason ?? '');
    if (tx && saved.selectedCategory) {
      const plan = getMandatoryDocumentsForDispute(tx, saved.selectedCategory, rules);
      setRequiredEvidence(plan.requiredEvidence);
      setReasonCodeInfo({
        code: plan.reasonCode,
        desc: plan.reasonDescription,
        windowDays: plan.filingWindowDays,
      });
    }
    setPhase(saved.phase);
    appendMessage({
      sender: 'BOT',
      text: `Restored your previous session (${saved.phase.replace(/_/g, ' ')})${tx ? ` for **${tx.merchantName}** (₹${tx.amountInr.toLocaleString('en-IN')})` : ''}.`,
      widget:
        saved.phase === 'MERCHANT_CLARITY'
          ? 'MERCHANT_CLARITY'
          : saved.phase === 'UPLOAD_DOCUMENTS'
          ? 'DOC_UPLOADER'
          : saved.phase === 'VERIFICATION_SUMMARY'
          ? 'VERIFICATION_SUMMARY'
          : undefined,
    });
  };

  const startTransactionSearch = (query = '') => {
    const hits = searchCustomerTransactions(
      customerId,
      transactions,
      query,
      settings.simulatedNowIso
    );
    setMatchedTxList(hits);
    setPhase('SELECT_TRANSACTION');
    appendMessage({
      sender: 'BOT',
      text:
        hits.length === myTransactions.length
          ? 'Please select the transaction from your statement below:'
          : `I found **${hits.length}** matching transaction(s) for your query. Please select one:`,
      widget: 'TX_PICKER',
    });
  };

  const handleSelectTransaction = async (tx: Transaction) => {
    setSelectedTx(tx);
    appendMessage({
      sender: 'CUSTOMER',
      text: `Selected ${tx.merchantName} — ₹${tx.amountInr.toLocaleString('en-IN')} (${tx.id})`,
    });

    setIsThinking(true);
    try {
      // Rate-limited CardPlatformService check + ownership/eligibility tool
      await cardPlatformService.fetchLiveAuthorisationStatus(tx.id, transactions);
      const eligibility = verifyTransactionEligibility(
        customerId,
        tx,
        disputes,
        rules,
        settings.simulatedNowIso
      );

      if (!eligibility.authorized) {
        appendMessage({
          sender: 'BOT',
          text: 'Authorization check failed: this transaction does not belong to your authenticated account.',
        });
        return;
      }

      setFraudSignals(eligibility.fraudSignals);

      if (eligibility.isDuplicateBlocked && eligibility.existingDispute) {
        const ex = eligibility.existingDispute;
        setActiveDisputeId(ex.id);
        setPhase('COMPLETED');
        appendMessage({
          sender: 'BOT',
          text: `An active dispute **${ex.caseRef}** already exists for this transaction (**${CUSTOMER_FRIENDLY_STATUS[ex.state]}**). To prevent duplicate filings, you can track its progress in "My Disputes" or ask me to upload additional evidence.`,
        });
        return;
      }

      // Step 5: Early Merchant Clarity Verification before asking unnecessary questions
      setPhase('MERCHANT_CLARITY');
      appendMessage({
        sender: 'BOT',
        text: 'Before we collect any documents, I retrieved the verified merchant details for this charge. **Do you recognize this transaction now?**',
        widget: 'MERCHANT_CLARITY',
      });
    } finally {
      setIsThinking(false);
    }
  };

  const handleMerchantClarityChoice = (choice: 'RECOGNIZED' | 'NOT_RECOGNIZED' | 'UNSURE') => {
    if (!selectedTx) return;
    setMerchantRecognition(choice);

    if (choice === 'RECOGNIZED') {
      appendMessage({ sender: 'CUSTOMER', text: 'Yes, I recognize it.' });
      setPhase('RECOGNIZED_FOLLOWUP');
      appendMessage({
        sender: 'BOT',
        text: 'Glad that helped! Do you still have an issue with this transaction?',
        widget: 'RECOGNIZED_FOLLOWUP',
      });
      return;
    }

    if (choice === 'UNSURE') {
      appendMessage({ sender: 'CUSTOMER', text: 'I am not sure.' });
      const enriched = enrichMerchantDetails(selectedTx, merchants);
      appendMessage({
        sender: 'BOT',
        text: `Here is additional verified context: **${enriched.registeredName}** (${enriched.location}, MCC ${enriched.mcc}, ${enriched.paymentChannel})${enriched.recurringIndicator ? ' — recurring/subscription pattern detected' : ''}. You can review again above, proceed to report a dispute, or speak to a human specialist.`,
        widget: 'MERCHANT_CLARITY',
      });
      return;
    }

    // NOT_RECOGNIZED -> Step 6 Scenario B + Step 8 Early Registration + Step 10 Fraud Assessment
    appendMessage({ sender: 'CUSTOMER', text: 'No, I do not recognize it.' });
    const earlyDispute = raiseDispute({
      customerId,
      transactionId: selectedTx.id,
      merchantId: selectedTx.merchantId,
      amountInr: selectedTx.amountInr,
      transactionDate: selectedTx.transactionDate,
      category: 'UNRECOGNISED',
      cardInPossession: 'YES',
      contactedMerchant: false,
      unrecognisedReason: `Customer reported unrecognized transaction (${selectedTx.rawDescriptor})`,
      intakeChannel: 'CUSTOMER_APP',
    });
    setActiveDisputeId(earlyDispute.id);
    setSelectedCategory('UNRECOGNISED');
    setStatedReason(`Unrecognized transaction at ${selectedTx.merchantName}`);

    const fraudNote =
      fraudSignals.length > 0
        ? `\n\n**Security Notice:** ${fraudSignals.join(' • ')}. If your card is lost or stolen, please select "No — Card Lost / Stolen" below so we can prepare an urgent Fraud Risk referral.`
        : '';

    setPhase('ASK_DETAILS');
    appendMessage({
      sender: 'BOT',
      text: `I've immediately registered your report (**${earlyDispute.caseRef}**) preserving your reporting timestamp.${fraudNote}\n\nIs your physical card still in your possession?`,
      widget: 'POSSESSION_PICKER',
    });
  };

  const handleRecognizedFollowup = (resolved: boolean) => {
    if (!selectedTx) return;
    if (resolved) {
      appendMessage({ sender: 'CUSTOMER', text: 'No, my concern is resolved.' });
      deflectByMerchantClarity(selectedTx);
      clearClaritySession(customerId);
      setHasSavedSession(false);
      setPhase('COMPLETED');
      appendMessage({
        sender: 'BOT',
        text: `Thank you for confirming! **${selectedTx.merchantName}** has been recorded as resolved via Merchant Clarity—no formal dispute was created.`,
      });
    } else {
      appendMessage({ sender: 'CUSTOMER', text: 'Yes, I still have a problem.' });
      setPhase('ASK_REASON');
      appendMessage({
        sender: 'BOT',
        text: 'Understood—recognizing the merchant does not close a genuine issue. Please tell me what went wrong or pick a dispute category below:',
        widget: 'REASON_PICKER',
      });
    }
  };

  const proceedToDocumentStep = (
    tx: Transaction,
    category: DisputeCategory,
    _reason: string,
    possession: CardPossession
  ) => {
    const docPlan = getMandatoryDocumentsForDispute(tx, category, rules);
    setRequiredEvidence(docPlan.requiredEvidence);
    setReasonCodeInfo({
      code: docPlan.reasonCode,
      desc: docPlan.reasonDescription,
      windowDays: docPlan.filingWindowDays,
    });
    setCardInPossession(possession);
    setPhase('UPLOAD_DOCUMENTS');
    setDocError(null);

    const earlyId =
      activeDisputeId ??
      raiseDispute({
        customerId,
        transactionId: tx.id,
        merchantId: tx.merchantId,
        amountInr: tx.amountInr,
        transactionDate: tx.transactionDate,
        category,
        cardInPossession: possession,
        contactedMerchant: false,
        unrecognisedReason: _reason || CATEGORY_LABELS[category],
        intakeChannel: 'CUSTOMER_APP',
      }).id;
    setActiveDisputeId(earlyId);

    appendMessage({
      sender: 'BOT',
      text: `Got it. Under **${tx.network} Rule ${docPlan.reasonCode}** (${docPlan.filingWindowDays}-day filing window), please provide the following supporting documents:\n${docPlan.requiredEvidence
        .map((e) => `• ${EVIDENCE_LABELS[e]}`)
        .join('\n')}\n\nDrag & drop or upload PDF/JPG/PNG files below (or explain if a document is unavailable):`,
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
        text: 'Is your physical card still in your possession?',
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
    const nextCat: DisputeCategory =
      possession === 'NO' ? 'FRAUD_UNAUTHORISED' : selectedCategory;
    setSelectedCategory(nextCat);
    proceedToDocumentStep(selectedTx, nextCat, statedReason, possession);
  };

  const handleRealFileUpload = (type: EvidenceType, file: File | null) => {
    if (!file) return;
    const preview = `Customer uploaded ${file.name} (${Math.max(1, Math.round(file.size / 1024))} KB)`;
    const check = validateSingleDocumentFile(file.name, file.size, preview);
    if (!check.valid) {
      setDocError(check.reason ?? 'Invalid document.');
      return;
    }
    const doc: EvidenceItem = {
      id: `ev_cust_${Date.now()}_${type}`,
      type,
      name: file.name,
      uploadedAt: settings.simulatedNowIso,
      uploadedBy: customerId,
      previewText: `${preview} via Clarity AI Assistant.`,
      verified: true,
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

  const handleRemoveDoc = (type: EvidenceType) => {
    setUploadedDocs((prev) => prev.filter((d) => d.type !== type));
  };

  const handleValidateDocumentsAndSummarize = async () => {
    if (!selectedTx || !selectedCategory) return;
    const validation = validateUploadedDocuments(
      requiredEvidence,
      uploadedDocs,
      unavailableDocReason
    );
    if (!validation.valid) {
      setDocError(validation.summary);
      appendMessage({
        sender: 'BOT',
        text: `Evidence check incomplete: **${validation.summary}**.\nPlease upload the missing document(s) or explain below why a document is unavailable.`,
      });
      return;
    }

    setDocError(null);
    setIsThinking(true);
    try {
      const clarityAgent = agents.find((a) => a.id === 'merchant_clarity_agent');
      const targetDispute = disputes.find((d) => d.id === activeDisputeId) ?? disputes[0];
      if (clarityAgent && targetDispute) {
        const run = await agentRunner.runAgent({
          agent: clarityAgent,
          dispute: targetDispute,
          rules,
          settings,
          callbacks: { onUpdate: upsertAgentRun },
        });
        setActiveAgentRunId(run.id);
      }

      setPhase('VERIFICATION_SUMMARY');
      appendMessage({
        sender: 'BOT',
        text: `${validation.summary}\nPlease review the complete **Dispute Verification Summary** below and confirm submission:`,
        widget: 'VERIFICATION_SUMMARY',
      });
    } finally {
      setIsThinking(false);
    }
  };

  const handleFinalConfirmSubmit = () => {
    if (!selectedTx || !selectedCategory) return;
    const txTimeIst = formatTransactionTimeIst(selectedTx.transactionDate);
    const targetId =
      activeDisputeId ??
      raiseDispute({
        customerId,
        transactionId: selectedTx.id,
        merchantId: selectedTx.merchantId,
        amountInr: selectedTx.amountInr,
        transactionDate: selectedTx.transactionDate,
        category: selectedCategory,
        cardInPossession,
        contactedMerchant: false,
        unrecognisedReason: statedReason || CATEGORY_LABELS[selectedCategory],
        intakeChannel: 'CUSTOMER_APP',
      }).id;

    uploadedDocs.forEach((doc) => attachEvidenceToDispute(targetId, doc));
    attachClarityPacket(targetId, {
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
      additionalDetails: `Category: ${CATEGORY_LABELS[selectedCategory]} | Docs: ${uploadedDocs.length}${unavailableDocReason ? ` | Missing note: ${unavailableDocReason}` : ''}`,
      customerDecision: 'PENDING',
    });
    respondToClarityPacket(
      targetId,
      merchantRecognition === 'RECOGNIZED' ? 'APPROVED_RECOGNISED' : 'REJECTED_DISPUTED'
    );

    const caseObj = disputes.find((d) => d.id === targetId);
    const refLabel = caseObj?.caseRef ?? targetId;
    clearClaritySession(customerId);
    setHasSavedSession(false);
    setPhase('COMPLETED');

    appendMessage({
      sender: 'CUSTOMER',
      text: 'Confirm & Submit dispute package.',
    });
    appendMessage({
      sender: 'BOT',
      text: `**Submission Acknowledged** — Case **${refLabel}** (${selectedTx.merchantName}, ₹${selectedTx.amountInr.toLocaleString('en-IN')}) has been persisted and transferred to **Clarity Agent Hub** for Dispute Operator review.\n*Note: Submission authorizes complaint review only; temporary credit or network filing requires authorized employee confirmation.*`,
    });
  };

  const handleRequestHumanHandoff = (reason = 'Customer requested human assistance') => {
    setPhase('HUMAN_HANDOFF');
    appendMessage({
      sender: 'BOT',
      text: `I have prepared a contextual **Human Handoff Package** (${reason}) with your conversation summary and transaction context for a Dispute Operator in Clarity Agent Hub. (Simulated referral — no live chat agent connected.)`,
      widget: 'HUMAN_HANDOFF',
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
      setActiveIntent(intent);

      if (blocked) {
        appendMessage({ sender: 'BOT', text: blockReason ?? 'Input blocked by security guardrail.' });
        return;
      }

      if (intent === 'HUMAN_HANDOFF') {
        handleRequestHumanHandoff(safeInput);
        return;
      }
      if (intent === 'CONTINUE_DISPUTE' && hasSavedSession) {
        handleRestorePreviousSession();
        return;
      }
      if (
        intent === 'DISPUTE_STATUS' ||
        intent === 'REFUND_STATUS' ||
        intent === 'TEMPORARY_CREDIT_STATUS'
      ) {
        appendMessage({
          sender: 'BOT',
          text: formatDisputeStatusSummary(
            myDisputes,
            safeInput,
            customerUpdates.filter((u) => u.customerId === customerId)
          ),
        });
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
            text: 'Thanks for explaining. Please select the closest dispute category below so I can match the mandatory network evidence:',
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
        proceedToDocumentStep(
          selectedTx,
          selectedCategory,
          `${statedReason} — ${safeInput}`,
          possession
        );
        return;
      }

      if (
        intent === 'NEW_DISPUTE' ||
        intent === 'TRANSACTION_SEARCH' ||
        intent === 'MERCHANT_IDENTIFICATION' ||
        intent === 'UNAUTHORIZED_TRANSACTION'
      ) {
        startTransactionSearch(safeInput);
        return;
      }

      if (intent === 'UNKNOWN_INTENT') {
        appendMessage({
          sender: 'BOT',
          text: 'I want to make sure I help with the right workflow—are you looking to **raise a new dispute**, **identify a transaction**, **check dispute/refund status**, or **speak to a human agent**?',
        });
        return;
      }

      appendMessage({
        sender: 'BOT',
        text: 'I can help you search transactions, verify merchant details, raise a dispute with document validation, check temporary credit/refund status, or escalate to a human specialist.',
      });
    } finally {
      setIsThinking(false);
    }
  };

  const hasText = inputText.trim().length > 0;

  return (
    <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-4 lg:h-[calc(100vh-5.5rem)] items-stretch">
      {/* Left Column (~60%): Welcome Card + Transaction History / My Disputes */}
      {!isExpanded && (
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
                  {myTransactions.length} transactions on statement • Ask Clarity AI Assistant for
                  help.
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
                  No disputes on file. Use Clarity AI Assistant on the right if you need to raise a
                  dispute.
                </CardWrapper>
              ) : (
                myDisputes.map((d) => {
                  const canWithdraw = ![
                    'CLOSED',
                    'DEFLECTED_BY_MERCHANT_CLARITY',
                    'RESOLVED_CREDITED',
                    'RESOLVED_DEBITED',
                  ].includes(d.state);
                  return (
                    <CardWrapper key={d.id} className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="text-xs font-mono font-semibold text-[#7C3AED] dark:text-[#C4B5FD]">
                            {d.caseRef} • {CUSTOMER_FRIENDLY_STATUS[d.state]}
                          </span>
                          <div className="text-sm font-bold text-[#1E1B3A] dark:text-[#F5F3FF]">
                            {d.merchantName} — ₹{d.amountInr.toLocaleString('en-IN')}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <StatusBadge state={d.state} />
                          {canWithdraw && (
                            <button
                              type="button"
                              onClick={() => setWithdrawConfirmDispute(d)}
                              className="px-2.5 py-1 rounded-lg border border-red-200 dark:border-red-900/60 bg-[#FEF2F2] dark:bg-red-950/30 hover:bg-red-100 dark:hover:bg-red-950/50 text-[#DC2626] dark:text-red-300 text-[11px] font-semibold transition-colors"
                            >
                              Withdraw
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="text-xs text-[#4B4766] dark:text-[#D6D1EB]">
                        {d.unrecognisedReason}
                      </div>
                      <DisputeTimeline dispute={d} />
                    </CardWrapper>
                  );
                })
              )}
            </div>
          )}
        </div>
      )}

      {/* Right Column (~40% or Full-Screen): Clarity AI Assistant */}
      <div
        className={`${
          isExpanded ? 'lg:col-span-12' : 'lg:col-span-5'
        } rounded-2xl border border-[#E4DFFC] dark:border-[#2B244D] bg-white dark:bg-[#16132B] shadow-[0_8px_28px_rgba(124,58,237,0.06)] flex flex-col h-[560px] lg:h-full min-h-0 overflow-hidden`}
      >
        {/* Chat Header */}
        <div className="px-4 py-3 border-b border-[#E4DFFC] dark:border-[#2B244D] bg-[#FAF9FF] dark:bg-[#110E22] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#7C3AED] text-white flex items-center justify-center shrink-0 shadow-xs">
              <Bot className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-[#1E1B3A] dark:text-[#F5F3FF] flex items-center gap-1.5 flex-wrap">
                <span className="truncate">Clarity AI Assistant</span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#ECFDF5] dark:bg-[#0E241E] text-[#059669] dark:text-[#6EE7B7] border border-emerald-200 dark:border-[#1F5948] text-[10px] font-semibold">
                  <Sparkles className="w-2.5 h-2.5" /> Live
                </span>
              </div>
              <div className="mt-0.5 flex items-center gap-1.5 flex-wrap">
                <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#F5F3FF] dark:bg-[#221B42] text-[#6D28D9] dark:text-[#C4B5FD] border border-[#DDD6FE] dark:border-[#4C3B8F] text-[10px] font-semibold">
                  Phase: {phase.replace(/_/g, ' ')}
                </span>
                {hasSavedSession && (
                  <span className="inline-flex items-center gap-1 text-[10px] text-[#059669] dark:text-[#6EE7B7] font-medium">
                    <BookmarkCheck className="w-3 h-3" /> Saved
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setIsExpanded((v) => !v)}
              aria-label={isExpanded ? 'Exit full screen chat' : 'Expand chat'}
              title={isExpanded ? 'Exit full screen' : 'Full-screen chat'}
              className="p-1.5 rounded-full border border-[#E4DFFC] dark:border-[#2B244D] bg-white dark:bg-[#201B3D] text-[#4B4766] dark:text-[#D6D1EB] hover:bg-[#F5F3FF]"
            >
              {isExpanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
            <ActionButton
              type="button"
              variant="secondary"
              onClick={resetChatWorkflow}
              className="!px-2.5 !py-1 !text-[11px]"
              aria-label="Start a new chat"
            >
              <RotateCcw className="w-3 h-3" /> New Chat
            </ActionButton>
          </div>
        </div>

        {/* Quick Action Row */}
        {phase === 'IDLE' && (
          <div className="px-3.5 py-2.5 border-b border-[#E4DFFC] dark:border-[#2B244D] bg-[#FAF9FF]/70 dark:bg-[#110E22]/70 flex flex-wrap gap-1.5 shrink-0">
            <ActionButton
              type="button"
              variant="primary"
              onClick={() => startTransactionSearch('')}
              className="!px-3 !py-1 !text-[11px]"
            >
              + Raise a Dispute
            </ActionButton>
            {hasSavedSession && (
              <ActionButton
                type="button"
                variant="success"
                onClick={handleRestorePreviousSession}
                className="!px-3 !py-1 !text-[11px]"
              >
                Continue Previous Dispute
              </ActionButton>
            )}
            <ActionButton
              type="button"
              variant="secondary"
              onClick={() => {
                appendMessage({ sender: 'CUSTOMER', text: 'Track my dispute & temporary credit' });
                appendMessage({
                  sender: 'BOT',
                  text: formatDisputeStatusSummary(
                    myDisputes,
                    'status',
                    customerUpdates.filter((u) => u.customerId === customerId)
                  ),
                });
              }}
              className="!px-3 !py-1 !text-[11px]"
            >
              Track Dispute / Credit
            </ActionButton>
            <ActionButton
              type="button"
              variant="secondary"
              onClick={() => handleRequestHumanHandoff('Customer requested human specialist')}
              className="!px-3 !py-1 !text-[11px]"
            >
              <Headphones className="w-3 h-3" /> Human Agent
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

              {m.sender === 'BOT' && m.widget && (
                <div className="mt-1.5 pl-8">
                  <AgentReasoningToggle
                    title="Clarity AI Assistant Reasoning"
                    reasoning={
                      m.widget === 'MERCHANT_CLARITY'
                        ? `Matched cryptic billing descriptor "${selectedTx?.rawDescriptor ?? ''}" to verified merchant "${selectedTx?.merchantName ?? ''}" (${selectedTx?.merchantCity ?? ''}) with ${selectedTx?.authMethod ?? ''} context to check recognition before opening a dispute.`
                        : m.widget === 'DOC_UPLOADER'
                        ? `Selected mandatory checklist (${requiredEvidence.join(', ') || 'none'}) for ${reasonCodeInfo?.code ?? 'network rules'} and category ${selectedCategory ?? activeIntent} so the submission is complete.`
                        : m.widget === 'VERIFICATION_SUMMARY'
                        ? `Compiled verified transaction, category (${selectedCategory ?? 'dispute'}), suggested network code (${reasonCodeInfo?.code ?? 'rule-matched'}), card possession (${cardInPossession}), and ${uploadedDocs.length} uploaded document(s) for final customer confirmation.`
                        : m.widget === 'HUMAN_HANDOFF'
                        ? `Detected complex/unmatched intent (${activeIntent}) or explicit escalation request; routing safely to a human specialist per 2025 Conduct Policy.`
                        : `Classified customer request under intent ${activeIntent} and selected the next guided step (${m.widget.replace(/_/g, ' ')}) without making unconstrained promises.`
                    }
                    badges={[activeIntent, m.widget]}
                  />
                </div>
              )}

              {/* TX_PICKER */}
              {m.sender === 'BOT' && m.widget === 'TX_PICKER' && phase === 'SELECT_TRANSACTION' && (
                <div className="mt-2 w-full space-y-1.5 max-h-56 overflow-y-auto pr-1">
                  {matchedTxList.map((tx) => (
                    <button
                      key={tx.id}
                      type="button"
                      onClick={() => handleSelectTransaction(tx)}
                      className="w-full text-left rounded-xl border border-[#E4DFFC] dark:border-[#2B244D] bg-white dark:bg-[#16132B] hover:border-[#7C3AED] hover:bg-[#F5F3FF] dark:hover:bg-[#201B3D] p-2.5 transition-colors flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-[#1E1B3A] dark:text-[#F5F3FF] truncate">
                          {tx.merchantName} ({tx.network} • {tx.authMethod.replace(/_/g, ' ')})
                        </div>
                        <div className="text-[11px] text-[#7A7596] dark:text-[#A199C2] truncate">
                          {formatTransactionTimeIst(tx.transactionDate)} • {tx.merchantCity} •{' '}
                          <span className="font-mono">{tx.id}</span>
                        </div>
                      </div>
                      <span className="font-bold text-[#7C3AED] dark:text-[#C4B5FD] shrink-0 tabular-nums">
                        ₹{tx.amountInr.toLocaleString('en-IN')}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {/* MERCHANT_CLARITY */}
              {m.sender === 'BOT' &&
                m.widget === 'MERCHANT_CLARITY' &&
                phase === 'MERCHANT_CLARITY' &&
                selectedTx && (() => {
                  const enriched = enrichMerchantDetails(selectedTx, merchants);
                  return (
                    <div className="mt-2 w-full rounded-2xl border border-[#DDD6FE] dark:border-[#4C3B8F] bg-white dark:bg-[#16132B] p-3.5 space-y-2.5 text-xs">
                      <div className="font-bold text-[#1E1B3A] dark:text-[#F5F3FF] flex items-center justify-between gap-2">
                        <span>Verified Merchant Clarity Card</span>
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#F5F3FF] dark:bg-[#221B42] text-[#7C3AED] dark:text-[#C4B5FD] border border-[#DDD6FE]">
                          {enriched.verified ? 'Verified Record' : 'Basic Record'}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-[11px] bg-[#FAF9FF] dark:bg-[#110E22] border border-[#E4DFFC] dark:border-[#2B244D] rounded-xl p-2.5">
                        <div>
                          <span className="text-[#7A7596]">Trading Name:</span>{' '}
                          <strong className="text-[#1E1B3A] dark:text-[#F5F3FF]">
                            {enriched.tradingName}
                          </strong>
                        </div>
                        <div>
                          <span className="text-[#7A7596]">Registered Name:</span>{' '}
                          <strong className="text-[#1E1B3A] dark:text-[#F5F3FF]">
                            {enriched.registeredName}
                          </strong>
                        </div>
                        <div>
                          <span className="text-[#7A7596]">Location:</span>{' '}
                          <strong className="text-[#1E1B3A] dark:text-[#F5F3FF]">
                            {enriched.location}
                          </strong>
                        </div>
                        <div>
                          <span className="text-[#7A7596]">Amount:</span>{' '}
                          <strong className="text-[#1E1B3A] dark:text-[#F5F3FF]">
                            ₹{selectedTx.amountInr.toLocaleString('en-IN')} INR
                          </strong>
                        </div>
                        <div>
                          <span className="text-[#7A7596]">Category (MCC):</span>{' '}
                          <strong className="text-[#1E1B3A] dark:text-[#F5F3FF]">
                            {enriched.category} ({enriched.mcc})
                          </strong>
                        </div>
                        <div>
                          <span className="text-[#7A7596]">Channel:</span>{' '}
                          <strong className="text-[#1E1B3A] dark:text-[#F5F3FF]">
                            {enriched.paymentChannel}
                          </strong>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <ActionButton
                          type="button"
                          variant="success"
                          onClick={() => handleMerchantClarityChoice('RECOGNIZED')}
                          className="!px-3 !py-1.5 !text-[11px]"
                        >
                          Yes, I recognize it
                        </ActionButton>
                        <ActionButton
                          type="button"
                          variant="danger"
                          onClick={() => handleMerchantClarityChoice('NOT_RECOGNIZED')}
                          className="!px-3 !py-1.5 !text-[11px]"
                        >
                          No, I do not recognize it
                        </ActionButton>
                        <ActionButton
                          type="button"
                          variant="secondary"
                          onClick={() => handleMerchantClarityChoice('UNSURE')}
                          className="!px-3 !py-1.5 !text-[11px]"
                        >
                          I am not sure
                        </ActionButton>
                      </div>
                    </div>
                  );
                })()}

              {/* RECOGNIZED_FOLLOWUP */}
              {m.sender === 'BOT' &&
                m.widget === 'RECOGNIZED_FOLLOWUP' &&
                phase === 'RECOGNIZED_FOLLOWUP' && (
                  <div className="mt-2 flex flex-wrap gap-2 pl-8">
                    <ActionButton
                      type="button"
                      variant="success"
                      onClick={() => handleRecognizedFollowup(true)}
                      className="!px-3 !py-1.5 !text-[11px]"
                    >
                      No, my concern is resolved
                    </ActionButton>
                    <ActionButton
                      type="button"
                      variant="primary"
                      onClick={() => handleRecognizedFollowup(false)}
                      className="!px-3 !py-1.5 !text-[11px]"
                    >
                      Yes, I still have a problem
                    </ActionButton>
                  </div>
                )}

              {/* REASON_PICKER */}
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

              {/* POSSESSION_PICKER */}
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

              {/* DOC_UPLOADER */}
              {m.sender === 'BOT' && m.widget === 'DOC_UPLOADER' && phase === 'UPLOAD_DOCUMENTS' && (
                <div className="mt-2 w-full rounded-2xl border border-[#E4DFFC] dark:border-[#2B244D] bg-white dark:bg-[#16132B] p-3 space-y-2.5 text-xs">
                  {requiredEvidence.map((evType) => {
                    const existing = uploadedDocs.find((d) => d.type === evType && d.verified);
                    return (
                      <div
                        key={evType}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => {
                          e.preventDefault();
                          handleRealFileUpload(evType, e.dataTransfer.files?.[0] ?? null);
                        }}
                        className="rounded-xl border border-dashed border-[#D2C8FA] dark:border-[#3C336B] bg-[#FAF9FF] dark:bg-[#110E22] p-2.5 flex flex-wrap items-center justify-between gap-2"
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
                          <div className="text-[10px] text-[#7A7596]">
                            {existing
                              ? `Verified: ${existing.name}`
                              : 'Required • Drop PDF/JPG/PNG or upload'}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {existing && (
                            <button
                              type="button"
                              onClick={() => handleRemoveDoc(evType)}
                              aria-label={`Remove ${EVIDENCE_LABELS[evType]}`}
                              className="p-1 rounded-full border border-[#E4DFFC] bg-white hover:bg-[#FEF2F2] text-[#DC2626]"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                          <label className="cursor-pointer px-2.5 py-1 rounded-full bg-white dark:bg-[#201B3D] border border-[#E4DFFC] dark:border-[#3C336B] hover:bg-[#F5F3FF] text-[11px] font-medium text-[#4B4766] dark:text-[#D6D1EB]">
                            {existing ? 'Replace' : 'Upload File'}
                            <input
                              type="file"
                              accept=".pdf,.jpg,.jpeg,.png"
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

                  <input
                    type="text"
                    value={unavailableDocReason}
                    onChange={(e) => setUnavailableDocReason(e.target.value)}
                    placeholder="Optional: explain if a required document is unavailable..."
                    className="w-full rounded-xl bg-[#FAF9FF] dark:bg-[#0F0C1F] border border-[#E4DFFC] dark:border-[#3C336B] px-3 py-1.5 text-[11px] text-[#1E1B3A] dark:text-[#F5F3FF]"
                  />

                  {docError && (
                    <div className="rounded-xl bg-[#FEF2F2] dark:bg-[#291519] border border-red-200 dark:border-[#6E2832] px-2.5 py-1.5 text-[11px] text-[#DC2626] dark:text-[#FCA5A5] flex items-start gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{docError}</span>
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2">
                    <ActionButton
                      type="button"
                      variant="primary"
                      disabled={isThinking}
                      onClick={handleValidateDocumentsAndSummarize}
                      className="flex-1"
                    >
                      {isThinking ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" /> Validating Evidence...
                        </>
                      ) : (
                        <>
                          <ShieldCheck className="w-3.5 h-3.5" /> Validate &amp; Review Summary
                        </>
                      )}
                    </ActionButton>
                  </div>
                </div>
              )}

              {/* VERIFICATION_SUMMARY */}
              {m.sender === 'BOT' &&
                m.widget === 'VERIFICATION_SUMMARY' &&
                phase === 'VERIFICATION_SUMMARY' &&
                selectedTx &&
                selectedCategory && (
                  <div className="mt-2 w-full rounded-2xl border border-[#DDD6FE] dark:border-[#4C3B8F] bg-white dark:bg-[#16132B] p-3.5 space-y-3 text-xs shadow-xs">
                    <div className="font-bold text-[#1E1B3A] dark:text-[#F5F3FF] flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-[#7C3AED] dark:text-[#C4B5FD]" />
                      Dispute Verification Summary &amp; Final Confirmation
                    </div>

                    <div className="rounded-xl bg-[#FAF9FF] dark:bg-[#110E22] border border-[#E4DFFC] dark:border-[#2B244D] p-2.5 grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-[#4B4766] dark:text-[#D6D1EB]">
                      <div>
                        <span className="text-[#7A7596]">Merchant:</span>{' '}
                        <strong className="text-[#1E1B3A] dark:text-[#F5F3FF]">
                          {selectedTx.merchantName}
                        </strong>
                      </div>
                      <div>
                        <span className="text-[#7A7596]">Amount:</span>{' '}
                        <strong className="text-[#1E1B3A] dark:text-[#F5F3FF]">
                          ₹{selectedTx.amountInr.toLocaleString('en-IN')} INR
                        </strong>
                      </div>
                      <div>
                        <span className="text-[#7A7596]">Category:</span>{' '}
                        <strong className="text-[#1E1B3A] dark:text-[#F5F3FF]">
                          {CATEGORY_LABELS[selectedCategory]}
                        </strong>
                      </div>
                      <div>
                        <span className="text-[#7A7596]">Recognition:</span>{' '}
                        <strong className="text-[#1E1B3A] dark:text-[#F5F3FF]">
                          {merchantRecognition}
                        </strong>
                      </div>
                      <div className="col-span-2">
                        <span className="text-[#7A7596]">Stated Reason:</span> {statedReason}
                      </div>
                      <div className="col-span-2">
                        <span className="text-[#7A7596]">Documents ({uploadedDocs.length}):</span>{' '}
                        {uploadedDocs.length > 0
                          ? uploadedDocs.map((d) => d.name).join(', ')
                          : 'Pending Human Review'}
                      </div>
                      {reasonCodeInfo && (
                        <div className="col-span-2 text-[#7C3AED] dark:text-[#C4B5FD]">
                          Policy Reference: {selectedTx.network} {reasonCodeInfo.code} (
                          {reasonCodeInfo.windowDays}-day window)
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <ActionButton
                        type="button"
                        variant="success"
                        onClick={handleFinalConfirmSubmit}
                        className="flex-1"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Confirm &amp; Submit
                      </ActionButton>
                      <ActionButton
                        type="button"
                        variant="secondary"
                        onClick={() => setPhase('ASK_REASON')}
                      >
                        Edit Details
                      </ActionButton>
                      <ActionButton
                        type="button"
                        variant="secondary"
                        onClick={() => handleRequestHumanHandoff('Requested human review from summary')}
                      >
                        <XCircle className="w-3.5 h-3.5" /> Human Agent
                      </ActionButton>
                    </div>
                  </div>
                )}
            </div>
          ))}

          {isThinking && (
            <div className="flex items-center gap-2 text-xs text-[#7A7596] px-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#7C3AED]" />
              Supervisor routing agent &amp; verifying backend records...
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
            aria-label="Message Clarity AI Assistant"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder="Ask to raise a dispute, search transactions, or check status..."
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

      {/* Withdraw Dispute Confirmation Modal */}
      {withdrawConfirmDispute && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="withdraw-modal-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#E4DFFC] dark:border-[#3C336B] bg-white dark:bg-[#16132B] p-5 shadow-xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#FEF2F2] dark:bg-red-950/40 text-[#DC2626] dark:text-red-400 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3
                  id="withdraw-modal-title"
                  className="text-sm font-bold text-[#1E1B3A] dark:text-[#F5F3FF]"
                >
                  Withdraw Dispute {withdrawConfirmDispute.caseRef}?
                </h3>
                <p className="text-xs text-[#4B4766] dark:text-[#D6D1EB]">
                  {withdrawConfirmDispute.merchantName} — ₹
                  {withdrawConfirmDispute.amountInr.toLocaleString('en-IN')}
                </p>
                <p className="text-xs text-[#7A7596] dark:text-[#A199C2] pt-1">
                  Are you sure you want to withdraw this dispute? If you select{' '}
                  <strong>Yes</strong>, it will be permanently withdrawn and removed from active
                  bank processing.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E4DFFC] dark:border-[#2B244D]">
              <button
                type="button"
                onClick={() => setWithdrawConfirmDispute(null)}
                className="px-3.5 py-2 rounded-xl border border-[#DDD6FE] dark:border-[#3C336B] bg-white dark:bg-[#221B42] hover:bg-[#F5F3FF] text-xs font-semibold text-[#4B4766] dark:text-[#E5E0FF]"
              >
                No, Keep Dispute
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = withdrawConfirmDispute;
                  withdrawDispute(target.id);
                  if (activeDisputeId === target.id) {
                    setActiveDisputeId(null);
                    clearClaritySession(customerId);
                    setHasSavedSession(false);
                  }
                  setWithdrawConfirmDispute(null);
                  appendMessage({
                    sender: 'BOT',
                    text: `Dispute **${target.caseRef}** (${target.merchantName}, ₹${target.amountInr.toLocaleString('en-IN')}) has been withdrawn and removed from active processing.`,
                  });
                }}
                className="px-4 py-2 rounded-xl bg-[#DC2626] hover:bg-red-700 text-white text-xs font-semibold shadow-sm"
              >
                Yes, Withdraw Dispute
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
