export interface RateLimiterTelemetry {
  capacity: number;
  tokensAvailable: number;
  refillRatePerSec: number;
  totalRequests: number;
  acceptedLive: number;
  fellBackToCache: number;
  lastBurstAt?: string;
}

export class TokenBucketRateLimiter {
  private readonly capacity: number;
  private readonly refillRatePerSec: number;
  private tokens: number;
  private lastRefillMs: number;
  private totalRequests = 0;
  private acceptedLive = 0;
  private fellBackToCache = 0;
  private lastBurstAt?: string;

  constructor(capacity = 10, refillRatePerSec = 10, nowMs = Date.now()) {
    this.capacity = capacity;
    this.refillRatePerSec = refillRatePerSec;
    this.tokens = capacity;
    this.lastRefillMs = nowMs;
  }

  private refill(nowMs: number): void {
    const elapsedSec = Math.max(0, (nowMs - this.lastRefillMs) / 1000);
    if (elapsedSec > 0) {
      this.tokens = Math.min(this.capacity, this.tokens + elapsedSec * this.refillRatePerSec);
      this.lastRefillMs = nowMs;
    }
  }

  public tryAcquire(nowMs = Date.now()): { allowed: boolean; source: 'LIVE' | 'WAREHOUSE_CACHE' } {
    this.refill(nowMs);
    this.totalRequests += 1;

    if (this.tokens >= 1) {
      this.tokens -= 1;
      this.acceptedLive += 1;
      return { allowed: true, source: 'LIVE' };
    }

    this.fellBackToCache += 1;
    this.lastBurstAt = new Date(nowMs).toISOString();
    return { allowed: false, source: 'WAREHOUSE_CACHE' };
  }

  public getTelemetry(nowMs = Date.now()): RateLimiterTelemetry {
    this.refill(nowMs);
    return {
      capacity: this.capacity,
      tokensAvailable: Math.floor(this.tokens * 10) / 10,
      refillRatePerSec: this.refillRatePerSec,
      totalRequests: this.totalRequests,
      acceptedLive: this.acceptedLive,
      fellBackToCache: this.fellBackToCache,
      lastBurstAt: this.lastBurstAt,
    };
  }

  public reset(nowMs = Date.now()): void {
    this.tokens = this.capacity;
    this.lastRefillMs = nowMs;
    this.totalRequests = 0;
    this.acceptedLive = 0;
    this.fellBackToCache = 0;
    this.lastBurstAt = undefined;
  }
}

export const cardPlatformRateLimiter = new TokenBucketRateLimiter(10, 10);
