import en, { type MessageKey, type Messages } from "./messages/en";
import hi from "./messages/hi";
import te from "./messages/te";
import type { Lang } from "@/lib/decision/types";

export type { MessageKey, Messages, Lang };
export const LANGS: readonly Lang[] = ["en", "hi", "te"] as const;
export const DICTS: Record<Lang, Messages> = { en, hi, te };
export const LANG_NAMES: Record<Lang, string> = { en: "English", hi: "हिंदी", te: "తెలుగు" };
/** BCP-47 tags for <html lang> and the Web Speech API. */
export const LANG_TAGS: Record<Lang, string> = { en: "en-IN", hi: "hi-IN", te: "te-IN" };

export function isLang(v: unknown): v is Lang {
  return v === "en" || v === "hi" || v === "te";
}

export type Vars = Record<string, string | number>;

/** Replace {name} placeholders. Unknown placeholders are left visible so tests catch them. */
export function format(template: string, vars?: Vars): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

export function t(lang: Lang, key: MessageKey, vars?: Vars): string {
  return format(DICTS[lang][key] ?? DICTS.en[key], vars);
}

/** Placeholders used by a template, for parity tests. */
export function placeholders(template: string): string[] {
  return [...template.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort();
}

const DAY_PARTS: Record<Exclude<Lang, "en">, [number, string][]> = {
  hi: [[4, "रात"], [12, "सुबह"], [16, "दोपहर"], [19, "शाम"], [24, "रात"]],
  te: [[4, "రాత్రి"], [12, "ఉదయం"], [16, "మధ్యాహ్నం"], [19, "సాయంత్రం"], [24, "రాత్రి"]],
};

/** "1:00 PM" in English, "दोपहर 1:00" / "మధ్యాహ్నం 1:00" otherwise. Western digits everywhere. */
export function formatTime(lang: Lang, hhmm: string): string {
  const [hs, ms = "00"] = hhmm.split(":");
  const h = Number(hs);
  if (!Number.isFinite(h)) return hhmm;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  if (lang === "en") return `${h12}:${ms} ${h >= 12 ? "PM" : "AM"}`;
  const part = DAY_PARTS[lang].find(([end]) => h < end)![1];
  return `${part} ${h12}:${ms}`;
}

/** A time range sharing one day-part label where possible: "1:00–3:00 PM", "दोपहर 1:00–3:00". */
export function formatRange(lang: Lang, start: string, end: string): { start: string; end: string } {
  const s = formatTime(lang, start);
  const e = formatTime(lang, end);
  if (lang === "en") {
    const sameHalf = Number(start.slice(0, 2)) >= 12 === Number(end.slice(0, 2)) >= 12;
    return sameHalf ? { start: s.replace(/ (AM|PM)$/, ""), end: e } : { start: s, end: e };
  }
  const [sp] = s.split(" ");
  const [ep, et] = e.split(" ");
  return sp === ep ? { start: s, end: et! } : { start: s, end: e };
}
