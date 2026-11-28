import { epaFromPm25, mean, naqiFromPm25, type BandKey } from "@/lib/aqi";
import { istParts } from "@/lib/time";
import type { HourPoint } from "@/lib/sources/types";
import type { Decision, DecisionInput, EngineProfile, ImpactCode, MythCode, PurifierTip } from "./types";

const RANK: Record<BandKey, number> = { good: 1, satisfactory: 2, moderate: 3, poor: 4, very_poor: 5, severe: 6 };

/** Sensitive = any condition other than none, or age 70+ (spec §5.2). */
export function isSensitive(p: EngineProfile): boolean {
  return p.conditions.some((c) => c !== "none") || p.ageBand === "70-79" || p.ageBand === "80+";
}

export interface WalkWindow {
  startIst: string;
  endIst: string;
  meanPm25: number;
  band: BandKey;
}

/**
 * The cleanest 2-hour window starting at or after 10:00 IST and ending by 16:00 IST on the plan day.
 * Plan day is today before 16:00 IST, otherwise tomorrow. Windows already in the past are skipped.
 */
export function bestWindow(forecast: readonly HourPoint[], now: Date): WalkWindow | null {
  const nowIst = istParts(now);
  const planYmd = nowIst.hour < 16 ? nowIst.ymd : istParts(new Date(now.getTime() + 86_400_000)).ymd;
  const byHour = new Map<number, number>();
  for (const p of forecast) {
    const at = new Date(p.at);
    const ip = istParts(at);
    if (ip.ymd !== planYmd || at.getTime() <= now.getTime()) continue;
    byHour.set(ip.hour, p.pm25);
  }
  let best: WalkWindow | null = null;
  for (let h = 10; h <= 14; h++) {
    const a = byHour.get(h);
    const b = byHour.get(h + 1);
    if (a === undefined || b === undefined) continue;
    const m = mean([a, b])!;
    if (!best || m < best.meanPm25) {
      best = { startIst: `${String(h).padStart(2, "0")}:00`, endIst: `${String(h + 2).padStart(2, "0")}:00`, meanPm25: m, band: naqiFromPm25(m).category };
    }
  }
  return best;
}

/** Deterministic, pure decision. No I/O, no model. Every branch is unit-tested. */
export function decide(input: DecisionInput): Decision {
  const sensitive = isSensitive(input.profile);
  const usingAvg = input.pm25Hourly === null && input.pm25_24h !== null;
  const pm = input.pm25Hourly ?? input.pm25_24h;
  if (pm === null) {
    return {
      band: "unknown", naqi: null, epaAqi: null, pm25Used: null, pm25Source: "none", basedOn24h: false,
      stale: input.stale, observedAt: input.observedAt, sensitive,
      walk: { action: "unknown", reasonCode: "WALK_NO_DATA" },
      windows: { action: "unknown", reasonCode: "WINDOWS_NO_DATA" },
      purifier: { action: input.profile.hasPurifier === "yes" ? "on-closed-room" : "seal-one-room", tipCodes: ["TIP_CLOSE_FIRST"] },
      mask: { action: "optional", reasonCode: "MASK_NO_DATA" },
      mythCodes: [], impactCodes: [],
    };
  }

  const n = naqiFromPm25(pm);
  const band = n.category;
  const rank = RANK[band];
  const win = bestWindow(input.hourlyForecast, input.now);
  const cleaner = win !== null && RANK[win.band] < rank && RANK[win.band] <= RANK.poor;
  const usable = win !== null && RANK[win.band] <= RANK.moderate;

  let walk: Decision["walk"];
  if (rank <= RANK.satisfactory) walk = { action: "go", reasonCode: "WALK_OK" };
  else if (rank === RANK.moderate && (sensitive ? cleaner : usable)) walk = { action: "short_window", reasonCode: "WALK_LATER" };
  else if (rank === RANK.poor && !sensitive && cleaner) walk = { action: "short_window", reasonCode: "WALK_LATER" };
  else walk = { action: "wait", reasonCode: rank >= RANK.very_poor ? "WALK_WAIT_SEVERE" : "WALK_WAIT" };

  if (win && walk.action !== "go" && (walk.action === "short_window" || (cleaner && rank <= RANK.poor))) {
    walk.windowStartIst = win.startIst;
    walk.windowEndIst = win.endIst;
    walk.windowPm25 = win.meanPm25;
    walk.cleanerPct = Math.max(0, Math.round(((pm - win.meanPm25) / pm) * 100));
  }

  const windows: Decision["windows"] = rank <= RANK.satisfactory ? { action: "ok_to_open", reasonCode: "WINDOWS_OK" } : { action: "shut", reasonCode: "WINDOWS_SHUT" };
  const mask: Decision["mask"] =
    rank === RANK.good ? { action: "not_needed", reasonCode: "MASK_NO" } : rank === RANK.satisfactory ? { action: "optional", reasonCode: "MASK_OPTIONAL" } : { action: "needed", reasonCode: rank >= RANK.very_poor ? "MASK_SHORT_TRIPS" : "MASK_YES" };

  const hasPurifier = input.profile.hasPurifier === "yes";
  const purifier: Decision["purifier"] =
    rank <= RANK.satisfactory
      ? { action: "optional", tipCodes: [] }
      : hasPurifier
        ? { action: "on-closed-room", tipCodes: ["TIP_CLOSE_FIRST", "TIP_BEDROOM", "TIP_KEEP_ON"] satisfies PurifierTip[] }
        : { action: "seal-one-room", tipCodes: ["TIP_ONE_ROOM", "TIP_WET_MOP", "TIP_NO_INCENSE"] satisfies PurifierTip[] };

  const walksInMorning = input.profile.morningWalk !== "no";
  const earlyWalk = walksInMorning && (input.profile.usualWalkTime ? Number(input.profile.usualWalkTime.slice(0, 2)) < 10 : true);
  const myths: MythCode[] = [];
  if (walk.action !== "go" && (earlyWalk || istParts(input.now).hour < 10)) myths.push("MYTH_IMMUNITY");
  if (windows.action === "shut") myths.push("MYTH_FRESH_MORNING_AIR");

  const impacts: ImpactCode[] = [];
  if (walk.action === "wait") impacts.push("IMPACT_WAIT");
  if (walk.windowStartIst) impacts.push("IMPACT_WALK_WINDOW");
  if (windows.action === "shut") impacts.push("IMPACT_SHUT_WINDOWS");
  if (purifier.action === "on-closed-room") impacts.push("IMPACT_PURIFIER_CLOSED");
  if (purifier.action === "seal-one-room") impacts.push("IMPACT_SEAL_ROOM");
  if (mask.action === "needed") impacts.push("IMPACT_N95");
  if (input.stale || usingAvg) impacts.push("IMPACT_STALE");

  return {
    band, naqi: n.index, epaAqi: epaFromPm25(pm).index, pm25Used: pm,
    pm25Source: usingAvg ? "average24h" : input.pm25Source, basedOn24h: usingAvg,
    stale: input.stale, observedAt: input.observedAt, sensitive, walk, windows, purifier, mask,
    mythCodes: myths, impactCodes: impacts,
  };
}
