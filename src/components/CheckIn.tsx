"use client";
import { useMemo, useState } from "react";
import type { Lang, MessageKey } from "@/i18n";
import { t } from "@/i18n";
import { getEntry, recordCheckIn, streakOn, todayIst, useCheckIns, weekTotal } from "@/lib/client/checkin";
import type { AdviceSnapshot, Answers, QuestionId } from "@/lib/impact/checkin";
import { estimateAvoided, formatAvoided, questionsFor, CDC_N95_URL, CHEN_ZHAO_URL, EPA_CLEANERS_URL } from "@/lib/impact/checkin";
import { BERKELEY_EARTH_URL, UG_PER_CIGARETTE, WHO_HEALTH_URL } from "@/lib/impact/metaphor";
import { Icon } from "./Icon";

const Q_KEY: Record<QuestionId, MessageKey> = {
  windows: "checkin.q.windows",
  purifier: "checkin.q.purifier",
  mask: "checkin.q.mask",
  shift: "checkin.q.shift",
  indoors: "checkin.q.indoors",
  incense: "checkin.q.incense",
};

function ResultView({ lang, dateIst, avoided, followedSome, elder }: { lang: Lang; dateIst: string; avoided: number; followedSome: boolean; elder?: boolean }) {
  const n = formatAvoided(avoided);
  const headline = !followedSome ? t(lang, "checkin.resultNone") : avoided >= 0.5 ? t(lang, "checkin.result", { n }) : t(lang, "checkin.resultSmall");
  const streak = streakOn(dateIst);
  const week = formatAvoided(weekTotal(dateIst));
  return (
    <div className="checkin-res">
      <div className="headline" style={elder ? { fontSize: 26 } : undefined}>
        {headline}
      </div>
      {followedSome ? (
        <div className="meta">
          {streak > 1 ? t(lang, "checkin.streak", { n: streak }) : null}
          {streak > 1 ? " · " : null}
          {t(lang, "checkin.week", { n: week })}
        </div>
      ) : (
        <div className="checkin-warn">
          <Icon name="info" />
          <div>
            <p>
              {t(lang, "checkin.warn")}{" "}
              <a href={WHO_HEALTH_URL} target="_blank" rel="noopener noreferrer">
                WHO
              </a>
            </p>
            <p className="next">{t(lang, "checkin.warnNext")}</p>
          </div>
        </div>
      )}
      <p className="help">{t(lang, "checkin.notMedical")}</p>
      <HowEstimate lang={lang} />
    </div>
  );
}

function HowEstimate({ lang }: { lang: Lang }) {
  return (
    <details className="how-disc" style={{ marginTop: "var(--s4)" }}>
      <summary>{t(lang, "checkin.howTitle")}</summary>
      <ul className="how-bullets">
        <li>{t(lang, "checkin.how1")}</li>
        <li>
          {t(lang, "checkin.how2")}{" "}
          <a href={CHEN_ZHAO_URL} target="_blank" rel="noopener noreferrer">
            Chen & Zhao 2011
          </a>
        </li>
        <li>
          {t(lang, "checkin.how3")}{" "}
          <a href={EPA_CLEANERS_URL} target="_blank" rel="noopener noreferrer">
            EPA
          </a>
        </li>
        <li>
          {t(lang, "checkin.how4")}{" "}
          <a href={CDC_N95_URL} target="_blank" rel="noopener noreferrer">
            NIOSH / CDC
          </a>
        </li>
        <li>{t(lang, "checkin.how5")}</li>
        <li>
          {t(lang, "checkin.how6", { ug: UG_PER_CIGARETTE })}{" "}
          <a href={BERKELEY_EARTH_URL} target="_blank" rel="noopener noreferrer">
            Berkeley Earth
          </a>
        </li>
      </ul>
    </details>
  );
}

export function CheckInCard({ advice, lang, elder }: { advice: AdviceSnapshot; lang: Lang; elder?: boolean }) {
  const qs = useMemo(() => questionsFor(advice), [advice]);
  const dateIst = todayIst();
  const store = useCheckIns();
  const saved = getEntry(dateIst, store);
  const [draft, setDraft] = useState<Answers>({});
  if (qs.length === 0) return null;

  const answers = saved?.answers ?? draft;
  const step = saved ? qs.length : qs.filter((id) => answers[id] !== undefined).length;
  const done = Boolean(saved) || step >= qs.length;
  const q = !done ? qs[step] : null;

  const choose = (yes: boolean) => {
    if (!q) return;
    const next = { ...answers, [q]: yes };
    setDraft(next);
    if (step + 1 >= qs.length) recordCheckIn(dateIst, advice, next);
  };

  const dose = saved ? estimateAvoided(advice, saved.answers) : null;

  return (
    <section className="checkin" aria-labelledby="checkin-h">
      <h2 id="checkin-h">{t(lang, "checkin.title")}</h2>
      {!done ? <p className="sub help">{t(lang, "checkin.sub")}</p> : null}
      {q ? (
        <>
          <p className="checkin-q">{t(lang, Q_KEY[q])}</p>
          <div className="checkin-yn">
            <button type="button" className="btn primary" onClick={() => choose(true)}>
              {t(lang, "checkin.yes")}
            </button>
            <button type="button" className="btn secondary" onClick={() => choose(false)}>
              {t(lang, "checkin.no")}
            </button>
          </div>
          <p className="checkin-prog">{t(lang, "checkin.progress", { n: step + 1, total: qs.length })}</p>
        </>
      ) : dose ? (
        <ResultView lang={lang} dateIst={dateIst} avoided={dose.avoidedCigarettes} followedSome={dose.followedSome} elder={elder} />
      ) : null}
    </section>
  );
}
