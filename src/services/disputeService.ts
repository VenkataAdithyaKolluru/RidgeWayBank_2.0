import { z } from 'zod';
import type {
  Dispute,
  DisputeCategory,
  DisputeState,
  EvidenceItem,
  LockedTemplate,
  Role,
} from '../domain/types';
import { transitionDispute } from '../domain/stateMachine';
import {
  canTransitionState,
  hasPermission,
  requiresMakerCheckerForState,
  validateMakerChecker,
} from '../domain/permissions';

export function simulateLatency(ms = 120): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export const IntakeSchema = z.object({
  amountInr: z.number().positive('Amount must be greater than ₹0'),
  transactionDate: z.string().min(4, 'Transaction date is required'),
  merchantId: z.string().min(1, 'Merchant is required'),
  unrecognisedReason: z.string().min(5, 'Please provide a brief reason (min 5 characters)'),
  cardInPossession: z.enum(['YES', 'NO', 'NOT_SURE']),
  contactedMerchant: z.boolean(),
  category: z.enum([
    'UNRECOGNISED',
    'FRAUD_UNAUTHORISED',
    'DUPLICATE_CHARGE',
    'GOODS_NOT_RECEIVED',
    'DEFECTIVE_OR_NOT_AS_DESCRIBED',
    'SUBSCRIPTION_CANCELLED',
    'ATM_OR_CASH_DISPENSE',
  ]),
});

export function renderLockedTemplate(
  template: LockedTemplate,
  variables: Record<string, string>
): { ok: boolean; renderedSubject?: string; renderedBody?: string; error?: string } {
  const missing = template.requiredVariables.filter((v) => !variables[v]);
  if (missing.length > 0) {
    return {
      ok: false,
      error: `Missing required template variable(s): ${missing.join(', ')}`,
    };
  }
  let subject = template.subject;
  let body = template.body;
  for (const [k, val] of Object.entries(variables)) {
    const token = `{{${k}}}`;
    subject = subject.split(token).join(val);
    body = body.split(token).join(val);
  }
  return { ok: true, renderedSubject: subject, renderedBody: body };
}

export const disputeService = {
  async transition(params: {
    dispute: Dispute;
    toState: DisputeState;
    actorId: string;
    actorName: string;
    actorRole: Role;
    reason: string;
    nowIso: string;
    agentRunId?: string;
  }): Promise<Dispute> {
    await simulateLatency(90);
    const auth = canTransitionState(params.actorRole, params.toState);
    if (!auth.allowed) {
      throw new Error(auth.error);
    }
    if (requiresMakerCheckerForState(params.toState)) {
      const mc = validateMakerChecker(params.dispute.preparedByUserId, params.actorId);
      if (!mc.valid) {
        throw new Error(mc.error);
      }
    }
    return transitionDispute({
      dispute: params.dispute,
      toState: params.toState,
      actorId: params.actorId,
      actorName: params.actorName,
      actorRole: params.actorRole,
      reason: params.reason,
      timestamp: params.nowIso,
      agentRunId: params.agentRunId,
    });
  },

  async applyProvisionalCreditDecision(params: {
    dispute: Dispute;
    actorId: string;
    actorName: string;
    actorRole: Role;
    requiresSupervisor: boolean;
    nowIso: string;
  }): Promise<Dispute> {
    await simulateLatency(110);

    if (params.requiresSupervisor && !hasPermission(params.actorRole, 'APPROVE_HIGH_VALUE_PC')) {
      throw new Error(
        'Permission denied: High-value, override, or RBI-breach provisional credit requires Operations Supervisor approval.'
      );
    }
    if (!params.requiresSupervisor && !hasPermission(params.actorRole, 'CONFIRM_LOW_VALUE_PC')) {
      throw new Error('Permission denied for provisional credit confirmation.');
    }

    if (params.requiresSupervisor) {
      const mc = validateMakerChecker(params.dispute.preparedByUserId, params.actorId);
      if (!mc.valid) throw new Error(mc.error);
    }

    const withPc: Dispute = {
      ...params.dispute,
      provisionalCredit: {
        status: 'APPLIED',
        amountInr: params.dispute.amountInr,
        appliedAt: params.nowIso,
        approvedByUserId: params.actorId,
      },
      approvedByUserId: params.requiresSupervisor ? params.actorId : params.dispute.approvedByUserId,
      humanTouches: params.dispute.humanTouches + 1,
    };

    // Move through PROVISIONAL_CREDIT_DECISION -> EVIDENCE_GATHERING if currently in CATEGORISED or PROVISIONAL_CREDIT_DECISION
    let updated = withPc;
    if (updated.state === 'CATEGORISED') {
      updated = transitionDispute({
        dispute: updated,
        toState: 'PROVISIONAL_CREDIT_DECISION',
        actorId: params.actorId,
        actorName: params.actorName,
        actorRole: params.actorRole,
        reason: `Provisional credit of ₹${updated.amountInr} approved`,
        timestamp: params.nowIso,
      });
    }
    if (updated.state === 'PROVISIONAL_CREDIT_DECISION') {
      updated = transitionDispute({
        dispute: updated,
        toState: 'EVIDENCE_GATHERING',
        actorId: params.actorId,
        actorName: params.actorName,
        actorRole: params.actorRole,
        reason: 'Provisional credit applied; proceeding to evidence gathering',
        timestamp: params.nowIso,
      });
    }
    return updated;
  },

  async attachEvidence(dispute: Dispute, item: EvidenceItem): Promise<Dispute> {
    await simulateLatency(70);
    return {
      ...dispute,
      evidence: [...dispute.evidence, item],
    };
  },

  async updateCategoryAndReason(params: {
    dispute: Dispute;
    category: DisputeCategory;
    reasonCode: string;
    reasonCodeDescription: string;
    actorId: string;
    overrideJustification?: string;
    isOverride: boolean;
  }): Promise<Dispute> {
    await simulateLatency(80);
    return {
      ...params.dispute,
      category: params.category,
      reasonCode: params.reasonCode,
      reasonCodeDescription: params.reasonCodeDescription,
      preparedByUserId: params.actorId,
      humanTouches: params.dispute.humanTouches + 1,
      aiRecommendation: params.dispute.aiRecommendation
        ? {
            ...params.dispute.aiRecommendation,
            status: params.isOverride ? 'EDITED' : 'ACCEPTED',
            reviewedByUserId: params.actorId,
            overrideJustification: params.overrideJustification,
          }
        : undefined,
    };
  },
};
