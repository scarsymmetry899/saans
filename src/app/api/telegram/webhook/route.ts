import { getStore } from "@/lib/store";
import { secretMatches, telegramApi, telegramConfig } from "@/lib/telegram/bot";
import { handleUpdate, type Update } from "@/lib/telegram/webhook";

export const dynamic = "force-dynamic";

/** Telegram webhook. Rejects anything without the exact X-Telegram-Bot-Api-Secret-Token. */
export async function POST(req: Request) {
  const cfg = telegramConfig();
  if (!cfg.token || !cfg.secret) return Response.json({ error: "telegram_disabled" }, { status: 503 });
  if (!secretMatches(cfg.secret, req.headers.get("x-telegram-bot-api-secret-token"))) return Response.json({ error: "unauthorized" }, { status: 401 });
  let update: Update;
  try {
    const text = await req.text();
    if (text.length > 64_000) return Response.json({ error: "payload_too_large" }, { status: 413 });
    update = JSON.parse(text) as Update;
  } catch {
    return Response.json({ ok: true });
  }
  try {
    const outcome = await handleUpdate(update, { store: getStore(), api: telegramApi(cfg.token), now: new Date() });
    return Response.json({ ok: true, outcome });
  } catch (e) {
    // Always 200 so Telegram does not retry-storm; the error is logged without payload.
    console.warn(`[telegram] webhook error: ${e instanceof Error ? e.name : "unknown"}`);
    return Response.json({ ok: true });
  }
}
