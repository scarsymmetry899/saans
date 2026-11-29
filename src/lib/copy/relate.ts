import { t, type Lang } from "@/i18n";
import { cigarettesFromPm, formatEquiv, timesWhoGuideline, UG_PER_CIGARETTE, WHO_PM25_24H_UG } from "@/lib/impact/metaphor";

export interface RelCopy {
  cigLabel: string;
  whoLabel: string;
  note: string;
  a11y: string;
  cigarettes: number;
  whoTimes: number;
}

export function relCopy(pm25: number, lang: Lang, basedOn24h: boolean): RelCopy {
  const cigarettes = cigarettesFromPm(pm25);
  const whoTimes = timesWhoGuideline(pm25);
  const n = formatEquiv(cigarettes);
  const cigLabel = cigarettes >= 0.95 && cigarettes < 1.05 ? t(lang, "rel.cigOne") : t(lang, "rel.cig", { n });
  const whoLabel = whoTimes >= 1 ? t(lang, "rel.whoOver", { n: formatEquiv(whoTimes) }) : t(lang, "rel.whoUnder");
  const note = basedOn24h ? t(lang, "rel.approx") : t(lang, "rel.ifAllDay");
  return { cigLabel, whoLabel, note, a11y: t(lang, "a11y.rel", { n, who: whoLabel }), cigarettes, whoTimes };
}

export { UG_PER_CIGARETTE, WHO_PM25_24H_UG, formatEquiv };
