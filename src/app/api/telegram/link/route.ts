import { clientIp, limiters, tooMany } from "@/lib/rate-limit";
import { readJson, sameOrigin } from "@/lib/server/http";
import { createLink, linkView } from "@/lib/server/telegram";
import { getStore } from "@/lib/store";
import { telegramConfig, telegramEnabled } from "@/lib/telegram/bot";
import { badRequest, LinkBody, LinkCode } from "@/lib/validation";
import { telegramOff } from "../disabled";

export const dynamic = "force-dynamic";

/** Create a one-time, 60-minute deep link. */
export async function POST(req: Request) {
  const cfg = telegramConfig();
  if (!telegramEnabled(cfg)) return telegramOff();
  if (!sameOrigin(req)) return Response.json({ error: "forbidden" }, { status: 403 });
  const rl = limiters.link.take(clientIp(req));
  if (!rl.ok) return tooMany(rl.retryAfter);
  const body = await readJson(req);
  if (body instanceof Response) return body;
  const parsed = LinkBody.safeParse(body);
  if (!parsed.success) return badRequest(parsed.error);
  const out = await createLink(getStore(), cfg, parsed.data, new Date());
  return Response.json({ ...out, store: getStore().kind }, { status: 201, headers: { "cache-control": "no-store" } });
}

/** Poll link status and recent deliveries. The code is the bearer secret; chat ids are never returned. */
export async function GET(req: Request) {
  const parsed = LinkCode.safeParse(new URL(req.url).searchParams.get("code"));
  if (!parsed.success) return badRequest(parsed.error);
  const store = getStore();
  const link = await store.getLink(parsed.data);
  if (!link) return Response.json({ error: "not_found" }, { status: 404, headers: { "cache-control": "no-store" } });
  return Response.json(await linkView(store, link, new Date()), { headers: { "cache-control": "no-store" } });
}
