"use client";
import { useEffect, useState } from "react";
import { formatTime, t } from "@/i18n";
import { buildCard, plainText } from "@/lib/copy/card";
import { useBundle } from "@/lib/client/api";
import { useT } from "@/lib/client/i18n";
import { useProfile } from "@/lib/client/profile";
import { shareOrCopy } from "@/lib/client/telegram";
import { istHHMM } from "@/lib/time";
import { ROW_ICON } from "../Card";
import { Icon } from "../Icon";
import { AppBar, Badge, Band, BAND_RANK, Loading, Toast } from "../ui";

/** Bilingual neighbour card: the parent's language big, the site language small. No names. */
export function NeighboursScreen() {
  const { lang, tr } = useT();
  const [p, , hydrated] = useProfile();
  const [toast, setToast] = useState<string | null>(null);
  const bundle = useBundle(p, p.lang, hydrated);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 2800);
    return () => clearTimeout(id);
  }, [toast]);
  const bar = <AppBar back="/family" title={tr("community.title")} />;
  if (bundle.state !== "ok" || bundle.data.decision.band === "unknown")
    return (
      <div className="screen">
        {bar}
        <Loading label={tr("air.loading")} />
      </div>
    );
  const { decision, compare } = bundle.data;
  const main = buildCard(decision, p.lang);
  const second = p.lang === lang ? (lang === "en" ? null : buildCard(decision, "en")) : buildCard(decision, lang);
  const used = compare.sources.find((s) => s.used);
  const band = decision.band as Exclude<typeof decision.band, "unknown">;
  const date = new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Kolkata" }).format(new Date());
  const text = `${p.area?.label ?? ""} · ${date}\n${plainText({ ...main, hello: "Saans" })}`;
  return (
    <div className="screen">
      {bar}
      <main id="main" className="page" style={{ gap: "var(--s5)", paddingTop: "var(--s3)" }}>
        <div>
          <h1 className="xlh" style={{ fontSize: 34 }}>
            {tr("community.heading")}
          </h1>
          <p className="sub" style={{ marginTop: "var(--s2)" }}>
            {tr("community.sub")}
          </p>
        </div>
        <div className="gcard" style={{ boxShadow: "var(--sh-3)" }}>
          <div className={`wash w${BAND_RANK[band]}`} style={{ padding: "var(--s5)" }}>
            <div className="kicker">
              {p.area?.label} · {date}
            </div>
            {used?.observedAt ? (
              <div style={{ marginTop: "var(--s2)" }}>
                <Badge kind={used.stale ? "stale" : "fresh"} icon={used.stale ? "clock" : "check"}>
                  {used.name} {formatTime(lang, istHHMM(new Date(used.observedAt)))}
                </Badge>
              </div>
            ) : null}
            <div className="stack" style={{ alignItems: "center", gap: "var(--s3)", marginTop: "var(--s4)" }}>
              <div style={{ font: "600 56px/1 var(--f-num)", letterSpacing: "-.04em" }}>
                <span className="tn">{Math.round(decision.pm25Used ?? 0)}</span>
              </div>
              <div className="small muted">µg/m³ · PM2.5</div>
              <Band band={band} lang={p.lang} size="lg" />
            </div>
          </div>
          <div className="stack" style={{ gap: "var(--s4)", padding: "var(--s5)" }}>
            {main.rows.map((r, i) => (
              <div key={r.key} style={{ display: "grid", gridTemplateColumns: "44px 1fr", gap: "var(--s4)", alignItems: "center" }}>
                <div className="ic-t" style={{ width: 44, height: 44, borderRadius: 14, background: "var(--surface)", boxShadow: "var(--sh-1)", display: "grid", placeItems: "center" }}>
                  <Icon name={ROW_ICON[r.key]} />
                </div>
                <div>
                  <div style={{ font: "600 24px/1.25 var(--f-display)" }} lang={p.lang}>
                    {r.label} · {r.verdict}
                  </div>
                  {second ? (
                    <div className="small" style={{ color: "var(--ink2)" }} lang={second.lang}>
                      {second.rows[i]!.label} · {second.rows[i]!.verdict}
                    </div>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
          <div className="small muted" style={{ padding: "0 var(--s5) var(--s5)" }}>
            {t(lang, "community.foot")}
          </div>
        </div>
      </main>
      <div className="bottombar" style={{ flexDirection: "column", alignItems: "stretch" }}>
        <button type="button" className="btn primary block xl" onClick={async () => (await shareOrCopy(text)) === "copied" && setToast(tr("community.copied"))}>
          <Icon name="send" /> {tr("community.share")}
        </button>
      </div>
      <Toast text={toast} />
    </div>
  );
}
