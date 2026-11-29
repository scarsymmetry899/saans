/**
 * Relatable comparisons for a 24-hour PM2.5 concentration.
 * Numbers are computed here; copy may only display them. This is a communication
 * aid, not a personal medical measure.
 */

/** Berkeley Earth: 22 µg/m³ PM2.5 over 24 h ≈ 1 cigarette/day (population-level health impact). */
export const UG_PER_CIGARETTE = 22;
export const BERKELEY_EARTH_URL = "https://berkeleyearth.org/air-pollution-and-cigarette-equivalence/";

/** WHO Global Air Quality Guidelines 2021, 24-hour PM2.5 (99th percentile). */
export const WHO_PM25_24H_UG = 15;
export const WHO_AQG_URL = "https://www.who.int/publications/i/item/9789240034228";
export const WHO_HEALTH_URL = "https://www.who.int/news-room/fact-sheets/detail/ambient-(outdoor)-air-quality-and-health";

/** Cigarette-equivalents if `pm25` (µg/m³) is sustained for `hours` (default a full day). */
export function cigarettesFromPm(pm25: number, hours = 24): number {
  if (!Number.isFinite(pm25) || pm25 <= 0 || hours <= 0) return 0;
  return (pm25 / UG_PER_CIGARETTE) * (hours / 24);
}

/** How many times the WHO 2021 24-hour PM2.5 guideline this concentration is. */
export function timesWhoGuideline(pm25: number): number {
  if (!Number.isFinite(pm25) || pm25 <= 0) return 0;
  return pm25 / WHO_PM25_24H_UG;
}

/** Western digits, one decimal under 10, nearest integer from 10 up. */
export function formatEquiv(n: number): string {
  if (!Number.isFinite(n) || n < 0.05) return "0";
  if (n < 10) {
    const r = Math.round(n * 10) / 10;
    return Number.isInteger(r) ? String(r) : r.toFixed(1);
  }
  return String(Math.round(n));
}
