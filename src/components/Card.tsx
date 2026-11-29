"use client";
import type { Lang } from "@/i18n";
import { t } from "@/i18n";
import type { CardCopy, RowKey } from "@/lib/copy/card";
import type { Decision } from "@/lib/decision/types";
import { ImpactLine } from "./ImpactLine";
import { Icon, type IconName } from "./Icon";
import { BAND_RANK } from "./ui";

export const ROW_ICON: Record<RowKey, IconName> = { walk: "walk", windows: "window", purifier: "purifier", mask: "mask" };

export function DecisionCard({ card, decision, h1 = false }: { card: CardCopy; decision: Decision; h1?: boolean }) {
  const H = h1 ? "h1" : "h2";
  const w = decision.band === "unknown" ? 0 : BAND_RANK[decision.band];
  return (
    <article className="dcard" lang={card.lang} aria-label={card.situation}>
      <div className={`head wash w${w || 1}`} style={{ paddingBottom: "var(--s5)" }}>
        <div className="hello">{card.hello}</div>
        <H style={{ fontSize: 30 }}>{card.situation}</H>
        {card.common ? (
          <div className="small" style={{ marginTop: "var(--s2)", color: "var(--ink2)", fontWeight: 700 }}>
            {card.common}
          </div>
        ) : null}
        {decision.pm25Used !== null ? <ImpactLine pm25={decision.pm25Used} lang={card.lang} basedOn24h={decision.basedOn24h} /> : null}
      </div>
      <div className="rows" style={{ paddingBottom: "var(--s5)" }}>
        {card.rows.map((r) => (
          <div className="verbrow" key={r.key}>
            <div className="ico">
              <Icon name={ROW_ICON[r.key]} />
            </div>
            <div>
              <div className="lab">{r.label}</div>
              <div className="verdict">{r.verdict}</div>
              <div className="why1">{r.why}</div>
              {r.detail ? (
                r.key === "walk" ? (
                  decision.walk.windowStartIst ? (
                    <div className="winchip">
                      <Icon name="clock" size={18} />
                      {r.detail}
                    </div>
                  ) : (
                    <div className="later">{r.detail}</div>
                  )
                ) : (
                  <div className="impact">
                    <Icon name="check" size={18} sw={2.6} />
                    {r.detail}
                  </div>
                )
              ) : null}
            </div>
          </div>
        ))}
      </div>
      {card.myth ? <Myth lang={card.lang} myth={card.myth} /> : null}
    </article>
  );
}

export function Myth({ lang, myth }: { lang: Lang; myth: { myth: string; fact: string } }) {
  return (
    <div className="myth" style={{ margin: "0 var(--s5) var(--s5)", boxShadow: "none", background: "var(--sunken)" }}>
      <div className="m">
        <Icon name="x" />
        <div>
          <span className="tag">{t(lang, "card.myth.label")}</span>
          <br />
          {myth.myth}
        </div>
      </div>
      <div className="f">
        <Icon name="check" />
        <div>
          <span className="tag">{t(lang, "card.fact.label")}</span>
          <br />
          {myth.fact}
        </div>
      </div>
    </div>
  );
}

/** Elder layout (A++): bigger icons and verdicts, one reason each. */
export function ElderCard({ card }: { card: CardCopy }) {
  const H = "h1";
  return (
    <div className="stack" style={{ gap: "var(--s6)" }} lang={card.lang}>
      <H style={{ fontSize: 38, lineHeight: 1.25 }}>{card.situation}</H>
      {card.rel ? (
        <div className="relline">
          <Icon name="smoke" size={28} />
          <div>
            <b style={{ fontSize: 22 }}>{card.rel.cigLabel}</b>
            <small style={{ fontSize: 16 }}>{card.rel.whoLabel}</small>
          </div>
        </div>
      ) : null}
      {card.rows.map((r) => (
        <div className="erow" key={r.key}>
          <div className="ico">
            <Icon name={ROW_ICON[r.key]} size={40} />
          </div>
          <div>
            <div className="lab">{r.label}</div>
            <div className="verdict">{r.verdict}</div>
            <div style={{ font: "400 20px/1.4 var(--f-text)", color: "var(--ink2)", marginTop: 4 }}>{r.why}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

/** Compact group card (family view, 15a). */
export function GroupCard({ card, decision, kicker }: { card: CardCopy; decision: Decision; kicker: string }) {
  const w = decision.band === "unknown" ? 1 : BAND_RANK[decision.band];
  const walk = card.rows.find((r) => r.key === "walk");
  return (
    <div className="gcard" lang={card.lang}>
      <div className={`wash w${w}`} style={{ padding: "var(--s5) var(--s5) var(--s4)" }}>
        <div className="kicker">{kicker}</div>
        <h2 style={{ marginTop: "var(--s2)" }}>{card.situation}</h2>
      </div>
      <div className="stack" style={{ gap: "var(--s4)", padding: "var(--s4) var(--s5) var(--s5)" }}>
        {card.rows.map((r) => (
          <div key={r.key} style={{ display: "flex", gap: "var(--s3)", alignItems: "center" }}>
            <Icon name={ROW_ICON[r.key]} />
            <span className="b" style={{ fontSize: "var(--fs-body)" }}>
              {r.label}
            </span>
            <span style={{ marginLeft: "auto", font: "600 22px/1.2 var(--f-display)", textAlign: "right" }}>{r.verdict}</span>
          </div>
        ))}
        {walk?.detail && decision.walk.windowStartIst ? (
          <div className="winchip" style={{ alignSelf: "flex-start", marginTop: 0 }}>
            <Icon name="clock" size={18} />
            {walk.detail}
          </div>
        ) : null}
      </div>
    </div>
  );
}
