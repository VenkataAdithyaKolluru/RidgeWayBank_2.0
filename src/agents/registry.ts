import type { AgentDefinition } from '../domain/types';

export const INITIAL_AGENTS: AgentDefinition[] = [
  // Deterministic Agents
  {
    id: 'deadline_agent',
    name: 'Deadline & RBI Clock Agent',
    type: 'DETERMINISTIC',
    version: '2.1.0',
    enabled: true,
    description:
      'Computes 17:00 IST network cut-offs, raises 72h Amber & 24h Red alerts, and evaluates RBI T+8/T+10/T+75/T+90 statutory clocks.',
    inputs: ['dispute', 'simulatedNowIso', 'networkRules'],
    outputs: ['networkAlert', 'hoursToCutoff', 'rbiWatchlistFlags'],
    toolAllowlist: ['read_dispute', 'read_network_rules', 'emit_deadline_alert'],
  },
  {
    id: 'guardrail_agent',
    name: 'Guardrail & PCI Redaction Agent',
    type: 'DETERMINISTIC',
    version: '3.0.1',
    enabled: true,
    description:
      'Redacts 13-19 digit PANs and CVVs before any LLM call and blocks prompt-injection payloads.',
    inputs: ['rawText', 'redactionStrictness'],
    outputs: ['redactedText', 'panRedactedCount', 'injectionBlocked'],
    toolAllowlist: ['redact_pci', 'detect_injection', 'log_trace_span'],
  },
  {
    id: 'batch_export_agent',
    name: 'Daily Network Batch Exporter',
    type: 'DETERMINISTIC',
    version: '1.4.0',
    enabled: true,
    description:
      'Packages QUEUED_FOR_DAILY_BATCH disputes per network into a bulk CSV file for 17:00 IST upload.',
    inputs: ['network', 'queuedDisputes'],
    outputs: ['csvFile', 'filedDisputeIds'],
    toolAllowlist: ['read_queued_disputes', 'generate_network_csv', 'transition_to_filed'],
  },

  // LLM Agents
  {
    id: 'intake_agent',
    name: 'Intake Agent',
    type: 'LLM',
    version: '1.8.0',
    enabled: true,
    description:
      'Classifies unstructured emails, call notes, or branch notes, extracts dispute fields, and checks mandatory evidence.',
    inputs: ['emailOrNoteText', 'customerContext'],
    outputs: ['category', 'extractedAmount', 'missingEvidence', 'recommendedState'],
    toolAllowlist: ['read_email', 'lookup_warehouse_txn', 'read_network_rules'],
  },
  {
    id: 'reason_code_agent',
    name: 'Reason-Code & Evidence Agent',
    type: 'LLM',
    version: '2.3.0',
    enabled: true,
    description:
      'Suggests optimal network reason code and required evidence checklist using the editable network rule table.',
    inputs: ['dispute', 'networkRules'],
    outputs: ['suggestedReasonCode', 'confidence', 'missingEvidence', 'rationale'],
    toolAllowlist: ['read_dispute', 'read_network_rules', 'lookup_warehouse_txn'],
  },
  {
    id: 'evidence_agent',
    name: 'Evidence Completeness Agent',
    type: 'LLM',
    version: '1.6.0',
    enabled: true,
    description:
      'Reviews uploaded receipts, statements, delivery proofs, and email threads to flag gaps before READY_TO_FILE.',
    inputs: ['dispute', 'evidenceItems', 'networkRules'],
    outputs: ['isComplete', 'missingItems', 'qualitySummary'],
    toolAllowlist: ['read_dispute', 'read_evidence', 'read_network_rules'],
  },
  {
    id: 'merchant_clarity_agent',
    name: 'Merchant Clarity Agent',
    type: 'LLM',
    version: '1.3.0',
    enabled: true,
    description:
      'Generates a plain-language merchant explanation linking raw descriptors to trading name, city, and auth method.',
    inputs: ['rawDescriptor', 'merchantRecord', 'authMethod'],
    outputs: ['plainLanguageExplanation'],
    toolAllowlist: ['lookup_warehouse_txn', 'read_merchant_directory'],
  },
  {
    id: 'representment_drafter',
    name: 'Representment Drafter',
    type: 'LLM',
    version: '1.5.0',
    enabled: true,
    description:
      'Drafts structured representment or pre-arbitration rebuttal packages for Dispute Analyst review.',
    inputs: ['dispute', 'evidenceItems', 'networkRules'],
    outputs: ['draftRebuttalText', 'citedEvidenceIds'],
    toolAllowlist: ['read_dispute', 'read_evidence', 'read_network_rules'],
  },
  {
    id: 'critic_agent',
    name: 'Critic & Groundedness Agent',
    type: 'LLM',
    version: '1.0.0',
    enabled: true,
    description:
      'Validates outputs of all other agents for groundedness, evidence references, and unsupported claims, triggering fallback when reliability is insufficient.',
    inputs: ['agentOutput', 'dispute', 'networkRules'],
    outputs: ['passed', 'groundednessScore', 'issues', 'fallbackTriggered'],
    toolAllowlist: ['read_dispute', 'read_evidence', 'read_network_rules', 'validate_groundedness'],
  },
];
