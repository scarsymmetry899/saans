"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { formatTime, LANG_NAMES, t, type Lang } from "@/i18n";
import { voiceScript } from "@/lib/copy/card";
import { useBundle, type Bundle } from "@/lib/client/api";
import { useT } from "@/lib/client/i18n";
import { useProfile } from "@/lib/client/profile";
import { useSpeech } from "@/lib/client/speech";
import { istHHMM } from "@/lib/time";
import { DecisionCard, ElderCard, ROW_ICON } from "../Card";
import { HowSheet, SourceChips, useHowSheet } from "../How";
import { Icon } from "../Icon";
import { ProfileSheet } from "../ProfileSheet";
import { YourDay } from "../YourDay";
import { CheckInCard } from "../CheckIn";
import { adviceFromDecision } from "@/lib/impact/checkin";
import { SourceList, WhyLine, WhySheet } from "../Sources";
import { AppBar, Footer, LangSeg, Loading, Seg, Sheet, SheetRow, Toast } from "../ui";
import { ErrorState } from "./states";

function basisLine(b: Bundle, lang: Lang): string | null {
  const s = b.compare.sources.find((x) => x.used);
  if (!s || s.pm25 === null || !s.observedAt) return null;
  const source = s.kind === "station" ? `${s.name}, ${s.where}` : s.name;
  return t(lang, "card.basis", { source, pm: Math.round(s.pm25), time: formatTime(lang, istHHMM(new Date(s.observedAt))) });
}

export function CardScreen() {
  const { tr, lang: uiLang } = useT();
  const router = useRouter();
  const [p, update, hydrated] = useProfile();
  const [cardLang, setCardLang] = useState<Lang | null>(null);
  const lang = cardLang ?? p.lang;
  const [retry, setRetry] = useState(0);
  const [sheet, setSheet] = useState<null | "why" | "sources" | "profile">(null);
  const [toast, setToast] = useState<string | null>(null);
  const speech = useSpeech();
  const how = useHowSheet();
  const load = useBundle(p, lang, hydrated, retry);

  useEffect(() => {
    if (hydrated && !p.area) router.replace("/");
    else if (hydrated && !p.setupDone) router.replace("/setup");
  }, [hydrated, p.area, p.setupDone, router]);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(id);
  }, [toast]);

  const langSeg = <LangSeg long value={lang} onChange={setCardLang} label={tr("a11y.cardLanguage")} />;
  const bar = <AppBar back="/air" right={langSeg} />;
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

  const b = load.data;
  const { card, decision } = b;
  const listen = () => {
    if (speech.speaking) return speech.stop();
    const r = speech.speak(voiceScript(card), lang);
    if (r.fallback) setToast(tr("card.listenNoVoice", { lang: LANG_NAMES[lang], fallback: "English" }));
  };
  const elder = p.textSize === 2;
  const basis = basisLine(b, uiLang);

  if (elder)
    return (
      <div className="screen">
        {bar}
        <main id="main" className="page" style={{ gap: "var(--s6)", paddingTop: "var(--s3)" }}>
          <div className="row between" style={{ gap: "var(--s3)" }}>
            <div className="b" style={{ fontSize: "var(--fs-sm)" }}>
              {tr("elder.textSize")}
            </div>
            <Seg
              label={tr("elder.textSize")}
              value={String(p.textSize) as "0" | "1" | "2"}
              onChange={(v) => update({ textSize: Number(v) as 0 | 1 | 2 })}
              options={[
                { value: "0", label: <span style={{ fontSize: 16 }}>A</span> },
                { value: "1", label: <span style={{ fontSize: 21 }}>A+</span> },
                { value: "2", label: <span style={{ fontSize: 27 }}>A++</span> },
              ]}
            />
          </div>
          {card.stale ? <p className="banner warn">{card.stale}</p> : null}
          <ElderCard card={card} />
          <YourDay day={card.day} details={decision.activities} elder />
          {adviceFromDecision(decision) ? <CheckInCard advice={adviceFromDecision(decision)!} lang={lang} elder /> : null}
          <SourceChips breakdown={b.compare.breakdown} lang={uiLang} now={new Date(b.compare.generatedAt)} onOpen={how.openHow} />
          <p className="help">{card.disclaimer}</p>
        </main>
        <div className="bottombar" style={{ background: "#fff", flexWrap: "wrap", gap: "var(--s3)" }}>
          <Link href="/send" className="btn primary block xxl" style={{ flex: 1 }}>
            <Icon name="send" /> <span lang={lang}>{tr("card.send")}</span>
          </Link>
          {speech.supported ? (
            <button type="button" className="btn secondary xxl" style={{ width: 88, flex: "none" }} aria-label={speech.speaking ? tr("card.stop") : tr("card.listen")} aria-pressed={speech.speaking} onClick={listen}>
              <Icon name={speech.speaking ? "pause" : "volume"} />
            </button>
          ) : null}
          <button type="button" className="btn ghost" style={{ flex: "1 1 100%" }} onClick={() => setSheet("profile")}>
            <Icon name="user" /> {p.name ? tr("card.profile", { name: p.name }) : tr("card.profileNoName")}
          </button>
        </div>
        <HowSheet compare={b.compare} lang={uiLang} open={how.open} onClose={how.closeHow} />
        <ProfileSheet open={sheet === "profile"} onClose={() => setSheet(null)} />
        <Toast text={toast} />
      </div>
    );

  return (
    <div className="screen can-wide">
      {bar}
      <main id="main" className="dskgrid">
        <section className="dsk-only stack" style={{ gap: "var(--s5)" }} aria-label={tr("air.title")}>
          <div>
            <div className="kicker">{p.area?.label}</div>
            <h2 className="xlh" style={{ fontSize: 40, marginTop: "var(--s2)" }}>
              {b.compare.sources.length > 1 ? tr("air.heading", { n: b.compare.sources.length }) : tr("air.headingOne")}
            </h2>
          </div>
          <SourceList c={b.compare} lang={uiLang} />
          <WhyLine lang={uiLang} onOpen={() => setSheet("sources")} />
        </section>
        <section className="page" style={{ gap: "var(--s5)", justifyContent: "flex-start", paddingTop: "var(--s3)" }}>
          {card.stale ? (
            <div className="banner warn" role="status">
              <Icon name="warn" />
              <div>{card.stale}</div>
            </div>
          ) : null}
          <DecisionCard card={card} decision={decision} h1 />
          <YourDay day={card.day} details={decision.activities} />
          {adviceFromDecision(decision) ? <CheckInCard advice={adviceFromDecision(decision)!} lang={lang} /> : null}
          <SourceChips breakdown={b.compare.breakdown} lang={uiLang} now={new Date(b.compare.generatedAt)} onOpen={how.openHow} />
          <div className="stack" style={{ gap: "var(--s3)" }}>
            <Link href="/tips" className="disclose">
              <span style={{ display: "flex", gap: "var(--s3)", alignItems: "center" }}>
                <Icon name="sun" />
                {tr("card.tips")}
              </span>
              <Icon name="chev" />
            </Link>
            <button type="button" className="disclose" onClick={() => setSheet("profile")}>
              <span style={{ display: "flex", gap: "var(--s3)", alignItems: "center" }}>
                <Icon name="user" />
                {p.name ? tr("card.profile", { name: p.name }) : tr("card.profileNoName")}
              </span>
              <Icon name="chev" />
            </button>
          </div>
          <div className="row" style={{ justifyContent: "center", gap: "var(--s2)", flexWrap: "wrap" }}>
            <button type="button" className="btn ghost" onClick={() => setSheet("why")}>
              <Icon name="info" />
              <span className="t">{tr("card.why")}</span>
            </button>
            {speech.supported ? (
              <button type="button" className="btn ghost" onClick={listen} aria-pressed={speech.speaking}>
                <Icon name={speech.speaking ? "pause" : "volume"} />
                <span className="t">{speech.speaking ? tr("card.stop") : tr("card.listen")}</span>
              </button>
            ) : null}
          </div>
          <div className="bottombar">
            <Link href="/send" className="btn primary block xl">
              <Icon name="send" /> {tr("card.send")}
            </Link>
          </div>
        </section>
      </main>
      <Footer />
      <Sheet open={sheet === "why"} onClose={() => setSheet(null)} label={tr("card.whyTitle")}>
        <h2 style={{ marginBottom: "var(--s5)", paddingRight: 56 }}>{tr("card.whyTitle")}</h2>
        <div className="stack" style={{ gap: "var(--s4)" }}>
          {(["walk", "windows", "purifier", "mask"] as const).map((k) => (
            <SheetRow key={k} icon={ROW_ICON[k]} title={tr(`card.lab.${k}`)}>
              {tr(`card.whyBody.${k}`)}
            </SheetRow>
          ))}
        </div>
        <p className="help" style={{ marginTop: "var(--s5)" }}>
          {basis ? `${basis} ` : ""}
          {tr("card.disclaimer")}
        </p>
        <p className="help">{tr(card.via === "gemini" ? "card.via.gemini" : "card.via.fallback")}</p>
      </Sheet>
      <WhySheet c={b.compare} lang={uiLang} open={sheet === "sources"} onClose={() => setSheet(null)} />
      <HowSheet compare={b.compare} lang={uiLang} open={how.open} onClose={how.closeHow} />
      <ProfileSheet open={sheet === "profile"} onClose={() => setSheet(null)} />
      <Toast text={toast} />
    </div>
  );
}
