import { clientIp, limiters, tooMany } from "@/lib/rate-limit";
import { analyse } from "@/lib/server/pipeline";
import { readJson } from "@/lib/server/http";
import { badRequest, DecideBody } from "@/lib/validation";

export const dynamic = "force-dynamic";
export const preferredRegion = "bom1";

export async function POST(req: Request) {
  const rl = limiters.decide.take(clientIp(req));
  if (!rl.ok) return tooMany(rl.retryAfter);
  const body = await readJson(req);
  if (body instanceof Response) return body;
  const parsed = DecideBody.safeParse(body);
  if (!parsed.success) return badRequest(parsed.error);
  const { lat, lon, city, profile } = parsed.data;
  const a = await analyse(lat, lon, city, profile);
  return Response.json({ decision: a.decision, primary: a.compare.primary, generatedAt: a.compare.generatedAt }, { headers: { "cache-control": "no-store" } });
}
