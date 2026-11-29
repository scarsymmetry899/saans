import { naqiFromPm25, type BandKey } from "@/lib/aqi";
import { istParts } from "@/lib/time";
import { cleanText } from "@/lib/validation";
import { bestSlot, type WalkWindow } from "./windows";
import type { DecisionInput } from "./types";

export const ACTIVITY_IDS = [
  "walk",
  "park",
  "yoga",
  "worship",
  "market",
  "garden",
  "pickup",
  "doctor",
  "transit",
  "cook",
  "clean",
  "incense",
  "tea",
] as const;

export type ActivityId = (typeof ACTIVITY_IDS)[number];
export type DayPart = "morning" | "afternoon" | "evening";
export type ActivityKind = "outdoor" | "errand" | "must" | "transit" | "indoor_emit";
export type ActivityAction = "go" | "shift" | "indoors" | "skip";
export type ActivityHint = "mask" | "short_route" | "wet_method" | "lid_or_exhaust" | "closed_room";

export interface RoutineItem {
  id: ActivityId | "custom";
  /** Sanitized short name, required for custom items. */
  label?: string;
  /** Preferred times of day. Empty means no preference. Old `time` is migrated in sanitizeRoutine. */
  times?: DayPart[];
}

export interface ActivityDecision {
  id: ActivityId | "custom";
  label?: string;
  time?: DayPart;
  kind: ActivityKind;
  action: ActivityAction;
  reasonCode: string;
  windowStartIst?: string;
  windowEndIst?: string;
  windowPm25?: number;
  hints: ActivityHint[];
}

export const ACTIVITY_KIND: Record<ActivityId, ActivityKind> = {
  walk: "outdoor",
  park: "outdoor",
  yoga: "outdoor",
  garden: "outdoor",
  tea: "outdoor",
  worship: "errand",
  market: "errand",
  pickup: "must",
  doctor: "must",
  transit: "transit",
  cook: "indoor_emit",
  clean: "indoor_emit",
  incense: "indoor_emit",
};

/** Activities that can reasonably move indoors. */
export const INDOOR_OK: ReadonlySet<ActivityId | "custom"> = new Set(["yoga", "tea"]);

export const DAY_PARTS: DayPart[] = ["morning", "afternoon", "evening"];
export const PART_HOURS: Record<DayPart, readonly [number, number]> = {
  morning: [6, 11],
  afternoon: [12, 16],
  evening: [17, 20],
};

export const DEFAULT_TIME: Record<ActivityId, DayPart> = {
  walk: "morning",
  park: "morning",
  yoga: "morning",
  worship: "morning",
  market: "morning",
  garden: "morning",
  pickup: "afternoon",
  doctor: "morning",
  transit: "morning",
  cook: "morning",
  clean: "morning",
  incense: "morning",
  tea: "morning",
};

export const DEFAULT_ROUTINE: RoutineItem[] = [
  { id: "walk", times: ["morning"] },
  { id: "cook", times: ["morning"] },
];

export const CUSTOM_LABEL_MAX = 32;
export const CUSTOM_MAX = 2;
export const ROUTINE_MAX = 16;

const RANK: Record<BandKey, number> = { good: 1, satisfactory: 2, moderate: 3, poor: 4, very_poor: 5, severe: 6 };
const ID_SET = new Set<string>(ACTIVITY_IDS);

function isDayPart(v: unknown): v is DayPart {
  return v === "morning" || v === "afternoon" || v === "evening";
}

function hasLetter(s: string): boolean {
  return /[\p{L}]/u.test(s);
}

/** Unique morning → afternoon → evening, from `times` or a legacy single `time`. */
export function readTimes(rec: { time?: unknown; times?: unknown }, fallback?: DayPart): DayPart[] {
  if (Array.isArray(rec.times)) {
    const raw = rec.times as unknown[];
    return DAY_PARTS.filter((p) => raw.includes(p));
  }
  if (isDayPart(rec.time)) return [rec.time];
  return fallback ? [fallback] : [];
}

export function timesOf(item: RoutineItem): DayPart[] {
  return Array.isArray(item.times) ? DAY_PARTS.filter((p) => item.times!.includes(p)) : [];
}

/** Strip a custom label down to a short, safe name. */
export function sanitizeLabel(raw: string): string {
  let s = cleanText(raw).replace(/https?:\/\/\S+/gi, "").replace(/\s+/g, " ").trim();
  if (s.length > CUSTOM_LABEL_MAX) s = s.slice(0, CUSTOM_LABEL_MAX).trim();
  return s;
}

export function sanitizeRoutine(items: unknown): RoutineItem[] {
  if (!Array.isArray(items)) return [];
  const out: RoutineItem[] = [];
  let customs = 0;
  const seen = new Set<string>();
  for (const raw of items) {
    if (!raw || typeof raw !== "object") continue;
    const rec = raw as { id?: unknown; label?: unknown; time?: unknown; times?: unknown };
    if (rec.id === "custom") {
      if (customs >= CUSTOM_MAX) continue;
      const label = typeof rec.label === "string" ? sanitizeLabel(rec.label) : "";
      if (!label || !hasLetter(label)) continue;
      const key = `custom:${label.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      customs += 1;
      out.push({ id: "custom", label, times: readTimes(rec, undefined) });
    } else if (typeof rec.id === "string" && ID_SET.has(rec.id)) {
      if (seen.has(rec.id)) continue;
      seen.add(rec.id);
      out.push({ id: rec.id as ActivityId, times: readTimes(rec, DEFAULT_TIME[rec.id as ActivityId]) });
    }
    if (out.length >= ROUTINE_MAX) break;
  }
  return out;
}

/** Old profiles stored only morningWalk; new ones store a routine list. */
export function migrateRoutine(parsed: { routine?: unknown; morningWalk?: unknown; setupDone?: unknown }): RoutineItem[] {
  if (Array.isArray(parsed.routine)) return sanitizeRoutine(parsed.routine);
  if (parsed.morningWalk === "no") return [];
  if (parsed.setupDone || parsed.morningWalk === "yes" || parsed.morningWalk === "sometimes") {
    return [{ id: "walk", times: ["morning"] }];
  }
  return DEFAULT_ROUTINE.map((x) => ({ ...x }));
}

export function laterParts(from: DayPart): DayPart[] {
  const i = DAY_PARTS.indexOf(from);
  return DAY_PARTS.slice(i + 1);
}

function attachWindow<T extends ActivityDecision>(d: T, win: WalkWindow | null): T {
  if (!win) return d;
  d.windowStartIst = win.startIst;
  d.windowEndIst = win.endIst;
  d.windowPm25 = win.meanPm25;
  return d;
}

/** A later slot is only suggested when it is clearly cleaner, never a small wobble inside the same bad band. */
export function worthShifting(pm: number, win: WalkWindow | null): boolean {
  if (!win) return false;
  const nowBand = naqiFromPm25(pm).category;
  if (RANK[win.band] <= RANK.moderate && RANK[win.band] < RANK[nowBand]) return true;
  if (RANK[win.band] <= RANK.poor && RANK[win.band] < RANK[nowBand] && pm > 0 && (pm - win.meanPm25) / pm >= 0.25) return true;
  return false;
}

function pickWindow(forecast: DecisionInput["hourlyForecast"], now: Date, preferred?: DayPart): WalkWindow | null {
  const hour = istParts(now).hour;
  const order: DayPart[] = preferred ? (hour >= PART_HOURS[preferred][1] ? laterParts(preferred) : [preferred, ...laterParts(preferred)]) : [...DAY_PARTS];
  for (const part of order) {
    const [fromHour, toHour] = PART_HOURS[part];
    if (hour >= toHour && !preferred) continue;
    const win = bestSlot(forecast, now, { fromHour, toHour, lengthHours: 2 });
    if (win) return win;
  }
  return bestSlot(forecast, now, { fromHour: 6, toHour: 20, lengthHours: 2 });
}

function decideOne(item: RoutineItem, input: DecisionInput, pm: number | null, slot?: DayPart): ActivityDecision {
  const kind: ActivityKind = item.id === "custom" ? "errand" : ACTIVITY_KIND[item.id];
  const base = { id: item.id, label: item.label, time: slot, kind, hints: [] as ActivityHint[] };
  if (pm === null) return { ...base, action: "skip", reasonCode: "DAY_NO_DATA" };

  const rank = RANK[naqiFromPm25(pm).category];
  const win = pickWindow(input.hourlyForecast, input.now, slot);
  const shift = worthShifting(pm, win);
  const indoor = item.id !== "custom" && INDOOR_OK.has(item.id);
  const mask: ActivityHint[] = rank >= RANK.moderate ? ["mask"] : [];
  const trip: ActivityHint[] = rank >= RANK.moderate ? ["mask", "short_route"] : [];

  if (kind === "indoor_emit") {
    if (item.id === "incense") {
      if (rank <= RANK.satisfactory) return { ...base, action: "go", reasonCode: "DAY_GO", hints: [] };
      return { ...base, action: "skip", reasonCode: "DAY_SKIP_SMOKE", hints: [] };
    }
    if (item.id === "clean") {
      return { ...base, action: "go", reasonCode: rank >= RANK.moderate ? "DAY_WET_CLEAN" : "DAY_GO", hints: rank >= RANK.moderate ? ["wet_method", "closed_room"] : [] };
    }
    return { ...base, action: "go", reasonCode: rank >= RANK.moderate ? "DAY_COOK_SEAL" : "DAY_GO", hints: rank >= RANK.moderate ? ["lid_or_exhaust", "closed_room"] : [] };
  }

  if (kind === "must") {
    if (rank <= RANK.satisfactory) return { ...base, action: "go", reasonCode: "DAY_GO", hints: [] };
    if (shift) return attachWindow({ ...base, action: "shift", reasonCode: "DAY_SHIFT", hints: trip }, win);
    return { ...base, action: "go", reasonCode: "DAY_MUST_MASK", hints: trip };
  }

  if (kind === "transit") {
    if (rank <= RANK.satisfactory) return { ...base, action: "go", reasonCode: "DAY_GO", hints: [] };
    if (shift) return attachWindow({ ...base, action: "shift", reasonCode: "DAY_SHIFT", hints: trip }, win);
    return { ...base, action: "go", reasonCode: "DAY_GO_MASK", hints: trip };
  }

  // outdoor + errand
  if (rank <= RANK.satisfactory) {
    return { ...base, action: "go", reasonCode: rank === RANK.good ? "DAY_GO" : "DAY_GO", hints: rank === RANK.satisfactory ? ["mask"] : [] };
  }
  if (shift) return attachWindow({ ...base, action: "shift", reasonCode: "DAY_SHIFT", hints: mask }, win);
  if (indoor) return { ...base, action: "indoors", reasonCode: "DAY_INDOORS", hints: [] };
  if (kind === "errand" && rank <= RANK.poor) return { ...base, action: "go", reasonCode: "DAY_GO_MASK", hints: trip };
  return { ...base, action: "skip", reasonCode: "DAY_SKIP", hints: [] };
}

const KIND_ORDER: Record<ActivityKind, number> = { outdoor: 0, errand: 1, must: 2, transit: 3, indoor_emit: 4 };
const PART_ORDER: Record<DayPart, number> = { morning: 0, afternoon: 1, evening: 2 };

export function sortRoutine(items: RoutineItem[]): RoutineItem[] {
  return [...items].sort((a, b) => {
    const ta = timesOf(a);
    const tb = timesOf(b);
    const pa = ta[0] ? PART_ORDER[ta[0]] : 9;
    const pb = tb[0] ? PART_ORDER[tb[0]] : 9;
    if (pa !== pb) return pa - pb;
    const ka = a.id === "custom" ? 5 : KIND_ORDER[ACTIVITY_KIND[a.id]];
    const kb = b.id === "custom" ? 5 : KIND_ORDER[ACTIVITY_KIND[b.id]];
    return ka - kb;
  });
}

function explode(item: RoutineItem): DayPart[] | [undefined] {
  const times = timesOf(item);
  return times.length ? times : [undefined];
}

/** Deterministic per-activity advice. Never invents a blended AQI. */
export function decideActivities(input: DecisionInput): ActivityDecision[] {
  const items = sortRoutine(sanitizeRoutine(input.profile.routine ?? []));
  const pm = input.pm25Hourly ?? input.pm25_24h;
  return items.flatMap((item) => explode(item).map((slot) => decideOne(item, input, pm, slot)));
}
