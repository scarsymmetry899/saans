/** Indian NAQI band keys, mildest first. Shared by the UI, the engine and the copy. */
export const BAND_KEYS = ["good", "satisfactory", "moderate", "poor", "very_poor", "severe"] as const;
export type BandKey = (typeof BAND_KEYS)[number];

export type EpaCategory =
  | "good"
  | "moderate"
  | "usg"
  | "unhealthy"
  | "very_unhealthy"
  | "hazardous";

export interface IndexResult<C extends string> {
  /** Rounded index value. */
  index: number;
  /** Category key. */
  category: C;
  /** 1-based rank of the category (1 = cleanest). */
  rank: number;
  /** True when the concentration was above the top breakpoint and the index was pinned to 500. */
  capped: boolean;
}

/** A row of a piecewise-linear breakpoint table. */
export interface Breakpoint<C extends string> {
  cLo: number;
  cHi: number;
  iLo: number;
  iHi: number;
  category: C;
}
