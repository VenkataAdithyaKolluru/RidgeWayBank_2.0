import { evaluateDualClocks } from '../src/domain/deadlines.ts';
import { validateMakerChecker } from '../src/domain/permissions.ts';
import { evaluatePhase2CriticRouting, suggestReasonCodeForDispute } from '../src/domain/reasonCodes.ts';
import { TokenBucketRateLimiter } from '../src/services/rateLimiter.ts';
import { INITIAL_PROMPTS } from '../src/services/prompts.ts';
import { invokeBankAIGateway } from './aiGatewayClient.ts';
import { createDatabaseClient, type DisputeRepository } from './db/client.ts';
import { getMcpTopology } from './mcpClient.ts';
import type { ServerConfig } from './config.ts';

export interface ApiResponse {
  status: number;
  body: unknown;
}

export class DisputesBackendStore {
  private readonly db: DisputeRepository;
  private readonly rateLimiter: TokenBucketRateLimiter;

  constructor(config: ServerConfig) {
    this.db = createDatabaseClient(config);
    this.rateLimiter = new TokenBucketRateLimiter(config.cardPlatformRateLimitRps);
  }

  public getDatabaseStatus() {
    return this.db.getStatus();
  }

  public getDisputes() {
    return this.db.listDisputes();
  }

  public getRules() {
    return this.db.listNetworkRules();
  }

  public tryCardPlatformCall() {
    return this.rateLimiter.tryAcquire();
  }
}

export async function handleApiRequest(
  method: string,
  path: string,
  body: Record<string, unknown> | null,
  config: ServerConfig,
  store: DisputesBackendStore
): Promise<ApiResponse> {
  // 1. Health & Readiness
  if (method === 'GET' && path === '/api/health') {
    return {
      status: 200,
      body: {
        status: 'ok',
        service: 'ridgeway-disputes-backend',
        database: store.getDatabaseStatus(),
        agentExecutionMode: config.agentExecutionMode,
        models: {
          primary: config.primaryModel,
          fallback: config.fallbackModel,
          critic: config.criticModel,
        },
        mcpServers: getMcpTopology(config),
        rateLimitRps: config.cardPlatformRateLimitRps,
        freeformCustomerChatDisabled: config.freeformCustomerChatDisabled,
      },
    };
  }

  // 2. List Disputes
  if (method === 'GET' && path === '/api/disputes') {
    const disputes = store.getDisputes();
    return {
      status: 200,
      body: {
        total: disputes.length,
        disputes: disputes.slice(0, 50),
      },
    };
  }

  // 3. Get Single Dispute
  const singleMatch = path.match(/^\/api\/disputes\/([^/]+)$/);
  if (method === 'GET' && singleMatch) {
    const dispute = store.getDisputes().find((d) => d.id === singleMatch[1]);
    if (!dispute) return { status: 404, body: { error: 'Dispute not found' } };
    return { status: 200, body: { dispute } };
  }

  // 4. Invoke Agent via Bank AI Gateway
  const agentRunMatch = path.match(/^\/api\/disputes\/([^/]+)\/agent-run$/);
  if (method === 'POST' && agentRunMatch) {
    const dispute = store.getDisputes().find((d) => d.id === agentRunMatch[1]);
    if (!dispute) return { status: 404, body: { error: 'Dispute not found' } };

    const agentId = typeof body?.agentId === 'string' ? body.agentId : 'reason_code_agent';
    const rawPrompt =
      typeof body?.prompt === 'string'
        ? body.prompt
        : `Evaluate dispute ${dispute.caseRef} for ${dispute.merchantName} (₹${dispute.amountInr}).`;
    const promptDef = INITIAL_PROMPTS.find((p) => p.agentId === agentId);

    const gatewayRes = await invokeBankAIGateway(
      {
        agentId,
        prompt: rawPrompt,
        systemPrompt: promptDef?.systemPrompt ?? 'Follow Ridgeway Bank dispute rules.',
        requestedTools: Array.isArray(body?.requestedTools)
          ? (body?.requestedTools as string[])
          : undefined,
      },
      config
    );

    if (gatewayRes.blocked) {
      return { status: 403, body: gatewayRes };
    }

    const sug = suggestReasonCodeForDispute(
      {
        network: dispute.network,
        category: dispute.category,
        cardInPossession: dispute.cardInPossession,
        authMethod: dispute.authMethod,
        amountInr: dispute.amountInr,
      },
      store.getRules()
    );

    const routing = evaluatePhase2CriticRouting({
      allScoresAbove90: sug.confidence > 0.9,
      amountInr: dispute.amountInr,
      reasonCode: sug.reasonCode,
    });

    return {
      status: 200,
      body: {
        disputeId: dispute.id,
        agentId,
        gateway: gatewayRes,
        recommendation: sug,
        phase2Routing: routing,
      },
    };
  }

  // 5. Provisional Credit Decision (Maker-Checker & ₹40,000 Threshold)
  const pcMatch = path.match(/^\/api\/disputes\/([^/]+)\/provisional-credit$/);
  if (method === 'POST' && pcMatch) {
    const dispute = store.getDisputes().find((d) => d.id === pcMatch[1]);
    if (!dispute) return { status: 404, body: { error: 'Dispute not found' } };

    const approverId = typeof body?.approverId === 'string' ? body.approverId : '';
    const requiresMakerChecker = dispute.amountInr >= config.provisionalCreditThresholdInr;
    if (requiresMakerChecker) {
      const mc = validateMakerChecker(dispute.preparedByUserId, approverId);
      if (!mc.valid) {
        return {
          status: 403,
          body: {
            error: mc.reason ?? 'Four-eyes Maker-Checker violation: preparer cannot self-approve.',
          },
        };
      }
    }

    return {
      status: 200,
      body: {
        disputeId: dispute.id,
        provisionalCreditStatus: 'APPLIED',
        amountInr: dispute.amountInr,
        requiresMakerChecker,
        approvedByUserId: approverId || 'critic_orchestrator',
      },
    };
  }

  // 6. Card Platform Rate-Limited Lookup (10 req/s cap + Warehouse fallback)
  if (method === 'GET' && path === '/api/card-platform/status') {
    const acquired = store.tryCardPlatformCall();
    return {
      status: 200,
      body: {
        source: acquired.allowed ? 'LIVE_CARD_PLATFORM' : 'CLOUD_WAREHOUSE_CACHE',
        rateLimitRps: config.cardPlatformRateLimitRps,
      },
    };
  }

  // 7. Governance Metrics (Live RBI T+10 / T+90)
  if (method === 'GET' && path === '/api/governance/metrics') {
    const disputes = store.getDisputes();
    const rules = store.getRules();
    const nowIso = '2026-12-01T12:00:00+05:30';
    let t10Breached = 0;
    let t90CompFlag = 0;

    for (const d of disputes) {
      const clocks = evaluateDualClocks(d, nowIso, rules);
      if (clocks.rbiProvisionalCreditBreached) t10Breached += 1;
      if (clocks.rbiCompensationFlag) t90CompFlag += 1;
    }

    return {
      status: 200,
      body: {
        totalDisputes: disputes.length,
        t10Breached,
        t90CompFlag,
        dailyBatchCutoffIst: config.dailyBatchCutoffIst,
      },
    };
  }

  return { status: 404, body: { error: `Route not found: ${method} ${path}` } };
}
