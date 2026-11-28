"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { formatTime, LANG_NAMES } from "@/i18n";
import { plainText } from "@/lib/copy/card";
import { postJson, useBundle } from "@/lib/client/api";
import { useT } from "@/lib/client/i18n";
import { useProfile } from "@/lib/client/profile";
import { copyText, useLinkStatus } from "@/lib/client/telegram";
import { istHHMM } from "@/lib/time";
import { DeliveryCard, deliveryState } from "../DeliveryCard";
import { Icon } from "../Icon";
import { AppBar, StateScreen, Toast } from "../ui";

export function StatusScreen() {
  const { lang, tr } = useT();
  const router = useRouter();
  const [p, update, hydrated] = useProfile();
  const [bump, setBump] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const dm = useLinkStatus(p.links.dm?.code, true, 5000, bump);
  const grp = useLinkStatus(p.links.group?.code, true, 5000, bump);
  const bundle = useBundle(p, p.lang, hydrated);
  const dv = dm.state === "ok" ? dm.view : null;
  const gv = grp.state === "ok" ? grp.view : null;
  const name = p.name || tr("card.profileNoName");
  const tm = (iso: string) => formatTime(lang, istHHMM(new Date(iso)));
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 2800);
    return () => clearTimeout(id);
  }, [toast]);

  const bar = <AppBar back="/card" />;
  if (hydrated && !p.links.dm && !p.links.group)
    return (
      <div className="screen">
        {bar}
        <StateScreen icon="send" tone="neutral" title={tr("send.title")} body={tr("send.helpDm", { name })}>
          <Link href="/send" className="btn primary block xl">
            <Icon name="link" /> {tr("send.makeLink")}
          </Link>
        </StateScreen>
      </div>
    );

  const dmState = deliveryState(dv);
  const cardText = bundle.state === "ok" ? plainText(bundle.data.card) : null;

  if (dmState === "failed" && dv) {
    return (
      <div className="screen">
        {bar}
        <main id="main" className="page" style={{ gap: "var(--s5)", paddingTop: "var(--s4)" }}>
          <h1 className="xlh" style={{ fontSize: 38 }}>
            {tr("status.notDelivered")}
          </h1>
          <DeliveryCard v={dv} who={name} sub={`Telegram · ${LANG_NAMES[dv.lang]}`} />
          <div className="banner err" role="alert">
            <Icon name="warn" />
            <div>
              <b>{tr("status.stoppedTitle")}</b>
              {tr("status.stoppedBody")}
            </div>
          </div>
        </main>
        <div className="bottombar" style={{ flexDirection: "column", alignItems: "stretch" }}>
          <button
            type="button"
            className="btn primary block xl"
            onClick={() => {
              const links = { ...p.links };
              delete links.dm;
              update({ links });
              router.push("/send");
            }}
          >
            <Icon name="link" /> {tr("status.newLink")}
          </button>
          <button type="button" className="btn ghost block" disabled={!cardText} onClick={async () => cardText && (await copyText(cardText)) && setToast(tr("send.textCopied"))}>
            <span className="t">{tr("send.copyText")}</span>
          </button>
        </div>
        <Toast text={toast} />
      </div>
    );
  }

  const lastCard = [dv, gv].flatMap((v) => v?.deliveries.filter((d) => d.kind === "card") ?? []).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  const lastNudge = dv?.deliveries.find((d) => d.kind === "nudge");
  const nudgeAfterCard = lastNudge && lastCard && lastNudge.createdAt > lastCard.createdAt;
  const cooldown = dv?.nextNudgeAt ?? null;
  const canNudge = dmState === "waiting" && !cooldown;

  return (
    <div className="screen">
      {bar}
      <main id="main" className="page" style={{ gap: "var(--s5)", paddingTop: "var(--s4)" }}>
        <div>
          <h1 className="xlh" style={{ fontSize: 38 }}>
            {nudgeAfterCard && lastNudge ? tr("status.reminderSent") : lastCard ? tr("status.sent", { time: tm(lastCard.createdAt) }) : tr("send.title")}
          </h1>
          <p className="sub" style={{ marginTop: "var(--s3)" }}>
            {nudgeAfterCard && lastNudge ? tr("status.reminderSub", { time: tm(lastNudge.createdAt) }) : tr("status.proof")}
          </p>
        </div>
        <div className="stack" style={{ gap: "var(--s3)" }}>
          {dv ? <DeliveryCard v={dv} who={name} sub={`Telegram · ${LANG_NAMES[dv.lang]}`} /> : null}
          {gv ? <DeliveryCard v={gv} who={tr("status.group")} sub={tr("family.kicker")} group /> : null}
        </div>
        {gv ? (
          <Link href="/family" className="disclose">
            <span style={{ display: "flex", gap: "var(--s3)", alignItems: "center" }}>
              <Icon name="users" />
              {tr("family.title")}
            </span>
            <Icon name="chev" />
          </Link>
        ) : null}
      </main>
      {dmState === "waiting" ? (
        <div className="bottombar" style={{ flexDirection: "column", alignItems: "stretch" }}>
          {canNudge ? (
            <button
              type="button"
              className="btn primary block xl"
              disabled={busy}
              onClick={async () => {
                if (!p.links.dm) return;
                setBusy(true);
                await postJson("/api/telegram/nudge", { code: p.links.dm.code, lang: p.lang });
                setBusy(false);
                setBump((b) => b + 1);
              }}
            >
              <Icon name="bell" /> {tr("status.remind")}
            </button>
          ) : (
            <button type="button" className="btn block xl" disabled aria-disabled="true">
              <Icon name="bell" /> {cooldown ? tr("status.nextReminder", { time: tm(cooldown) }) : tr("status.remind")}
            </button>
          )}
          <p className="help center" style={{ margin: 0 }}>
            {canNudge ? tr("status.remindRule") : tr("status.nextRule")}
          </p>
        </div>
      ) : null}
    </div>
  );
}
