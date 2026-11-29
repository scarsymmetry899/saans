import { t } from "@/i18n";
import { adviceFromDecision, questionsFor } from "@/lib/impact/checkin";
import { cardBundle } from "@/lib/server/pipeline";
import { sendCard } from "@/lib/server/telegram";
import { hasArea, type Link, type Store } from "@/lib/store";
import { sendHtml, type TelegramApi } from "./bot";
import { sendCheckinStep } from "./checkinSend";
import { escapeHtml } from "./html";
import { cityButtons, languageButtons, menuKeyboard } from "./keyboard";
import { profileFromLink } from "./prefs";

export async function promptLanguage(api: TelegramApi, chatId: number, lang: Link["lang"], intro?: string) {
  return sendHtml(api, chatId, escapeHtml(intro ?? t(lang, "tg.lang.pick")), { inline: languageButtons() });
}

export async function promptCity(api: TelegramApi, chatId: number, lang: Link["lang"]) {
  return sendHtml(api, chatId, escapeHtml(t(lang, "tg.setup.pickCity")), { inline: cityButtons() });
}

export type DeliverResult = "card" | "day" | "no_data" | "need_city";

export async function deliverToday(store: Store, api: TelegramApi, link: Link, now: Date, mode: "card" | "day" = "card"): Promise<DeliverResult> {
  if (!hasArea(link) || link.chatId === null) return "need_city";
  const bundle = await cardBundle({ lat: link.lat, lon: link.lon, city: link.city ?? undefined, profile: profileFromLink(link), lang: link.lang }, now);
  if (bundle.decision.band === "unknown") {
    await sendHtml(api, link.chatId, escapeHtml(t(link.lang, "tg.noData")), { keyboard: menuKeyboard(link.lang) });
    return "no_data";
  }
  if (mode === "day") {
    const day = bundle.card.day;
    const html = day.length
      ? [escapeHtml(t(link.lang, "day.title")), "", ...day.slice(0, 8).map((d) => `• <b>${escapeHtml(d.label)}</b>: ${escapeHtml(d.verdict)}`)].join("\n")
      : escapeHtml(t(link.lang, "day.empty"));
    await sendHtml(api, link.chatId, html, { keyboard: menuKeyboard(link.lang) });
    return "day";
  }
  const out = await sendCard(store, api, link, bundle.card, bundle.decision.walk.action, now, { city: link.city ?? undefined, advice: adviceFromDecision(bundle.decision) });
  if (out.status === "sent") return "card";
  if (out.status === "not_linked") return "need_city";
  await sendHtml(api, link.chatId, escapeHtml(t(link.lang, "tg.noData")), { keyboard: menuKeyboard(link.lang) });
  return "no_data";
}

export async function beginCheckin(api: TelegramApi, link: Link, now: Date): Promise<"checkin" | "checkin_help" | "need_city" | "no_data"> {
  if (!hasArea(link) || link.chatId === null) return "need_city";
  const bundle = await cardBundle({ lat: link.lat, lon: link.lon, city: link.city ?? undefined, profile: profileFromLink(link), lang: link.lang }, now);
  const advice = adviceFromDecision(bundle.decision);
  if (!advice || questionsFor(advice).length === 0) {
    await sendHtml(api, link.chatId, escapeHtml(t(link.lang, "tg.checkinHelp")), { keyboard: menuKeyboard(link.lang) });
    return "checkin_help";
  }
  const done = await sendCheckinStep(api, link.chatId, { lang: link.lang, advice, answers: "" });
  return done ? "checkin_help" : "checkin";
}

