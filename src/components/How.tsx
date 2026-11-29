"use client";
import { useState, type ReactNode } from "react";
import type { Lang, MessageKey } from "@/i18n";
import { formatTime, t } from "@/i18n";
import { substituteScale, type ScaleExplanation } from "@/lib/aqi/explain";
import type { BandKey, EpaCategory } from "@/lib/aqi/types";
import { headlinePm, type AirBreakdown, type SourceSnapshot } from "@/lib/sources/breakdown";
import type { CompareResponse } from "@/lib/sources/compare";
import { ageLabel, istHHMM } from "@/lib/time";
import { ImpactLine, RelSources } from "./ImpactLine";
import { Icon } from "./Icon";
import { Band, Sheet } from "./ui";

function pmLabel(n: number): string {
  const r = Math.round(n * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

function sourceTitle(s: SourceSnapshot, lang: Lang): string {
  const key = `how.source.${s.id}` as MessageKey;
  const named = t(lang, key);
  return named === key ? s.name : named;
}

function clock(lang: Lang, iso: string | null): string | null {
  if (!iso) return null;
  return formatTime(lang, istHHMM(new Date(iso)));
}

export function SourceChips({
  breakdown,
  lang,
  now,
  onOpen,
}: {
  breakdown: AirBreakdown;
  lang: Lang;
  now: Date;
  onOpen: () => void;
}) {
  return (
    <div className="srcchips" role="group" aria-label={t(lang, "how.chipRow")}>
      {breakdown.sources.map((s) => {
        const head = headlinePm(s);
        const name = sourceTitle(s, lang);
        const offText =
          s.status === "not_configured" ? t(lang, "how.notConnected") : s.status === "no_station" ? t(lang, "how.noStation") : t(lang, "how.unavailable");
        return (
          <button
            key={s.id}
            type="button"
            className={`srcchip${s.used ? " used" : ""}${head ? "" : " off"}`}
            onClick={onOpen}
          >
            {s.used ? <span className="srcchip-dot" aria-hidden="true" /> : null}
            <span className="srcchip-name">{name}</span>
            {head ? (
              <span className="srcchip-val tn">
                {pmLabel(head.pm25)}
                {head.averaging === "24h" ? <span className="srcchip-avg">{t(lang, "how.avg24h")}</span> : null}
              </span>
            ) : (
              <span className="srcchip-off">{offText}</span>
            )}
            {head ? (
              <span className="sr-only">
                {` µg/m³ PM2.5${s.used ? `, ${t(lang, "how.used")}` : ""}${s.observedAt ? `, ${ageLabel(new Date(s.observedAt), now)}` : ""}`}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

function SourcePlot({ breakdown, lang }: { breakdown: AirBreakdown; lang: Lang }) {
  const points = breakdown.sources
    .map((s) => {
      const head = headlinePm(s);
      return head ? { s, head } : null;
    })
    .filter((p): p is { s: SourceSnapshot; head: NonNullable<ReturnType<typeof headlinePm>> } => p !== null);
  if (points.length === 0) return null;
  const max = Math.max(50, ...points.map((p) => p.head.pm25)) * 1.12;
  const desc = points.map((p) => t(lang, "how.plotPoint", { source: sourceTitle(p.s, lang), pm: pmLabel(p.head.pm25) })).join(". ");
  return (
    <div className="srcplot" role="img" aria-label={`${t(lang, "how.plot")}. ${desc}`}>
      <div className="srcplot-track">
        {points.map((p, i) => {
          const pct = Math.min(100, (p.head.pm25 / max) * 100);
          return (
            <div
              key={p.s.id}
              className={`srcplot-dot${p.s.used ? " used" : ""}`}
              style={{ insetInlineStart: `${pct}%`, ["--lift" as string]: i % 2 === 0 ? "18px" : "34px" }}
            >
              <span className="srcplot-lab">
                {sourceTitle(p.s, lang)} {pmLabel(p.head.pm25)}
                {p.head.averaging === "24h" ? ` ${t(lang, "how.avg24h")}` : ""}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ScaleLine({ step }: { step: ScaleExplanation }) {
  if (step.capped) return <p className="how-formula tn">{substituteScale(step)}</p>;
  return <p className="how-formula tn">{substituteScale(step)}</p>;
}

export function HowSheet({
  compare,
  lang,
  open,
  onClose,
}: {
  compare: CompareResponse;
  lang: Lang;
  open: boolean;
  onClose: () => void;
}) {
  const b = compare.breakdown;
  const used = b.sources.find((s) => s.used);
  const chosenPm = b.chosen.pm25 ?? (b.pick.rule === "average24h" ? b.chosen.pm25_24h : null);
  const time = clock(lang, b.chosen.observedAt);
  const fromLine = (() => {
    if (!used) return null;
    if (used.kind === "model") return t(lang, "how.fromModel", { time: time ?? "—" });
    const where = used.where ?? used.name;
    const km = used.distanceKm ?? "—";
    if (used.averaging === "24h") return t(lang, "how.from24h", { where, km, time: time ?? "—" });
    return t(lang, "how.from", { where, km, time: time ?? "—" });
  })();

  return (
    <Sheet open={open} onClose={onClose} label={t(lang, "how.title")} tall>
      <div className="how-sheet">
        {chosenPm !== null ? (
          <div className="how-hero">
            <div className="how-hero-n tn">{Math.round(chosenPm)}</div>
            <div className="how-hero-u">µg/m³ PM2.5</div>
            {fromLine ? <p className="how-from">{fromLine}</p> : null}
          </div>
        ) : (
          <h2 className="how-h">{t(lang, "how.title")}</h2>
        )}

        <SourcePlot breakdown={b} lang={lang} />

        {b.naqi && b.epa ? (
          <div className="how-tiles">
            <div className="how-tile">
              <div className="how-tile-k">{t(lang, "how.india")}</div>
              <div className="how-tile-n tn">{b.naqi.index}</div>
              <Band band={b.naqi.category as BandKey} lang={lang} />
            </div>
            <div className="how-tile">
              <div className="how-tile-k">{t(lang, "how.us")}</div>
              <div className="how-tile-n tn">{b.epa.index}</div>
              <div className="how-tile-band">{t(lang, `epa.${b.epa.category as EpaCategory}`)}</div>
            </div>
          </div>
        ) : null}

        {chosenPm !== null ? (
          <>
            <ImpactLine pm25={chosenPm} lang={lang} basedOn24h={b.pick.rule === "average24h"} compact={false} />
            <RelSources lang={lang} />
          </>
        ) : null}

        {b.naqi && b.epa ? (
          <details className="how-disc">
            <summary>{t(lang, "how.showMath")}</summary>
            <div className="how-math">
              <p>
                {t(lang, "how.india")} {b.naqi.index}
              </p>
              <ScaleLine step={b.naqi} />
              <p>
                {t(lang, "how.us")} {b.epa.index}
              </p>
              <ScaleLine step={b.epa} />
              <p className="help">{t(lang, "how.subIndex")}</p>
            </div>
          </details>
        ) : null}

        <details className="how-disc">
          <summary>{t(lang, "how.whyApps")}</summary>
          <ul className="how-bullets">
            <li>{t(lang, "how.why1")}</li>
            <li>{t(lang, "how.why2")}</li>
          </ul>
        </details>
      </div>
    </Sheet>
  );
}

/** Main PM2.5 figure as a button that opens the how sheet. */
export function MainAqi({
  pm25,
  lang,
  onOpen,
  children,
}: {
  pm25: number;
  lang: Lang;
  onOpen: () => void;
  children?: ReactNode;
}) {
  return (
    <button type="button" className="main-aqi" onClick={onOpen}>
      <div className="tn" style={{ font: "600 60px/1 var(--f-num)", letterSpacing: "-.04em" }}>
        {Math.round(pm25)}
      </div>
      <div className="small muted" style={{ marginTop: -4 }}>
        µg/m³ PM2.5
      </div>
      {children}
      <span className="sr-only">{t(lang, "a11y.how")}</span>
    </button>
  );
}

export function HowLink({ lang, onOpen }: { lang: Lang; onOpen: () => void }) {
  return (
    <button type="button" className="how-link" onClick={onOpen}>
      <Icon name="info" size={18} />
      <span>{t(lang, "how.open")}</span>
    </button>
  );
}

export function useHowSheet() {
  const [open, setOpen] = useState(false);
  return { open, openHow: () => setOpen(true), closeHow: () => setOpen(false) };
}
