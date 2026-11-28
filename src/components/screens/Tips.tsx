"use client";
import Link from "next/link";
import { useState } from "react";
import { formatRange, type MessageKey } from "@/i18n";
import type { Tip, TipId } from "@/lib/copy/tips";
import { useBundle } from "@/lib/client/api";
import { useT } from "@/lib/client/i18n";
import { useProfile } from "@/lib/client/profile";
import { Icon, type IconName } from "../Icon";
import { AppBar, Footer, Loading, Sheet, SheetRow, StateScreen } from "../ui";
import { ErrorState } from "./states";

const TIP_ICON: Record<TipId, IconName> = { ride: "users", burn: "warn", errands: "sun", purifier: "purifier", mop: "home", cook: "wind" };

function Meter({ level }: { level: "high" | "medium" }) {
  return (
    <span className="meter3" aria-hidden="true">
      <i className="on" />
      <i className="on" />
      <i className={level === "high" ? "on" : ""} />
    </span>
  );
}

export function TipsScreen() {
  const { lang, tr } = useT();
  const [p, , hydrated] = useProfile();
  const [retry, setRetry] = useState(0);
  const [open, setOpen] = useState<Tip | null>(null);
  const load = useBundle(p, p.lang, hydrated, retry);
  const bar = <AppBar back="/card" title={tr("tips.title")} />;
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
  const { decision, tips } = load.data;
  const w = decision.walk;
  const range = w.windowStartIst && w.windowEndIst ? formatRange(lang, w.windowStartIst, w.windowEndIst) : null;
  const vars = { start: range?.start ?? "", end: range?.end ?? "", pct: w.cleanerPct ?? 0 };
  const k = (id: TipId, f: "t" | "s" | "how" | "impact" | "works") => tr(`tip.${id}.${f}` as MessageKey, vars);
  const groups: ["routines" | "indoor", "tips.routines" | "tips.indoor"][] = [
    ["routines", "tips.routines"],
    ["indoor", "tips.indoor"],
  ];
  return (
    <div className="screen">
      {bar}
      <main id="main" className="page" style={{ gap: "var(--s5)", paddingTop: "var(--s3)" }}>
        <div>
          {decision.band !== "unknown" && decision.pm25Used !== null ? <div className="kicker">{tr("tips.kicker", { band: tr(`band.${decision.band}`), pm: Math.round(decision.pm25Used) })}</div> : null}
          <h1 className="xlh" style={{ fontSize: 34, marginTop: "var(--s2)" }}>
            {tr("tips.heading")}
          </h1>
        </div>
        {groups.map(([g, label]) => {
          const list = tips.filter((x) => x.group === g);
          if (list.length === 0) return null;
          return (
            <section key={g} aria-labelledby={`g-${g}`}>
              <h2 className="group-h" id={`g-${g}`}>
                {tr(label)}
              </h2>
              <ul className="stack" style={{ gap: "var(--s3)", listStyle: "none", padding: 0, margin: 0 }}>
                {list.map((tip) => (
                  <li key={tip.id}>
                    <button type="button" className="tipcard" onClick={() => setOpen(tip)} aria-haspopup="dialog">
                      <div className="ti">
                        <Icon name={TIP_ICON[tip.id]} />
                      </div>
                      <div>
                        <div className="t">{k(tip.id, "t")}</div>
                        <div className="s">{k(tip.id, "s")}</div>
                        <div className="impact">
                          <Meter level={tip.impact} />
                          {tr(tip.impact === "high" ? "tips.high" : "tips.medium")}
                        </div>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
        <p className="help">{tr("tips.foot")}</p>
      </main>
      <Footer />
      <Sheet open={open !== null} onClose={() => setOpen(null)} label={open ? k(open.id, "t") : ""}>
        {open ? (
          <>
            <h2 style={{ marginBottom: "var(--s5)", paddingRight: 56 }}>{k(open.id, "t")}</h2>
            <div className="stack" style={{ gap: "var(--s5)" }}>
              <SheetRow icon="home" title={tr("tips.how")}>
                {k(open.id, "how")}
              </SheetRow>
              <SheetRow icon="chart" title={tr("tips.impact")}>
                {k(open.id, "impact")}
              </SheetRow>
              <SheetRow icon="info" title={tr("tips.works")}>
                {k(open.id, "works")}
              </SheetRow>
              <SheetRow icon="link" title={tr("tips.source")}>
                <a href={open.source.url} target="_blank" rel="noopener noreferrer" className="link">
                  {open.source.label}
                </a>
              </SheetRow>
            </div>
            <button type="button" className="btn primary block xl" style={{ marginTop: "var(--s6)" }} onClick={() => setOpen(null)}>
              {tr("tips.gotIt")}
            </button>
          </>
        ) : null}
      </Sheet>
    </div>
  );
}
