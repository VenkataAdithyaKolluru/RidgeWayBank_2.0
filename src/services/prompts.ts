import type { PromptVersion } from '../domain/types';

export const INITIAL_PROMPTS: PromptVersion[] = [
  {
    id: 'pv_intake_1',
    agentId: 'intake_agent',
    version: 1,
    systemPrompt:
      'You are Ridgeway Bank Intake Agent. Extract disputedAmountInr, merchantName, category, and check mandatory evidence against {{network_rules}}. Never accept raw PANs.',
    variables: ['network_rules', 'customer_context'],
    createdAt: '2026-10-01T09:00:00+05:30',
    createdBy: 'Admin-1 (Suresh Menon)',
    approvedBy: 'Admin-2 (Kavita Rao)',
    status: 'PUBLISHED',
  },
  {
    id: 'pv_reason_1',
    agentId: 'reason_code_agent',
    version: 1,
    systemPrompt:
      'You are Ridgeway Bank Reason-Code Agent. Select the exact {{network}} reason code from {{network_rules}} based on cardInPossession={{card_in_possession}} and authMethod={{auth_method}}.',
    variables: ['network', 'network_rules', 'card_in_possession', 'auth_method'],
    createdAt: '2026-10-05T11:00:00+05:30',
    createdBy: 'Admin-1 (Suresh Menon)',
    approvedBy: 'Admin-2 (Kavita Rao)',
    status: 'PUBLISHED',
  },
  {
    id: 'pv_evidence_1',
    agentId: 'evidence_agent',
    version: 1,
    systemPrompt:
      'Review uploaded evidence {{evidence_list}} against required items {{required_evidence}} and flag gaps before READY_TO_FILE.',
    variables: ['evidence_list', 'required_evidence'],
    createdAt: '2026-10-08T14:00:00+05:30',
    createdBy: 'Admin-1 (Suresh Menon)',
    approvedBy: 'Admin-2 (Kavita Rao)',
    status: 'PUBLISHED',
  },
  {
    id: 'pv_clarity_1',
    agentId: 'merchant_clarity_agent',
    version: 1,
    systemPrompt:
      'Explain raw statement descriptor {{raw_descriptor}} as trading name {{merchant_name}} in {{merchant_city}} with auth {{auth_method}}.',
    variables: ['raw_descriptor', 'merchant_name', 'merchant_city', 'auth_method'],
    createdAt: '2026-10-10T10:00:00+05:30',
    createdBy: 'Admin-1 (Suresh Menon)',
    approvedBy: 'Admin-2 (Kavita Rao)',
    status: 'PUBLISHED',
  },
  {
    id: 'pv_rep_1',
    agentId: 'representment_drafter',
    version: 1,
    systemPrompt:
      'Draft a concise network representment rebuttal for {{dispute_id}} citing {{reason_code}} and verified evidence {{evidence_list}}.',
    variables: ['dispute_id', 'reason_code', 'evidence_list'],
    createdAt: '2026-10-12T16:00:00+05:30',
    createdBy: 'Admin-1 (Suresh Menon)',
    approvedBy: 'Admin-2 (Kavita Rao)',
    status: 'PUBLISHED',
  },
];
