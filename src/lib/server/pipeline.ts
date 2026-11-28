import { buildCard, type CardCopy } from "@/lib/copy/card";
import { reword } from "@/lib/copy/gemini";
import { tipsFor, type Tip } from "@/lib/copy/tips";
import { decide } from "@/lib/decision/engine";
import type { Decision, EngineProfile, Lang } from "@/lib/decision/types";
import { compare, type CompareResponse } from "@/lib/sources/compare";

export interface Analysis {
  compare: CompareResponse;
  decision: Decision;
}

export function decisionFrom(c: CompareResponse, profile: EngineProfile, now: Date): Decision {
  return decide({
    now,
    pm25Hourly: c.action.pm25,
    pm25Source: c.action.source,
    pm25_24h: c.action.pm25_24h,
    hourlyForecast: c.forecast,
    stale: c.action.stale,
    observedAt: c.action.observedAt,
    profile,
  });
}

export async function analyse(lat: number, lon: number, city: string | undefined, profile: EngineProfile, now = new Date()): Promise<Analysis> {
  const c = await compare(lat, lon, city, now);
  return { compare: c, decision: decisionFrom(c, profile, now) };
}

export interface CardBundle extends Analysis {
  card: CardCopy;
  tips: Tip[];
}

/** Compare → decide → template copy → optional Gemini rewording. */
export async function cardBundle(input: { lat: number; lon: number; city?: string; profile: EngineProfile; lang: Lang; name?: string }, now = new Date()): Promise<CardBundle> {
  const a = await analyse(input.lat, input.lon, input.city, input.profile, now);
  const base = buildCard(a.decision, input.lang, { name: input.name });
  const card =
    a.decision.band === "unknown" ? base : await reword(base, { band: a.decision.band, walk: a.decision.walk.action }, { apiKey: process.env.GEMINI_API_KEY, model: process.env.GEMINI_MODEL });
  return { ...a, card, tips: tipsFor(a.decision) };
}
