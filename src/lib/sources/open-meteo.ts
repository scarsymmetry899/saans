import { mean, nowcast } from "@/lib/aqi";
import { hoursBetween, istHHMM, parseIstLocal } from "@/lib/time";
import { fetchWithTimeout, logUpstream } from "./fetch";
import type { AdapterResult, HourPoint } from "./types";

const BASE = "https://air-quality-api.open-meteo.com/v1/air-quality";
/** CAMS global grid spacing, used in the "model resolution" reason. */
export const CAMS_GRID_KM = 45;

export interface OpenMeteoPayload {
  current?: { time?: string; pm2_5?: number | null };
  hourly?: { time?: string[]; pm2_5?: (number | null)[] };
}

export function openMeteoUrl(lat: number, lon: number): string {
  const q = new URLSearchParams({
    latitude: lat.toFixed(3),
    longitude: lon.toFixed(3),
    current: "pm2_5",
    hourly: "pm2_5",
    timezone: "Asia/Kolkata",
    past_days: "1",
    forecast_days: "2",
    domains: "cams_global",
  });
  return `${BASE}?${q.toString()}`;
}

/** Pure parser so it can be tested with fixtures. */
export function parseOpenMeteo(json: OpenMeteoPayload, now: Date): AdapterResult {
  const times = json.hourly?.time ?? [];
  const values = json.hourly?.pm2_5 ?? [];
  if (times.length === 0 || times.length !== values.length) return { ok: false, id: "open-meteo", reason: "unavailable" };
  const points = times.map((t, i) => ({ at: parseIstLocal(t), pm25: values[i] ?? null }));
  const pastIdx = points.findLastIndex((p) => p.at.getTime() <= now.getTime());
  if (pastIdx < 0) return { ok: false, id: "open-meteo", reason: "unavailable" };

  const history = points.slice(Math.max(0, pastIdx - 23), pastIdx + 1).map((p) => p.pm25);
  const newestFirst = [...history].reverse();
  const currentFromBlock = json.current?.pm2_5 ?? null;
  const current = currentFromBlock ?? points[pastIdx]!.pm25;
  const observed = json.current?.time ? parseIstLocal(json.current.time) : points[pastIdx]!.at;
  const forecast: HourPoint[] = points
    .slice(pastIdx + 1)
    .filter((p): p is { at: Date; pm25: number } => p.pm25 !== null)
    .map((p) => ({ at: p.at.toISOString(), hourIst: istHHMM(p.at), pm25: p.pm25 }));

  return {
    ok: true,
    forecast,
    reading: {
      id: "open-meteo",
      name: "Open-Meteo",
      kind: "model",
      where: `CAMS model · ~${CAMS_GRID_KM} km grid`,
      lat: null,
      lon: null,
      distanceKm: null,
      pm25: current === null ? null : Math.round(current * 10) / 10,
      pm25_24h: mean(history),
      nowcast: nowcast(newestFirst.slice(0, 12)),
      observedAt: observed.toISOString(),
      stale: current === null || hoursBetween(observed, now) > 3,
      pm25Only: true,
    },
  };
}

export async function fetchOpenMeteo(lat: number, lon: number, now: Date): Promise<AdapterResult> {
  try {
    const res = await fetchWithTimeout(openMeteoUrl(lat, lon));
    if (!res.ok) return { ok: false, id: "open-meteo", reason: "unavailable" };
    return parseOpenMeteo((await res.json()) as OpenMeteoPayload, now);
  } catch (err) {
    logUpstream("open-meteo", err);
    return { ok: false, id: "open-meteo", reason: "unavailable" };
  }
}
