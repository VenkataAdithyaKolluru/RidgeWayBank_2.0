import { describe, it, expect } from 'vitest';
import {
  canTransitionState,
  evaluateProvisionalCreditTier,
  hasPermission,
  requiresMakerCheckerForState,
  validateMakerChecker,
} from './permissions';

describe('Permissions & Maker-Checker Matrix', () => {
  it('enforces role boundaries', () => {
    expect(hasPermission('CUSTOMER', 'RAISE_DISPUTE')).toBe(true);
    expect(hasPermission('CUSTOMER', 'APPROVE_HIGH_VALUE_PC')).toBe(false);
    expect(hasPermission('DISPUTE_OPERATOR', 'CONFIRM_LOW_VALUE_PC')).toBe(true);
    expect(hasPermission('DISPUTE_OPERATOR', 'APPROVE_HIGH_VALUE_PC')).toBe(false);
    expect(hasPermission('DISPUTE_OPERATOR', 'VIEW_EMAIL_QUEUE')).toBe(true);
    expect(hasPermission('DISPUTE_OPERATOR', 'VIEW_DISPUTE_QUEUE')).toBe(true);
    expect(hasPermission('OPS_GOVERNANCE_APPROVER', 'APPROVE_HIGH_VALUE_PC')).toBe(true);
    expect(hasPermission('OPS_GOVERNANCE_APPROVER', 'VIEW_FRAUD_HANDOFF')).toBe(true);
    expect(hasPermission('OPS_GOVERNANCE_APPROVER', 'EXPORT_DAILY_BATCH')).toBe(true);
    expect(hasPermission('OPS_GOVERNANCE_APPROVER', 'VIEW_GOVERNANCE_DASHBOARD')).toBe(true);
    expect(hasPermission('PLATFORM_OWNER', 'VIEW_BUSINESS_DASHBOARD')).toBe(true);
    expect(hasPermission('PLATFORM_OWNER', 'RUN_BACKTEST')).toBe(true);
    expect(hasPermission('DISPUTE_OPERATOR', 'VIEW_BUSINESS_DASHBOARD')).toBe(false);
    expect(hasPermission('OPS_GOVERNANCE_APPROVER', 'VIEW_BUSINESS_DASHBOARD')).toBe(false);
  });

  it('requires Ops Governance approval for overrides, low confidence, or RBI breaches', () => {
    const standard = evaluateProvisionalCreditTier(
      { amountInr: 12000, rbiCompensationFlag: false },
      false
    );
    expect(standard.requiresSupervisor).toBe(false);

    const rbiWatchlist = evaluateProvisionalCreditTier(
      { amountInr: 12000, rbiCompensationFlag: true },
      true
    );
    expect(rbiWatchlist.requiresSupervisor).toBe(true);
  });

  it('blocks self-approval via maker-checker rule', () => {
    const fail = validateMakerChecker('usr_sup_1', 'usr_sup_1');
    expect(fail.valid).toBe(false);
    const pass = validateMakerChecker('usr_analyst_1', 'usr_sup_1');
    expect(pass.valid).toBe(true);
  });

  it('enforces state transition RBAC and maker-checker scope', () => {
    expect(canTransitionState('CUSTOMER', 'FILED_WITH_NETWORK').allowed).toBe(false);
    expect(canTransitionState('PLATFORM_OWNER', 'PROVISIONAL_CREDIT_DECISION').allowed).toBe(false);
    expect(canTransitionState('OPS_GOVERNANCE_APPROVER', 'FILED_WITH_NETWORK').allowed).toBe(true);
    expect(requiresMakerCheckerForState('READY_TO_FILE')).toBe(true);
    expect(requiresMakerCheckerForState('EVIDENCE_GATHERING')).toBe(false);
  });
});
