import { assertConcentration, interpolate } from "./interpolate";
import type { BandKey, Breakpoint, IndexResult } from "./types";

/**
 * Indian National AQI, PM2.5 sub-index (CPCB, 2014).
 * Concentrations are truncated to whole µg/m³ before banding (CPCB practice),
 * so 30.9 → 30 → Good. Above 430 µg/m³ the index is pinned at 500 (`capped`).
 * With only PM2.5 this is a sub-index, not CPCB's official overall AQI.
 */
export const NAQI_PM25: readonly Breakpoint<BandKey>[] = [
  { cLo: 0, cHi: 30, iLo: 0, iHi: 50, category: "good" },
  { cLo: 31, cHi: 60, iLo: 51, iHi: 100, category: "satisfactory" },
  { cLo: 61, cHi: 90, iLo: 101, iHi: 200, category: "moderate" },
  { cLo: 91, cHi: 120, iLo: 201, iHi: 300, category: "poor" },
  { cLo: 121, cHi: 250, iLo: 301, iHi: 400, category: "very_poor" },
  { cLo: 251, cHi: 430, iLo: 401, iHi: 500, category: "severe" },
];

export function naqiFromPm25(pm25: number): IndexResult<BandKey> {
  assertConcentration(pm25);
  return interpolate(NAQI_PM25, Math.trunc(pm25));
}
