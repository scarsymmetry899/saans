import type { DecisionInput, EngineProfile } from "@/lib/decision/types";
import type { HourPoint, SourceReading } from "@/lib/sources/types";
import { istHHMM } from "@/lib/time";

/** 09:40 IST on 28 Nov 2026. */
export const NOW = new Date("2026-11-28T04:10:00.000Z");

export const TYPICAL: EngineProfile = { ageBand: "60-69", conditions: ["none"], morningWalk: "yes", usualWalkTime: "06:30", hasPurifier: "yes" };
export const SENSITIVE: EngineProfile = { ...TYPICAL, ageBand: "70-79", conditions: ["asthma"] };

/** Hourly forecast for the plan day, IST hours 10..15 with given PM2.5 values (default 83). */
export function forecast(values: Partial<Record<number, number>> = {}, day = "2026-11-28"): HourPoint[] {
  const out: HourPoint[] = [];
  for (let h = 0; h < 24; h++) {
    const at = new Date(`${day}T${String(h).padStart(2, "0")}:00:00+05:30`);
    out.push({ at: at.toISOString(), hourIst: istHHMM(at), pm25: values[h] ?? (h >= 10 && h <= 15 ? 83 : 140) });
  }
  return out;
}

export function input(pm: number | null, over: Partial<DecisionInput> = {}): DecisionInput {
  return { now: NOW, pm25Hourly: pm, pm25Source: "station", pm25_24h: pm === null ? null : pm + 10, hourlyForecast: forecast(), stale: false, observedAt: "2026-11-28T03:00:00.000Z", profile: TYPICAL, ...over };
}

export function reading(over: Partial<SourceReading>): SourceReading {
  return { id: "cpcb", name: "CPCB station", kind: "station", where: "Anand Vihar", lat: 28.65, lon: 77.31, distanceKm: 3.8, pm25: 118, pm25_24h: null, nowcast: null, observedAt: "2026-11-28T03:00:00.000Z", stale: false, pm25Only: true, ...over };
}

/** Open-Meteo style payload: naive IST local times, yesterday 00:00 → tomorrow 23:00. */
export function openMeteoPayload(now: Date, value: (h: number, dayOffset: number) => number | null = (h) => (h >= 10 && h <= 15 ? 80 : 130)) {
  const time: string[] = [];
  const pm: (number | null)[] = [];
  const ist = new Date(now.getTime() + 330 * 60_000);
  const base = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate());
  for (let d = -1; d <= 1; d++) {
    for (let h = 0; h < 24; h++) {
      const day = new Date(base + d * 86_400_000).toISOString().slice(0, 10);
      time.push(`${day}T${String(h).padStart(2, "0")}:00`);
      pm.push(value(h, d));
    }
  }
  const curHour = ist.getUTCHours();
  const today = new Date(base).toISOString().slice(0, 10);
  return { current: { time: `${today}T${String(curHour).padStart(2, "0")}:00`, pm2_5: value(curHour, 0) }, hourly: { time, pm2_5: pm } };
}

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

export function jsonRequest(url: string, body: unknown, headers: Record<string, string> = {}): Request {
  return new Request(url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
}
