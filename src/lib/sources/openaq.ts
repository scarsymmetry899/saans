import { roundDistanceKm } from "@/lib/aqi";
import { hoursBetween } from "@/lib/time";
import { STATION_STALE_HOURS } from "./cpcb";
import { fetchWithTimeout, logUpstream } from "./fetch";
import type { AdapterResult } from "./types";

const BASE = "https://api.openaq.org/v3";

export interface OpenAqLocation {
  id: number;
  name?: string | null;
  locality?: string | null;
  distance?: number | null;
  coordinates?: { latitude: number; longitude: number } | null;
  sensors?: { id: number; parameter?: { name?: string } }[];
}
export interface OpenAqLatest {
  sensorsId: number;
  value: number;
  datetime?: { utc?: string };
}

/** Pure: nearest location with a PM2.5 sensor, and its latest value. */
export function parseOpenAq(locations: OpenAqLocation[], latest: OpenAqLatest[], now: Date): AdapterResult {
  const sorted = [...locations].sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity));
  for (const loc of sorted) {
    const sensor = loc.sensors?.find((s) => s.parameter?.name === "pm25");
    if (!sensor) continue;
    const m = latest.find((l) => l.sensorsId === sensor.id);
    if (!m || !Number.isFinite(m.value) || m.value < 0 || !m.datetime?.utc) continue;
    const at = new Date(m.datetime.utc);
    return {
      ok: true,
      reading: {
        id: "openaq",
        name: "OpenAQ",
        kind: "station",
        where: loc.name ?? loc.locality ?? "OpenAQ station",
        lat: loc.coordinates?.latitude ?? null,
        lon: loc.coordinates?.longitude ?? null,
        distanceKm: loc.distance == null ? null : roundDistanceKm(loc.distance / 1000),
        pm25: Math.round(m.value * 10) / 10,
        pm25_24h: null,
        nowcast: null,
        observedAt: at.toISOString(),
        stale: hoursBetween(at, now) > STATION_STALE_HOURS,
        pm25Only: true,
      },
    };
  }
  return { ok: false, id: "openaq", reason: "no_station" };
}

export async function fetchOpenAq(lat: number, lon: number, now: Date): Promise<AdapterResult> {
  const key = process.env.OPENAQ_API_KEY;
  if (!key) return { ok: false, id: "openaq", reason: "not_configured" };
  const headers = { "X-API-Key": key, accept: "application/json" };
  try {
    const q = new URLSearchParams({ coordinates: `${lat.toFixed(4)},${lon.toFixed(4)}`, radius: "25000", limit: "10", parameters_id: "2" });
    const locRes = await fetchWithTimeout(`${BASE}/locations?${q.toString()}`, { headers });
    if (!locRes.ok) return { ok: false, id: "openaq", reason: "unavailable" };
    const locations = ((await locRes.json()) as { results?: OpenAqLocation[] }).results ?? [];
    const first = [...locations].sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity))[0];
    if (!first) return { ok: false, id: "openaq", reason: "no_station" };
    const latRes = await fetchWithTimeout(`${BASE}/locations/${first.id}/latest`, { headers });
    if (!latRes.ok) return { ok: false, id: "openaq", reason: "unavailable" };
    const latest = ((await latRes.json()) as { results?: OpenAqLatest[] }).results ?? [];
    return parseOpenAq([first], latest, now);
  } catch (err) {
    logUpstream("openaq", err);
    return { ok: false, id: "openaq", reason: "unavailable" };
  }
}
