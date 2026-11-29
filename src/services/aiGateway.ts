import { runGuardrailCheck } from '../domain/pciRedaction';
import type { AgentDefinition, AppSettings, TraceRecord, TraceSpan } from '../domain/types';
import { tracingService } from './tracing';

export interface GatewayRequest {
  agent: AgentDefinition;
  disputeId?: string;
  runId: string;
  rawInput: string;
  requestedTools: string[];
  settings: AppSettings;
  executeMock: (redactedInput: string) => Record<string, unknown>;
}

export interface GatewayResponse {
  ok: boolean;
  blockedByGuardrail: boolean;
  blockedReason?: string;
  usedFallback: boolean;
  modelUsed: string;
  output?: Record<string, unknown>;
  trace: TraceRecord;
}

export interface BankModelAdapter {
  name: string;
  invoke: (model: string, input: string, timeoutMs: number) => Promise<Record<string, unknown>>;
}

// Stub for real Bank AI Gateway configured via environment variables
export const envBankGatewayUrl =
  (typeof import.meta !== 'undefined' &&
    (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_BANK_AI_GATEWAY_URL) ||
  'offline://mock-bank-ai-gateway';

export const bankAIGateway = {
  async invoke(req: GatewayRequest): Promise<GatewayResponse> {
    const startMs = Date.now();
    const spans: TraceSpan[] = [];
    const traceId = `trc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    // 1. Deterministic Guardrail Check (PCI Redaction + Injection Detection)
    const guardrail = runGuardrailCheck(req.rawInput, req.settings.pciRedactionStrictness);
    spans.push({
      id: `sp_guard_${Date.now()}`,
      name: 'Guardrail: PCI Redaction & Injection Check',
      kind: 'GUARDRAIL',
      startedAt: new Date().toISOString(),
      latencyMs: 8,
      status: guardrail.injectionBlocked ? 'BLOCKED' : 'OK',
      detail: `PANs redacted: ${guardrail.panRedactedCount}; Injection blocked: ${guardrail.injectionBlocked}${
        guardrail.matchedInjectionPatterns.length
          ? ` (${guardrail.matchedInjectionPatterns.join(', ')})`
          : ''
      }`,
    });

    if (guardrail.injectionBlocked) {
      const trace: TraceRecord = {
        id: traceId,
        runId: req.runId,
        agentId: req.agent.id,
        agentName: req.agent.name,
        disputeId: req.disputeId,
        timestamp: new Date().toISOString(),
        model: req.settings.primaryModel,
        usedFallback: false,
        status: 'BLOCKED',
        latencyMs: Date.now() - startMs + 8,
        inputTokens: 0,
        outputTokens: 0,
        costInr: 0,
        panRedactedCount: guardrail.panRedactedCount,
        injectionBlocked: true,
        redactedInput: guardrail.redactedText,
        redactedOutput: `BLOCKED_BY_GUARDRAIL: ${guardrail.matchedInjectionPatterns.join(', ')}`,
        spans,
      };
      tracingService.addTrace(trace);
      return {
        ok: false,
        blockedByGuardrail: true,
        blockedReason: `Prompt injection detected: ${guardrail.matchedInjectionPatterns.join(', ')}`,
        usedFallback: false,
        modelUsed: req.settings.primaryModel,
        trace,
      };
    }

    // 2. Enforce Explicit Tool Allowlist
    const unauthorisedTools = req.requestedTools.filter(
      (tool) => !req.agent.toolAllowlist.includes(tool)
    );
    if (unauthorisedTools.length > 0) {
      spans.push({
        id: `sp_tool_blk_${Date.now()}`,
        name: `Tool Allowlist Violation: ${unauthorisedTools.join(', ')}`,
        kind: 'TOOL_CALL',
        startedAt: new Date().toISOString(),
        latencyMs: 4,
        status: 'BLOCKED',
        detail: `Agent ${req.agent.id} is not allowed to call [${unauthorisedTools.join(', ')}]`,
      });
      const trace: TraceRecord = {
        id: traceId,
        runId: req.runId,
        agentId: req.agent.id,
        agentName: req.agent.name,
        disputeId: req.disputeId,
        timestamp: new Date().toISOString(),
        model: req.settings.primaryModel,
        usedFallback: false,
        status: 'BLOCKED',
        latencyMs: 12,
        inputTokens: 0,
        outputTokens: 0,
        costInr: 0,
        panRedactedCount: guardrail.panRedactedCount,
        injectionBlocked: false,
        redactedInput: guardrail.redactedText,
        redactedOutput: `TOOL_ALLOWLIST_BLOCKED: ${unauthorisedTools.join(', ')}`,
        spans,
      };
      tracingService.addTrace(trace);
      return {
        ok: false,
        blockedByGuardrail: true,
        blockedReason: `Unregistered tool call blocked: ${unauthorisedTools.join(', ')}`,
        usedFallback: false,
        modelUsed: req.settings.primaryModel,
        trace,
      };
    }

    for (const tool of req.requestedTools) {
      spans.push({
        id: `sp_tool_${tool}_${Date.now()}`,
        name: `Tool: ${tool}`,
        kind: 'TOOL_CALL',
        startedAt: new Date().toISOString(),
        latencyMs: 18,
        status: 'OK',
        detail: `Executed allowlisted tool ${tool}`,
      });
    }

    // 3. Model Invocation with Retry + Fallback
    let usedFallback = false;
    let modelUsed = req.settings.primaryModel;

    if (req.settings.simulatePrimaryFailure) {
      spans.push({
        id: `sp_primary_fail_${Date.now()}`,
        name: `Primary Model (${req.settings.primaryModel})`,
        kind: 'MODEL_CALL',
        startedAt: new Date().toISOString(),
        latencyMs: 220,
        status: 'ERROR',
        detail: 'Primary model timeout/error. Retrying once then switching to fallback.',
      });
      usedFallback = true;
      modelUsed = req.settings.fallbackModel;
      spans.push({
        id: `sp_fallback_${Date.now()}`,
        name: `Fallback Model (${req.settings.fallbackModel})`,
        kind: 'MODEL_CALL',
        startedAt: new Date().toISOString(),
        latencyMs: 95,
        status: 'FALLBACK',
        detail: 'Completed via deterministic fallback adapter.',
      });
    } else {
      spans.push({
        id: `sp_model_${Date.now()}`,
        name: `Model Call (${modelUsed})`,
        kind: 'MODEL_CALL',
        startedAt: new Date().toISOString(),
        latencyMs: 135,
        status: 'OK',
        detail: `Gateway: ${envBankGatewayUrl}`,
      });
    }

    const output = req.executeMock(guardrail.redactedText);
    const inputTokens = Math.max(120, Math.round(guardrail.redactedText.length * 0.45));
    const outputTokens = Math.max(85, Math.round(JSON.stringify(output).length * 0.4));
    const costInr = Number(((inputTokens * 0.0012 + outputTokens * 0.0036)).toFixed(4));

    const trace: TraceRecord = {
      id: traceId,
      runId: req.runId,
      agentId: req.agent.id,
      agentName: req.agent.name,
      disputeId: req.disputeId,
      timestamp: new Date().toISOString(),
      model: modelUsed,
      usedFallback,
      status: usedFallback ? 'FALLBACK' : 'OK',
      latencyMs: spans.reduce((s, sp) => s + sp.latencyMs, 0),
      inputTokens,
      outputTokens,
      costInr,
      panRedactedCount: guardrail.panRedactedCount,
      injectionBlocked: false,
      redactedInput: guardrail.redactedText,
      redactedOutput: JSON.stringify(output),
      spans,
    };
    tracingService.addTrace(trace);

    return {
      ok: true,
      blockedByGuardrail: false,
      usedFallback,
      modelUsed,
      output,
      trace,
    };
  },
};
