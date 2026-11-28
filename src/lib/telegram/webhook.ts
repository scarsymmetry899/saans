import { t } from "@/i18n";
import type { Lang } from "@/lib/decision/types";
import type { Store } from "@/lib/store";
import { escapeHtml } from "./html";
import { sendHtml, type TelegramApi } from "./bot";

/** The slice of a Telegram Update that Saans reads. Everything else is ignored. */
export interface Update {
  update_id: number;
  message?: { message_id: number; text?: string; chat: { id: number; type: string }; from?: { first_name?: string } };
  callback_query?: { id: string; data?: string; message?: { message_id: number; chat: { id: number } } };
  my_chat_member?: { chat: { id: number; type: string }; new_chat_member: { status: string } };
}

export const CALLBACK_RE = /^(gotit|wait|later):([0-9a-f-]{36})$/;
const START_RE = /^\/start(?:@\w+)?(?:\s+([A-Za-z0-9_-]{16,64}))?\s*$/;
const STOP_RE = /^\/stop(?:@\w+)?\s*$/;

export type Outcome = "linked" | "link_invalid" | "help" | "stopped" | "acked" | "ack_unknown" | "revoked" | "ignored";

/** Pure-ish update handler: all I/O goes through `store` and `api`, so tests drive it directly. */
export async function handleUpdate(u: Update, deps: { store: Store; api: TelegramApi; now: Date }): Promise<Outcome> {
  const { store, api, now } = deps;

  if (u.callback_query) {
    const cq = u.callback_query;
    const m = CALLBACK_RE.exec(cq.data ?? "");
    if (!m) {
      await api("answerCallbackQuery", { callback_query_id: cq.id });
      return "ignored";
    }
    const d = await store.ackDelivery(m[2]!, m[1]!, now);
    const lang: Lang = (d && (await store.getLinkById(d.linkId))?.lang) || "en";
    await api("answerCallbackQuery", { callback_query_id: cq.id, text: d ? t(lang, "tg.thanksNoName") : undefined });
    if (d && cq.message) await api("editMessageReplyMarkup", { chat_id: cq.message.chat.id, message_id: cq.message.message_id, reply_markup: { inline_keyboard: [] } });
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

  if (STOP_RE.test(msg.text)) {
    await store.revokeChat(chatId);
    await sendHtml(api, chatId, escapeHtml(t("en", "tg.stopped")));
    return "stopped";
  }

  const start = START_RE.exec(msg.text);
  if (start) {
    const code = start[1];
    if (!code) {
      await sendHtml(api, chatId, escapeHtml(t("en", "tg.help")));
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

