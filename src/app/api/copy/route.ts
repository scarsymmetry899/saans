import { clientIp, limiters, tooMany } from "@/lib/rate-limit";
import { readJson } from "@/lib/server/http";
import { cardBundle } from "@/lib/server/pipeline";
import { badRequest, CopyBody } from "@/lib/validation";

export const dynamic = "force-dynamic";
export const preferredRegion = "bom1";

/** Everything the card screen needs: sources, decision, localised card (Gemini or template), tips. */
export async function POST(req: Request) {
  const rl = limiters.copy.take(clientIp(req));
  if (!rl.ok) return tooMany(rl.retryAfter);
  const body = await readJson(req);
  if (body instanceof Response) return body;
  const parsed = CopyBody.safeParse(body);
  if (!parsed.success) return badRequest(parsed.error);
  const b = await cardBundle(parsed.data);
  return Response.json({ ...b, via: b.card.via }, { headers: { "cache-control": "no-store" } });
}
