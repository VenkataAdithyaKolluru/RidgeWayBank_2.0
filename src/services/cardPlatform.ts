import type { Customer, Transaction } from '../domain/types';
import { cardPlatformRateLimiter } from './rateLimiter';

/**
 * Simulated PCI Vault boundary: the ONLY place that holds token -> masked PAN mappings.
 * Never exposes a full PAN to the Dispute App or Cloud Warehouse.
 */
class CardPlatformVault {
  private readonly tokenMap = new Map<string, { maskedPan: string; customerId: string }>();

  public seedFromCustomers(customers: Customer[]): void {
    this.tokenMap.clear();
    for (const c of customers) {
      this.tokenMap.set(c.tokenisedCard, {
        maskedPan: c.maskedPan,
        customerId: c.id,
      });
    }
  }

  public resolveMaskedPan(tokenisedCard: string): string {
    return this.tokenMap.get(tokenisedCard)?.maskedPan ?? '•••• 0000';
  }
}

export const cardPlatformVault = new CardPlatformVault();

export interface PlatformLookupResult<T> {
  data: T;
  source: 'LIVE_CARD_PLATFORM' | 'CLOUD_WAREHOUSE_CACHE';
  latencyMs: number;
}

/**
 * Live CardPlatformService (10 req/s token bucket) + CloudWarehouseService (18-month historical reads).
 */
export const cardPlatformService = {
  async fetchLiveAuthorisationStatus(
    txId: string,
    transactions: Transaction[]
  ): Promise<PlatformLookupResult<Transaction | undefined>> {
    const { allowed } = cardPlatformRateLimiter.tryAcquire();
    const tx = transactions.find((t) => t.id === txId);
    if (allowed) {
      return {
        data: tx,
        source: 'LIVE_CARD_PLATFORM',
        latencyMs: 38,
      };
    }
    // Excess traffic falls back gracefully to CloudWarehouseService cache
    return {
      data: tx,
      source: 'CLOUD_WAREHOUSE_CACHE',
      latencyMs: 14,
    };
  },

  async simulateBurst(
    requestsCount: number,
    transactions: Transaction[]
  ): Promise<{ total: number; liveCount: number; cacheFallbackCount: number }> {
    let liveCount = 0;
    let cacheFallbackCount = 0;
    for (let i = 0; i < requestsCount; i++) {
      const tx = transactions[i % Math.max(1, transactions.length)];
      const res = await this.fetchLiveAuthorisationStatus(tx?.id ?? 'tx_0001', transactions);
      if (res.source === 'LIVE_CARD_PLATFORM') liveCount += 1;
      else cacheFallbackCount += 1;
    }
    return { total: requestsCount, liveCount, cacheFallbackCount };
  },
};

export const cloudWarehouseService = {
  async queryHistoricalTransactions(
    customerId: string,
    transactions: Transaction[],
    monthsBack = 18
  ): Promise<Transaction[]> {
    const cutoffMs = Date.now() - monthsBack * 30 * 86_400_000;
    return transactions.filter(
      (t) => t.customerId === customerId && new Date(t.transactionDate).getTime() >= cutoffMs
    );
  },
};
