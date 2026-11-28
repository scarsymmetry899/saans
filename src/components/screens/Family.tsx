"use client";
import Link from "next/link";
import { useState } from "react";
import { formatTime, LANG_NAMES } from "@/i18n";
import { bundleBody, postJson, useBundle } from "@/lib/client/api";
import { useT } from "@/lib/client/i18n";
import { useProfile } from "@/lib/client/profile";
import { useHealth, useLinkStatus } from "@/lib/client/telegram";
import { istHHMM } from "@/lib/time";
import { GroupCard } from "../Card";
import { DeliveryCard } from "../DeliveryCard";
import { Icon } from "../Icon";
import { AppBar, Loading } from "../ui";

export function FamilyScreen() {
  const { lang, tr } = useT();
  const [p, , hydrated] = useProfile();
  const [bump, setBump] = useState(0);
  const [busy, setBusy] = useState(false);
  const health = useHealth();
  const bundle = useBundle(p, p.lang, hydrated);
  const grp = useLinkStatus(p.links.group?.code, true, 5000, bump);
  const gv = grp.state === "ok" ? grp.view : null;
  const linked = gv?.status === "linked";
  const bar = <AppBar back="/status" title={tr("family.title")} />;
  if (bundle.state !== "ok")
    return (
      <div className="screen">
        {bar}
        <Loading label={tr("air.loading")} />
      </div>
    );
  const date = new Intl.DateTimeFormat(lang === "en" ? "en-IN" : `${lang}-IN`, { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Kolkata", numberingSystem: "latn" }).format(new Date());
  return (
    <div className="screen">
      {bar}
      <main id="main" className="page" style={{ gap: "var(--s5)", paddingTop: "var(--s3)" }}>
        <div>
          <div className="kicker">{tr("family.kicker")}</div>
          <h1 className="xlh" style={{ fontSize: 34, marginTop: "var(--s2)" }}>
            {tr("status.group")}
          </h1>
        </div>
        <GroupCard card={bundle.data.card} decision={bundle.data.decision} kicker={tr("family.card", { date })} />
        {gv ? (
          <DeliveryCard v={gv} who={tr("status.group")} sub={`Telegram · ${LANG_NAMES[gv.lang]}`} group />
        ) : (
          <p className="banner info">
            <Icon name="info" />
            <span>{tr("family.empty")}</span>
          </p>
        )}
        {gv?.deliveries[0] ? <p className="help">{tr("status.cardSent", { time: formatTime(lang, istHHMM(new Date(gv.deliveries[0].createdAt))) })}</p> : null}
      </main>
      <div className="bottombar" style={{ flexDirection: "column", alignItems: "stretch" }}>
        {linked && health?.telegram.send ? (
          <button
            type="button"
            className="btn primary block xl"
            disabled={busy}
            onClick={async () => {
              if (!p.links.group) return;
              setBusy(true);
              await postJson("/api/telegram/send", { ...bundleBody(p, p.lang), code: p.links.group.code });
              setBusy(false);
              setBump((b) => b + 1);
            }}
          >
            <Icon name="send" /> {busy ? tr("send.sending") : tr("family.send")}
          </button>
        ) : (
          <Link href="/send?to=group" className="btn primary block xl">
            <Icon name="link" /> {tr("send.makeLink")}
          </Link>
        )}
        <Link href="/neighbours" className="btn ghost block">
          <Icon name="users" />
          <span className="t">{tr("family.neighbours")}</span>
        </Link>
      </div>
    </div>
  );
}
