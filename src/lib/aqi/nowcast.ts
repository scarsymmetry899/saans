/**
 * EPA NowCast for PM. `hoursNewestFirst[0]` is the current hour, `[i]` is i hours ago (up to 12).
 * Returns null unless at least 2 of the 3 most recent hours are valid.
 */
export function nowcast(hoursNewestFirst: readonly (number | null)[]): number | null {
  const series = hoursNewestFirst.slice(0, 12);
  const recentValid = series.slice(0, 3).filter((v) => v !== null && Number.isFinite(v)).length;
  if (recentValid < 2) return null;
  const valid = series.filter((v): v is number => v !== null && Number.isFinite(v));
  const max = Math.max(...valid);
  const min = Math.min(...valid);
  const weight = max > 0 ? Math.max(1 - (max - min) / max, 0.5) : 1;
  let num = 0;
  let den = 0;
  series.forEach((v, i) => {
    if (v === null || !Number.isFinite(v)) return;
    const w = weight ** i;
    num += v * w;
    den += w;
  });
  return Math.round((num / den) * 10) / 10;
}

/** Simple arithmetic mean of valid values, null when empty. */
export function mean(values: readonly (number | null)[]): number | null {
  const valid = values.filter((v): v is number => v !== null && Number.isFinite(v));
  if (valid.length === 0) return null;
  return Math.round((valid.reduce((a, b) => a + b, 0) / valid.length) * 10) / 10;
}
