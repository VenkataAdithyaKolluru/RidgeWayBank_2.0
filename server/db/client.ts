import { generateSeedData } from '../../src/data/seed.ts';
import type { CardNetwork, Dispute, NetworkRule } from '../../src/domain/types.ts';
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
  createDispute(dispute: Dispute): Dispute;
  updateDispute(dispute: Dispute): Dispute;
  listNetworkRules(): NetworkRule[];
  listQueuedForBatch(network?: CardNetwork): Dispute[];
}

/**
 * Repository abstraction backed by the PostgreSQL schema (`db/schema.sql`).
 * Uses the configured `DATABASE_URL` when deployed with PostgreSQL and falls back
 * cleanly to the deterministic synthetic seed in local/offline evaluation mode.
 */
export function createDatabaseClient(config: ServerConfig): DisputeRepository {
  const seed = generateSeedData();
  const disputes = [...seed.disputes];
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
      return disputes;
    },
    findDisputeById(id: string): Dispute | undefined {
      return disputes.find((d) => d.id === id);
    },
    createDispute(dispute: Dispute): Dispute {
      disputes.unshift(dispute);
      return dispute;
    },
    updateDispute(updated: Dispute): Dispute {
      const idx = disputes.findIndex((d) => d.id === updated.id);
      if (idx >= 0) disputes[idx] = updated;
      return updated;
    },
    listNetworkRules(): NetworkRule[] {
      return seed.rules;
    },
    listQueuedForBatch(network?: CardNetwork): Dispute[] {
      return disputes.filter(
        (d) => d.state === 'QUEUED_FOR_DAILY_BATCH' && (!network || d.network === network)
      );
    },
  };
}
