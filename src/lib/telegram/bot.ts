import { timingSafeEqual } from "node:crypto";
import { fetchWithTimeout } from "@/lib/sources/fetch";

export interface TelegramConfig {
  token: string | null;
  username: string | null;
  secret: string | null;
}

export function telegramConfig(env: NodeJS.ProcessEnv = process.env): TelegramConfig {
  const username = env.TELEGRAM_BOT_USERNAME?.replace(/^@/, "").trim() || null;
  return { token: env.TELEGRAM_BOT_TOKEN?.trim() || null, username: username && /^[A-Za-z0-9_]{5,32}$/.test(username) ? username : null, secret: env.TELEGRAM_WEBHOOK_SECRET?.trim() || null };
}

/** Sending needs a token and the bot's username (for deep links). */
export const telegramEnabled = (c: TelegramConfig) => Boolean(c.token && c.username);

/** Constant-time compare of the X-Telegram-Bot-Api-Secret-Token header. */
export function secretMatches(expected: string | null, got: string | null): boolean {
  if (!expected || !got) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(got);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function deepLink(username: string, code: string, destination: "dm" | "group"): string {
  return `https://t.me/${username}?${destination === "group" ? "startgroup" : "start"}=${code}`;
}

export type InlineButton = { text: string; callback_data: string };
export interface TgResult<T> {
  ok: boolean;
  result?: T;
  error_code?: number;
  description?: string;
}

export type TelegramApi = <T = unknown>(method: string, payload: Record<string, unknown>) => Promise<TgResult<T>>;

/** Bot API client. The token lives only in the URL path and is never logged. */
export function telegramApi(token: string): TelegramApi {
  return async <T,>(method: string, payload: Record<string, unknown>) => {
    try {
      const res = await fetchWithTimeout(`https://api.telegram.org/bot${token}/${method}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
      const json = (await res.json()) as TgResult<T>;
      if (!json.ok) console.warn(`[telegram] ${method} failed: ${json.error_code ?? res.status}`);
      return json;
    } catch (e) {
      console.warn(`[telegram] ${method} error: ${e instanceof Error ? e.name : "unknown"}`);
      return { ok: false, description: "network" };
    }
  };
}

export async function sendHtml(api: TelegramApi, chatId: number, html: string, buttons?: InlineButton[][]) {
  return api<{ message_id: number }>("sendMessage", {
    chat_id: chatId,
    text: html,
    parse_mode: "HTML",
    link_preview_options: { is_disabled: true },
    ...(buttons ? { reply_markup: { inline_keyboard: buttons } } : {}),
  });
}

/** 403 from Telegram means the user blocked the bot or it was removed from the group. */
export const isBlocked = (r: TgResult<unknown>) => r.error_code === 403;
