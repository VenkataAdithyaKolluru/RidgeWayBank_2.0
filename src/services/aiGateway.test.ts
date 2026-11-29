import { describe, it, expect } from 'vitest';
import { INITIAL_AGENTS } from '../agents/registry';
import { bankAIGateway } from './aiGateway';
import { DEFAULT_SETTINGS } from './settings';
import { tracingService } from './tracing';

describe('BankAIGateway Tool Allowlist Enforcement', () => {
  it('blocks Intake Agent from calling queue_network_batch and logs a BLOCKED trace', async () => {
    tracingService.clear();
    const intake = INITIAL_AGENTS.find((a) => a.id === 'intake_agent')!;
    const res = await bankAIGateway.invoke({
      agent: intake,
      runId: 'run_allowlist_test',
      rawInput: 'Customer reports missing order #1024',
      requestedTools: ['queue_network_batch'],
      settings: DEFAULT_SETTINGS,
      executeMock: () => ({ status: 'SHOULD_NOT_RUN' }),
    });

    expect(res.ok).toBe(false);
    expect(res.blockedByGuardrail).toBe(true);
    expect(res.blockedReason).toContain('queue_network_batch');
    expect(res.trace.status).toBe('BLOCKED');
    expect(tracingService.getTraces()[0]?.id).toBe(res.trace.id);
  });
});
