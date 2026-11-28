import { readJson, sameOrigin } from "@/lib/server/http";
import { sendNudge } from "@/lib/server/telegram";
import { getStore } from "@/lib/store";
import { telegramApi, telegramConfig, telegramEnabled } from "@/lib/telegram/bot";
import { badRequest, NudgeBody } from "@/lib/validation";
import { telegramOff } from "../disabled";

export const dynamic = "force-dynamic";

/** One gentle reminder per 3 hours, only while the last card is unacknowledged. */
export async function POST(req: Request) {
  const cfg = telegramConfig();
  if (!telegramEnabled(cfg)) return telegramOff();
  if (!sameOrigin(req)) return Response.json({ error: "forbidden" }, { status: 403 });
  const body = await readJson(req);
  if (body instanceof Response) return body;
  const parsed = NudgeBody.safeParse(body);
  if (!parsed.success) return badRequest(parsed.error);
  const store = getStore();
  const link = await store.getLink(parsed.data.code);
  if (!link) return Response.json({ error: "not_found" }, { status: 404 });
  const out = await sendNudge(store, telegramApi(cfg.token!), link, new Date());
  const status = out.status === "sent" ? 200 : out.status === "cooldown" ? 429 : out.status === "failed" ? 502 : 409;
  return Response.json(out.status === "sent" ? { status: "sent", sentAt: out.delivery.createdAt } : out, { status });
}
