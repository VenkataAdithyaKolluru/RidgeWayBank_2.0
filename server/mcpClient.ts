import { INITIAL_MCP_CONNECTIONS } from '../src/data/seed.ts';
import type { ServerConfig } from './config.ts';

export interface McpServerStatus {
  id: string;
  name: string;
  transport: string;
  authMode: string;
  endpoint: string;
  toolsCount: number;
  status: 'CONNECTED' | 'CONFIGURED';
}

export function getMcpTopology(config: ServerConfig): McpServerStatus[] {
  return INITIAL_MCP_CONNECTIONS.map((conn) => {
    const endpoint =
      conn.id === 'mcp_vault'
        ? config.mcp.vaultEndpoint
        : conn.id === 'mcp_rbi_ledger'
        ? config.mcp.rbiLedgerEndpoint
        : config.mcp.networkRulesCmd;

    return {
      id: conn.id,
      name: conn.name,
      transport: conn.transport,
      authMode: conn.authMode,
      endpoint,
      toolsCount: conn.toolsCount,
      status: config.agentExecutionMode === 'live' ? 'CONNECTED' : 'CONFIGURED',
    };
  });
}
