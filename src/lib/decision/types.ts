import type { BandKey } from "@/lib/aqi";
import type { ActivityDecision, RoutineItem } from "./activities";
import type { HourPoint } from "@/lib/sources/types";

export type AgeBand = "50-59" | "60-69" | "70-79" | "80+";
export type Condition = "none" | "asthma" | "copd" | "heart" | "diabetes" | "other-respiratory";
export type YesNoSometimes = "yes" | "no" | "sometimes";
export type YesNoUnsure = "yes" | "no" | "unsure";
export type Lang = "en" | "hi" | "te";

/** The engine-relevant slice of the parent profile. No names reach the engine. */
export interface EngineProfile {
  ageBand: AgeBand;
  conditions: Condition[];
  morningWalk: YesNoSometimes;
  usualWalkTime?: string;
  hasPurifier: YesNoUnsure;
  routine?: RoutineItem[];
}

export interface DecisionInput {
  now: Date;
  pm25Hourly: number | null;
  pm25Source: "station" | "model" | "average24h" | "none";
  pm25_24h: number | null;
  hourlyForecast: HourPoint[];
  stale: boolean;
  observedAt: string | null;
  profile: EngineProfile;
}

export type ImpactCode =
  | "IMPACT_SHUT_WINDOWS"
  | "IMPACT_PURIFIER_CLOSED"
  | "IMPACT_SEAL_ROOM"
  | "IMPACT_N95"
  | "IMPACT_WALK_WINDOW"
  | "IMPACT_WAIT"
  | "IMPACT_STALE";
export type MythCode = "MYTH_IMMUNITY" | "MYTH_FRESH_MORNING_AIR";
export type PurifierTip = "TIP_CLOSE_FIRST" | "TIP_BEDROOM" | "TIP_KEEP_ON" | "TIP_ONE_ROOM" | "TIP_WET_MOP" | "TIP_NO_INCENSE";

export interface Decision {
  band: BandKey | "unknown";
  naqi: number | null;
  epaAqi: number | null;
  pm25Used: number | null;
  pm25Source: DecisionInput["pm25Source"];
  basedOn24h: boolean;
  stale: boolean;
  observedAt: string | null;
  walk: { action: "go" | "short_window" | "wait" | "unknown"; windowStartIst?: string; windowEndIst?: string; windowPm25?: number; cleanerPct?: number; reasonCode: string };
  windows: { action: "shut" | "ok_to_open" | "unknown"; reasonCode: string };
  purifier: { action: "on-closed-room" | "seal-one-room" | "optional"; tipCodes: PurifierTip[] };
  mask: { action: "needed" | "optional" | "not_needed"; reasonCode: string };
  mythCodes: MythCode[];
  impactCodes: ImpactCode[];
  activities: ActivityDecision[];
  sensitive: boolean;
}
