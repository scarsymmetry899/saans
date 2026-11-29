"use client";
import { useState, type ReactNode } from "react";
import type { Lang, MessageKey } from "@/i18n";
import { t } from "@/i18n";
import { INDEX_FORMULA, substituteScale, type ScaleExplanation } from "@/lib/aqi/explain";
import type { BandKey, EpaCategory } from "@/lib/aqi/types";
import { headlinePm, type AirBreakdown, type SourceSnapshot } from "@/lib/sources/breakdown";
import type { CompareResponse } from "@/lib/sources/compare";
import { ageLabel } from "@/lib/time";
import { Icon } from "./Icon";
import { Band, Sheet } from "./ui";

function pmLabel(n: number): string {
  const r = Math.round(n * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

function statusText(s: SourceSnapshot, lang: Lang, now: Date): string {
  if (s.status === "not_configured") return t(lang, "how.notConnected");
  if (s.status === "unavailable") return t(lang, "how.unavailable");
  if (s.status === "no_station") return t(lang, "how.noStation");
  const age = s.observedAt ? ageLabel(new Date(s.observedAt), now) : null;
  if (s.status === "stale" && age) return t(lang, "how.stale", { age });
  if (age) return t(lang, "how.fresh", { age });
  return "";
}

function sourceTitle(s: SourceSnapshot, lang: Lang): string {
  const key = `how.source.${s.id}` as MessageKey;
  const named = t(lang, key);
  return named === key ? s.name : named;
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
        return (
          <button
            key={s.id}
            type="button"
            className={`srcchip${s.used ? " used" : ""}${head ? "" : " off"}`}
            onClick={onOpen}
            aria-label={
              head
                ? `${sourceTitle(s, lang)}, ${pmLabel(head.pm25)} µg/m³ PM2.5${head.averaging === "24h" ? `, ${t(lang, "how.avg24h")}` : ""}${s.used ? `, ${t(lang, "how.used")}` : ""}. ${statusText(s, lang, now)}`
                : `${sourceTitle(s, lang)}, ${statusText(s, lang, now)}`
            }
          >
            <span className="srcchip-name">{sourceTitle(s, lang)}</span>
            {head ? (
              <span className="srcchip-val tn">
                {pmLabel(head.pm25)}
                {head.averaging === "24h" ? <span className="srcchip-avg">{t(lang, "how.avg24h")}</span> : null}
              </span>
            ) : (
              <span className="srcchip-off">{statusText(s, lang, now)}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

function ScaleBlock({ step, lang }: { step: ScaleExplanation; lang: Lang }) {
  const band =
    step.scale === "naqi" ? t(lang, `band.${step.category as BandKey}`) : t(lang, `epa.${step.category as EpaCategory}`);
  const resultKey = step.scale === "naqi" ? "how.naqiResult" : "how.epaResult";
  const truncKey = step.scale === "naqi" ? "how.trunc.naqi" : "how.trunc.epa";
  return (
    <div className="how-scale">
      <div className="how-result">
        {t(lang, resultKey, { index: step.index, band })}
        {step.scale === "naqi" ? <Band band={step.category as BandKey} lang={lang} /> : null}
      </div>
      <p>{t(lang, truncKey, { raw: pmLabel(step.inputPm25), trunc: pmLabel(step.truncated) })}</p>
      {step.capped ? (
        <p>{t(lang, "how.capped", { index: step.index })}</p>
      ) : (
        <>
          <p>{t(lang, "how.band", { lo: step.cLo, hi: step.cHi, ilo: step.iLo, ihi: step.iHi })}</p>
          <p className="how-formula tn">{INDEX_FORMULA}</p>
          <p className="how-formula tn">{t(lang, "how.sub", { sub: substituteScale(step) })}</p>
        </>
      )}
    </div>
  );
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
  const now = new Date(compare.generatedAt);
  const chosenName = b.sources.find((s) => s.used)?.name ?? (b.chosen.sourceId ? t(lang, `how.source.${b.chosen.sourceId}` as MessageKey) : "—");
  const chosenPm = b.chosen.pm25 ?? (b.pick.rule === "average24h" ? b.chosen.pm25_24h : null);
  const pickKey = `how.pick.${b.pick.rule}` as MessageKey;
  return (
    <Sheet open={open} onClose={onClose} label={t(lang, "how.title")} tall>
      <h2 style={{ marginBottom: "var(--s5)", paddingRight: 56 }}>{t(lang, "how.title")}</h2>
      <div className="stack how-sheet" style={{ gap: "var(--s6)" }}>
        <section>
          <h3 className="how-h">{t(lang, "how.chipRow")}</h3>
          <ul className="how-sources">
            {b.sources.map((s) => {
              const head = headlinePm(s);
              const stationKey = head?.averaging === "24h" ? "how.meta.station24h" : "how.meta.station";
              return (
              <li key={s.id} className={s.used ? "used" : undefined}>
                <div className="how-src-top">
                  <b>{sourceTitle(s, lang)}</b>
                  {head ? <span className="tn">{pmLabel(head.pm25)} µg/m³</span> : <span className="muted">{statusText(s, lang, now)}</span>}
                </div>
                <div className="meta">
                  {s.kind === "model" ? t(lang, "how.meta.model") : s.kind === "station" ? t(lang, stationKey, { where: s.where ?? s.name, km: s.distanceKm ?? "—" }) : null}
                  {s.kind !== "missing" ? ` · ${statusText(s, lang, now)}` : null}
                  {s.used ? ` · ${t(lang, "how.used")}` : null}
                  {s.outlier ? ` · ${t(lang, "how.outlier")}` : null}
                </div>
              </li>
              );
            })}
          </ul>
        </section>
        <section>
          <h3 className="how-h">{t(lang, "how.pickTitle")}</h3>
          <p>{t(lang, pickKey)}</p>
          {chosenPm !== null ? <p className="how-chosen">{t(lang, b.pick.rule === "average24h" ? "how.chosenAvg" : "how.chosen", { pm: pmLabel(chosenPm), source: chosenName })}</p> : null}
        </section>
        {b.naqi && b.epa ? (
          <section>
            <h3 className="how-h">{t(lang, "how.calcTitle")}</h3>
            <ScaleBlock step={b.naqi} lang={lang} />
            <ScaleBlock step={b.epa} lang={lang} />
            <p className="help" style={{ marginTop: "var(--s3)" }}>
              {t(lang, "how.subIndex")}
            </p>
          </section>
        ) : null}
        <section>
          <h3 className="how-h">{t(lang, "how.trustTitle")}</h3>
          <p>{t(lang, "how.trust")}</p>
        </section>
        <section>
          <h3 className="how-h">{t(lang, "how.disagreeTitle")}</h3>
          <p>{t(lang, "how.disagree")}</p>
        </section>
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
    <button type="button" className="main-aqi" onClick={onOpen} aria-label={t(lang, "a11y.mainAqi", { pm: pmLabel(pm25) }) + ". " + t(lang, "a11y.how")}>
      <div className="tn" style={{ font: "600 60px/1 var(--f-num)", letterSpacing: "-.04em" }}>
        {Math.round(pm25)}
      </div>
      <div className="small muted" style={{ marginTop: -4 }}>
        µg/m³ PM2.5
      </div>
      {children}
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
