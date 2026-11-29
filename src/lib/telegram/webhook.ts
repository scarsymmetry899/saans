import { t, type MessageKey } from "@/i18n";
import type { Lang } from "@/lib/decision/types";
import type { Store } from "@/lib/store";
import {
  answersFromBits,
  checkinCallback,
  estimateAvoided,
  formatAvoided,
  parseCheckinCallback,
  questionsFor,
  type QuestionId,
} from "@/lib/impact/checkin";
import { b, escapeHtml, i } from "./html";
import { sendHtml, type TelegramApi } from "./bot";

/** The slice of a Telegram Update that Saans reads. Everything else is ignored. */
export interface Update {
  update_id: number;
  message?: { message_id: number; text?: string; chat: { id: number; type: string }; from?: { first_name?: string } };
  callback_query?: { id: string; data?: string; message?: { message_id: number; chat: { id: number }; reply_markup?: { inline_keyboard?: { text: string; callback_data?: string }[][] } } };
  my_chat_member?: { chat: { id: number; type: string }; new_chat_member: { status: string } };
}

export const CALLBACK_RE = /^(gotit|wait|later):([0-9a-f-]{36})$/;
const START_RE = /^\/start(?:@\w+)?(?:\s+([A-Za-z0-9_-]{16,64}))?\s*$/;
const STOP_RE = /^\/stop(?:@\w+)?\s*$/i;
const HELP_RE = /^\/help(?:@\w+)?\s*$/i;
const CHECKIN_CMD = /^\/checkin(?:@\w+)?\s*$/i;

const Q_KEY: Record<QuestionId, MessageKey> = {
  windows: "checkin.q.windows",
  purifier: "checkin.q.purifier",
  mask: "checkin.q.mask",
  shift: "checkin.q.shift",
  indoors: "checkin.q.indoors",
  incense: "checkin.q.incense",
};

export type Outcome = "linked" | "link_invalid" | "help" | "stopped" | "acked" | "ack_unknown" | "revoked" | "ignored" | "checkin" | "checkin_help" | "checkin_done";

async function langFor(store: Store, chatId: number): Promise<Lang> {
  return (await store.getLinkedByChat(chatId))?.lang ?? "en";
}

/** Pure-ish update handler: all I/O goes through `store` and `api`, so tests drive it directly. */
export async function handleUpdate(u: Update, deps: { store: Store; api: TelegramApi; now: Date }): Promise<Outcome> {
  const { store, api, now } = deps;

  if (u.callback_query) {
    const cq = u.callback_query;
    const ci = parseCheckinCallback(cq.data ?? "");
    if (ci) {
      await api("answerCallbackQuery", { callback_query_id: cq.id });
      const chatId = cq.message?.chat.id;
      if (!chatId) return "ignored";
      const done = await sendCheckinStep(api, chatId, ci);
      return done ? "checkin_done" : "checkin";
    }
    const m = CALLBACK_RE.exec(cq.data ?? "");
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

  const lang = await langFor(store, chatId);

  if (CHECKIN_CMD.test(msg.text)) {
    await sendHtml(api, chatId, escapeHtml(t(lang, "tg.checkinHelp")));
    return "checkin_help";
  }

  if (STOP_RE.test(msg.text)) {
    await store.revokeChat(chatId);
    await sendHtml(api, chatId, escapeHtml(t(lang, "tg.stopped")));
    return "stopped";
  }

  if (HELP_RE.test(msg.text)) {
    await sendHtml(api, chatId, escapeHtml(t(lang, "tg.help")));
    return "help";
  }

  const start = START_RE.exec(msg.text);
  if (start) {
    const code = start[1];
    if (!code) {
      await sendHtml(api, chatId, escapeHtml(t(lang, "tg.help")));
      return "help";
    }
    const link = await store.bindChat(code, chatId, msg.chat.type, now);
    if (!link) {
      await sendHtml(api, chatId, escapeHtml(t("en", "tg.help")));
      return "link_invalid";
    }
    await sendHtml(api, chatId, escapeHtml(t(link.lang, "tg.welcome")));
    return "linked";
  }
  return "ignored";
}

async function sendCheckinStep(
  api: TelegramApi,
  chatId: number,
  ci: NonNullable<ReturnType<typeof parseCheckinCallback>>,
): Promise<boolean> {
  const qs = questionsFor(ci.advice);
  const { lang, advice, answers } = ci;
  if (qs.length === 0 || answers.length >= qs.length) {
    const dose = estimateAvoided(advice, answersFromBits(qs, answers));
    const n = formatAvoided(dose.avoidedCigarettes);
    const head = !dose.followedSome
      ? `${t(lang, "checkin.resultNone")}\n\n${t(lang, "checkin.warn")}\n\n${t(lang, "checkin.warnNext")}`
      : dose.avoidedCigarettes >= 0.5
        ? t(lang, "checkin.result", { n })
        : t(lang, "checkin.resultSmall");
    await sendHtml(api, chatId, escapeHtml(`${head}\n\n${t(lang, "checkin.notMedical")}`));
    return true;
  }
  const q = qs[answers.length]!;
  const html = [escapeHtml(t(lang, "checkin.title")), "", b(t(lang, Q_KEY[q])), i(t(lang, "checkin.progress", { n: answers.length + 1, total: qs.length }))].join("\n");
  await sendHtml(api, chatId, html, [
    [
      { text: t(lang, "checkin.yes"), callback_data: checkinCallback(answers.length + 1, advice, answers + "y", lang) },
      { text: t(lang, "checkin.no"), callback_data: checkinCallback(answers.length + 1, advice, answers + "n", lang) },
    ],
  ]);
  return false;
}
