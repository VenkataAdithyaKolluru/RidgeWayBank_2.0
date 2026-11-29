import { describe, it, expect } from 'vitest';
import { TokenBucketRateLimiter } from './rateLimiter';

describe('TokenBucketRateLimiter', () => {
  it('allows 10 req/s and routes excess burst to warehouse cache without errors', () => {
    const limiter = new TokenBucketRateLimiter(10, 10, 1000);
    let live = 0;
    let cache = 0;

    for (let i = 0; i < 25; i++) {
      const res = limiter.tryAcquire(1000);
      if (res.source === 'LIVE') live += 1;
      else cache += 1;
    }

    expect(live).toBe(10);
    expect(cache).toBe(15);

    // After 1 second, 10 tokens refill
    const afterRefill = limiter.tryAcquire(2000);
    expect(afterRefill.source).toBe('LIVE');
  });
});
