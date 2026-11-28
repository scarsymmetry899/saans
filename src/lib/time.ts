/** Asia/Kolkata helpers. India has no DST, so IST is a fixed UTC+5:30 offset. */
export const IST_OFFSET_MIN = 330;

/** Hour (0–23) and minute in IST for a UTC instant. */
export function istParts(d: Date): { hour: number; minute: number; ymd: string } {
  const t = new Date(d.getTime() + IST_OFFSET_MIN * 60_000);
  const ymd = t.toISOString().slice(0, 10);
  return { hour: t.getUTCHours(), minute: t.getUTCMinutes(), ymd };
}

/** Parse a naive local IST timestamp such as "2026-11-28T09:00" (Open-Meteo with timezone=Asia/Kolkata). */
export function parseIstLocal(local: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(local);
  if (!m) throw new RangeError(`Bad IST timestamp: ${local}`);
  const [, y, mo, da, h, mi, s] = m;
  const utc = Date.UTC(+y!, +mo! - 1, +da!, +h!, +mi!, s ? +s : 0) - IST_OFFSET_MIN * 60_000;
  return new Date(utc);
}

/** Parse CPCB's "DD-MM-YYYY HH:MM:SS" (IST). Returns null on anything unexpected. */
export function parseCpcb(value: string): Date | null {
  const m = /^(\d{2})-(\d{2})-(\d{4}) (\d{2}):(\d{2}):(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const [, da, mo, y, h, mi, s] = m;
  return parseIstLocal(`${y}-${mo}-${da}T${h}:${mi}:${s}`);
}

/** "HH:MM" 24-hour clock in IST. */
export function istHHMM(d: Date): string {
  const { hour, minute } = istParts(d);
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

/** "9:40 AM" from a 24h "HH:MM". Western digits in every locale (spec §13). */
export function to12h(hhmm: string): string {
  const [hs, ms] = hhmm.split(":");
  const h = Number(hs);
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${ms} ${suffix}`;
}

/** Whole hours and minutes between two instants, e.g. "1 h 10 min". */
export function ageLabel(from: Date, now: Date): string {
  const mins = Math.max(0, Math.round((now.getTime() - from.getTime()) / 60_000));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

export function hoursBetween(from: Date, now: Date): number {
  return (now.getTime() - from.getTime()) / 3_600_000;
}
