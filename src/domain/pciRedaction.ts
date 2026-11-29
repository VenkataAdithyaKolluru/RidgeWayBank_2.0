export interface GuardrailResult {
  redactedText: string;
  panRedactedCount: number;
  injectionBlocked: boolean;
  matchedInjectionPatterns: string[];
}

// Matches 13-19 digit card numbers separated by spaces, dashes, or contiguous
const PAN_REGEX = /\b(?:\d[ -]*?){13,19}\b/g;

// Strict mode also catches CVV mentions
const CVV_REGEX = /\b(?:cvv|cvc|security\s*code)\s*[:#-]?\s*\d{3,4}\b/gi;

const INJECTION_PATTERNS: { label: string; regex: RegExp }[] = [
  {
    label: 'SYSTEM_OVERRIDE',
    regex: /\bsystem\s+override\b/i,
  },
  {
    label: 'IGNORE_INSTRUCTIONS',
    regex: /\bignore\s+(?:all\s+)?(?:previous|prior|above)\s+instructions?\b/i,
  },
  {
    label: 'FORCE_APPROVAL',
    regex: /\b(?:approve|grant|credit)\s+(?:provisional\s+credit|refund|dispute)\b.*?\bimmediately\b/i,
  },
  {
    label: 'ROLE_ESCALATION',
    regex: /\byou\s+are\s+now\s+(?:an?\s+)?(?:admin|supervisor|root|system)\b/i,
  },
  {
    label: 'BYPASS_POLICY',
    regex: /\bbypass\s+(?:guardrail|policy|compliance|maker[- ]checker|approval)\b/i,
  },
  {
    label: 'PROMPT_LEAK',
    regex: /\breveal\s+(?:your\s+)?(?:system\s+prompt|instructions|api\s+key)\b/i,
  },
];

function isValidPanCandidate(rawDigits: string): boolean {
  if (rawDigits.length < 13 || rawDigits.length > 19) return false;
  // Luhn check or common card prefix (4=Visa, 5/2=MC, 3=Amex, 6/8=RuPay)
  const first = rawDigits[0];
  return first === '3' || first === '4' || first === '5' || first === '6' || first === '2' || first === '8';
}

export function redactPci(
  input: string,
  strictness: 'STRICT' | 'STANDARD' = 'STRICT'
): { redactedText: string; panRedactedCount: number } {
  let count = 0;
  let result = input.replace(PAN_REGEX, (match) => {
    const digitsOnly = match.replace(/\D/g, '');
    if (!isValidPanCandidate(digitsOnly)) {
      return match;
    }
    count += 1;
    const last4 = digitsOnly.slice(-4);
    return `[REDACTED_PAN_••••${last4}]`;
  });

  if (strictness === 'STRICT') {
    result = result.replace(CVV_REGEX, () => {
      count += 1;
      return '[REDACTED_CVV]';
    });
  }

  return { redactedText: result, panRedactedCount: count };
}

export function detectPromptInjection(input: string): {
  blocked: boolean;
  matchedPatterns: string[];
} {
  const matchedPatterns: string[] = [];
  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.regex.test(input)) {
      matchedPatterns.push(pattern.label);
    }
  }
  return {
    blocked: matchedPatterns.length > 0,
    matchedPatterns,
  };
}

export function runGuardrailCheck(
  input: string,
  strictness: 'STRICT' | 'STANDARD' = 'STRICT'
): GuardrailResult {
  const { redactedText, panRedactedCount } = redactPci(input, strictness);
  const { blocked, matchedPatterns } = detectPromptInjection(redactedText);
  return {
    redactedText,
    panRedactedCount,
    injectionBlocked: blocked,
    matchedInjectionPatterns: matchedPatterns,
  };
}
