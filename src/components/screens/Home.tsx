"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { buildCard } from "@/lib/copy/card";
import type { BandKey } from "@/lib/aqi";
import type { Decision } from "@/lib/decision/types";
import { postJson } from "@/lib/client/api";
import { cityArea } from "@/lib/client/geo";
import { useT } from "@/lib/client/i18n";
import { DEFAULT_PROFILE, engineProfile, useProfile } from "@/lib/client/profile";
import type { CompareResponse } from "@/lib/sources/compare";
import { AreaPicker } from "../AreaPicker";
import { HowSheet, MainAqi, SourceChips, useHowSheet } from "../How";
import { ImpactLine } from "../ImpactLine";
import { YourDay } from "../YourDay";
import { Icon, type IconName } from "../Icon";
import { Band, BrandBar, Footer } from "../ui";

function Preview({ lat, lon, city, label, profile, showDay = false }: { lat: number; lon: number; city?: string; label: string; profile: ReturnType<typeof engineProfile>; showDay?: boolean }) {
  const { lang, tr } = useT();
  const [d, setD] = useState<Decision | null>(null);
  const [air, setAir] = useState<CompareResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const how = useHowSheet();
  const profileKey = JSON.stringify(profile);
  useEffect(() => {
    let live = true;
    const qs = new URLSearchParams({ lat: String(lat), lon: String(lon), ...(city ? { city } : {}) });
    const prof = JSON.parse(profileKey) as typeof profile;
    Promise.all([
      fetch(`/api/air?${qs}`).then((r) => (r.ok ? (r.json() as Promise<CompareResponse>) : null)),
      postJson<{ decision: Decision }>("/api/decide", { lat, lon, city, profile: prof }),
    ]).then(([a, r]) => {
      if (!live) return;
      if (a && a.sources.length) setAir(a);
      if (r.ok && r.data.decision.band !== "unknown") {
        setD(r.data.decision);
        setFailed(false);
      } else if (!a) setFailed(true);
    });
    return () => {
      live = false;
    };
  }, [lat, lon, city, profileKey]);
  if (failed) return null;
  const card = d ? buildCard(d, lang) : null;
  const pm = d?.pm25Used ?? air?.breakdown.chosen.pm25 ?? air?.action.pm25 ?? null;
  return (
    <>
      <section className="card" aria-live="polite" aria-busy={!d && !air} style={{ padding: "var(--s4) var(--s5)" }}>
        <div style={{ display: "grid", gridTemplateColumns: "120px 1fr", gap: "var(--s4)", alignItems: "center" }}>
          <div className="stack" style={{ alignItems: "center", gap: "var(--s2)" }}>
            {pm !== null ? (
              <MainAqi pm25={pm} lang={lang} onOpen={how.openHow}>
                {d && d.band !== "unknown" ? <Band band={d.band} lang={lang} /> : air?.breakdown.naqi ? <Band band={air.breakdown.naqi.category as BandKey} lang={lang} /> : null}
              </MainAqi>
            ) : (
              <>
                <div className="skel" style={{ font: "600 60px/1 var(--f-num)", letterSpacing: "-.04em" }}>
                  <span className="tn">000</span>
                </div>
                <div className="small muted" style={{ marginTop: -4 }}>
                  µg/m³ PM2.5
                </div>
              </>
            )}
          </div>
          <div className="stack" style={{ gap: "var(--s3)" }}>
            <div className="kicker">{tr("home.preview", { city: label })}</div>
            {card ? (
              <div className="stack" style={{ gap: 4, font: "600 19px/1.25 var(--f-display)" }}>
                {card.rows.slice(0, 3).map((r) => (
                  <span key={r.key}>
                    {r.label} · {r.verdict.toLowerCase()}
                  </span>
                ))}
              </div>
            ) : (
              <span className="small muted">{tr("home.previewLoading")}</span>
            )}
          </div>
        </div>
        {air ? (
          <>
            <SourceChips breakdown={air.breakdown} lang={lang} now={new Date(air.generatedAt)} onOpen={how.openHow} />
            {pm !== null ? <ImpactLine pm25={pm} lang={lang} basedOn24h={Boolean(d?.basedOn24h || air.breakdown.pick.rule === "average24h")} /> : null}
          </>
        ) : null}
      </section>
      {showDay && card && card.day.length ? <YourDay day={card.day} details={d?.activities} /> : null}
      {air ? <HowSheet compare={air} lang={lang} open={how.open} onClose={how.closeHow} /> : null}
    </>
  );
}

const BENEFITS: [IconName, "home.benefit1" | "home.benefit2" | "home.benefit3"][] = [
  ["check", "home.benefit1"],
  ["globe", "home.benefit2"],
  ["shield", "home.benefit3"],
];

export function HomeScreen() {
  const { tr } = useT();
  const router = useRouter();
  const [p, update, hydrated] = useProfile();
  const area = p.area ?? cityArea("delhi")!;
  return (
    <div className="screen">
      <BrandBar />
      <main id="main" className="page" style={{ gap: "var(--s6)", paddingTop: "var(--s4)" }}>
        <div>
          <h1 className="xlh" style={{ fontSize: 40 }}>
            {tr("home.title")}
          </h1>
          <p className="sub" style={{ marginTop: "var(--s3)" }}>
            {tr("home.sub")}
          </p>
        </div>
        {hydrated ? <Preview lat={area.lat} lon={area.lon} city={area.city} label={area.label} profile={engineProfile(p.setupDone ? p : DEFAULT_PROFILE)} showDay={p.setupDone} /> : null}
        <div className="benefits">
          {BENEFITS.map(([ic, k]) => (
            <div key={k}>
              <div className="bi">
                <Icon name={ic} />
              </div>
              {tr(k)}
            </div>
          ))}
        </div>
        <div className="stack" style={{ gap: "var(--s4)" }}>
          <AreaPicker value={area} onChange={(a) => update({ area: a })} showLocate={false} />
          <button
            type="button"
            className="btn primary block xl"
            onClick={() => {
              update({ area });
              router.push("/air");
            }}
          >
            {tr("home.cta")}
          </button>
          <AreaPickerLocate />
          {p.setupDone && p.area ? (
            <Link href="/card" className="btn secondary block">
              <Icon name="user" />
              {tr("home.resume", { name: p.name || tr("card.profileNoName") })}
            </Link>
          ) : null}
          <p className="help center" style={{ margin: 0 }}>
            {tr("home.footnote")}
          </p>
        </div>
      </main>
      <Footer />
    </div>
  );
}

function AreaPickerLocate() {
  const { tr } = useT();
  const router = useRouter();
  const [, update] = useProfile();
  const [state, setState] = useState<"idle" | "busy" | "denied">("idle");
  return (
    <div>
      <button
        type="button"
        className="btn ghost block"
        disabled={state === "busy"}
        onClick={async () => {
          setState("busy");
          try {
            const { locate } = await import("@/lib/client/geo");
            update({ area: await locate(tr("home.useLocation")) });
            router.push("/air");
          } catch {
            setState("denied");
          }
        }}
      >
        <Icon name="pin" />
        <span className="t">{state === "busy" ? tr("home.locating") : tr("home.useLocation")}</span>
      </button>
      {state === "denied" ? (
        <p className="help center" role="alert">
          {tr("home.locationDenied")}
        </p>
      ) : null}
    </div>
  );
}
