#!/usr/bin/env node
// Registers the Telegram webhook with a secret token. Reads env only; prints no secrets.
// Usage: TELEGRAM_BOT_TOKEN=... TELEGRAM_WEBHOOK_SECRET=... node scripts/set-webhook.mjs [https://your-app.vercel.app]
const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
const secret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
const base = (process.argv[2] || process.env.APP_URL || "https://saans-abhitejachn-8733s-projects.vercel.app").replace(/\/$/, "");
if (!token || !secret) {
  console.error("Set TELEGRAM_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET first.");
  process.exit(1);
}
if (!/^[A-Za-z0-9_-]{1,256}$/.test(secret)) {
  console.error("TELEGRAM_WEBHOOK_SECRET may only use A-Z, a-z, 0-9, _ and - (1-256 chars).");
  process.exit(1);
}
const url = `${base}/api/telegram/webhook`;
const res = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ url, secret_token: secret, allowed_updates: ["message", "callback_query", "my_chat_member"], drop_pending_updates: true }),
});
const json = await res.json();
console.log(json.ok ? `Webhook set: ${url}` : `setWebhook failed: ${json.error_code} ${json.description}`);
process.exit(json.ok ? 0 : 1);
