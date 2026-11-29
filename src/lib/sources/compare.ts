import { epaFromPm25, naqiFromPm25, type BandKey, type EpaCategory } from "@/lib/aqi";
import { whyTheyDiffer, type Reason } from "@/lib/decision/reasons";
import { TtlCache } from "./cache";
import { buildBreakdown, type AirBreakdown } from "./breakdown";
import type { AdapterResult, HourPoint, SourceId, SourceReading } from "./types";

export interface IndexedReading extends SourceReading {
  naqi: { index: number; category: BandKey; capped: boolean } | null;
  epa: { index: number; category: EpaCategory; capped: boolean } | null;
  /** This source feeds the decision (tie-break in spec §5.1). */
  used: boolean;
}

export interface CompareResponse {
  generatedAt: string;
  lat: number;
  lon: number;
  sources: IndexedReading[];
  missing: { id: SourceId; reason: "not_configured" | "unavailable" | "no_station" }[];
  reasons: Reason[];
  forecast: HourPoint[];
  primary: SourceId | null;
  /** Decision input: chosen current PM2.5 and where it came from. */
  action: { pm25: number | null; pm25_24h: number | null; source: "station" | "model" | "average24h" | "none"; stale: boolean; observedAt: string | null };
  breakdown: AirBreakdown;
}

/** Tie-break: fresh ground station, then model current hour, then 24 h mean (spec §5.1). */
export function pickPrimary(sources: readonly SourceReading[]): SourceReading | null {
  const freshStation = sources.filter((s) => s.kind === "station" && !s.stale && s.pm25 !== null).sort((a, b) => (a.distanceKm ?? 999) - (b.distanceKm ?? 999))[0];
  if (freshStation) return freshStation;
  const model = sources.find((s) => s.kind === "model" && s.pm25 !== null);
  if (model) return model;
  return sources.find((s) => s.pm25_24h !== null) ?? null;
}

export function index(s: SourceReading, used: boolean): IndexedReading {
  const conc = s.pm25 ?? s.pm25_24h;
  const n = conc === null ? null : naqiFromPm25(conc);
  const e = conc === null ? null : epaFromPm25(conc);
  return {
    ...s,
    used,
    naqi: n && { index: n.index, category: n.category, capped: n.capped },
    epa: e && { index: e.index, category: e.category, capped: e.capped },
  };
}

/** Pure assembly from adapter results. Exported for tests. */
export function assemble(results: readonly AdapterResult[], lat: number, lon: number, now: Date): CompareResponse {
  const readings = results.flatMap((r) => (r.ok ? [r.reading] : []));
  const missing = results.flatMap((r) => (r.ok ? [] : [{ id: r.id, reason: r.reason }]));
  const forecast = results.flatMap((r) => (r.ok && r.forecast ? r.forecast : []));
  const primary = pickPrimary(readings);
  const avgOnly = primary !== null && primary.pm25 === null;
  const result: Omit<CompareResponse, "breakdown"> = {
    generatedAt: now.toISOString(),
    lat,
    lon,
    sources: readings.map((s) => index(s, s === primary)),
    missing,
    reasons: whyTheyDiffer(readings, primary),
    forecast,
    primary: primary?.id ?? null,
    action: {
      pm25: avgOnly ? null : (primary?.pm25 ?? null),
      pm25_24h: readings.find((s) => s.pm25_24h !== null)?.pm25_24h ?? null,
      source: primary === null ? "none" : avgOnly ? "average24h" : primary.kind === "station" ? "station" : "model",
      stale: primary?.stale ?? true,
      observedAt: primary?.observedAt ?? null,
    },
  };
  return { ...result, breakdown: buildBreakdown(result) };
}

const cache = new TtlCache<CompareResponse>(15 * 60_000);

/** Cache key: 3-decimal coordinates (~100 m). */
export const cacheKey = (lat: number, lon: number) => `${lat.toFixed(3)},${lon.toFixed(3)}`;

/** Fetch all three sources in parallel (4 s each), partial success allowed, cached 15 min per instance. */
export async function compare(lat: number, lon: number, city: string | undefined, now = new Date()): Promise<CompareResponse> {
  const key = cacheKey(lat, lon);
  const hit = cache.get(key);
  if (hit) return hit;
  const [{ fetchOpenMeteo }, { fetchCpcb }, { fetchOpenAq }] = await Promise.all([import("./open-meteo"), import("./cpcb"), import("./openaq")]);
  const [om, cpcb, oaq] = await Promise.all([fetchOpenMeteo(lat, lon, now), fetchCpcb(lat, lon, city, now), fetchOpenAq(lat, lon, now)]);
  const result = assemble([om, cpcb, oaq], lat, lon, now);
  if (result.sources.length > 0) cache.set(key, result);
  return result;
}
