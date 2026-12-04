export interface ServerConfig {
  nodeEnv: string;
  port: number;
  corsOrigin: string;
  agentExecutionMode: 'live' | 'simulated';
  aiGatewayUrl: string;
  aiGatewayApiKey: string;
  aiGatewayTimeoutMs: number;
  primaryModel: string;
  fallbackModel: string;
  criticModel: string;
  criticFallbackModel: string;
  enableCriticBehindAllAgents: boolean;
  pciRedactionStrictness: 'STRICT' | 'STANDARD';
  freeformCustomerChatDisabled: boolean;
  cardPlatformRateLimitRps: number;
  provisionalCreditThresholdInr: number;
  dailyBatchCutoffIst: string;
  databaseUrl: string;
  redisUrl: string;
  mcp: {
    vaultEndpoint: string;
    rbiLedgerEndpoint: string;
    networkRulesCmd: string;
  };
}

function readEnv(key: string, fallback: string): string {
  const val = typeof process !== 'undefined' ? process.env[key] : undefined;
  return val && val.trim().length > 0 ? val.trim() : fallback;
}

export function loadServerConfig(): ServerConfig {
  const mode = readEnv('AGENT_EXECUTION_MODE', 'simulated');
  const strictness = readEnv('PCI_REDACTION_STRICTNESS', 'STRICT');

  return {
    nodeEnv: readEnv('NODE_ENV', 'development'),
    port: Number(readEnv('PORT', '8081')) || 8081,
    corsOrigin: readEnv('CORS_ORIGIN', 'http://localhost:5173'),
    agentExecutionMode: mode === 'live' ? 'live' : 'simulated',
    aiGatewayUrl: readEnv('BANK_AI_GATEWAY_URL', 'https://ai-gateway.internal.ridgewaybank.in/v1'),
    aiGatewayApiKey: readEnv('BANK_AI_GATEWAY_API_KEY', ''),
    aiGatewayTimeoutMs: Number(readEnv('BANK_AI_GATEWAY_TIMEOUT_MS', '8000')) || 8000,
    primaryModel: readEnv('BANK_AI_PRIMARY_MODEL', 'gemini3.5-flash-lite'),
    fallbackModel: readEnv('BANK_AI_FALLBACK_MODEL', 'gpt-4o-mini'),
    criticModel: readEnv('BANK_AI_CRITIC_MODEL', 'gemini-2.5-pro-critic-gw'),
    criticFallbackModel: readEnv('BANK_AI_CRITIC_FALLBACK_MODEL', 'deterministic-rule-critic-v1'),
    enableCriticBehindAllAgents: readEnv('ENABLE_CRITIC_BEHIND_ALL_AGENTS', 'true') !== 'false',
    pciRedactionStrictness: strictness === 'STANDARD' ? 'STANDARD' : 'STRICT',
    freeformCustomerChatDisabled: readEnv('FREEFORM_CUSTOMER_CHAT_DISABLED', 'true') !== 'false',
    cardPlatformRateLimitRps: Number(readEnv('CARD_PLATFORM_RATE_LIMIT_RPS', '10')) || 10,
    provisionalCreditThresholdInr:
      Number(readEnv('PROVISIONAL_CREDIT_SUPERVISOR_THRESHOLD_INR', '40000')) || 40000,
    dailyBatchCutoffIst: readEnv('DAILY_BATCH_CUTOFF_IST', '17:00'),
    databaseUrl: readEnv(
      'DATABASE_URL',
      'postgresql://disputes_app:local@127.0.0.1:5432/ridgeway_disputes'
    ),
    redisUrl: readEnv('REDIS_URL', 'redis://127.0.0.1:6379/0'),
    mcp: {
      vaultEndpoint: readEnv('MCP_VAULT_ENDPOINT', 'https://vault-mcp.internal.ridgewaybank.in/sse'),
      rbiLedgerEndpoint: readEnv(
        'MCP_RBI_LEDGER_ENDPOINT',
        'https://rbi-ledger-mcp.internal.ridgewaybank.in/v1'
      ),
      networkRulesCmd: readEnv(
        'MCP_NETWORK_RULES_CMD',
        'npx @ridgeway/network-rules-mcp --networks=VISA,MASTERCARD,RUPAY,AMEX'
      ),
    },
  };
}
