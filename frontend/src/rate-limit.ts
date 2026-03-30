interface RateLimitEntry {
  count: number;
  resetAt: number;
}

export type RateLimiter = (
  ip: string,
  maxPerWindow?: number,
  windowMs?: number
) => boolean;

/**
 * Returns a new rate limiter function with its own isolated store.
 * Call once per server instance to ensure test isolation.
 */
export function createRateLimiter(): RateLimiter {
  const store = new Map<string, RateLimitEntry>();

  return function checkRateLimit(
    ip: string,
    maxPerWindow: number = 10,
    windowMs: number = 60_000
  ): boolean {
    const now = Date.now();
    const entry = store.get(ip);

    if (!entry || now > entry.resetAt) {
      store.set(ip, { count: 1, resetAt: now + windowMs });
      return true;
    }

    if (entry.count >= maxPerWindow) {
      return false;
    }

    entry.count += 1;
    return true;
  };
}