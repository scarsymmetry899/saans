import { roundDistanceKm } from "@/lib/aqi";
import { hoursBetween } from "@/lib/time";
import { STATION_STALE_HOURS } from "./cpcb";
import { fetchWithTimeout, logUpstream } from "./fetch";
import type { AdapterResult } from "./types";

const BASE = "https://api.openaq.org/v3";
/** Try this many nearby locations (fresh first) before giving up. */
const MAX_LOCATION_TRIES = 8;

export interface OpenAqLocation {
  id: number;
  name?: string | null;
  locality?: string | null;
  distance?: number | null;
  coordinates?: { latitude: number; longitude: number } | null;
  datetimeLast?: { utc?: string } | null;
  sensors?: { id: number; parameter?: { name?: string } }[];
}
export interface OpenAqLatest {
  sensorsId: number;
  value: number;
  datetime?: { utc?: string };
}

function lastSeen(loc: OpenAqLocation): Date | null {
  const raw = loc.datetimeLast?.utc;
  if (!raw) return null;
  const d = new Date(raw);
  return Number.isFinite(d.getTime()) ? d : null;
}

/** Nearest recently updated locations first, then older ones by distance. Exported for tests. */
export function rankOpenAqLocations(locations: readonly OpenAqLocation[], now: Date): OpenAqLocation[] {
  const dist = (l: OpenAqLocation) => l.distance ?? Infinity;
  const fresh: OpenAqLocation[] = [];
  const older: OpenAqLocation[] = [];
  for (const loc of locations) {
    const at = lastSeen(loc);
    if (at && hoursBetween(at, now) <= STATION_STALE_HOURS) fresh.push(loc);
    else older.push(loc);
  }
  return [...fresh.sort((a, b) => dist(a) - dist(b)), ...older.sort((a, b) => dist(a) - dist(b))];
}

/**
 * Pure: pick a PM2.5 reading from locations + their latest measurements.
 * When a location has several PM2.5 sensors (legacy plus current), the most recent value wins.
 */
export function parseOpenAq(locations: OpenAqLocation[], latest: OpenAqLatest[], now: Date): AdapterResult {
  const bySensor = new Map<number, OpenAqLatest>();
  for (const row of latest) {
    if (!Number.isFinite(row.value) || row.value < 0 || !row.datetime?.utc) continue;
    const prev = bySensor.get(row.sensorsId);
    if (!prev || new Date(row.datetime.utc).getTime() > new Date(prev.datetime!.utc!).getTime()) bySensor.set(row.sensorsId, row);
  }
  for (const loc of locations) {
    let best: OpenAqLatest | null = null;
    for (const sensor of loc.sensors ?? []) {
      if (sensor.parameter?.name !== "pm25") continue;
      const m = bySensor.get(sensor.id);
      if (!m) continue;
      if (!best || new Date(m.datetime!.utc!).getTime() > new Date(best.datetime!.utc!).getTime()) best = m;
    }
    if (!best) continue;
    const at = new Date(best.datetime!.utc!);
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
        pm25: Math.round(best.value * 10) / 10,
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
    const q = new URLSearchParams({ coordinates: `${lat.toFixed(4)},${lon.toFixed(4)}`, radius: "25000", limit: "20", parameters_id: "2" });
    const locRes = await fetchWithTimeout(`${BASE}/locations?${q.toString()}`, { headers });
    if (!locRes.ok) return { ok: false, id: "openaq", reason: "unavailable" };
    const locations = rankOpenAqLocations(((await locRes.json()) as { results?: OpenAqLocation[] }).results ?? [], now);
    if (locations.length === 0) return { ok: false, id: "openaq", reason: "no_station" };
    let stale: AdapterResult | null = null;
    for (const loc of locations.slice(0, MAX_LOCATION_TRIES)) {
      const latRes = await fetchWithTimeout(`${BASE}/locations/${loc.id}/latest`, { headers });
      if (!latRes.ok) continue;
      const latest = ((await latRes.json()) as { results?: OpenAqLatest[] }).results ?? [];
      const parsed = parseOpenAq([loc], latest, now);
      if (!parsed.ok) continue;
      if (!parsed.reading.stale) return parsed;
      if (!stale) stale = parsed;
    }
    return stale ?? { ok: false, id: "openaq", reason: "no_station" };
  } catch (err) {
    logUpstream("openaq", err);
    return { ok: false, id: "openaq", reason: "unavailable" };
  }
}
