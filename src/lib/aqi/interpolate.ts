import type { Breakpoint, IndexResult } from "./types";

/**
 * Standard AQI linear interpolation: Ip = (IHi − ILo)/(BPHi − BPLo) × (Cp − BPLo) + ILo.
 * Values above the last breakpoint are pinned to the table's top index and flagged `capped`.
 * The caller truncates the concentration first (each scale has its own rule).
 */
export function interpolate<C extends string>(table: readonly Breakpoint<C>[], cp: number): IndexResult<C> {
  const last = table[table.length - 1];
  if (!last) throw new Error("Empty breakpoint table");
  if (cp > last.cHi) return { index: last.iHi, category: last.category, rank: table.length, capped: true };
  for (let i = 0; i < table.length; i++) {
    const row = table[i]!;
    if (cp <= row.cHi) {
      const lo = Math.max(cp, row.cLo);
      const index = Math.round(((row.iHi - row.iLo) / (row.cHi - row.cLo)) * (lo - row.cLo) + row.iLo);
      return { index, category: row.category, rank: i + 1, capped: false };
    }
  }
  /* c8 ignore next */
  return { index: last.iHi, category: last.category, rank: table.length, capped: true };
}

/** Guard used by both scales: finite, non-negative µg/m³. */
export function assertConcentration(pm25: number): void {
  if (!Number.isFinite(pm25) || pm25 < 0) throw new RangeError(`Invalid PM2.5 concentration: ${pm25}`);
}
