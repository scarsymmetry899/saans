"use client";
import Link from "next/link";
import { useState } from "react";
import type { BandKey } from "@/lib/aqi";
import { formatTime } from "@/i18n";
import { useBundle } from "@/lib/client/api";
import { useT } from "@/lib/client/i18n";
import { useProfile } from "@/lib/client/profile";
import { ageLabel, istHHMM } from "@/lib/time";
import { HowLink, HowSheet, MainAqi, SourceChips, useHowSheet } from "../How";
import { Icon } from "../Icon";
import { SourceList, WhyLine, WhySheet } from "../Sources";
import { AppBar, Band, Footer, LangSeg, Loading, StateScreen } from "../ui";
import { ErrorState } from "./states";

export function AirScreen() {
  const { lang, tr, setLang } = useT();
  const [p, , hydrated] = useProfile();
  const [retry, setRetry] = useState(0);
  const [why, setWhy] = useState(false);
  const how = useHowSheet();
  const load = useBundle(p, p.lang, hydrated, retry);
  const bar = <AppBar back="/" title={tr("air.title")} right={<LangSeg value={lang} onChange={setLang} label={tr("a11y.language")} />} />;

  if (hydrated && !p.area)
    return (
      <div className="screen">
        {bar}
        <StateScreen icon="pin" tone="neutral" title={tr("state.empty.t")} body={tr("state.empty.b")}>
          <Link href="/" className="btn primary block xl">
            {tr("home.cta")}
          </Link>
        </StateScreen>
      </div>
    );
  if (load.state === "error")
    return (
      <div className="screen">
        {bar}
        <ErrorState onRetry={() => setRetry((r) => r + 1)} />
      </div>
    );
  if (load.state !== "ok")
    return (
      <div className="screen">
        {bar}
        <Loading label={tr("air.loading")} />
      </div>
    );

  const c = load.data.compare;
  const staleStation = c.sources.find((s) => s.kind === "station" && s.stale);
  const stationsMissing = c.missing.filter((m) => m.reason === "not_configured").length > 0 && !c.sources.some((s) => s.kind === "station");
  const n = c.sources.length;
  const time = formatTime(lang, istHHMM(new Date(c.generatedAt)));
  return (
    <div className="screen">
      {bar}
      <main id="main" className="page" style={{ gap: "var(--s5)", paddingTop: "var(--s3)" }}>
        <div>
          <div className="kicker">
            {p.area!.label} · <span className="tn">{time}</span> IST
          </div>
          <h1 className="xlh" style={{ fontSize: 34, marginTop: "var(--s2)" }}>
            {n > 1 ? tr("air.heading", { n }) : tr("air.headingOne")}
          </h1>
        </div>
        {staleStation?.observedAt ? (
          <div className="banner warn" role="status">
            <Icon name="warn" />
            <div>
              <b>{tr("state.stale.t")}</b>
              {tr("state.stale.b", { age: ageLabel(new Date(staleStation.observedAt), new Date(c.generatedAt)) })}
            </div>
          </div>
        ) : null}
        {stationsMissing ? (
          <div className="banner info">
            <Icon name="info" />
            <div>
              <b>{tr("state.model.t")}</b>
              {tr("air.missingStations")}
            </div>
          </div>
        ) : null}
        {c.breakdown.chosen.pm25 !== null ? (
          <div className="card" style={{ padding: "var(--s4) var(--s5)", display: "grid", justifyItems: "start", gap: "var(--s3)" }}>
            <MainAqi pm25={c.breakdown.chosen.pm25} lang={lang} onOpen={how.openHow}>
              {c.breakdown.naqi ? <Band band={c.breakdown.naqi.category as BandKey} lang={lang} /> : null}
            </MainAqi>
            <SourceChips breakdown={c.breakdown} lang={lang} now={new Date(c.generatedAt)} onOpen={how.openHow} />
            <HowLink lang={lang} onOpen={how.openHow} />
          </div>
        ) : (
          <>
            <SourceChips breakdown={c.breakdown} lang={lang} now={new Date(c.generatedAt)} onOpen={how.openHow} />
            <HowLink lang={lang} onOpen={how.openHow} />
          </>
        )}
        <SourceList c={c} lang={lang} />
        <WhyLine lang={lang} onOpen={() => setWhy(true)} />
        <p className="help" style={{ margin: 0 }}>
          {tr("air.subIndex")}
        </p>
      </main>
      <div className="bottombar">
        <Link href={p.setupDone ? "/card" : "/setup"} className="btn primary block xl">
          {tr("air.cta")}
        </Link>
      </div>
      <Footer />
      <WhySheet c={c} lang={lang} open={why} onClose={() => setWhy(false)} />
      <HowSheet compare={c} lang={lang} open={how.open} onClose={how.closeHow} />
    </div>
  );
}
