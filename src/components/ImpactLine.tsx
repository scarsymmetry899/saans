"use client";
import type { Lang } from "@/i18n";
import { t } from "@/i18n";
import { relCopy } from "@/lib/copy/relate";
import { BERKELEY_EARTH_URL, UG_PER_CIGARETTE, WHO_AQG_URL, WHO_PM25_24H_UG } from "@/lib/impact/metaphor";
import { Icon } from "./Icon";

export function ImpactLine({ pm25, lang, basedOn24h, compact = true }: { pm25: number; lang: Lang; basedOn24h: boolean; compact?: boolean }) {
  if (!Number.isFinite(pm25) || pm25 <= 0) return null;
  const r = relCopy(pm25, lang, basedOn24h);
  if (compact) {
    return (
      <div className="relline">
        <Icon name="smoke" size={20} />
        <div>
          <b>{r.cigLabel}</b>
          <small>
            {r.whoLabel}
            {basedOn24h ? "" : ` · ${r.note}`}
          </small>
        </div>
      </div>
    );
  }
  return (
    <div className="relline-how">
      <b>{r.cigLabel}</b>
      <div className="who">{r.whoLabel}</div>
      <p className="note">
        {r.note} {t(lang, "rel.approx")}
      </p>
    </div>
  );
}

export function RelSources({ lang }: { lang: Lang }) {
  return (
    <details className="how-disc">
      <summary>{t(lang, "rel.howTitle")}</summary>
      <ul className="how-bullets">
        <li>
          <a href={BERKELEY_EARTH_URL} target="_blank" rel="noopener noreferrer">
            {t(lang, "rel.citeBerkeley", { ug: UG_PER_CIGARETTE })}
          </a>
        </li>
        <li>
          <a href={WHO_AQG_URL} target="_blank" rel="noopener noreferrer">
            {t(lang, "rel.citeWho", { ug: WHO_PM25_24H_UG })}
          </a>
        </li>
      </ul>
    </details>
  );
}
