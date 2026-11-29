import { limiters, tooMany } from "@/lib/rate-limit";
import { readJson, sameOrigin } from "@/lib/server/http";
import { cardBundle } from "@/lib/server/pipeline";
import { sendCard } from "@/lib/server/telegram";
import { CITIES } from "@/data/cities";
import { getStore } from "@/lib/store";
import { telegramApi, telegramConfig, telegramEnabled } from "@/lib/telegram/bot";
import { badRequest, SendBody } from "@/lib/validation";
import { telegramOff } from "../disabled";
import { adviceFromDecision } from "@/lib/impact/checkin";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const cfg = telegramConfig();
  if (!telegramEnabled(cfg)) return telegramOff();
  if (!sameOrigin(req)) return Response.json({ error: "forbidden" }, { status: 403 });
  const body = await readJson(req);
  if (body instanceof Response) return body;
  const parsed = SendBody.safeParse(body);
  if (!parsed.success) return badRequest(parsed.error);
  const rl = limiters.send.take(parsed.data.code);
  if (!rl.ok) return tooMany(rl.retryAfter);
  const store = getStore();
  const link = await store.getLink(parsed.data.code);
  if (!link) return Response.json({ error: "not_found" }, { status: 404 });
  if (link.status !== "linked") return Response.json({ error: "not_linked", status: link.status }, { status: 409 });

  const cityName = parsed.data.city;
  const cityMatch = cityName
    ? CITIES.find((c) => c.cpcb === cityName || c.name === cityName || c.id === cityName.toLowerCase())
    : undefined;
  await store.patchLink(link.id, {
    lat: parsed.data.lat,
    lon: parsed.data.lon,
    city: cityName ?? cityMatch?.cpcb ?? null,
    cityId: cityMatch?.id ?? null,
    areaLabel: cityMatch?.name ?? cityName ?? null,
    ...(parsed.data.profile.routine ? { routine: parsed.data.profile.routine } : {}),
  });
  const now = new Date();
  const bundle = await cardBundle(parsed.data, now);
  if (bundle.decision.band === "unknown") return Response.json({ error: "no_data" }, { status: 503 });
  const out = await sendCard(store, telegramApi(cfg.token!), link, bundle.card, bundle.decision.walk.action, now, { city: parsed.data.city, advice: adviceFromDecision(bundle.decision) });
  if (out.status === "sent") return Response.json({ status: "sent", deliveryId: out.delivery.id, sentAt: out.delivery.createdAt, via: bundle.card.via });
  return Response.json(out, { status: out.status === "not_linked" ? 409 : 502 });
}
