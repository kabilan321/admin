/**
 * Small fixed-window rate limiter. In-memory, which is fine for the single
 * Hostinger instance. To share limits between instances later, write a
 * RateLimitStore backed by Redis and pass it to createRateLimiter.
 */
export interface RateLimitStore {
  /** Adds one hit to `key` and returns the hit count and when the window ends. */
  hit(key: string, windowMs: number, now: number): Promise<{ count: number; resetAt: number }>
}

export class MemoryRateLimitStore implements RateLimitStore {
  private buckets = new Map<string, { count: number; resetAt: number }>()
  private lastSweep = 0

  async hit(key: string, windowMs: number, now: number) {
    if (now - this.lastSweep > 60_000) this.sweep(now)
    const bucket = this.buckets.get(key)
    if (!bucket || bucket.resetAt <= now) {
      const fresh = { count: 1, resetAt: now + windowMs }
      this.buckets.set(key, fresh)
      return fresh
    }
    bucket.count += 1
    return bucket
  }

  private sweep(now: number) {
    this.lastSweep = now
    for (const [key, b] of this.buckets) if (b.resetAt <= now) this.buckets.delete(key)
  }
}

export type RateLimitRule = { name: string; max: number; windowMs: number }

export function createRateLimiter(store: RateLimitStore = new MemoryRateLimitStore()) {
  return async (rule: RateLimitRule, identity: string, now = Date.now()) => {
    const { count, resetAt } = await store.hit(`${rule.name}:${identity}`, rule.windowMs, now)
    return { allowed: count <= rule.max, retryAfterSec: Math.max(1, Math.ceil((resetAt - now) / 1000)) }
  }
}

export const RATE_LIMITS = {
  leads: { name: "leads", max: 5, windowMs: 10 * 60 * 1000 },
  chat: { name: "chat", max: 60, windowMs: 10 * 60 * 1000 },
} as const satisfies Record<string, RateLimitRule>
