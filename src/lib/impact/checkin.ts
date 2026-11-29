import type { Decision } from "@/lib/decision/types";
import { cigarettesFromPm, formatEquiv, UG_PER_CIGARETTE } from "./metaphor";

/** Question ids, in the order we ask them. */
export const QUESTION_IDS = ["windows", "purifier", "mask", "shift", "indoors", "incense"] as const;
export type QuestionId = (typeof QUESTION_IDS)[number];

export interface AdviceSnapshot {
  pm25: number;
  windowPm25: number | null;
  basedOn24h: boolean;
  windowsShut: boolean;
  purifierOn: boolean;
  sealRoom: boolean;
  maskOutside: boolean;
  shiftSuggested: boolean;
  stayIn: boolean;
  skipIncense: boolean;
}

/**
 * Documented, conservative assumptions. Shown in "How we estimate".
 *
 * hoursOut / hoursIn: a simple daily time budget for an elder who might go out
 * for a walk or errand, unless they stayed in.
 *
 * ioShut 0.5: mid-range of published PM2.5 infiltration factors for closed
 * residences (commonly ~0.3–0.7). Chen & Zhao, Atmos. Environ. 2011.
 * https://doi.org/10.1016/j.atmosenv.2011.05.048
 *
 * ioShutPurifier 0.25: a portable HEPA cleaner in a *closed* room is taken as
 * cutting remaining indoor particles by about half again (EPA: air cleaners
 * work best in a closed room).
 * https://www.epa.gov/indoor-air-quality-iaq/guide-air-cleaners-home
 * https://www.epa.gov/indoor-air-quality-iaq/create-clean-room-protect-indoor-air-quality-during-wildfire
 *
 * n95Reduction 0.70: a conservative mid of a 50–95% range. A well-fitted N95
 * filters at least 95% (NIOSH/CDC); real-world fit is often lower.
 * https://www.cdc.gov/niosh/topics/respirators/
 */
export const ASSUMPTIONS = {
  hoursOut: 2,
  hoursIn: 22,
  ioOpen: 1,
  ioShut: 0.5,
  ioShutPurifier: 0.25,
  ioOpenPurifier: 0.8,
  n95Reduction: 0.7,
  n95Range: [0.5, 0.95] as const,
} as const;

export const CHEN_ZHAO_URL = "https://doi.org/10.1016/j.atmosenv.2011.05.048";
export const EPA_CLEANERS_URL = "https://www.epa.gov/indoor-air-quality-iaq/guide-air-cleaners-home";
export const EPA_CLEAN_ROOM_URL = "https://www.epa.gov/indoor-air-quality-iaq/create-clean-room-protect-indoor-air-quality-during-wildfire";
export const CDC_N95_URL = "https://www.cdc.gov/niosh/topics/respirators/";

export function adviceFromDecision(d: Decision): AdviceSnapshot | null {
  if (d.pm25Used === null || d.band === "unknown") return null;
  const acts = d.activities ?? [];
  return {
    pm25: d.pm25Used,
    windowPm25: d.walk.windowPm25 ?? null,
    basedOn24h: d.basedOn24h,
    windowsShut: d.windows.action === "shut",
    purifierOn: d.purifier.action === "on-closed-room",
    sealRoom: d.purifier.action === "seal-one-room",
    maskOutside: d.mask.action === "needed",
    shiftSuggested: d.walk.action === "short_window" || acts.some((a) => a.action === "shift"),
    stayIn: d.walk.action === "wait" || acts.some((a) => a.action === "indoors"),
    skipIncense: acts.some((a) => a.id === "incense" && a.action === "skip"),
  };
}

/** Only ask about advice that was actually given today, max 4. */
export function questionsFor(a: AdviceSnapshot): QuestionId[] {
  const q: QuestionId[] = [];
  if (a.windowsShut) q.push("windows");
  if (a.purifierOn || a.sealRoom) q.push("purifier");
  if (a.maskOutside) q.push("mask");
  if (a.shiftSuggested) q.push("shift");
  else if (a.stayIn) q.push("indoors");
  if (a.skipIncense) q.push("incense");
  return q.slice(0, 4);
}

export type Answers = Partial<Record<QuestionId, boolean>>;

export interface DoseResult {
  baselinePm: number;
  actualPm: number;
  avoidedPm: number;
  avoidedCigarettes: number;
  followedCount: number;
  askedCount: number;
  /** At least one advised action was followed. */
  followedSome: boolean;
  /** Most advised actions were followed. */
  followedMost: boolean;
}

function ioFactor(a: AdviceSnapshot, answers: Answers): number {
  const shut = a.windowsShut && answers.windows === true;
  const puri = (a.purifierOn || a.sealRoom) && answers.purifier === true;
  if (shut && puri) return ASSUMPTIONS.ioShutPurifier;
  if (shut) return ASSUMPTIONS.ioShut;
  if (puri) return ASSUMPTIONS.ioOpenPurifier;
  return ASSUMPTIONS.ioOpen;
}

/**
 * 24-hour average exposure under "ignored the advice" vs "did what they said",
 * then the difference as cigarette-equivalents. Incense is counted as following
 * advice but does not add a numeric dose (no robust µg figure we will invent).
 */
export function estimateAvoided(a: AdviceSnapshot, answers: Answers): DoseResult {
  const pm = Math.max(0, a.pm25);
  const base = (ASSUMPTIONS.hoursOut * pm + ASSUMPTIONS.hoursIn * pm * ASSUMPTIONS.ioOpen) / 24;

  let hoursOut: number = ASSUMPTIONS.hoursOut;
  let hoursIn: number = ASSUMPTIONS.hoursIn;
  let outPm = pm;
  if (a.stayIn && answers.indoors === true) {
    hoursOut = 0;
    hoursIn = 24;
  }
  if (a.shiftSuggested && answers.shift === true && a.windowPm25 !== null && a.windowPm25 < pm) {
    outPm = a.windowPm25;
  }
  if (a.maskOutside && answers.mask === true) {
    outPm = outPm * (1 - ASSUMPTIONS.n95Reduction);
  }
  const indoorPm = pm * ioFactor(a, answers);
  const actual = hoursOut === 0 ? indoorPm : (hoursOut * outPm + hoursIn * indoorPm) / 24;
  const avoidedPm = Math.max(0, base - actual);

  const asked = questionsFor(a);
  const followedCount = asked.filter((id) => answers[id] === true).length;
  return {
    baselinePm: base,
    actualPm: actual,
    avoidedPm,
    avoidedCigarettes: cigarettesFromPm(avoidedPm),
    followedCount,
    askedCount: asked.length,
    followedSome: followedCount > 0,
    followedMost: asked.length === 0 ? true : followedCount >= Math.ceil(asked.length / 2),
  };
}

export function formatAvoided(n: number): string {
  return formatEquiv(n);
}

/** Flags in a fixed letter order so Telegram callback data stays tiny. */
const FLAG: Record<Exclude<keyof AdviceSnapshot, "pm25" | "windowPm25" | "basedOn24h">, string> = {
  windowsShut: "W",
  purifierOn: "P",
  sealRoom: "R",
  maskOutside: "M",
  shiftSuggested: "S",
  stayIn: "D",
  skipIncense: "I",
};

export function packAdvice(a: AdviceSnapshot): string {
  const pm = Math.round(Math.min(999, Math.max(0, a.pm25)));
  const wpm = Math.round(Math.min(999, Math.max(0, a.windowPm25 ?? 0)));
  const flags = (Object.keys(FLAG) as (keyof typeof FLAG)[]).map((k) => (a[k] ? FLAG[k] : "")).join("") || "X";
  return `${pm}:${wpm}:${flags}`;
}

export function unpackAdvice(pack: string): AdviceSnapshot | null {
  const m = /^(\d{1,3}):(\d{1,3}):([WPRMSDIX]{1,8})$/.exec(pack);
  if (!m) return null;
  const flags = m[3]!;
  const pm = Number(m[1]);
  const wpm = Number(m[2]);
  return {
    pm25: pm,
    windowPm25: wpm > 0 ? wpm : null,
    basedOn24h: false,
    windowsShut: flags.includes("W"),
    purifierOn: flags.includes("P"),
    sealRoom: flags.includes("R"),
    maskOutside: flags.includes("M"),
    shiftSuggested: flags.includes("S"),
    stayIn: flags.includes("D"),
    skipIncense: flags.includes("I"),
  };
}

/** Telegram callback: ci:{step}:{pm}:{wpm}:{flags}:{lang}:{yn answers so far} */
export const CHECKIN_CB_RE = /^ci:(\d+):(\d{1,3}):(\d{1,3}):([WPRMSDIX]{1,8}):(en|hi|te):([yn]{0,4})$/;

export function checkinCallback(step: number, a: AdviceSnapshot, answers: string, lang: "en" | "hi" | "te"): string {
  return `ci:${step}:${packAdvice(a)}:${lang}:${answers}`;
}

export function parseCheckinCallback(data: string): { step: number; advice: AdviceSnapshot; lang: "en" | "hi" | "te"; answers: string } | null {
  const m = CHECKIN_CB_RE.exec(data);
  if (!m) return null;
  const advice = unpackAdvice(`${m[2]}:${m[3]}:${m[4]}`);
  if (!advice) return null;
  return { step: Number(m[1]), advice, lang: m[5] as "en" | "hi" | "te", answers: m[6]! };
}

export function answersFromBits(ids: QuestionId[], bits: string): Answers {
  const out: Answers = {};
  ids.forEach((id, i) => {
    if (bits[i] === "y") out[id] = true;
    else if (bits[i] === "n") out[id] = false;
  });
  return out;
}

export { UG_PER_CIGARETTE };
