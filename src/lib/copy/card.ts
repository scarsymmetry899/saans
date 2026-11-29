import { formatRange, formatTime, t, type Lang, type MessageKey } from "@/i18n";
import { relCopy, type RelCopy } from "@/lib/copy/relate";
import type { ActivityAction } from "@/lib/decision/activities";
import type { Decision } from "@/lib/decision/types";
import { istHHMM } from "@/lib/time";
import { a, b, escapeHtml, i } from "@/lib/telegram/html";

export type RowKey = "walk" | "windows" | "purifier" | "mask";
export type Tone = "go" | "care" | "stop" | "neutral";
export interface CardRow {
  key: RowKey;
  label: string;
  verdict: string;
  why: string;
  /** Window line for walk, impact line for the others. */
  detail?: string;
  tone: Tone;
}
export interface DayLine {
  id: string;
  label: string;
  verdict: string;
  why: string;
  detail?: string;
  action: ActivityAction;
}
export interface CardCopy {
  lang: Lang;
  hello: string;
  situation: string;
  common: string | null;
  rows: CardRow[];
  day: DayLine[];
  myth: { myth: string; fact: string } | null;
  stale: string | null;
  disclaimer: string;
  via: "gemini" | "fallback";
  rel: RelCopy | null;
}

/** Fields the language model may reword. Everything else is fixed template text. */
export interface Words {
  situation: string;
  walkWhy: string;
  windowsWhy: string;
  purifierWhy: string;
  maskWhy: string;
}

const WALK_TONE: Record<Decision["walk"]["action"], Tone> = { go: "go", short_window: "care", wait: "stop", unknown: "neutral" };

export function buildCard(d: Decision, lang: Lang, opts: { name?: string } = {}): CardCopy {
  const tt = (k: MessageKey, v?: Record<string, string | number>) => t(lang, k, v);
  const name = opts.name?.trim();
  const rows: CardRow[] = [];

  const walkWhyKey: MessageKey = d.walk.action === "wait" && d.walk.reasonCode === "WALK_WAIT_SEVERE" ? "card.walk.why.wait_severe" : (`card.walk.why.${d.walk.action}` as MessageKey);
  let walkDetail: string | undefined;
  if (d.walk.windowStartIst && d.walk.windowEndIst && d.walk.cleanerPct !== undefined) {
    const r = formatRange(lang, d.walk.windowStartIst, d.walk.windowEndIst);
    walkDetail = tt("card.walk.window", { start: r.start, end: r.end, pct: d.walk.cleanerPct });
  } else if (d.walk.action === "wait") {
    walkDetail = tt("card.walk.noWindow");
  }
  rows.push({ key: "walk", label: tt("card.lab.walk"), verdict: tt(`card.walk.${d.walk.action}`), why: tt(walkWhyKey), detail: walkDetail, tone: WALK_TONE[d.walk.action] });

  const wAct = d.windows.action;
  rows.push({
    key: "windows",
    label: tt("card.lab.windows"),
    verdict: tt(`card.windows.${wAct}`),
    why: tt(wAct === "ok_to_open" ? "card.windows.why.ok_to_open" : "card.windows.why.shut"),
    detail: wAct === "shut" ? tt("card.windows.impact.shut") : undefined,
    tone: wAct === "ok_to_open" ? "go" : "stop",
  });

  const pAct = d.purifier.action;
  rows.push({
    key: "purifier",
    label: tt("card.lab.purifier"),
    verdict: tt(`card.purifier.${pAct}`),
    why: tt(`card.purifier.why.${pAct}`),
    detail: pAct === "optional" ? undefined : tt(`card.purifier.impact.${pAct}`),
    tone: pAct === "optional" ? "neutral" : "care",
  });

  const mAct = d.mask.action;
  rows.push({
    key: "mask",
    label: tt("card.lab.mask"),
    verdict: tt(`card.mask.${mAct}`),
    why: tt(`card.mask.why.${mAct}`),
    detail: mAct === "needed" ? tt("card.mask.impact.needed") : undefined,
    tone: mAct === "needed" ? "care" : "neutral",
  });

  const mythCode = d.mythCodes[0];
  const myth = mythCode ? { myth: tt(`card.myth.${mythCode}`), fact: tt(`card.fact.${mythCode}`) } : null;
  const common =
    d.pm25Used !== null && d.naqi !== null && d.epaAqi !== null ? tt("card.common", { pm: Math.round(d.pm25Used), naqi: d.naqi, epa: d.epaAqi }) : null;
  const stale = d.stale && d.observedAt ? tt("card.stale", { time: formatTime(lang, istHHMM(new Date(d.observedAt))) }) : null;


  const day: DayLine[] = (d.activities ?? []).map((a) => {
    const name = a.id === "custom" && a.label ? a.label : tt(`day.act.${a.id}` as MessageKey);
    const label = a.time ? tt("day.namedTime", { name, part: tt(`day.part.${a.time}` as MessageKey) }) : name;
    const win = a.windowStartIst && a.windowEndIst ? formatRange(lang, a.windowStartIst, a.windowEndIst) : null;
    const verdict = a.action === "shift" && win ? tt("day.shiftTo", { start: win.start, end: win.end }) : tt(`day.action.${a.action}` as MessageKey);
    const whyKey = ({
      DAY_GO: "day.why.go",
      DAY_GO_MASK: "day.why.go_mask",
      DAY_SHIFT: "day.why.shift",
      DAY_INDOORS: "day.why.indoors",
      DAY_SKIP: "day.why.skip",
      DAY_SKIP_SMOKE: "day.why.skip_smoke",
      DAY_COOK_SEAL: "day.why.cook_seal",
      DAY_WET_CLEAN: "day.why.wet_clean",
      DAY_MUST_MASK: "day.why.must_mask",
      DAY_NO_DATA: "day.why.no_data",
    } as Record<string, MessageKey>)[a.reasonCode] ?? "day.why.go";
    const why = win && (a.reasonCode === "DAY_SHIFT") ? tt(whyKey, { start: win.start, end: win.end }) : tt(whyKey);
    const detail = win && a.action !== "shift" ? tt("day.goWindow", { start: win.start, end: win.end }) : undefined;
    const baseId = a.id === "custom" ? `custom:${a.label ?? ""}` : a.id;
    return { id: a.time ? `${baseId}:${a.time}` : baseId, label, verdict, why, detail, action: a.action };
  });

  return {
    lang,
    hello: name ? tt("card.hello", { name }) : tt("card.helloNoName"),
    situation: tt(`card.situation.${d.band}`),
    common,
    rows,
    day,
    myth,
    stale,
    disclaimer: tt("card.disclaimer"),
    via: "fallback",
    rel: d.pm25Used !== null ? relCopy(d.pm25Used, lang, d.basedOn24h) : null,
  };
}

export function wordsOf(card: CardCopy): Words {
  const why = (k: RowKey) => card.rows.find((r) => r.key === k)!.why;
  return { situation: card.situation, walkWhy: why("walk"), windowsWhy: why("windows"), purifierWhy: why("purifier"), maskWhy: why("mask") };
}

/** Apply validated model wording. Verdicts, numbers and impact lines never change. */
export function applyWords(card: CardCopy, w: Words): CardCopy {
  const map: Record<RowKey, string> = { walk: w.walkWhy, windows: w.windowsWhy, purifier: w.purifierWhy, mask: w.maskWhy };
  return { ...card, situation: w.situation, rows: card.rows.map((r) => ({ ...r, why: map[r.key] })), via: "gemini" };
}

const ICON: Record<RowKey, string> = { walk: "🚶", windows: "🪟", purifier: "🌀", mask: "😷" };

/** Telegram HTML message. All dynamic text is escaped. */
export function telegramHtml(card: CardCopy, opts: { city?: string; link?: string } = {}): string {
  const lines = [b(card.hello) + " 🙏", escapeHtml(card.situation)];
  if (card.common) lines.push(i(card.common));
  if (card.rel) lines.push(escapeHtml(`${card.rel.cigLabel} · ${card.rel.whoLabel}`));
  lines.push("");
  for (const r of card.rows) {
    // One short line for the verdict, then the why on the next line, so Telegram does not wrap mid-word in Hindi/Telugu.
    lines.push(`${ICON[r.key]} ${b(`${r.label}: ${r.verdict}`)}`);
    lines.push(escapeHtml(r.why));
    if (r.detail && r.key === "walk") lines.push(escapeHtml(r.detail));
    lines.push("");
  }
  if (card.day.length) {
    lines.push("", b(t(card.lang, "day.title")));
    for (const dline of card.day.slice(0, 6)) lines.push(`• ${b(dline.label)}: ${escapeHtml(dline.verdict)}`);
  }
  if (card.myth) lines.push("", `💡 ${escapeHtml(`${card.myth.myth} ${card.myth.fact}`)}`);
  if (card.stale) lines.push("", `⚠️ ${escapeHtml(card.stale)}`);
  lines.push("", i(card.disclaimer));
  if (opts.link) lines.push(a(opts.link, t(card.lang, "tg.open")));
  if (opts.city) lines.unshift(i(t(card.lang, "tg.situationPrefix", { city: opts.city })));
  return lines.join("\n");
}

/** Plain text for copy/share and the community card. */
export function plainText(card: CardCopy): string {
  const lines = [card.hello, card.situation];
  if (card.common) lines.push(card.common);
  if (card.rel) lines.push(`${card.rel.cigLabel} · ${card.rel.whoLabel}`);
  lines.push("");
  for (const r of card.rows) lines.push(`${ICON[r.key]} ${r.label}: ${r.verdict}. ${r.why}${r.detail ? ` (${r.detail})` : ""}`);
  if (card.day.length) {
    lines.push("", t(card.lang, "day.title"));
    for (const dline of card.day.slice(0, 6)) lines.push(`• ${dline.label}: ${dline.verdict}`);
  }
  if (card.myth) lines.push("", `${card.myth.myth} ${card.myth.fact}`);
  if (card.stale) lines.push("", card.stale);
  lines.push("", card.disclaimer);
  return lines.join("\n");
}

/** What the Listen button reads aloud. Short, no symbols. */
export function voiceScript(card: CardCopy): string {
  const parts = [card.hello + ".", card.situation];
  if (card.rel) parts.push(card.rel.cigLabel + ".", card.rel.whoLabel + ".");
  for (const r of card.rows) parts.push(`${r.label}: ${r.verdict}. ${r.why}`);
  for (const dline of card.day.slice(0, 3)) parts.push(`${dline.label}: ${dline.verdict}. ${dline.why}`);
  if (card.myth) parts.push(card.myth.fact);
  return parts.join(" ");
}
