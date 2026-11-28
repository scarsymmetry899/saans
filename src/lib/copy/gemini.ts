import { z } from "zod";
import { LANG_NAMES } from "@/i18n";
import { TtlCache } from "@/lib/sources/cache";
import { fetchWithTimeout, logUpstream } from "@/lib/sources/fetch";
import { applyWords, wordsOf, type CardCopy, type Words } from "./card";

export const GEMINI_TIMEOUT_MS = 4000;
export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";

const field = z.string().trim().min(2).max(140).refine((s) => !/[<>{}\[\]`]/.test(s), "markup not allowed");
export const WordsSchema = z.object({ situation: field, walkWhy: field, windowsWhy: field, purifierWhy: field, maskWhy: field }).strict();

const digits = (s: string) => new Set(s.match(/\d+/g) ?? []);

/**
 * The model may only reword. Reject output that introduces any number not already in the template
 * text, so it can never invent a concentration, a time or a percentage.
 */
export function validateWords(raw: unknown, template: Words): Words | null {
  const parsed = WordsSchema.safeParse(raw);
  if (!parsed.success) return null;
  const allowed = digits(Object.values(template).join(" "));
  for (const v of Object.values(parsed.data)) for (const d of digits(v)) if (!allowed.has(d)) return null;
  return parsed.data;
}

export function buildPrompt(card: CardCopy, ctx: { band: string; walk: string }): string {
  const w = wordsOf(card);
  return [
    `Rewrite five short lines for an elderly parent in ${LANG_NAMES[card.lang]} (language code ${card.lang}).`,
    "Keep the meaning exactly. Warm, plain, respectful. One sentence each, under 90 characters.",
    "Do not add numbers, times, percentages, medical claims, emojis or markup. Do not change the advice.",
    `Air band: ${ctx.band}. Walk advice: ${ctx.walk}.`,
    "Return JSON with keys situation, walkWhy, windowsWhy, purifierWhy, maskWhy.",
    JSON.stringify(w),
  ].join("\n");
}

const cache = new TtlCache<Words>(15 * 60_000);

export interface GeminiEnv {
  apiKey?: string;
  model?: string;
}

/** Returns the card with Gemini wording, or the template card unchanged (via: "fallback"). Never throws. */
export async function reword(card: CardCopy, ctx: { band: string; walk: string }, env: GeminiEnv): Promise<CardCopy> {
  if (!env.apiKey) return card;
  const template = wordsOf(card);
  const key = `${card.lang}|${JSON.stringify(template)}`;
  const hit = cache.get(key);
  if (hit) return applyWords(card, hit);
  const model = env.model || DEFAULT_GEMINI_MODEL;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const body = {
    contents: [{ role: "user", parts: [{ text: buildPrompt(card, ctx) }] }],
    generationConfig: {
      temperature: 0.2,
      maxOutputTokens: 600,
      responseMimeType: "application/json",
      responseSchema: {
        type: "OBJECT",
        properties: Object.fromEntries(Object.keys(template).map((k) => [k, { type: "STRING" }])),
        required: Object.keys(template),
      },
    },
  };
  try {
    const res = await fetchWithTimeout(url, { method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": env.apiKey }, body: JSON.stringify(body) }, GEMINI_TIMEOUT_MS);
    if (!res.ok) {
      logUpstream("gemini", `status ${res.status}`);
      return card;
    }
    const json = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
    const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) return card;
    const words = validateWords(JSON.parse(text), template);
    if (!words) {
      logUpstream("gemini", "rejected output");
      return card;
    }
    cache.set(key, words);
    return applyWords(card, words);
  } catch (e) {
    logUpstream("gemini", e instanceof Error ? e.name : "error");
    return card;
  }
}

