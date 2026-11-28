/** Shared 503 when the bot is not configured. The UI shows a clear "Telegram sending is off" state. */
export const telegramOff = () => Response.json({ error: "telegram_disabled" }, { status: 503, headers: { "cache-control": "no-store" } });
