import { explainEpa, explainNaqi, type ScaleExplanation } from "@/lib/aqi/explain";
import type { CompareResponse, IndexedReading } from "./compare";
import type { SourceId } from "./types";

export const SOURCE_ORDER: readonly SourceId[] = ["open-meteo", "cpcb", "openaq"];

export type PickRule = "fresh_station" | "model" | "average24h" | "none";
export type SourceStatus = "used" | "fresh" | "stale" | "not_configured" | "unavailable" | "no_station";

export interface SourceSnapshot {
  id: SourceId;
  name: string;
  kind: "station" | "model" | "missing";
  where: string | null;
  distanceKm: number | null;
  pm25: number | null;
  pm25_24h: number | null;
  naqi: IndexedReading["naqi"];
  epa: IndexedReading["epa"];
  stale: boolean;
  observedAt: string | null;
  used: boolean;
  status: SourceStatus;
  /** True when this live value is ≥25% away from the chosen PM2.5 (and was not used). */
  outlier: boolean;
  averaging: "hour" | "24h" | null;
}

export interface AirBreakdown {
  chosen: {
    pm25: number | null;
    pm25_24h: number | null;
    sourceId: SourceId | null;
    rule: PickRule;
    stale: boolean;
    observedAt: string | null;
  };
  sources: SourceSnapshot[];
  pick: { rule: PickRule };
  naqi: ScaleExplanation | null;
  epa: ScaleExplanation | null;
}

const NAMES: Record<SourceId, string> = { "open-meteo": "Open-Meteo", cpcb: "CPCB", openaq: "OpenAQ" };

/** The concentration we show for a source, and whether it is this hour or a 24 h mean. */
export function headlinePm(s: { pm25: number | null; pm25_24h: number | null }): { pm25: number; averaging: "hour" | "24h" } | null {
  if (s.pm25 !== null) return { pm25: s.pm25, averaging: "hour" };
  if (s.pm25_24h !== null) return { pm25: s.pm25_24h, averaging: "24h" };
  return null;
}


function ruleOf(action: CompareResponse["action"]): PickRule {
  if (action.source === "none") return "none";
  if (action.source === "average24h") return "average24h";
  if (action.source === "station") return "fresh_station";
  return "model";
}

/**
 * Explains the live compare result: which source was chosen (never a blended score),
 * every source including ones that are not configured, and the two official index calculations.
 */
export function buildBreakdown(c: Omit<CompareResponse, "breakdown">): AirBreakdown {
  const rule = ruleOf(c.action);
  const chosenPm = c.action.pm25 ?? (rule === "average24h" ? c.action.pm25_24h : null);
  const missingOf = (id: SourceId) => c.missing.find((m) => m.id === id);

  const sources: SourceSnapshot[] = SOURCE_ORDER.map((id) => {
    const s = c.sources.find((x) => x.id === id);
    if (!s) {
      const miss = missingOf(id);
      return {
        id,
        name: NAMES[id],
        kind: "missing" as const,
        where: null,
        distanceKm: null,
        pm25: null,
        pm25_24h: null,
        naqi: null,
        epa: null,
        stale: false,
        observedAt: null,
        used: false,
        status: miss?.reason ?? "unavailable",
        outlier: false,
        averaging: null,
      };
    }
    const head = headlinePm(s);
    const gap = head !== null && chosenPm !== null && !s.used ? Math.abs(head.pm25 - chosenPm) / Math.max(chosenPm, 1) : 0;
    const status: SourceStatus = s.used ? "used" : s.stale ? "stale" : "fresh";
    return {
      id,
      name: s.name,
      kind: s.kind,
      where: s.where || null,
      distanceKm: s.distanceKm,
      pm25: s.pm25,
      pm25_24h: s.pm25_24h,
      naqi: s.naqi,
      epa: s.epa,
      stale: s.stale,
      observedAt: s.observedAt,
      used: s.used,
      status,
      outlier: gap >= 0.25,
      averaging: head?.averaging ?? null,
    };
  });

  return {
    chosen: {
      pm25: c.action.pm25,
      pm25_24h: c.action.pm25_24h,
      sourceId: c.primary,
      rule,
      stale: c.action.stale,
      observedAt: c.action.observedAt,
    },
    sources,
    pick: { rule },
    naqi: chosenPm === null ? null : explainNaqi(chosenPm),
    epa: chosenPm === null ? null : explainEpa(chosenPm),
  };
}
