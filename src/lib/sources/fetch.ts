/** fetch with a hard timeout. Upstreams get 4 s each (spec §7). Never throws on HTTP errors; callers check `ok`. */
export async function fetchWithTimeout(url: string, init: RequestInit = {}, ms = 4000): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal, cache: "no-store" });
  } finally {
    clearTimeout(timer);
  }
}

/** Log an upstream failure without leaking query strings (which may hold API keys). */
export function logUpstream(id: string, err: unknown): void {
  const msg = err instanceof Error ? err.name : String(err);
  console.warn(`[sources] ${id} failed: ${msg}`);
}
