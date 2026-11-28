"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { LANG_NAMES } from "@/i18n";
import { plainText } from "@/lib/copy/card";
import { bundleBody, postJson, useBundle } from "@/lib/client/api";
import { useT } from "@/lib/client/i18n";
import { useProfile, type SavedLink } from "@/lib/client/profile";
import { copyText, shareOrCopy, useHealth, useLinkStatus } from "@/lib/client/telegram";
import { Icon } from "../Icon";
import { Qr } from "../Qr";
import { AppBar, Loading, StateScreen, Toast } from "../ui";

type Dest = "dm" | "group";

export function SendScreen() {
  const { tr } = useT();
  const router = useRouter();
  const params = useSearchParams();
  const [p, update, hydrated] = useProfile();
  const [dest, setDest] = useState<Dest>(params.get("to") === "group" ? "group" : "dm");
  const [toast, setToast] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const health = useHealth();
  const bundle = useBundle(p, p.lang, hydrated);
  const saved = p.links[dest];
  const fresh = saved && new Date(saved.expiresAt) > new Date() ? saved : undefined;
  const status = useLinkStatus(saved?.code, true, 3000);
  const creating = useRef(false);
  const name = p.name || tr("card.profileNoName");
  const enabled = health?.telegram.send === true;

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 2800);
    return () => clearTimeout(id);
  }, [toast]);

  const makeLink = useCallback(async () => {
    if (creating.current) return;
    creating.current = true;
    setErr(null);
    const r = await postJson<SavedLink & { error?: string }>("/api/telegram/link", { destination: dest, lang: p.lang });
    creating.current = false;
    if (r.ok) update({ links: { ...p.links, [dest]: { code: r.data.code, url: r.data.url, expiresAt: r.data.expiresAt } } });
    else setErr(r.status === 429 ? "rate" : "fail");
  }, [dest, p.lang, p.links, update]);

  const view = status.state === "ok" ? status.view : null;
  const linked = view?.status === "linked";
  const revoked = view?.status === "revoked" || status.state === "missing";
  const expired = view?.expired === true;

  useEffect(() => {
    if (!enabled || !hydrated) return;
    if (!saved || revoked) {
      const id = setTimeout(makeLink, 0);
      return () => clearTimeout(id);
    }
  }, [enabled, hydrated, saved, revoked, makeLink]);

  const tabs = (
    <div className="seg" role="tablist" aria-label={tr("send.title")} style={{ alignSelf: "center" }}>
      {(["dm", "group"] as const).map((d) => (
        <button key={d} type="button" role="tab" aria-selected={dest === d} className={dest === d ? "on" : ""} onClick={() => setDest(d)}>
          <Icon name={d === "dm" ? "user" : "users"} size={20} /> {tr(d === "dm" ? "send.parent" : "send.group")}
        </button>
      ))}
    </div>
  );
  const bar = <AppBar back="/card" />;
  const cardText = bundle.state === "ok" ? plainText(bundle.data.card) : null;

  if (!hydrated || health === undefined)
    return (
      <div className="screen">
        {bar}
        <Loading label={tr("air.loading")} />
      </div>
    );

  if (!enabled)
    return (
      <div className="screen">
        {bar}
        <main id="main" className="page" style={{ gap: "var(--s6)", paddingTop: "var(--s4)" }}>
          <h1 className="xlh" style={{ fontSize: 38 }}>
            {tr("send.title")}
          </h1>
          <div className="banner info" role="status">
            <Icon name="info" />
            <div>
              <b>{tr("send.off.title")}</b>
              {tr("send.off.body")}
            </div>
          </div>
        </main>
        <div className="bottombar" style={{ flexDirection: "column", alignItems: "stretch" }}>
          <button type="button" className="btn primary block xl" disabled={!cardText} onClick={async () => cardText && setToast((await shareOrCopy(cardText)) === "failed" ? null : tr("send.textCopied"))}>
            <Icon name="copy" /> {tr("send.copyText")}
          </button>
          <Link href="/neighbours" className="btn ghost block">
            <Icon name="users" />
            <span className="t">{tr("family.neighbours")}</span>
          </Link>
        </div>
        <Toast text={toast} />
      </div>
    );

  if (linked) {
    return (
      <div className="screen">
        {bar}
        <main id="main" className="page" style={{ gap: "var(--s6)", justifyContent: "center", alignItems: "center", paddingBottom: "var(--s8)" }}>
          {tabs}
          <div className="big-check">
            <Icon name="check" size={44} sw={2.6} />
          </div>
          <div className="center">
            <h1 className="xlh" style={{ fontSize: 38 }}>
              {dest === "dm" ? tr("send.connected", { name }) : tr("send.connectedGroup")}
            </h1>
            <p className="sub" style={{ marginTop: "var(--s3)" }}>
              {tr("send.connectedSub", { lang: LANG_NAMES[p.lang] })}
            </p>
          </div>
          {err ? (
            <p className="banner err" role="alert">
              {tr("status.notDelivered")}
            </p>
          ) : null}
          {health?.store === "memory" ? <p className="help center">{tr("send.storeNote")}</p> : null}
        </main>
        <div className="bottombar">
          <button
            type="button"
            className="btn primary block xl"
            disabled={busy || bundle.state !== "ok"}
            onClick={async () => {
              if (!saved || !p.area) return;
              setBusy(true);
              setErr(null);
              const r = await postJson<{ status: string }>("/api/telegram/send", { ...bundleBody(p, p.lang), code: saved.code });
              setBusy(false);
              if (r.ok) router.push(dest === "group" ? "/family" : "/status");
              else setErr("send");
            }}
          >
            <Icon name="send" /> {busy ? tr("send.sending") : tr("send.now")}
          </button>
        </div>
      </div>
    );
  }

  if (expired)
    return (
      <div className="screen">
        {bar}
        <StateScreen icon="clock" tone="err" title={tr("state.expired.t")} body={tr("state.expired.b")}>
          <button type="button" className="btn primary block xl" onClick={makeLink}>
            <Icon name="link" /> {tr("status.newLink")}
          </button>
          <button type="button" className="btn ghost block" disabled={!cardText} onClick={async () => cardText && (await copyText(cardText)) && setToast(tr("send.textCopied"))}>
            <span className="t">{tr("send.copyText")}</span>
          </button>
        </StateScreen>
        <Toast text={toast} />
      </div>
    );

  return (
    <div className="screen">
      {bar}
      <main id="main" className="page" style={{ gap: "var(--s6)", alignItems: "center", paddingTop: "var(--s4)" }}>
        <h1 className="xlh" style={{ fontSize: 38, alignSelf: "flex-start" }}>
          {tr("send.title")}
        </h1>
        {tabs}
        <div className="stack" style={{ alignItems: "center", gap: "var(--s3)" }} role="tabpanel">
          {fresh ? <Qr value={fresh.url} label={tr("send.title")} /> : <div className="qr skel" style={{ width: 224, height: 224 }} />}
          <p className="small center" style={{ color: "var(--ink2)" }}>
            {dest === "dm" ? tr("send.helpDm", { name }) : tr("send.helpGroup")}
            <br />
            {tr("send.lifetime")}
          </p>
          {err ? (
            <p className="fielderr" role="alert">
              {err === "rate" ? "429" : tr("state.error.t")}
            </p>
          ) : null}
          <button type="button" className="btn ghost" disabled={!fresh} onClick={async () => fresh && (await copyText(fresh.url)) && setToast(tr("send.copied"))}>
            <Icon name="copy" />
            <span className="t">{tr("send.copy")}</span>
          </button>
        </div>
        <div className="waiting" style={{ alignSelf: "stretch", justifyContent: "center" }} role="status">
          <span className="pulse" />
          <span className="b">{dest === "dm" ? tr("send.waiting", { name }) : tr("send.waitingGroup")}</span>
        </div>
      </main>
      <div className="bottombar">
        {fresh ? (
          <button type="button" className="btn primary block xl" onClick={async () => (await shareOrCopy(dest === "dm" ? tr("send.helpDm", { name }) : tr("send.helpGroup"), fresh.url)) === "copied" && setToast(tr("send.copied"))}>
            <Icon name="send" /> {tr("send.share")}
          </button>
        ) : (
          <button type="button" className="btn primary block xl" onClick={makeLink}>
            <Icon name="link" /> {tr("send.makeLink")}
          </button>
        )}
      </div>
      <Toast text={toast} />
    </div>
  );
}
