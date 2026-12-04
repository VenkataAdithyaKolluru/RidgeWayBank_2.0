import { evaluateDualClocks } from '../src/domain/deadlines.ts';
import { validateMakerChecker } from '../src/domain/permissions.ts';
import { runGuardrailCheck } from '../src/domain/pciRedaction.ts';
import { evaluatePhase2CriticRouting, suggestReasonCodeForDispute } from '../src/domain/reasonCodes.ts';
import type { CardNetwork, Dispute, DisputeCategory, Role } from '../src/domain/types.ts';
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

export interface RequestContext {
  role?: Role;
  userId?: string;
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

  public findDispute(id: string) {
    return this.db.findDisputeById(id);
  }

  public createDispute(dispute: Dispute) {
    return this.db.createDispute(dispute);
  }

  public updateDispute(dispute: Dispute) {
    return this.db.updateDispute(dispute);
  }

  public getRules() {
    return this.db.listNetworkRules();
  }

  public listQueuedForBatch(network?: CardNetwork) {
    return this.db.listQueuedForBatch(network);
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
  store: DisputesBackendStore,
  ctx: RequestContext = {}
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

  // 3. Create Dispute (Guided Intake + PCI Guardrail)
  if (method === 'POST' && path === '/api/disputes') {
    if (ctx.role && !['CUSTOMER', 'DISPUTE_OPERATOR'].includes(ctx.role)) {
      return { status: 403, body: { error: `Role ${ctx.role} cannot raise disputes.` } };
    }
    const rawDesc = typeof body?.description === 'string' ? body.description : '';
    const guard = runGuardrailCheck(rawDesc, config.pciRedactionStrictness);
    if (guard.injectionBlocked) {
      return {
        status: 403,
        body: { error: `Blocked by Guardrail: ${guard.matchedInjectionPatterns.join(', ')}` },
      };
    }

    const amountInr = Number(body?.amountInr) || 2500;
    const network = (typeof body?.network === 'string' ? body.network : 'VISA') as CardNetwork;
    const category = (
      typeof body?.category === 'string' ? body.category : 'GOODS_NOT_RECEIVED'
    ) as DisputeCategory;
    const id = `dsp_api_${Date.now()}`;
    const nowIso = new Date().toISOString();

    const created: Dispute = {
      id,
      caseRef: `RW-API-${String(store.getDisputes().length + 1).padStart(4, '0')}`,
      customerId: typeof body?.customerId === 'string' ? body.customerId : 'cust_001',
      customerName: typeof body?.customerName === 'string' ? body.customerName : 'Aarav Sharma',
      transactionId: typeof body?.transactionId === 'string' ? body.transactionId : 'tx_0001',
      tokenisedCard: 'tok_001',
      maskedPan: '•••• 1234',
      network,
      amountInr,
      transactionDate: nowIso,
      raisedAt: nowIso,
      reportedWithin3WorkingDays: true,
      merchantId: 'm_01',
      merchantName: typeof body?.merchantName === 'string' ? body.merchantName : 'Lakeside Grocers',
      rawDescriptor: 'LKSIDE GRCR BLR',
      merchantCity: 'Bengaluru',
      merchantCategory: 'Groceries',
      authMethod: '3DS',
      category,
      reasonCode: 'PENDING',
      reasonCodeDescription: 'Awaiting operator classification',
      state: 'RAISED',
      cardInPossession: 'YES',
      contactedMerchant: false,
      unrecognisedReason: guard.redactedText || 'Submitted via backend API',
      requiredEvidence: ['RECEIPT'],
      evidence: [],
      provisionalCredit: { status: 'NONE', amountInr: 0 },
      preparedByUserId: ctx.userId ?? 'usr_operator_1',
      timeline: [
        {
          id: `tl_${Date.now()}`,
          timestamp: nowIso,
          fromState: null,
          toState: 'RAISED',
          actorId: ctx.userId ?? 'usr_operator_1',
          actorName: 'Backend Intake API',
          actorRole: ctx.role ?? 'DISPUTE_OPERATOR',
          reason: 'Dispute created via POST /api/disputes',
        },
      ],
      intakeChannel: 'CUSTOMER_APP',
    };

    store.createDispute(created);
    return {
      status: 201,
      body: {
        dispute: created,
        panRedactedCount: guard.panRedactedCount,
      },
    };
  }

  // 4. Get Single Dispute
  const singleMatch = path.match(/^\/api\/disputes\/([^/]+)$/);
  if (method === 'GET' && singleMatch) {
    const dispute = store.findDispute(singleMatch[1]!);
    if (!dispute) return { status: 404, body: { error: 'Dispute not found' } };
    return { status: 200, body: { dispute } };
  }

  // 5. Invoke Agent via Bank AI Gateway
  const agentRunMatch = path.match(/^\/api\/disputes\/([^/]+)\/agent-run$/);
  if (method === 'POST' && agentRunMatch) {
    const dispute = store.findDispute(agentRunMatch[1]!);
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

  // 6. Provisional Credit Decision (Maker-Checker & ₹40,000 Threshold + State Persistence)
  const pcMatch = path.match(/^\/api\/disputes\/([^/]+)\/provisional-credit$/);
  if (method === 'POST' && pcMatch) {
    const dispute = store.findDispute(pcMatch[1]!);
    if (!dispute) return { status: 404, body: { error: 'Dispute not found' } };

    const requiresMakerChecker = dispute.amountInr >= config.provisionalCreditThresholdInr;
    if (
      ctx.role &&
      requiresMakerChecker &&
      ctx.role !== 'OPS_GOVERNANCE_APPROVER'
    ) {
      return {
        status: 403,
        body: { error: 'Amounts >= ₹40,000 require OPS_GOVERNANCE_APPROVER role.' },
      };
    }

    const approverId =
      typeof body?.approverId === 'string' ? body.approverId : ctx.userId ?? '';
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

    const nowIso = new Date().toISOString();
    const updated: Dispute = {
      ...dispute,
      approvedByUserId: approverId || 'critic_orchestrator',
      provisionalCredit: {
        status: 'APPLIED',
        amountInr: dispute.amountInr,
        appliedAt: nowIso,
        approvedByUserId: approverId || 'critic_orchestrator',
      },
      timeline: [
        ...dispute.timeline,
        {
          id: `tl_pc_${Date.now()}`,
          timestamp: nowIso,
          fromState: dispute.state,
          toState: dispute.state,
          actorId: approverId || 'critic_orchestrator',
          actorName: approverId ? 'Ops Governance Approver' : 'Critic Orchestrator',
          actorRole: ctx.role ?? 'OPS_GOVERNANCE_APPROVER',
          reason: `Provisional credit ₹${dispute.amountInr} applied via backend API`,
        },
      ],
    };
    store.updateDispute(updated);

    return {
      status: 200,
      body: {
        disputeId: updated.id,
        provisionalCreditStatus: updated.provisionalCredit.status,
        amountInr: updated.amountInr,
        requiresMakerChecker,
        approvedByUserId: updated.approvedByUserId,
      },
    };
  }

  // 7. Daily Network Batch CSV Export (17:00 IST Cut-Off)
  if (method === 'POST' && path === '/api/batch/export') {
    if (ctx.role && ctx.role !== 'OPS_GOVERNANCE_APPROVER') {
      return {
        status: 403,
        body: { error: `Role ${ctx.role} is not authorized to export network batches.` },
      };
    }
    const network = typeof body?.network === 'string' ? (body.network as CardNetwork) : undefined;
    const queued = store.listQueuedForBatch(network);
    const nowIso = new Date().toISOString();
    const header = 'case_ref,network,reason_code,amount_inr,tokenised_card,state';
    const rows = queued.map((d) => {
      store.updateDispute({
        ...d,
        state: 'FILED_WITH_NETWORK',
        filedAt: nowIso,
      });
      return `${d.caseRef},${d.network},${d.reasonCode},${d.amountInr},${d.tokenisedCard},FILED_WITH_NETWORK`;
    });

    return {
      status: 200,
      body: {
        exportedCount: queued.length,
        cutoffIst: config.dailyBatchCutoffIst,
        network: network ?? 'ALL',
        csv: [header, ...rows].join('\n'),
      },
    };
  }

  // 8. Card Platform Rate-Limited Lookup (10 req/s cap + Warehouse fallback)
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

  // 9. Governance Metrics (Live RBI T+10 / T+90)
  if (method === 'GET' && path === '/api/governance/metrics') {
    if (
      ctx.role &&
      !['OPS_GOVERNANCE_APPROVER', 'PLATFORM_OWNER'].includes(ctx.role)
    ) {
      return {
        status: 403,
        body: { error: `Role ${ctx.role} cannot access governance metrics.` },
      };
    }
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
