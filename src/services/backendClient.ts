import type { Role } from '../domain/types';

const API_BASE_URL =
  (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_API_BASE_URL ??
  '';

export interface BackendHealthSummary {
  status: string;
  database: { driver: string; schemaPath: string };
  models: { primary: string; fallback: string; critic: string };
}

/**
 * Optional backend API client.
 * When `VITE_API_BASE_URL` is configured (e.g. via docker-compose or .env),
 * syncs agent runs and health checks with `server/`; otherwise falls back cleanly
 * to the in-browser domain engine for static Cloud Run hosting.
 */
export const backendClient = {
  isConfigured(): boolean {
    return API_BASE_URL.trim().length > 0;
  },

  async fetchHealth(): Promise<BackendHealthSummary | null> {
    if (!this.isConfigured()) return null;
    try {
      const res = await fetch(`${API_BASE_URL}/api/health`);
      if (!res.ok) return null;
      return (await res.json()) as BackendHealthSummary;
    } catch {
      return null;
    }
  },

  async runDisputeAgent(params: {
    disputeId: string;
    agentId: string;
    prompt: string;
    role: Role;
    userId: string;
  }): Promise<unknown | null> {
    if (!this.isConfigured()) return null;
    try {
      const res = await fetch(`${API_BASE_URL}/api/disputes/${params.disputeId}/agent-run`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-role': params.role,
          'x-user-id': params.userId,
        },
        body: JSON.stringify({ agentId: params.agentId, prompt: params.prompt }),
      });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  },
};
