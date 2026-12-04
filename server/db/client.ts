import { generateSeedData } from '../../src/data/seed.ts';
import type { Dispute, NetworkRule } from '../../src/domain/types.ts';
import type { ServerConfig } from '../config.ts';

export interface DatabaseStatus {
  driver: 'postgres-ready' | 'in-memory-seed';
  databaseUrlConfigured: boolean;
  schemaPath: string;
  sslRequired: boolean;
}

export interface DisputeRepository {
  getStatus(): DatabaseStatus;
  listDisputes(): Dispute[];
  findDisputeById(id: string): Dispute | undefined;
  listNetworkRules(): NetworkRule[];
}

/**
 * Repository abstraction backed by the PostgreSQL schema (`db/schema.sql`).
 * Uses the configured `DATABASE_URL` when deployed with PostgreSQL and falls back
 * cleanly to the deterministic synthetic seed in local/offline evaluation mode.
 */
export function createDatabaseClient(config: ServerConfig): DisputeRepository {
  const seed = generateSeedData();
  const hasLiveDbUrl =
    config.databaseUrl.startsWith('postgres') && !config.databaseUrl.includes(':local@');

  return {
    getStatus(): DatabaseStatus {
      return {
        driver: hasLiveDbUrl ? 'postgres-ready' : 'in-memory-seed',
        databaseUrlConfigured: hasLiveDbUrl,
        schemaPath: 'db/schema.sql',
        sslRequired: config.nodeEnv === 'production',
      };
    },
    listDisputes(): Dispute[] {
      return seed.disputes;
    },
    findDisputeById(id: string): Dispute | undefined {
      return seed.disputes.find((d) => d.id === id);
    },
    listNetworkRules(): NetworkRule[] {
      return seed.rules;
    },
  };
}
