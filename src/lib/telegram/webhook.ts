import { t } from "@/i18n";
import { cityById } from "@/data/cities";
import { parseCheckinCallback } from "@/lib/impact/checkin";
import { limiters } from "@/lib/rate-limit";
import { hasArea, type Link, type Store } from "@/lib/store";
import type { Lang } from "@/lib/decision/types";
import { beginCheckin, deliverToday, promptCity, promptLanguage } from "./actions";
import { answerQuestion, type AskContext, type AskResult } from "./ask";
import { sendHtml, type TelegramApi } from "./bot";
import { sendCheckinStep } from "./checkinSend";
import { escapeHtml } from "./html";
import { CITY_CB, LANG_CB, matchMenu, menuKeyboard, type MenuAction } from "./keyboard";
import { areaFromCity } from "./prefs";

/** The slice of a Telegram Update that Saans reads. Everything else is ignored. */
export interface Update {
  update_id: number;
  message?: { message_id: number; text?: string; chat: { id: number; type: string }; from?: { first_name?: string } };
  callback_query?: { id: string; data?: string; message?: { message_id: number; chat: { id: number; type?: string }; reply_markup?: { inline_keyboard?: { text: string; callback_data?: string }[][] } } };
  my_chat_member?: { chat: { id: number; type: string }; new_chat_member: { status: string } };
}

export const CALLBACK_RE = /^(gotit|wait|later):([0-9a-f-]{36})$/;
const START_RE = /^\/start(?:@\w+)?(?:\s+([A-Za-z0-9_-]{16,64}))?\s*$/;
const STOP_RE = /^\/stop(?:@\w+)?\s*$/i;
const HELP_RE = /^\/help(?:@\w+)?\s*$/i;
const CHECKIN_CMD = /^\/checkin(?:@\w+)?\s*$/i;
const LANGUAGE_RE = /^\/lang(?:uage)?(?:@\w+)?\s*$/i;
const CMD_RE = /^\//;

export type Outcome =
  | "linked"
  | "link_invalid"
  | "help"
  | "stopped"
  | "acked"
  | "ack_unknown"
  | "revoked"
  | "ignored"
  | "checkin"
  | "checkin_help"
  | "checkin_done"
  | "card"
  | "day"
  | "need_city"
  | "setup"
  | "language"
  | "city"
  | "asked"
  | "rate_limited"
  | "no_data";

export interface HandleDeps {
  store: Store;
  api: TelegramApi;
  now: Date;
  deliverCard?: typeof deliverToday;
  answerAsk?: (text: string, ctx: AskContext) => Promise<AskResult>;
  startCheckin?: typeof beginCheckin;
}

const LANG_NAME: Record<Lang, string> = { en: "English", hi: "हिंदी", te: "తెలుగు" };

function withMenu(lang: Lang) {
  return { keyboard: menuKeyboard(lang) };
}

async function sendHelp(api: TelegramApi, chatId: number, lang: Lang): Promise<Outcome> {
  await sendHtml(api, chatId, escapeHtml(t(lang, "tg.help")), withMenu(lang));
  return "help";
}

async function sendSetup(api: TelegramApi, chatId: number, lang: Lang): Promise<Outcome> {
  await promptLanguage(api, chatId, lang, t(lang, "tg.setup.intro"));
  return "setup";
}

async function askForCity(api: TelegramApi, chatId: number, lang: Lang): Promise<Outcome> {
  await sendHtml(api, chatId, escapeHtml(t(lang, "tg.needCity")));
  await promptCity(api, chatId, lang);
  return "need_city";
}

async function sendAir(
  deps: HandleDeps,
  link: Link,
  mode: "card" | "day",
): Promise<Outcome> {
  const { store, api, now } = deps;
  const deliver = deps.deliverCard ?? deliverToday;
  if (!hasArea(link)) return askForCity(api, link.chatId!, link.lang);
  const r = await deliver(store, api, link, now, mode);
  if (r === "need_city") return askForCity(api, link.chatId!, link.lang);
  return r;
}

async function runCheckin(deps: HandleDeps, link: Link): Promise<Outcome> {
  const start = deps.startCheckin ?? beginCheckin;
  if (!hasArea(link) || link.chatId === null) return askForCity(deps.api, link.chatId ?? 0, link.lang);
  const r = await start(deps.api, link, deps.now);
  if (r === "need_city") return askForCity(deps.api, link.chatId, link.lang);
  return r;
}

async function runMenu(deps: HandleDeps, link: Link | null, chatId: number, action: MenuAction): Promise<Outcome> {
  const { api, store } = deps;
  const lang = link?.lang ?? "en";
  if (action === "help") return sendHelp(api, chatId, lang);
  if (action === "stop") {
    await store.revokeChat(chatId);
    await sendHtml(api, chatId, escapeHtml(t(lang, "tg.stopped")));
    return "stopped";
  }
  if (action === "language") {
    await promptLanguage(api, chatId, lang);
    return "language";
  }
  if (!link) return sendSetup(api, chatId, lang);
  if (action === "air") return sendAir(deps, link, "card");
  if (action === "day") return sendAir(deps, link, "day");
  if (action === "checkin") return runCheckin(deps, link);
  return "ignored";
}

/** Pure-ish update handler: all I/O goes through `store` and `api`, so tests drive it directly. */
export async function handleUpdate(u: Update, deps: HandleDeps): Promise<Outcome> {
  const { store, api, now } = deps;

  if (u.callback_query) {
    const cq = u.callback_query;
    const data = cq.data ?? "";
    const chatId = cq.message?.chat.id;
    const chatType = cq.message?.chat.type ?? "private";
    if (!chatId) {
      await api("answerCallbackQuery", { callback_query_id: cq.id });
      return "ignored";
    }

    const langHit = LANG_CB.exec(data);
    if (langHit) {
      await api("answerCallbackQuery", { callback_query_id: cq.id });
      const lang = langHit[1] as Lang;
      let link = await store.getLinkedByChat(chatId);
      link = link ? ((await store.setLangForChat(chatId, lang)) ?? link) : await store.ensureLinked({ chatId, chatType, lang, now });
      await sendHtml(api, chatId, escapeHtml(t(lang, "tg.lang.set", { name: LANG_NAME[lang] })), withMenu(lang));
      if (!hasArea(link)) {
        await promptCity(api, chatId, lang);
      }
      return "language";
    }

    const cityHit = CITY_CB.exec(data);
    if (cityHit) {
      await api("answerCallbackQuery", { callback_query_id: cq.id });
      const city = cityById(cityHit[1]!);
      if (!city) return "ignored";
      const existing = await store.getLinkedByChat(chatId);
      const link = existing ?? (await store.ensureLinked({ chatId, chatType, lang: "en", now }));
      const updated = (await store.patchLink(link.id, areaFromCity(city))) ?? { ...link, ...areaFromCity(city) };
      await sendHtml(api, chatId, escapeHtml(t(updated.lang, "tg.setup.saved", { city: city.name })), withMenu(updated.lang));
      const r = await (deps.deliverCard ?? deliverToday)(store, api, updated, now, "card");
      return r === "need_city" ? "need_city" : r === "card" ? "city" : r;
    }

    const ci = parseCheckinCallback(data);
    if (ci) {
      await api("answerCallbackQuery", { callback_query_id: cq.id });
      const done = await sendCheckinStep(api, chatId, ci);
      return done ? "checkin_done" : "checkin";
    }

    const m = CALLBACK_RE.exec(data);
    if (!m) {
      await api("answerCallbackQuery", { callback_query_id: cq.id });
      return "ignored";
    }
    const d = await store.ackDelivery(m[2]!, m[1]!, now);
    const lang: Lang = (d && (await store.getLinkById(d.linkId))?.lang) || "en";
    await api("answerCallbackQuery", { callback_query_id: cq.id, text: d ? t(lang, "tg.thanksNoName") : undefined });
    if (d && cq.message) {
      const kept = (cq.message.reply_markup?.inline_keyboard ?? [])
        .map((row) => row.filter((b) => parseCheckinCallback(b.callback_data ?? "")))
        .filter((row) => row.length);
      await api("editMessageReplyMarkup", { chat_id: cq.message.chat.id, message_id: cq.message.message_id, reply_markup: { inline_keyboard: kept } });
    }
    return d ? "acked" : "ack_unknown";
  }

  if (u.my_chat_member) {
    const s = u.my_chat_member.new_chat_member.status;
    if (s === "kicked" || s === "left") {
      await store.revokeChat(u.my_chat_member.chat.id);
      return "revoked";
    }
    return "ignored";
  }

  const msg = u.message;
  if (!msg?.text) return "ignored";
  const chatId = msg.chat.id;
  const chatType = msg.chat.type;
  const isPrivate = chatType === "private";
  const link = await store.getLinkedByChat(chatId);
  const lang = link?.lang ?? "en";
  const text = msg.text;

  if (STOP_RE.test(text) || (isPrivate && matchMenu(text, lang) === "stop")) {
    await store.revokeChat(chatId);
    await sendHtml(api, chatId, escapeHtml(t(lang, "tg.stopped")));
    return "stopped";
  }

  if (HELP_RE.test(text) || (isPrivate && matchMenu(text, lang) === "help")) {
    return sendHelp(api, chatId, lang);
  }

  if (LANGUAGE_RE.test(text) || (isPrivate && matchMenu(text, lang) === "language")) {
    await promptLanguage(api, chatId, lang);
    return "language";
  }

  const start = START_RE.exec(text);
  if (start) {
    const code = start[1];
    if (code) {
      const bound = await store.bindChat(code, chatId, chatType, now);
      if (bound) {
        await sendHtml(api, chatId, escapeHtml(t(bound.lang, "tg.welcome")), withMenu(bound.lang));
        if (!hasArea(bound)) await promptCity(api, chatId, bound.lang);
        else await (deps.deliverCard ?? deliverToday)(store, api, bound, now, "card");
        return "linked";
      }
      // Already-used or expired code: if this chat is already linked, treat it as a fresh /start.
      if (!link) {
        await sendSetup(api, chatId, "en");
        return "link_invalid";
      }
    }
    if (!link) return sendSetup(api, chatId, lang);
    if (!hasArea(link)) return askForCity(api, chatId, lang);
    return sendAir(deps, link, "card");
  }

  const menu = matchMenu(text, lang);
  if (menu) return runMenu(deps, link, chatId, menu);

  if (CHECKIN_CMD.test(text)) {
    if (!link) return sendSetup(api, chatId, lang);
    return runCheckin(deps, link);
  }

  if (CMD_RE.test(text)) return sendHelp(api, chatId, lang);

  // Free-text questions only in private chats, so group chatter is ignored.
  if (!isPrivate) return "ignored";
  if (!link) return sendSetup(api, chatId, lang);
  if (!hasArea(link)) return askForCity(api, chatId, lang);

  const rl = limiters.ask.take(`tg:${chatId}`);
  if (!rl.ok) {
    const mins = Math.max(1, Math.ceil(rl.retryAfter / 60));
    await sendHtml(api, chatId, escapeHtml(t(lang, "tg.ask.rate", { mins })), withMenu(lang));
    return "rate_limited";
  }
  const last = (await store.deliveries(link.id, 1))[0];
  const ask = deps.answerAsk ?? answerQuestion;
  const out = await ask(text, { link, now, lastCardAt: last?.createdAt ?? null });
  const suffix = out.text.includes(t(lang, "tg.ask.disclaimer")) ? "" : `\n\n${t(lang, "tg.ask.disclaimer")}`;
  await sendHtml(api, chatId, escapeHtml(out.text + suffix), withMenu(lang));
  return "asked";
}
