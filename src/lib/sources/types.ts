export type SourceKind = "model" | "station";
export type SourceId = "open-meteo" | "cpcb" | "openaq";

/** One source, normalised. All numbers are PM2.5 µg/m³. */
export interface SourceReading {
  id: SourceId;
  name: string;
  kind: SourceKind;
  /** Station or grid label, e.g. "Anand Vihar, Delhi - DPCC". */
  where: string;
  lat: number | null;
  lon: number | null;
  /** Distance from the user's pin in km, null for the model grid. */
  distanceKm: number | null;
  /** Current-hour concentration. */
  pm25: number | null;
  /** 24-hour mean when the source has history. */
  pm25_24h: number | null;
  /** EPA NowCast when the source has 12 hours of history. */
  nowcast: number | null;
  /** ISO time of the observation. */
  observedAt: string | null;
  stale: boolean;
  /** Only PM2.5 is known, so indexes are sub-indexes (spec §4.2). */
  pm25Only: boolean;
}

export interface HourPoint {
  /** IST local "HH:MM". */
  hourIst: string;
  /** ISO instant. */
  at: string;
  pm25: number;
}

/** What a source adapter returns: a reading, or a reason it is missing. */
export type AdapterResult =
  | { ok: true; reading: SourceReading; forecast?: HourPoint[] }
  | { ok: false; id: SourceId; reason: "not_configured" | "unavailable" | "no_station" };
