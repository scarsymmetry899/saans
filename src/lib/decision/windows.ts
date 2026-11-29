import { mean, naqiFromPm25, type BandKey } from "@/lib/aqi";
import { istParts } from "@/lib/time";
import type { HourPoint } from "@/lib/sources/types";

export interface WalkWindow {
  startIst: string;
  endIst: string;
  meanPm25: number;
  band: BandKey;
}

/**
 * The cleanest 2-hour (or `lengthHours`) slot in [fromHour, toHour] IST on the plan day.
 * Plan day is today until `toHour`, otherwise tomorrow. Windows already in the past are skipped.
 */
export function bestSlot(
  forecast: readonly HourPoint[],
  now: Date,
  opts: { fromHour?: number; toHour?: number; lengthHours?: number } = {},
): WalkWindow | null {
  const fromHour = opts.fromHour ?? 6;
  const toHour = opts.toHour ?? 20;
  const lengthHours = opts.lengthHours ?? 2;
  const nowIst = istParts(now);
  const planYmd = nowIst.hour < toHour ? nowIst.ymd : istParts(new Date(now.getTime() + 86_400_000)).ymd;
  const byHour = new Map<number, number>();
  for (const p of forecast) {
    const at = new Date(p.at);
    const ip = istParts(at);
    if (ip.ymd !== planYmd || at.getTime() <= now.getTime()) continue;
    byHour.set(ip.hour, p.pm25);
  }
  let best: WalkWindow | null = null;
  for (let h = fromHour; h <= toHour - lengthHours; h++) {
    const vals: number[] = [];
    let ok = true;
    for (let i = 0; i < lengthHours; i++) {
      const v = byHour.get(h + i);
      if (v === undefined) {
        ok = false;
        break;
      }
      vals.push(v);
    }
    if (!ok) continue;
    const m = mean(vals)!;
    if (!best || m < best.meanPm25) {
      best = {
        startIst: `${String(h).padStart(2, "0")}:00`,
        endIst: `${String(h + lengthHours).padStart(2, "0")}:00`,
        meanPm25: m,
        band: naqiFromPm25(m).category,
      };
    }
  }
  return best;
}

/**
 * The cleanest 2-hour window starting at or after 10:00 IST and ending by 16:00 IST on the plan day.
 * Plan day is today before 16:00 IST, otherwise tomorrow. Windows already in the past are skipped.
 */
export function bestWindow(forecast: readonly HourPoint[], now: Date): WalkWindow | null {
  return bestSlot(forecast, now, { fromHour: 10, toHour: 16, lengthHours: 2 });
}
