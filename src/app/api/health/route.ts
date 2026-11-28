import { getStore } from "@/lib/store";
import { telegramConfig, telegramEnabled } from "@/lib/telegram/bot";

export const dynamic = "force-dynamic";

/** Booleans only. Never reveals a key, a URL or a count. */
export function GET() {
  const tg = telegramConfig();
  return Response.json(
    {
      ok: true,
      sources: { openMeteo: true, cpcb: Boolean(process.env.DATA_GOV_IN_API_KEY), openaq: Boolean(process.env.OPENAQ_API_KEY) },
      gemini: Boolean(process.env.GEMINI_API_KEY),
      telegram: { send: telegramEnabled(tg), webhook: Boolean(tg.secret) },
      store: getStore().kind,
    },
    { headers: { "cache-control": "no-store" } },
  );
}
