import { clientIp, limiters, tooMany } from "@/lib/rate-limit";
import { compare } from "@/lib/sources/compare";
import { badRequest, CompareQuery } from "@/lib/validation";

export const dynamic = "force-dynamic";
export const preferredRegion = "bom1";

/**
 * Per-source readings plus the exact index calculations used for today's number.
 * Same data as /api/compare, with `breakdown` as the shared source of truth for the "how" UI.
 */
export async function GET(req: Request) {
  const rl = limiters.compare.take(clientIp(req));
  if (!rl.ok) return tooMany(rl.retryAfter);
  const sp = new URL(req.url).searchParams;
  const parsed = CompareQuery.safeParse({ lat: sp.get("lat") ?? undefined, lon: sp.get("lon") ?? undefined, city: sp.get("city") ?? undefined });
  if (!parsed.success) return badRequest(parsed.error);
  const { lat, lon, city } = parsed.data;
  const result = await compare(lat, lon, city);
  if (result.sources.length === 0) return Response.json({ error: "no_data", missing: result.missing }, { status: 503, headers: { "cache-control": "no-store" } });
  return Response.json(result, { headers: { "cache-control": "public, s-maxage=900, stale-while-revalidate=300" } });
}
