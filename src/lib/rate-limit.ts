/**
 * In-memory fixed-window limiter per key. On serverless each instance keeps its own window, which is
 * acceptable for a free demo (documented in the README); the Telegram nudge limit is also enforced in the store.
 */
export class RateLimiter {
  private readonly hits = new Map<string, { count: number; resetAt: number }>();
  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
    private readonly clock: () => number = Date.now,
  ) {}

  /** Returns remaining calls, or -1 with retryAfter seconds when over the limit. */
  take(key: string): { ok: boolean; retryAfter: number } {
    const now = this.clock();
    let e = this.hits.get(key);
    if (!e || e.resetAt <= now) {
      e = { count: 0, resetAt: now + this.windowMs };
      this.hits.set(key, e);
      if (this.hits.size > 5000) this.sweep(now);
    }
    if (e.count >= this.limit) return { ok: false, retryAfter: Math.ceil((e.resetAt - now) / 1000) };
    e.count++;
    return { ok: true, retryAfter: 0 };
  }

  private sweep(now: number) {
    for (const [k, v] of this.hits) if (v.resetAt <= now) this.hits.delete(k);
  }
}

/** Client IP from Vercel's headers. Falls back to a constant so local dev still works. */
export function clientIp(req: Request): string {
  const xff = req.headers.get("x-forwarded-for");
  return (xff?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local").slice(0, 64);
}

export function tooMany(retryAfter: number): Response {
  return Response.json({ error: "rate_limited" }, { status: 429, headers: { "retry-after": String(retryAfter) } });
}

export const limiters = {
  compare: new RateLimiter(30, 60_000),
  decide: new RateLimiter(30, 60_000),
  copy: new RateLimiter(10, 60_000),
  link: new RateLimiter(10, 10 * 60_000),
  send: new RateLimiter(5, 10 * 60_000),
  checkin: new RateLimiter(30, 60_000),
  /** Free-text questions in Telegram: 10 per hour per chat. */
  ask: new RateLimiter(10, 60 * 60_000),
};
