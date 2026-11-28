import { haversineKm, roundDistanceKm } from "@/lib/aqi";
import { hoursBetween, parseCpcb as parseCpcbTime } from "@/lib/time";
import { fetchWithTimeout, logUpstream } from "./fetch";
import type { AdapterResult } from "./types";

/** data.gov.in resource "Real time Air Quality Index from various locations". */
export const CPCB_RESOURCE = "3b01bcb8-0b14-4abf-b6f2-c1bfd384ba69";
export const STATION_STALE_HOURS = 6;

export interface CpcbRecord {
  station?: string;
  city?: string;
  state?: string;
  latitude?: string;
  longitude?: string;
  last_update?: string;
  pollutant_id?: string;
  avg_value?: string;
}

/** Pure: pick the nearest station with a numeric PM2.5 avg_value. "NA" is never treated as zero. */
export function parseCpcbRecords(records: CpcbRecord[], lat: number, lon: number, now: Date): AdapterResult {
  const candidates = records
    .filter((r) => r.pollutant_id === "PM2.5")
    .map((r) => {
      const value = Number(r.avg_value);
      const sLat = Number(r.latitude);
      const sLon = Number(r.longitude);
      const at = r.last_update ? parseCpcbTime(r.last_update) : null;
      return { r, value, sLat, sLon, at };
    })
    .filter((c) => Number.isFinite(c.value) && c.value >= 0 && Number.isFinite(c.sLat) && Number.isFinite(c.sLon) && c.at);
  if (candidates.length === 0) return { ok: false, id: "cpcb", reason: "no_station" };
  let best = candidates[0]!;
  let bestKm = haversineKm(lat, lon, best.sLat, best.sLon);
  for (const c of candidates.slice(1)) {
    const km = haversineKm(lat, lon, c.sLat, c.sLon);
    if (km < bestKm) {
      best = c;
      bestKm = km;
    }
  }
  return {
    ok: true,
    reading: {
      id: "cpcb",
      name: "CPCB station",
      kind: "station",
      where: best.r.station ?? best.r.city ?? "CPCB station",
      lat: best.sLat,
      lon: best.sLon,
      distanceKm: roundDistanceKm(bestKm),
      pm25: best.value,
      pm25_24h: null,
      nowcast: null,
      observedAt: best.at!.toISOString(),
      stale: hoursBetween(best.at!, now) > STATION_STALE_HOURS,
      pm25Only: true,
    },
  };
}


export async function fetchCpcb(lat: number, lon: number, city: string | undefined, now: Date): Promise<AdapterResult> {
  const key = process.env.DATA_GOV_IN_API_KEY;
  if (!key) return { ok: false, id: "cpcb", reason: "not_configured" };
  const q = new URLSearchParams({ "api-key": key, format: "json", limit: "1000", "filters[pollutant_id]": "PM2.5" });
  if (city) q.set("filters[city]", city);
  try {
    const res = await fetchWithTimeout(`https://api.data.gov.in/resource/${CPCB_RESOURCE}?${q.toString()}`);
    if (!res.ok) return { ok: false, id: "cpcb", reason: "unavailable" };
    const json = (await res.json()) as { records?: CpcbRecord[] };
    return parseCpcbRecords(json.records ?? [], lat, lon, now);
  } catch (err) {
    logUpstream("cpcb", err);
    return { ok: false, id: "cpcb", reason: "unavailable" };
  }
}
