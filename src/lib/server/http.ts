/** Read a small JSON body. Rejects non-JSON and anything over 8 KB. */
export async function readJson(req: Request, maxBytes = 8192): Promise<unknown | Response> {
  if (!(req.headers.get("content-type") ?? "").includes("application/json")) return Response.json({ error: "unsupported_media_type" }, { status: 415 });
  const text = await req.text();
  if (text.length > maxBytes) return Response.json({ error: "payload_too_large" }, { status: 413 });
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return Response.json({ error: "invalid_json" }, { status: 400 });
  }
}

/** Same-origin check for state-changing browser calls. Requests without an Origin header (curl, tests) pass. */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === (req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? new URL(req.url).host);
  } catch {
    return false;
  }
}
