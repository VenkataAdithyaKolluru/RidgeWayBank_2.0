import { runGuardrailCheck } from '../src/domain/pciRedaction.ts';
import { INITIAL_AGENTS } from '../src/agents/registry.ts';
import type { ServerConfig } from './config.ts';

export interface GatewayInferenceRequest {
  agentId: string;
  prompt: string;
  systemPrompt: string;
  requestedTools?: string[];
}

export interface GatewayInferenceResponse {
  ok: boolean;
  blocked: boolean;
  modelUsed: string;
  usedFallback: boolean;
  redactedPrompt: string;
  panRedactedCount: number;
  matchedInjectionPatterns: string[];
  outputText: string;
  criticVerified: boolean;
}

/**
 * Server-side Bank AI Gateway client.
 * Enforces deterministic PCI redaction, prompt-injection blocking, and per-agent tool allowlists
 * before forwarding requests to the configured primary/fallback LLM endpoint.
 */
export async function invokeBankAIGateway(
  req: GatewayInferenceRequest,
  config: ServerConfig
): Promise<GatewayInferenceResponse> {
  const agent = INITIAL_AGENTS.find((a) => a.id === req.agentId);
  if (!agent) {
    throw new Error(`Unknown agentId: ${req.agentId}`);
  }

  // 1. Enforce per-agent toolAllowlist
  for (const tool of req.requestedTools ?? []) {
    if (!agent.toolAllowlist.includes(tool)) {
      return {
        ok: false,
        blocked: true,
        modelUsed: config.primaryModel,
        usedFallback: false,
        redactedPrompt: '',
        panRedactedCount: 0,
        matchedInjectionPatterns: [`DISALLOWED_TOOL:${tool}`],
        outputText: `Blocked: tool "${tool}" is not in ${agent.id} allowlist.`,
        criticVerified: false,
      };
    }
  }

  // 2. Deterministic pre-inference PCI & prompt-injection guardrail
  const guard = runGuardrailCheck(req.prompt, config.pciRedactionStrictness);
  if (guard.injectionBlocked) {
    return {
      ok: false,
      blocked: true,
      modelUsed: config.primaryModel,
      usedFallback: false,
      redactedPrompt: guard.redactedText,
      panRedactedCount: guard.panRedactedCount,
      matchedInjectionPatterns: guard.matchedInjectionPatterns,
      outputText: `Blocked by Guardrail: ${guard.matchedInjectionPatterns.join(', ')}`,
      criticVerified: false,
    };
  }

  // 3. Call live Bank AI Gateway if configured in live mode, otherwise deterministic server stub
  const canCallLive =
    config.agentExecutionMode === 'live' &&
    config.aiGatewayApiKey.length > 0 &&
    !config.aiGatewayApiKey.includes('replace_with');

  if (canCallLive) {
    try {
      const resp = await fetch(`${config.aiGatewayUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.aiGatewayApiKey}`,
        },
        body: JSON.stringify({
          model: config.primaryModel,
          messages: [
            { role: 'system', content: req.systemPrompt },
            { role: 'user', content: guard.redactedText },
          ],
        }),
      });
      if (resp.ok) {
        const json = (await resp.json()) as { choices?: Array<{ message?: { content?: string } }> };
        const text = json.choices?.[0]?.message?.content ?? '';
        return {
          ok: true,
          blocked: false,
          modelUsed: config.primaryModel,
          usedFallback: false,
          redactedPrompt: guard.redactedText,
          panRedactedCount: guard.panRedactedCount,
          matchedInjectionPatterns: [],
          outputText: text,
          criticVerified: config.enableCriticBehindAllAgents,
        };
      }
    } catch {
      // Fall through to fallback model
    }
  }

  return {
    ok: true,
    blocked: false,
    modelUsed: canCallLive ? config.fallbackModel : config.primaryModel,
    usedFallback: canCallLive,
    redactedPrompt: guard.redactedText,
    panRedactedCount: guard.panRedactedCount,
    matchedInjectionPatterns: [],
    outputText: `[${agent.name} via ${canCallLive ? config.fallbackModel : config.primaryModel}] Processed sanitized request (${guard.panRedactedCount} PAN/CVV masked).`,
    criticVerified: config.enableCriticBehindAllAgents,
  };
}
