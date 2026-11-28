import { assertConcentration, interpolate } from "./interpolate";
import type { Breakpoint, EpaCategory, IndexResult } from "./types";

/**
 * US EPA AQI for PM2.5, breakpoints effective 6 May 2024 (Good now ends at 9.0, not 12.0).
 * Concentrations are truncated to one decimal first (EPA rule). Above 325.4 the index is pinned at 500.
 */
export const EPA_PM25_2024: readonly Breakpoint<EpaCategory>[] = [
  { cLo: 0.0, cHi: 9.0, iLo: 0, iHi: 50, category: "good" },
  { cLo: 9.1, cHi: 35.4, iLo: 51, iHi: 100, category: "moderate" },
  { cLo: 35.5, cHi: 55.4, iLo: 101, iHi: 150, category: "usg" },
  { cLo: 55.5, cHi: 125.4, iLo: 151, iHi: 200, category: "unhealthy" },
  { cLo: 125.5, cHi: 225.4, iLo: 201, iHi: 300, category: "very_unhealthy" },
  { cLo: 225.5, cHi: 325.4, iLo: 301, iHi: 500, category: "hazardous" },
];

export function epaFromPm25(pm25: number): IndexResult<EpaCategory> {
  assertConcentration(pm25);
  return interpolate(EPA_PM25_2024, Math.trunc(pm25 * 10) / 10);
}
