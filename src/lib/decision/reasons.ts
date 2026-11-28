import { epaFromPm25, naqiFromPm25 } from "@/lib/aqi";
import type { SourceReading } from "@/lib/sources/types";

export const REASON_CODES = [
  "SCALE_NAQI_VS_EPA",
  "CAP_500",
  "AVERAGING_WINDOW",
  "STATION_DISTANCE",
  "MODEL_VS_STATION",
  "STALE_SOURCE",
  "MISSING_POLLUTANT",
  "MODEL_RESOLUTION",
] as const;
export type ReasonCode = (typeof REASON_CODES)[number];

/** A reason plus the numbers that make it concrete. Copy templates read `values`. */
export interface Reason {
  code: ReasonCode;
  values: Record<string, string | number>;
}

export const STATION_DISTANCE_KM = 5;
export const MODEL_STATION_GAP = 15;
export const AVERAGING_GAP = 25;

/** Deterministic "why they differ today". Only reasons that are true right now are returned. */
export function whyTheyDiffer(sources: readonly SourceReading[], primary: SourceReading | null): Reason[] {
  const out: Reason[] = [];
  const withPm = sources.filter((s) => s.pm25 !== null);
  const ref = primary?.pm25 != null ? primary : withPm[0];
  if (!ref || ref.pm25 === null) return out;

  const n = naqiFromPm25(ref.pm25);
  const e = epaFromPm25(ref.pm25);
  out.push({ code: "SCALE_NAQI_VS_EPA", values: { pm: ref.pm25, naqi: n.index, epa: e.index } });

  if (withPm.some((s) => s.pm25! > 430 || naqiFromPm25(s.pm25!).capped)) {
    const max = Math.max(...withPm.map((s) => s.pm25!));
    out.push({ code: "CAP_500", values: { pm: max } });
  }

  const model = sources.find((s) => s.kind === "model");
  if (model?.pm25 != null && model.pm25_24h != null) {
    const live = model.nowcast ?? model.pm25;
    const liveIdx = epaFromPm25(live);
    const dayIdx = naqiFromPm25(model.pm25_24h);
    const liveN = naqiFromPm25(live);
    if (Math.abs(liveN.index - dayIdx.index) >= AVERAGING_GAP || liveN.category !== dayIdx.category) {
      out.push({ code: "AVERAGING_WINDOW", values: { now: live, avg: model.pm25_24h, epaNow: liveIdx.index } });
    }
  }

  const stations = sources.filter((s) => s.kind === "station" && s.distanceKm !== null);
  const nearestStation = [...stations].sort((a, b) => a.distanceKm! - b.distanceKm!)[0];
  if (nearestStation && nearestStation.distanceKm! > STATION_DISTANCE_KM) {
    out.push({ code: "STATION_DISTANCE", values: { km: nearestStation.distanceKm!, name: nearestStation.name } });
  }

  const freshStation = stations.find((s) => s.pm25 !== null && !s.stale);
  if (model?.pm25 != null && freshStation?.pm25 != null) {
    const gap = Math.abs(model.pm25 - freshStation.pm25);
    const bandDiff = naqiFromPm25(model.pm25).category !== naqiFromPm25(freshStation.pm25).category;
    if (gap >= MODEL_STATION_GAP || bandDiff) {
      out.push({ code: "MODEL_VS_STATION", values: { model: model.pm25, station: freshStation.pm25 } });
    }
  }

  const stale = sources.find((s) => s.stale && s.observedAt);
  if (stale) out.push({ code: "STALE_SOURCE", values: { name: stale.name, observedAt: stale.observedAt! } });

  if (sources.some((s) => s.pm25Only)) out.push({ code: "MISSING_POLLUTANT", values: {} });
  if (model) out.push({ code: "MODEL_RESOLUTION", values: { km: 45 } });
  return out;
}
