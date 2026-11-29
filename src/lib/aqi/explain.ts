import { EPA_PM25_2024, epaFromPm25 } from "./epa";
import { interpolate } from "./interpolate";
import { NAQI_PM25, naqiFromPm25 } from "./naqi";
import type { BandKey, Breakpoint, EpaCategory } from "./types";

/** Linear interpolation used by both official tables. */
export const INDEX_FORMULA = "I = (Ihi − Ilo) / (Chi − Clo) × (C − Clo) + Ilo";

export type ScaleId = "naqi" | "epa";

export interface ScaleExplanation {
  scale: ScaleId;
  /** Original concentration, µg/m³. */
  inputPm25: number;
  /** Concentration after the scale's truncation rule. */
  truncated: number;
  truncation: "whole" | "tenth";
  cLo: number;
  cHi: number;
  iLo: number;
  iHi: number;
  category: BandKey | EpaCategory;
  index: number;
  capped: boolean;
}

function truncate(scale: ScaleId, pm25: number): number {
  return scale === "naqi" ? Math.trunc(pm25) : Math.trunc(pm25 * 10) / 10;
}

function rowFor<C extends string>(table: readonly Breakpoint<C>[], truncated: number): Breakpoint<C> {
  const last = table[table.length - 1]!;
  if (truncated > last.cHi) return last;
  return table.find((r) => truncated <= r.cHi) ?? last;
}

/** Walk the same interpolation the live indexes use, exposing every term for the "how" sheet. */
export function explainScale(scale: ScaleId, pm25: number): ScaleExplanation {
  const truncated = truncate(scale, pm25);
  const table = scale === "naqi" ? NAQI_PM25 : EPA_PM25_2024;
  const row = rowFor(table, truncated);
  const result = scale === "naqi" ? naqiFromPm25(pm25) : epaFromPm25(pm25);
  return {
    scale,
    inputPm25: pm25,
    truncated,
    truncation: scale === "naqi" ? "whole" : "tenth",
    cLo: row.cLo,
    cHi: row.cHi,
    iLo: row.iLo,
    iHi: row.iHi,
    category: result.category,
    index: result.index,
    capped: result.capped,
  };
}

export const explainNaqi = (pm25: number) => explainScale("naqi", pm25);
export const explainEpa = (pm25: number) => explainScale("epa", pm25);

/** Substitute the real numbers into the interpolation formula, matching `interpolate`. */
export function substituteScale(step: ScaleExplanation): string {
  if (step.capped) return String(step.index);
  const { iHi, iLo, cHi, cLo, truncated } = step;
  const lo = Math.max(truncated, cLo);
  const raw = ((iHi - iLo) / (cHi - cLo)) * (lo - cLo) + iLo;
  const shown = Number.isInteger(raw) ? String(raw) : raw.toFixed(2);
  return `(${iHi} − ${iLo}) / (${cHi} − ${cLo}) × (${lo} − ${cLo}) + ${iLo} = ${shown} → ${step.index}`;
}

/** Sanity: the exposed terms must reproduce the official index. */
export function indexFromExplanation(step: ScaleExplanation): number {
  return interpolate(step.scale === "naqi" ? NAQI_PM25 : EPA_PM25_2024, step.truncated).index;
}
