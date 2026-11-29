import { t } from "@/i18n";
import { cityById } from "@/data/cities";
import { tipsFor } from "@/lib/copy/tips";
import { DEFAULT_GEMINI_MODEL, GEMINI_TIMEOUT_MS } from "@/lib/copy/gemini";
import { formatEquiv, cigarettesFromPm, timesWhoGuideline } from "@/lib/impact/metaphor";
import { cardBundle } from "@/lib/server/pipeline";
import { fetchWithTimeout, logUpstream } from "@/lib/sources/fetch";
import { hasArea, type Link } from "@/lib/store";
import type { Lang } from "@/lib/decision/types";
import { profileFromLink } from "./prefs";

const ASK_TIMEOUT_MS = Math.max(GEMINI_TIMEOUT_MS, 6000);

type ToolName = "getAir" | "getDecision" | "getRoutine" | "getTips" | "getCheckin";

const DECLARATIONS = [
  { name: "getAir", description: "Live PM2.5, Indian NAQI, US EPA AQI, and source readings for a city.", parameters: { type: "OBJECT", properties: { cityId: { type: "STRING", description: "Optional city id such as delhi or mumbai. Defaults to the user's saved city." } } } },
  { name: "getDecision", description: "The app's walk, windows, purifier and mask decisions. Do not change them.", parameters: { type: "OBJECT", properties: { cityId: { type: "STRING" } } } },
  { name: "getRoutine", description: "Your-day advice for each saved activity, including better time windows.", parameters: { type: "OBJECT", properties: { cityId: { type: "STRING" } } } },
  { name: "getTips", description: "Indoor and low-emission tips with source names and URLs.", parameters: { type: "OBJECT", properties: { cityId: { type: "STRING" } } } },
  { name: "getCheckin", description: "Whether a card was recently sent. No medical records are stored.", parameters: { type: "OBJECT", properties: {} } },
] as const;

export interface AskContext {
  link: Link;
  now: Date;
  /** Last delivery timestamps, if any. */
  lastCardAt?: string | null;
  generate?: (body: unknown) => Promise<unknown>;
  runTool?: (name: ToolName, args: Record<string, unknown>) => Promise<unknown>;
}

export interface AskResult {
  text: string;
  via: "gemini" | "fallback";
  usedTools: string[];
}

function numbers(s: string): string[] {
  return s.match(/\d+(?:\.\d+)?/g) ?? [];
}

export function validateAskText(text: string, toolJson: string): string | null {
  const s = text.replace(/<[^>]*>/g, "").replace(/[<>]/g, "").trim();
  if (s.length < 2 || s.length > 900) return null;
  const allowed = new Set(numbers(toolJson));
  // "PM2.5" is the pollutant name, not a reading.
  const body = s.replace(/pm\s*2\.5/gi, "pm");
  for (const d of numbers(body)) {
    if (/^\d$/.test(d)) continue;
    if (!allowed.has(d)) return null;
  }
  return s;
}

function areaFor(link: Link, cityId?: unknown) {
  if (typeof cityId === "string") {
    const c = cityById(cityId);
    if (c) return { lat: c.lat, lon: c.lon, city: c.cpcb, label: c.name, cityId: c.id };
  }
  if (hasArea(link)) return { lat: link.lat, lon: link.lon, city: link.city ?? undefined, label: link.areaLabel ?? link.city ?? "your city", cityId: link.cityId };
  return null;
}

async function toolsFor(link: Link, now: Date, lastCardAt?: string | null) {
  const cache = new Map<string, Awaited<ReturnType<typeof cardBundle>>>();
  const bundle = async (cityId?: unknown) => {
    const area = areaFor(link, cityId);
    if (!area) return null;
    const key = `${area.lat},${area.lon},${link.lang}`;
    const hit = cache.get(key);
    if (hit) return { area, bundle: hit };
    const b = await cardBundle({ lat: area.lat, lon: area.lon, city: area.city, profile: profileFromLink(link), lang: link.lang }, now);
    cache.set(key, b);
    return { area, bundle: b };
  };
  return async (name: ToolName, args: Record<string, unknown>): Promise<unknown> => {
    if (name === "getCheckin") return { lastCardAt: lastCardAt ?? null, storedAnswers: false };
    const got = await bundle(args.cityId);
    if (!got) return { error: "no_city" };
    const { area, bundle: b } = got;
    const d = b.decision;
    const pm = d.pm25Used;
    if (name === "getAir") {
      return {
        city: area.label,
        pm25: pm,
        naqi: d.naqi,
        epa: d.epaAqi,
        cigarettes: pm == null ? null : formatEquiv(cigarettesFromPm(pm)),
        whoTimes: pm == null ? null : formatEquiv(timesWhoGuideline(pm)),
        primarySource: d.pm25Source,
        stale: d.stale,
        sources: b.compare.sources.map((s) => ({ id: s.id, label: s.name, pm25: s.pm25, pm25_24h: s.pm25_24h, used: s.used, stale: s.stale, distanceKm: s.distanceKm ?? null })),
        missing: b.compare.missing,
      };
    }
    if (name === "getDecision") {
      return {
        city: area.label,
        walk: { action: d.walk.action, window: d.walk.windowStartIst && d.walk.windowEndIst ? `${d.walk.windowStartIst}–${d.walk.windowEndIst}` : null, cleanerPct: d.walk.cleanerPct ?? null },
        windows: d.windows.action,
        purifier: d.purifier.action,
        mask: d.mask.action,
        situation: b.card.situation,
      };
    }
    if (name === "getRoutine") {
      return { city: area.label, day: b.card.day.map((x) => ({ label: x.label, verdict: x.verdict, action: x.action })) };
    }
    return {
      city: area.label,
      tips: tipsFor(d).map((tip) => ({ id: tip.id, source: tip.source.label, url: tip.source.url })),
    };
  };
}

export function fallbackFromTools(lang: Lang, air: Record<string, unknown> | null, decision: Record<string, unknown> | null): string {
  if (!air || air.pm25 == null) return t(lang, "tg.noData");
  const walk = decision && typeof decision.walk === "object" && decision.walk ? (decision.walk as { action?: string; window?: string | null }).action : null;
  const window = decision && typeof decision.walk === "object" && decision.walk ? (decision.walk as { window?: string | null }).window : null;
  const parts = [
    `${air.city}: PM2.5 ${air.pm25}, ${t(lang, "how.india")} ${air.naqi}, ${t(lang, "how.us")} ${air.epa}.`,
    air.cigarettes != null ? `${t(lang, "rel.cig", { n: air.cigarettes as string | number })}` : "",
    walk ? `${t(lang, "card.lab.walk")}: ${t(lang, `card.walk.${walk}` as "card.walk.go")}${window ? ` (${window})` : ""}.` : "",
    t(lang, "tg.ask.disclaimer"),
  ];
  return parts.filter(Boolean).join(" ");
}

type Content = { role: string; parts: unknown[] };

async function defaultGenerate(body: unknown): Promise<unknown> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("no_key");
  const model = process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const res = await fetchWithTimeout(url, { method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": key }, body: JSON.stringify(body) }, ASK_TIMEOUT_MS);
  if (!res.ok) throw new Error(`status ${res.status}`);
  return res.json();
}

function textOf(json: unknown): string | null {
  const c = json as { candidates?: { content?: { parts?: { text?: string; functionCall?: { name?: string; args?: Record<string, unknown> } }[] } }[] };
  const parts = c.candidates?.[0]?.content?.parts ?? [];
  const texts = parts.map((p) => p.text).filter((x): x is string => Boolean(x));
  return texts.join("\n").trim() || null;
}

function functionCalls(json: unknown): { name: string; args: Record<string, unknown> }[] {
  const c = json as { candidates?: { content?: { parts?: { functionCall?: { name?: string; args?: Record<string, unknown> } }[] } }[] };
  const parts = c.candidates?.[0]?.content?.parts ?? [];
  return parts
    .map((p) => p.functionCall)
    .filter((f): f is { name: string; args: Record<string, unknown> } => Boolean(f?.name));
}

export async function answerQuestion(text: string, ctx: AskContext): Promise<AskResult> {
  const lang = ctx.link.lang;
  if (!hasArea(ctx.link) && !/cityId/.test(text)) {
    return { text: t(lang, "tg.ask.noArea"), via: "fallback", usedTools: [] };
  }
  const run = ctx.runTool ?? (await toolsFor(ctx.link, ctx.now, ctx.lastCardAt));
  const used: string[] = [];
  const dumps: unknown[] = [];
  const call = async (name: string, args: Record<string, unknown>) => {
    if (!DECLARATIONS.some((d) => d.name === name)) return { error: "unknown_tool" };
    const result = await run(name as ToolName, args ?? {});
    used.push(name);
    dumps.push(result);
    return result;
  };

  // Always have a template ready from the user's city.
  let air: Record<string, unknown> | null = null;
  let decision: Record<string, unknown> | null = null;
  try {
    air = (await call("getAir", {})) as Record<string, unknown>;
    decision = (await call("getDecision", {})) as Record<string, unknown>;
  } catch {
    return { text: t(lang, "tg.noData"), via: "fallback", usedTools: used };
  }
  const fallback = fallbackFromTools(lang, air, decision);
  const generate = ctx.generate ?? defaultGenerate;
  const prompt = [
    `You are Saans, a calm assistant for an elderly parent in India. Reply in ${lang} only.`,
    "Use only numbers and facts from tool results. Do not change walk, windows, purifier or mask decisions.",
    "Keep the answer short (under 80 words), warm and plain. No markdown, no medical diagnosis.",
    "If the question is not about air quality, the day, indoor tips or today's card, say you can only help with those.",
    "If a health worry comes up, add that this is general information, not medical advice.",
    `Question: ${text.slice(0, 400)}`,
  ].join("\n");

  const contents: Content[] = [{ role: "user", parts: [{ text: prompt }] }];
  try {
    for (let i = 0; i < 3; i++) {
      const json = await generate({
        contents,
        tools: [{ functionDeclarations: DECLARATIONS }],
        generationConfig: { temperature: 0.2, maxOutputTokens: 500 },
      });
      const calls = functionCalls(json);
      if (calls.length) {
        const modelParts = calls.map((c) => ({ functionCall: { name: c.name, args: c.args ?? {} } }));
        contents.push({ role: "model", parts: modelParts });
        const responses = [];
        for (const c of calls) {
          const result = await call(c.name, c.args ?? {});
          responses.push({ functionResponse: { name: c.name, response: result } });
        }
        contents.push({ role: "user", parts: responses });
        continue;
      }
      const raw = textOf(json);
      const ok = raw ? validateAskText(raw, JSON.stringify(dumps)) : null;
      if (ok) return { text: ok, via: "gemini", usedTools: used };
      break;
    }
  } catch (e) {
    logUpstream("gemini-ask", e instanceof Error ? e.message : "error");
  }
  return { text: `${t(lang, "tg.ask.fallback")}\n\n${fallback}`, via: "fallback", usedTools: used };
}
