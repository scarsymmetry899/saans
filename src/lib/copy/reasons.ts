import { formatTime, t, type Lang } from "@/i18n";
import type { Reason, ReasonCode } from "@/lib/decision/reasons";
import { istHHMM } from "@/lib/time";

const round = (v: string | number | undefined) => (typeof v === "number" ? (Number.isInteger(v) ? v : Math.round(v)) : (v ?? ""));

/** Localised title + one sentence with today's real numbers. */
export function reasonText(lang: Lang, r: Reason): { title: string; body: string } {
  const v: Record<string, string | number> = {};
  for (const [k, val] of Object.entries(r.values)) v[k] = k === "km" ? val : round(val);
  if (r.code === "STALE_SOURCE" && typeof r.values.observedAt === "string") v.time = formatTime(lang, istHHMM(new Date(r.values.observedAt)));
  return { title: t(lang, `why.${r.code}.t`), body: t(lang, `why.${r.code}.b`, v) };
}

export const REASON_ICON: Record<ReasonCode, "scale" | "warn" | "clock" | "pin" | "station" | "layers" | "info"> = {
  SCALE_NAQI_VS_EPA: "scale",
  CAP_500: "warn",
  AVERAGING_WINDOW: "clock",
  STATION_DISTANCE: "pin",
  MODEL_VS_STATION: "station",
  STALE_SOURCE: "warn",
  MISSING_POLLUTANT: "info",
  MODEL_RESOLUTION: "layers",
};
