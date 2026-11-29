import { t, type MessageKey } from "@/i18n";
import type { Lang } from "@/lib/decision/types";
import { CITIES } from "@/data/cities";
import type { InlineButton } from "./bot";

export type MenuAction = "air" | "day" | "checkin" | "language" | "help" | "stop";

const MENU_KEYS: Record<MenuAction, MessageKey> = {
  air: "tg.menu.air",
  day: "tg.menu.day",
  checkin: "tg.menu.checkin",
  language: "tg.menu.language",
  help: "tg.menu.help",
  stop: "tg.menu.stop",
};

export function menuKeyboard(lang: Lang): string[][] {
  return [
    [t(lang, "tg.menu.air"), t(lang, "tg.menu.day")],
    [t(lang, "tg.menu.checkin"), t(lang, "tg.menu.language")],
    [t(lang, "tg.menu.help"), t(lang, "tg.menu.stop")],
  ];
}

export function matchMenu(text: string, lang: Lang): MenuAction | null {
  const s = text.trim();
  for (const [action, key] of Object.entries(MENU_KEYS) as [MenuAction, MessageKey][]) {
    if (s === t(lang, key)) return action;
  }
  return null;
}

export function languageButtons(): InlineButton[][] {
  return [[{ text: "हिंदी", callback_data: "lang:hi" }, { text: "తెలుగు", callback_data: "lang:te" }, { text: "English", callback_data: "lang:en" }]];
}

export function cityButtons(): InlineButton[][] {
  const rows: InlineButton[][] = [];
  for (let i = 0; i < CITIES.length; i += 2) {
    const row: InlineButton[] = [{ text: CITIES[i]!.name, callback_data: `city:${CITIES[i]!.id}` }];
    const next = CITIES[i + 1];
    if (next) row.push({ text: next.name, callback_data: `city:${next.id}` });
    rows.push(row);
  }
  return rows;
}

export const LANG_CB = /^lang:(en|hi|te)$/;
export const CITY_CB = /^city:([a-z][a-z0-9-]{1,32})$/;
