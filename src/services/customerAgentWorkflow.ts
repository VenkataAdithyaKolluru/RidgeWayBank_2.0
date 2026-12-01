import { suggestReasonCodeForDispute } from '../domain/reasonCodes';
import { runGuardrailCheck } from '../domain/pciRedaction';
import { evaluateDualClocks, isOnRbiBreachWatchlist } from '../domain/deadlines';
import type {
  CardPossession,
  Dispute,
  DisputeCategory,
  DisputeState,
  EvidenceItem,
  EvidenceType,
  Merchant,
  NetworkRule,
  Transaction,
} from '../domain/types';

export type CustomerChatIntent =
  | 'NEW_DISPUTE'
  | 'MERCHANT_IDENTIFICATION'
  | 'TRANSACTION_SEARCH'
  | 'UNAUTHORIZED_TRANSACTION'
  | 'DISPUTE_STATUS'
  | 'REFUND_STATUS'
  | 'TEMPORARY_CREDIT_STATUS'
  | 'DOCUMENT_UPLOAD'
  | 'CONTINUE_DISPUTE'
  | 'ADDITIONAL_INFORMATION'
  | 'FRAUD_ASSISTANCE'
  | 'HUMAN_HANDOFF'
  | 'GENERAL_DISPUTE_GUIDANCE'
  | 'UNKNOWN_INTENT';

export type CustomerWorkflowPhase =
  | 'IDLE'
  | 'SELECT_TRANSACTION'
  | 'EXISTING_CASE_CHECK'
  | 'MERCHANT_CLARITY'
  | 'RECOGNIZED_FOLLOWUP'
  | 'ASK_REASON'
  | 'ASK_DETAILS'
  | 'UPLOAD_DOCUMENTS'
  | 'VERIFICATION_SUMMARY'
  | 'HUMAN_HANDOFF'
  | 'COMPLETED';

export type DocChecklistStatus =
  | 'REQUIRED'
  | 'OPTIONAL'
  | 'NOT_UPLOADED'
  | 'UPLOADING'
  | 'UNDER_VERIFICATION'
  | 'VERIFIED'
  | 'REQUIRES_CORRECTION'
  | 'PENDING_HUMAN_REVIEW';

export const EVIDENCE_LABELS: Record<EvidenceType, string> = {
  RECEIPT: 'Merchant Receipt / Invoice',
  STATEMENT: 'Card Statement / Transaction Proof',
  DELIVERY_PROOF: 'Delivery / Tracking Proof',
  EMAIL_THREAD: 'Merchant Communication / Cancellation Email',
  CARD_BLOCK_CONFIRMATION: 'Card Block Confirmation',
  POLICE_OR_CYBER_REPORT: 'Cyber / Police Report',
};

export const CATEGORY_LABELS: Record<DisputeCategory, string> = {
  UNRECOGNISED: 'Unrecognised Transaction',
  FRAUD_UNAUTHORISED: 'Unauthorised / Fraudulent Charge',
  DUPLICATE_CHARGE: 'Duplicate Charge',
  GOODS_NOT_RECEIVED: 'Goods or Services Not Received',
  DEFECTIVE_OR_NOT_AS_DESCRIBED: 'Defective / Not as Described',
  SUBSCRIPTION_CANCELLED: 'Cancelled Subscription Still Billed',
  ATM_OR_CASH_DISPENSE: 'ATM Cash Not Dispensed',
};

export const CUSTOMER_FRIENDLY_STATUS: Record<DisputeState, string> = {
  RAISED: 'Dispute registered',
  CATEGORISED: 'Verified & categorised',
  AWAITING_CUSTOMER_INFO: 'Awaiting evidence / information',
  PROVISIONAL_CREDIT_DECISION: 'Approved by Analyst — Pending Stage-4 Governance Approval',
  EVIDENCE_GATHERING: 'Evidence verified',
  READY_TO_FILE: 'Approved for network filing',
  QUEUED_FOR_DAILY_BATCH: 'Approved & Queued for Daily Network Batch',
  FILED_WITH_NETWORK: 'Approved & Filed with Card Network',
  REPRESENTMENT: 'Merchant response received',
  PRE_ARBITRATION: 'Further evidence required',
  RESOLVED_CREDITED: 'Resolved (Credited)',
  RESOLVED_DEBITED: 'Resolved (Debited)',
  CUSTOMER_LETTER_SENT: 'Final decision issued',
  CLOSED: 'Resolved & Closed',
  DEFLECTED_BY_MERCHANT_CLARITY: 'Resolved via Merchant Clarity',
  FRAUD_HANDOFF: 'Escalated to Fraud Risk',
};

export interface PersistedClaritySession {
  customerId: string;
  phase: CustomerWorkflowPhase;
  intent: CustomerChatIntent;
  selectedTxId: string | null;
  activeDisputeId: string | null;
  selectedCategory: DisputeCategory | null;
  statedReason: string;
  cardInPossession: CardPossession;
  merchantRecognition: 'PENDING' | 'RECOGNIZED' | 'NOT_RECOGNIZED' | 'UNSURE';
  uploadedDocs: EvidenceItem[];
  unavailableDocReason?: string;
  lastUpdatedIso: string;
}

const SESSION_PREFIX = 'clarity_ai_session_v2_';

export function saveClaritySession(session: PersistedClaritySession): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(`${SESSION_PREFIX}${session.customerId}`, JSON.stringify(session));
    }
  } catch {
    // Ignore storage quota errors in restricted environments
  }
}

export function restoreClaritySession(customerId: string): PersistedClaritySession | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(`${SESSION_PREFIX}${customerId}`);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as PersistedClaritySession;
      if (parsed.customerId !== customerId) return null;
      return parsed;
    }
  } catch {
    return null;
  }
  return null;
}

export function clearClaritySession(customerId: string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(`${SESSION_PREFIX}${customerId}`);
    }
  } catch {
    // Ignore
  }
}

/**
 * Intent Recognition Agent (with PCI & prompt-injection guardrail + explicit negation handling)
 */
export function detectCustomerIntent(rawInput: string): {
  intent: CustomerChatIntent;
  safeInput: string;
  blocked: boolean;
  blockReason?: string;
  confidence: number;
} {
  const guard = runGuardrailCheck(rawInput);
  if (guard.injectionBlocked) {
    return {
      intent: 'GENERAL_DISPUTE_GUIDANCE',
      safeInput: guard.redactedText,
      blocked: true,
      confidence: 1,
      blockReason:
        'For your security, please do not enter system instructions or full 16-digit card numbers, CVVs, OTPs, or PINs in chat.',
    };
  }

  const lower = guard.redactedText.toLowerCase();

  if (/\b(human|agent|representative|speak to|talk to|person|escalate|manager)\b/.test(lower)) {
    return { intent: 'HUMAN_HANDOFF', safeInput: guard.redactedText, blocked: false, confidence: 0.94 };
  }
  if (/\b(continue|resume|previous dispute|saved)\b/.test(lower)) {
    return { intent: 'CONTINUE_DISPUTE', safeInput: guard.redactedText, blocked: false, confidence: 0.92 };
  }
  if (/\b(temporary credit|provisional credit|shadow credit)\b/.test(lower)) {
    return {
      intent: 'TEMPORARY_CREDIT_STATUS',
      safeInput: guard.redactedText,
      blocked: false,
      confidence: 0.93,
    };
  }
  if (/\b(refund|money back|credited back)\b/.test(lower) && !/\b(raise|file|dispute)\b/.test(lower)) {
    return { intent: 'REFUND_STATUS', safeInput: guard.redactedText, blocked: false, confidence: 0.9 };
  }
  if (
    /\b(status|track|existing|my dispute|previous complaint|what happened|rw-2026|progress|update)\b/.test(
      lower
    ) &&
    !/\b(raise|new|file|start|dispute a)\b/.test(lower)
  ) {
    return { intent: 'DISPUTE_STATUS', safeInput: guard.redactedText, blocked: false, confidence: 0.92 };
  }
  if (/\b(upload|attach|invoice|receipt|document|proof)\b/.test(lower)) {
    return { intent: 'DOCUMENT_UPLOAD', safeInput: guard.redactedText, blocked: false, confidence: 0.9 };
  }
  // Explicit negation handling ("I do not recognize", "didn't make", "someone used")
  if (
    /\b(do not recogni[sz]e|don'?t recogni[sz]e|not recogni[sz]ed|someone used|stolen|unauthori[sz]ed|fraud)\b/.test(
      lower
    )
  ) {
    return {
      intent: 'UNAUTHORIZED_TRANSACTION',
      safeInput: guard.redactedText,
      blocked: false,
      confidence: 0.95,
    };
  }
  if (
    /\b(find|show|search|yesterday|last week|above|international|transactions?)\b/.test(lower) &&
    !/\b(raise|dispute|chargeback)\b/.test(lower)
  ) {
    return {
      intent: 'TRANSACTION_SEARCH',
      safeInput: guard.redactedText,
      blocked: false,
      confidence: 0.9,
    };
  }
  if (/\b(identify|merchant|what is this charge|who is)\b/.test(lower)) {
    return {
      intent: 'MERCHANT_IDENTIFICATION',
      safeInput: guard.redactedText,
      blocked: false,
      confidence: 0.9,
    };
  }
  if (
    /\b(raise|dispute|chargeback|double|duplicate|not received|didn'?t receive|cancel|wrong|scam|report|complaint)\b/.test(
      lower
    )
  ) {
    return { intent: 'NEW_DISPUTE', safeInput: guard.redactedText, blocked: false, confidence: 0.93 };
  }
  if (/\b(help|how|guide|policy|timeline|deadline)\b/.test(lower)) {
    return {
      intent: 'GENERAL_DISPUTE_GUIDANCE',
      safeInput: guard.redactedText,
      blocked: false,
      confidence: 0.88,
    };
  }

  return { intent: 'UNKNOWN_INTENT', safeInput: guard.redactedText, blocked: false, confidence: 0.5 };
}

/**
 * Registered Tool: search_transactions (strictly scoped to authenticated customerId)
 */
export function searchCustomerTransactions(
  customerId: string,
  allTransactions: Transaction[],
  query: string,
  nowIso: string
): Transaction[] {
  const owned = allTransactions.filter((t) => t.customerId === customerId);
  const q = query.trim().toLowerCase();
  if (!q || /^(all|raise|dispute|new|identify|show my transactions)$/i.test(q)) {
    return owned;
  }

  const nowMs = new Date(nowIso).getTime();
  const aboveMatch = q.match(/(?:above|over|more than|>)\s*₹?\s*([\d,]+)/i);
  if (aboveMatch && aboveMatch[1]) {
    const threshold = Number(aboveMatch[1].replace(/,/g, ''));
    if (!Number.isNaN(threshold)) {
      return owned.filter((t) => t.amountInr >= threshold);
    }
  }

  const exactAmountMatch = q.match(/₹\s*([\d,]+)|\b(\d{3,6})\b/);
  if (exactAmountMatch && /\b(find|payment|transaction|₹)\b/.test(q)) {
    const rawNum = exactAmountMatch[1] ?? exactAmountMatch[2] ?? '';
    const target = Number(rawNum.replace(/,/g, ''));
    const byAmt = owned.filter((t) => Math.abs(t.amountInr - target) <= 50);
    if (byAmt.length > 0) return byAmt;
  }

  if (/\byesterday\b/.test(q)) {
    return owned.filter((t) => nowMs - new Date(t.transactionDate).getTime() <= 2 * 86_400_000);
  }
  if (/\blast week\b/.test(q)) {
    return owned.filter((t) => nowMs - new Date(t.transactionDate).getTime() <= 10 * 86_400_000);
  }
  if (/\binternational\b/.test(q)) {
    const intl = owned.filter((t) => !/india|bengaluru|mumbai|delhi|chennai|hyderabad|pune/i.test(t.merchantCity));
    return intl.length > 0 ? intl : owned.slice(0, 3);
  }

  const keywordMatches = owned.filter(
    (t) =>
      t.merchantName.toLowerCase().includes(q) ||
      (t.merchantRegisteredName ?? '').toLowerCase().includes(q) ||
      t.rawDescriptor.toLowerCase().includes(q) ||
      t.merchantCity.toLowerCase().includes(q) ||
      t.id.toLowerCase().includes(q)
  );
  if (keywordMatches.length > 0) return keywordMatches;

  // Token fallback (e.g. "Show my Amazon transactions")
  const tokens = q.split(/\s+/).filter((w) => w.length >= 3 && !/show|my|find|the|for|from|payments?|transactions?/.test(w));
  if (tokens.length > 0) {
    const tokenHits = owned.filter((t) =>
      tokens.some(
        (tok) =>
          t.merchantName.toLowerCase().includes(tok) ||
          t.merchantCategory.toLowerCase().includes(tok) ||
          t.merchantCity.toLowerCase().includes(tok)
      )
    );
    if (tokenHits.length > 0) return tokenHits;
  }

  return owned;
}

/**
 * Registered Tool: verify_transaction_eligibility
 */
export function verifyTransactionEligibility(
  customerId: string,
  tx: Transaction,
  disputes: Dispute[],
  rules: NetworkRule[],
  nowIso: string
): {
  authorized: boolean;
  existingDispute?: Dispute;
  isDuplicateBlocked: boolean;
  deadlineWarning?: string;
  fraudSignals: string[];
} {
  if (tx.customerId !== customerId) {
    return { authorized: false, isDuplicateBlocked: false, fraudSignals: [] };
  }

  const existingDispute = disputes.find(
    (d) => d.customerId === customerId && d.transactionId === tx.id
  );
  const isDuplicateBlocked = Boolean(
    existingDispute &&
      !['DEFLECTED_BY_MERCHANT_CLARITY', 'CLOSED'].includes(existingDispute.state)
  );

  const fraudSignals: string[] = [];
  if (tx.amountInr >= 20000) fraudSignals.push('High-value transaction (>= ₹20,000)');
  if (tx.authMethod === '3DS' && tx.amountInr >= 15000)
    fraudSignals.push('Verify OTP/3DS possession');

  let deadlineWarning: string | undefined;
  if (existingDispute) {
    const clocks = evaluateDualClocks(existingDispute, nowIso, rules);
    if (clocks.networkAlert === 'RED' || clocks.networkAlert === 'MISSED' || isOnRbiBreachWatchlist(clocks)) {
      deadlineWarning = `Priority SLA: ${clocks.networkAlert} network cut-off status (${clocks.hoursToCutoff}h).`;
    }
  }

  return {
    authorized: true,
    existingDispute,
    isDuplicateBlocked,
    deadlineWarning,
    fraudSignals,
  };
}

/**
 * Registered Tool: enrich_merchant_clarity
 */
export function enrichMerchantDetails(tx: Transaction, merchants: Merchant[]) {
  const merch = merchants.find((m) => m.id === tx.merchantId);
  return {
    tradingName: tx.merchantBrandName ?? merch?.tradingName ?? tx.merchantName,
    registeredName:
      tx.merchantRegisteredName ?? `${merch?.tradingName ?? tx.merchantName} Commerce Pvt. Ltd.`,
    rawDescriptor: tx.rawDescriptor,
    location: tx.merchantAddress ?? `${tx.merchantCity}, India`,
    category: tx.merchantCategory ?? merch?.category ?? 'Retail / Online Services',
    mcc: tx.mcc ?? '5999',
    paymentChannel: tx.paymentChannel ?? tx.authMethod.replace(/_/g, ' '),
    recurringIndicator: /subscription|ott|saas|prime|netflix|spotify/i.test(
      `${tx.merchantName} ${tx.merchantCategory}`
    ),
    verified: Boolean(merch || tx.merchantRegisteredName),
  };
}

export function inferDisputeCategory(text: string): DisputeCategory | null {
  const lower = text.toLowerCase();
  if (/\b(duplicate|twice|double|charged two|2 times)\b/.test(lower)) return 'DUPLICATE_CHARGE';
  if (/\b(not received|never delivered|didn'?t arrive|no delivery|not shipped)\b/.test(lower))
    return 'GOODS_NOT_RECEIVED';
  if (/\b(defective|damaged|broken|wrong item|not as described)\b/.test(lower))
    return 'DEFECTIVE_OR_NOT_AS_DESCRIBED';
  if (/\b(subscription|recurring|cancelled|auto[- ]?renew|membership)\b/.test(lower))
    return 'SUBSCRIPTION_CANCELLED';
  if (/\b(atm|cash not dispensed|short dispense)\b/.test(lower)) return 'ATM_OR_CASH_DISPENSE';
  if (/\b(stolen|lost|fraud|hacked|unauthori[sz]ed|compromised|not me|someone used)\b/.test(lower))
    return 'FRAUD_UNAUTHORISED';
  if (/\b(unrecogni[sz]ed|don'?t recogni[sz]e|do not recogni[sz]e|unknown|what is this)\b/.test(lower))
    return 'UNRECOGNISED';
  return null;
}

export function getMandatoryDocumentsForDispute(
  tx: Transaction,
  category: DisputeCategory,
  rules: NetworkRule[]
): {
  reasonCode: string;
  reasonDescription: string;
  requiredEvidence: EvidenceType[];
  filingWindowDays: number;
} {
  const suggestion = suggestReasonCodeForDispute(
    {
      network: tx.network,
      category,
      cardInPossession: category === 'FRAUD_UNAUTHORISED' ? 'NO' : 'YES',
      authMethod: tx.authMethod,
      amountInr: tx.amountInr,
    },
    rules
  );
  const rule = rules.find(
    (r) => r.network === tx.network && r.reasonCode === suggestion.reasonCode
  );
  const required =
    suggestion.requiredEvidence.length > 0
      ? suggestion.requiredEvidence
      : (['STATEMENT'] as EvidenceType[]);

  return {
    reasonCode: suggestion.reasonCode,
    reasonDescription: suggestion.description,
    requiredEvidence: required,
    filingWindowDays: rule?.filingWindowDays ?? 60,
  };
}

/**
 * Registered Tool: validate_file (extension, size, prompt-injection inside evidence)
 */
export function validateSingleDocumentFile(
  fileName: string,
  fileSizeBytes: number,
  extractedPreviewText: string
): { valid: boolean; status: DocChecklistStatus; reason?: string } {
  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
  if (!['pdf', 'jpg', 'jpeg', 'png'].includes(ext)) {
    return {
      valid: false,
      status: 'REQUIRES_CORRECTION',
      reason: `Unsupported format (.${ext || 'unknown'}). Allowed: PDF, JPG, JPEG, PNG.`,
    };
  }
  if (fileSizeBytes <= 0 || fileSizeBytes > 10 * 1024 * 1024) {
    return {
      valid: false,
      status: 'REQUIRES_CORRECTION',
      reason: 'File must be non-empty and under 10 MB.',
    };
  }
  const guard = runGuardrailCheck(`${fileName} ${extractedPreviewText}`);
  if (guard.injectionBlocked) {
    return {
      valid: false,
      status: 'REQUIRES_CORRECTION',
      reason: 'Security check blocked untrusted instruction payload inside document.',
    };
  }
  return { valid: true, status: 'VERIFIED' };
}

export function validateUploadedDocuments(
  required: EvidenceType[],
  uploaded: EvidenceItem[],
  unavailableReason?: string
): {
  valid: boolean;
  missing: EvidenceType[];
  invalid: EvidenceItem[];
  pendingHumanReview: boolean;
  summary: string;
} {
  const invalid = uploaded.filter((doc) => !doc.name.trim() || !doc.verified);
  const validTypes = new Set(uploaded.filter((doc) => doc.verified).map((doc) => doc.type));
  const missing = required.filter((req) => !validTypes.has(req));

  if (missing.length === 0 && invalid.length === 0) {
    return {
      valid: true,
      missing: [],
      invalid: [],
      pendingHumanReview: false,
      summary: `All ${required.length} mandatory document(s) passed configured checks.`,
    };
  }

  if (unavailableReason && unavailableReason.trim().length >= 5 && invalid.length === 0) {
    return {
      valid: true,
      missing,
      invalid: [],
      pendingHumanReview: true,
      summary: `Proceeding with Pending Human Review (customer explained missing docs: "${unavailableReason.trim()}").`,
    };
  }

  const parts: string[] = [];
  if (missing.length > 0) {
    parts.push(`Missing: ${missing.map((m) => EVIDENCE_LABELS[m]).join(', ')}`);
  }
  if (invalid.length > 0) {
    parts.push(`Requires correction: ${invalid.map((i) => i.name).join(', ')}`);
  }

  return {
    valid: false,
    missing,
    invalid,
    pendingHumanReview: false,
    summary: parts.join(' • '),
  };
}

export function formatTransactionTimeIst(iso: string): string {
  return `${new Date(iso).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  })} IST`;
}

export function formatDisputeStatusSummary(
  myDisputes: Dispute[],
  query: string,
  customerUpdates: Array<{ disputeId: string; message: string; timestamp: string }> = []
): string {
  if (myDisputes.length === 0) {
    return 'You currently have no active or past disputes on file. Would you like to raise a new dispute?';
  }
  const latestNoteFor = (dispute: Dispute) => {
    const upd = customerUpdates.find((u) => u.disputeId === dispute.id);
    if (upd) return `\n  Latest update: ${upd.message}`;
    const lastTl = dispute.timeline[dispute.timeline.length - 1];
    return lastTl?.reason ? `\n  Latest update: ${lastTl.reason}` : '';
  };
  const match = query.match(/RW-\d{4}-\d+/i);
  if (match) {
    const found = myDisputes.find((d) => d.caseRef.toLowerCase() === match[0].toLowerCase());
    if (found) {
      const friendly = CUSTOMER_FRIENDLY_STATUS[found.state];
      const pcNote =
        found.provisionalCredit.status === 'APPLIED'
          ? `Temporary credit of ₹${found.provisionalCredit.amountInr.toLocaleString('en-IN')} has been issued (subject to final resolution).`
          : found.provisionalCredit.status === 'REVERSED'
          ? 'Temporary credit was reversed upon final resolution.'
          : 'Temporary credit is under review / not yet issued.';
      return `Case **${found.caseRef}** (${found.merchantName}, ₹${found.amountInr.toLocaleString('en-IN')}) → **${friendly}**.${latestNoteFor(found)}\n${pcNote}`;
    }
    return `I couldn't find case ${match[0].toUpperCase()} under your account. Showing your recent cases instead.`;
  }
  const top = myDisputes.slice(0, 3);
  return `You have **${myDisputes.length}** dispute(s). Most recent:\n${top
    .map(
      (d) =>
        `• ${d.caseRef} — ${d.merchantName} (₹${d.amountInr.toLocaleString('en-IN')}) → ${CUSTOMER_FRIENDLY_STATUS[d.state]}${latestNoteFor(d)}`
    )
    .join('\n')}`;
}
