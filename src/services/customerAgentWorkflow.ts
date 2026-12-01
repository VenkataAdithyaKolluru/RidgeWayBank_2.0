import { suggestReasonCodeForDispute } from '../domain/reasonCodes';
import { runGuardrailCheck } from '../domain/pciRedaction';
import type {
  Dispute,
  DisputeCategory,
  EvidenceItem,
  EvidenceType,
  NetworkRule,
  Transaction,
} from '../domain/types';

export type CustomerChatIntent = 'RAISE_DISPUTE' | 'CHECK_STATUS' | 'HELP' | 'GENERAL';

export type CustomerWorkflowPhase =
  | 'IDLE'
  | 'SELECT_TRANSACTION'
  | 'ASK_REASON'
  | 'ASK_DETAILS'
  | 'UPLOAD_DOCUMENTS'
  | 'VERIFICATION_SUMMARY'
  | 'COMPLETED';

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

export function detectCustomerIntent(rawInput: string): {
  intent: CustomerChatIntent;
  safeInput: string;
  blocked: boolean;
  blockReason?: string;
} {
  const guard = runGuardrailCheck(rawInput);
  if (guard.injectionBlocked) {
    return {
      intent: 'HELP',
      safeInput: guard.redactedText,
      blocked: true,
      blockReason:
        'For your security, please do not enter system instructions or full 16-digit card numbers/CVVs in chat.',
    };
  }

  const lower = guard.redactedText.toLowerCase();
  if (
    /\b(status|track|existing|my dispute|case|rw-2026|progress|update)\b/.test(lower) &&
    !/\b(raise|new|file|start|dispute a|unrecogni[sz]ed)\b/.test(lower)
  ) {
    return { intent: 'CHECK_STATUS', safeInput: guard.redactedText, blocked: false };
  }
  if (
    /\b(raise|dispute|chargeback|fraud|unrecogni[sz]ed|double|duplicate|not received|didn'?t receive|cancel|refund|wrong|scam|report)\b/.test(
      lower
    )
  ) {
    return { intent: 'RAISE_DISPUTE', safeInput: guard.redactedText, blocked: false };
  }
  if (/\b(help|how|what can you|guide|docs|documents)\b/.test(lower)) {
    return { intent: 'HELP', safeInput: guard.redactedText, blocked: false };
  }
  return { intent: 'GENERAL', safeInput: guard.redactedText, blocked: false };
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
  if (/\b(stolen|lost|fraud|hacked|unauthori[sz]ed|compromised|not me)\b/.test(lower))
    return 'FRAUD_UNAUTHORISED';
  if (/\b(unrecogni[sz]ed|don'?t know|unknown|what is this|weird merchant)\b/.test(lower))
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
  const required =
    suggestion.requiredEvidence.length > 0
      ? suggestion.requiredEvidence
      : (['STATEMENT'] as EvidenceType[]);

  return {
    reasonCode: suggestion.reasonCode,
    reasonDescription: suggestion.description,
    requiredEvidence: required,
  };
}

export function validateUploadedDocuments(
  required: EvidenceType[],
  uploaded: EvidenceItem[]
): {
  valid: boolean;
  missing: EvidenceType[];
  invalid: EvidenceItem[];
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
      summary: `All ${required.length} mandatory document(s) validated.`,
    };
  }

  const parts: string[] = [];
  if (missing.length > 0) {
    parts.push(`Missing: ${missing.map((m) => EVIDENCE_LABELS[m]).join(', ')}`);
  }
  if (invalid.length > 0) {
    parts.push(`Invalid/unverified: ${invalid.map((i) => i.name).join(', ')}`);
  }

  return {
    valid: false,
    missing,
    invalid,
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

export function formatDisputeStatusSummary(myDisputes: Dispute[], query: string): string {
  if (myDisputes.length === 0) {
    return 'You currently have no active or past disputes on file. Would you like to raise a new dispute?';
  }
  const match = query.match(/RW-\d{4}-\d+/i);
  if (match) {
    const found = myDisputes.find((d) => d.caseRef.toLowerCase() === match[0].toLowerCase());
    if (found) {
      return `Case **${found.caseRef}** (${found.merchantName}, ₹${found.amountInr.toLocaleString('en-IN')}) is currently in **${found.state.replace(/_/g, ' ')}**${found.provisionalCredit?.status === 'APPLIED' ? ` with ₹${found.provisionalCredit.amountInr.toLocaleString('en-IN')} provisional credit applied` : ''}.`;
    }
    return `I couldn't find case ${match[0].toUpperCase()} under your account. Here are your recent cases instead.`;
  }
  const top = myDisputes.slice(0, 3);
  return `You have **${myDisputes.length}** dispute(s). Most recent:\n${top
    .map(
      (d) =>
        `• ${d.caseRef} — ${d.merchantName} (₹${d.amountInr.toLocaleString('en-IN')}) → ${d.state.replace(/_/g, ' ')}`
    )
    .join('\n')}`;
}
