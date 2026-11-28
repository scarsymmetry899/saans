"use client";
import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import { formatTime, LANG_NAMES } from "@/i18n";
import type { AgeBand, Condition } from "@/lib/decision/types";
import { useT } from "@/lib/client/i18n";
import { useProfile, type Profile } from "@/lib/client/profile";
import { cleanText } from "@/lib/validation";
import { AreaPicker } from "../AreaPicker";
import { Icon } from "../Icon";
import { Seg } from "../ui";

const AGES: AgeBand[] = ["50-59", "60-69", "70-79", "80+"];
const CONDS: Condition[] = ["asthma", "copd", "heart", "diabetes", "other-respiratory", "none"];
const ROOMS: Profile["room"][] = ["bedroom", "living", "whole-home", "unsure"];

function DefRow({ label, value, editLabel, children }: { label: string; value: string; editLabel: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="stack" style={{ gap: "var(--s2)" }}>
      <div className="defrow">
        <span className="small" style={{ color: "var(--ink2)" }}>
          {label}
        </span>
        <span className="v">{value}</span>
        <button type="button" className="ed" aria-expanded={open} onClick={() => setOpen((o) => !o)} style={{ minHeight: 44 }}>
          <Icon name="edit" size={18} /> {editLabel}
        </button>
      </div>
      {open ? children : null}
    </div>
  );
}

export function SetupScreen() {
  const { lang, tr } = useT();
  const router = useRouter();
  const [p, update] = useProfile();
  const [step, setStep] = useState(1);
  const [nameErr, setNameErr] = useState(false);
  const headRef = useRef<HTMLHeadingElement>(null);
  const nameId = useId();
  const timeId = useId();

  const go = (n: number) => {
    setStep(n);
    window.scrollTo({ top: 0 });
    requestAnimationFrame(() => headRef.current?.focus());
  };
  const next = () => {
    if (step === 1 && !p.area) return;
    if (step === 2) {
      const n = cleanText(p.name);
      if (n.length > 40) return setNameErr(true);
      update({ name: n });
    }
    if (step < 3) return go(step + 1);
    update({ setupDone: true });
    router.push("/card");
  };
  const toggleCond = (c: Condition) => {
    if (c === "none") return update({ conditions: ["none"] });
    const cur = p.conditions.filter((x) => x !== "none");
    const nextC = cur.includes(c) ? cur.filter((x) => x !== c) : [...cur, c];
    update({ conditions: nextC.length ? nextC : ["none"] });
  };

  const titles = { 1: ["setup.area.title", "setup.area.sub"], 2: ["setup.who.title", "setup.who.sub"], 3: ["setup.day.title", "setup.day.sub"] } as const;
  const [tk, sk] = titles[step as 1 | 2 | 3];

  return (
    <div className="screen">
      <header className="appbar">
        <button type="button" className="iconbtn" aria-label={tr("a11y.back")} onClick={() => (step === 1 ? router.push("/air") : go(step - 1))}>
          <Icon name="back" />
        </button>
        <div className="grow apptitle">{tr("setup.step", { n: step })}</div>
        <div className="progress" style={{ gridTemplateColumns: "repeat(3,1fr)", width: 96 }} role="progressbar" aria-valuemin={1} aria-valuemax={3} aria-valuenow={step} aria-label={tr("setup.step", { n: step })}>
          {[1, 2, 3].map((i) => (
            <i key={i} className={i < step ? "done" : i === step ? "cur" : ""} />
          ))}
        </div>
      </header>
      <main id="main" className="page" style={{ gap: "var(--s7)", paddingTop: "var(--s6)" }}>
        <div>
          <h1 ref={headRef} tabIndex={-1} className="xlh" style={{ fontSize: 38, outline: "none" }}>
            {tr(tk)}
          </h1>
          <p className="sub" style={{ marginTop: "var(--s3)" }}>
            {tr(sk)}
          </p>
        </div>

        {step === 1 ? <AreaPicker value={p.area} onChange={(a) => update({ area: a })} chipLabel={tr("setup.area.nearby")} /> : null}

        {step === 2 ? (
          <div className="stack" style={{ gap: "var(--s6)" }}>
            <div>
              <label className="label" htmlFor={nameId}>
                {tr("setup.who.name")}
              </label>
              <div className={`input${nameErr ? " err" : ""}`}>
                <input
                  id={nameId}
                  value={p.name}
                  maxLength={60}
                  autoComplete="off"
                  placeholder={tr("setup.who.namePh")}
                  aria-invalid={nameErr}
                  aria-describedby={`${nameId}-h`}
                  onChange={(e) => {
                    setNameErr(false);
                    update({ name: e.target.value.slice(0, 60) });
                  }}
                />
              </div>
              <p className="help" id={`${nameId}-h`}>
                {tr("setup.who.nameHelp")}
              </p>
              {nameErr ? (
                <p className="fielderr" role="alert">
                  {tr("error.name")}
                </p>
              ) : null}
            </div>
            <div>
              <div className="label" id="age-l">
                {tr("setup.who.age")}
              </div>
              <Seg big label={tr("setup.who.age")} value={p.ageBand} onChange={(v) => update({ ageBand: v })} options={AGES.map((a) => ({ value: a, label: <span className="tn">{a.replace("-", "–")}</span> }))} />
            </div>
            <div>
              <div className="label">{tr("setup.who.language")}</div>
              <Seg big label={tr("setup.who.language")} value={p.lang} onChange={(v) => update({ lang: v })} options={(["hi", "te", "en"] as const).map((l) => ({ value: l, label: LANG_NAMES[l], lang: l }))} />
              <p className="help">{tr("setup.who.languageHelp")}</p>
            </div>
          </div>
        ) : null}

        {step === 3 ? (
          <div className="stack" style={{ gap: "var(--s6)" }}>
            <div className="stack" style={{ gap: "var(--s2)" }}>
              <div className="q">
                <span className="l">{tr("setup.day.walk")}</span>
                <Seg label={tr("setup.day.walk")} value={p.morningWalk} onChange={(v) => update({ morningWalk: v })} options={[{ value: "yes", label: tr("setup.yes") }, { value: "no", label: tr("setup.no") }]} />
              </div>
              {p.morningWalk === "yes" ? (
                <DefRow label={tr("setup.day.walkTime")} value={formatTime(lang, p.usualWalkTime)} editLabel={tr("profile.edit")}>
                  <div className="input">
                    <label htmlFor={timeId} className="sr-only">
                      {tr("setup.day.walkTime")}
                    </label>
                    <input id={timeId} type="time" step={900} value={p.usualWalkTime} onChange={(e) => /^\d{2}:\d{2}$/.test(e.target.value) && update({ usualWalkTime: e.target.value })} />
                  </div>
                </DefRow>
              ) : null}
            </div>
            <div className="stack" style={{ gap: "var(--s2)" }}>
              <div className="q">
                <span className="l">{tr("setup.day.purifier")}</span>
                <Seg label={tr("setup.day.purifier")} value={p.hasPurifier} onChange={(v) => update({ hasPurifier: v })} options={[{ value: "yes", label: tr("setup.yes") }, { value: "no", label: tr("setup.no") }]} />
              </div>
              {p.hasPurifier === "yes" ? (
                <DefRow label={tr("setup.day.room")} value={tr(`room.${p.room}`)} editLabel={tr("profile.edit")}>
                  <div className="chips" role="radiogroup" aria-label={tr("setup.day.room")}>
                    {ROOMS.map((r) => (
                      <button key={r} type="button" role="radio" aria-checked={p.room === r} className={`chip${p.room === r ? " sel" : ""}`} onClick={() => update({ room: r })}>
                        {p.room === r ? <Icon name="check" size={18} sw={2.6} /> : null}
                        {tr(`room.${r}`)}
                      </button>
                    ))}
                  </div>
                </DefRow>
              ) : null}
            </div>
            <div>
              <div className="label" id="health-l">
                {tr("setup.day.health")}
              </div>
              <div className="chips" role="group" aria-labelledby="health-l">
                {CONDS.map((c) => {
                  const sel = p.conditions.includes(c);
                  return (
                    <button key={c} type="button" aria-pressed={sel} className={`chip${sel ? " sel" : ""}`} onClick={() => toggleCond(c)}>
                      {sel ? <Icon name="check" size={18} sw={2.6} /> : null}
                      {tr(`cond.${c}`)}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : null}
      </main>
      <div className="bottombar">
        <button type="button" className="btn primary block xl" onClick={next} disabled={step === 1 && !p.area}>
          {step === 3 ? tr("setup.finish") : tr("setup.next")}
        </button>
      </div>
    </div>
  );
}
