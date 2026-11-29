"use client";
import Link from "next/link";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { LANG_NAMES, LANGS, t, type Lang } from "@/i18n";
import type { BandKey } from "@/lib/aqi";
import { useT } from "@/lib/client/i18n";
import { Icon, type IconName } from "./Icon";

export const BAND_RANK: Record<BandKey, number> = { good: 1, satisfactory: 2, moderate: 3, poor: 4, very_poor: 5, severe: 6 };
export const GITHUB_URL = "https://github.com/scarsymmetry899/saans";

/** Band chip: colour + 6-step meter + word, so colour is never the only cue. */
export function Band({ band, lang, size = "" }: { band: BandKey; lang: Lang; size?: "" | "lg" }) {
  const r = BAND_RANK[band];
  return (
    <span className={`band b${r} ${size}`}>
      <span className="meter" aria-hidden="true">
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <i key={i} className={i <= r ? "f" : ""} />
        ))}
      </span>
      {t(lang, `band.${band}`)}
    </span>
  );
}

export function Logo() {
  return (
    <div className="logo">
      <Icon name="wind" size={21} sw={2.2} />
    </div>
  );
}

export function LangSeg({ value, onChange, label, long = false }: { value: Lang; onChange: (l: Lang) => void; label: string; long?: boolean }) {
  const short: Record<Lang, string> = { en: "EN", hi: "हिं", te: "తె" };
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      {LANGS.map((l) => (
        <button key={l} type="button" role="radio" aria-checked={value === l} className={value === l ? "on" : ""} lang={l} aria-label={long ? undefined : LANG_NAMES[l]} onClick={() => onChange(l)}>
          {long ? LANG_NAMES[l] : short[l]}
        </button>
      ))}
    </div>
  );
}

export function BrandBar() {
  const { lang, tr, setLang } = useT();
  return (
    <header className="appbar">
      <Link href="/" className="brand" style={{ textDecoration: "none", color: "inherit" }}>
        <Logo />
        <span>Saans</span>
      </Link>
      <div className="grow" />
      <LangSeg value={lang} onChange={setLang} label={tr("a11y.language")} />
    </header>
  );
}

export function AppBar({ back, title, right }: { back?: string; title?: ReactNode; right?: ReactNode }) {
  const { tr } = useT();
  return (
    <header className="appbar">
      {back ? (
        <Link href={back} className="iconbtn" aria-label={tr("a11y.back")}>
          <Icon name="back" />
        </Link>
      ) : null}
      <div className="grow apptitle">{title}</div>
      {right}
    </header>
  );
}

export function Seg<T extends string>({ value, options, onChange, label, big = false }: { value: T; options: { value: T; label: ReactNode; lang?: string }[]; onChange: (v: T) => void; label: string; big?: boolean }) {
  return (
    <div className={`seg${big ? " big" : ""}`} role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} className={value === o.value ? "on" : ""} lang={o.lang} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Switch({ on, onChange, label, onText, offText }: { on: boolean; onChange: (v: boolean) => void; label: string; onText: string; offText: string }) {
  return (
    <div className="trow">
      <span className="l" aria-hidden="true">
        {label}
      </span>
      <button type="button" role="switch" aria-checked={on} aria-label={label} className={`sw${on ? " on" : ""}`} onClick={() => onChange(!on)}>
        <span className="track" />
        <span className="st">{on ? onText : offText}</span>
      </button>
    </div>
  );
}

export function Badge({ kind, icon, children }: { kind: "fresh" | "stale" | "err" | "used" | "wait"; icon: IconName; children: ReactNode }) {
  return (
    <span className={`badge ${kind}`}>
      <Icon name={icon} size={15} sw={kind === "stale" || kind === "wait" ? 2.6 : 3} /> {children}
    </span>
  );
}

/** Bottom sheet dialog: focus moves in, Escape and the scrim close it, focus returns on close. */
export function Sheet({ open, onClose, label, children, tall = false }: { open: boolean; onClose: () => void; label: string; children: ReactNode; tall?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const { tr } = useT();
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const el = ref.current;
    el?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab" && el) {
        const f = el.querySelectorAll<HTMLElement>('button,a[href],input,select,textarea,[tabindex]:not([tabindex="-1"])');
        if (f.length === 0) return;
        const first = f[0]!;
        const last = f[f.length - 1]!;
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      prev?.focus?.();
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <>
      <div className="scrim" onClick={onClose} aria-hidden="true" />
      <div ref={ref} className={`sheetpanel${tall ? " tall" : ""}`} role="dialog" aria-modal="true" aria-label={label} aria-describedby={titleId} tabIndex={-1}>
        <div className="handle" />
        <button type="button" className="iconbtn closex" aria-label={tr("a11y.close")} onClick={onClose}>
          <Icon name="x" />
        </button>
        <div id={titleId}>{children}</div>
      </div>
    </>
  );
}

export function SheetRow({ icon, title, children }: { icon: IconName; title: ReactNode; children: ReactNode }) {
  return (
    <div className="sheetrow">
      <div className="ic-t">
        <Icon name={icon} />
      </div>
      <div>
        <div className="t">{title}</div>
        <div className="s" style={{ color: "var(--ink2)", fontSize: "var(--fs-sm)" }}>
          {children}
        </div>
      </div>
    </div>
  );
}

export function Toast({ text }: { text: string | null }) {
  return (
    <div aria-live="polite" role="status" className="sr-live">
      {text ? <div className="toast">{text}</div> : null}
    </div>
  );
}

export function Footer() {
  const { tr } = useT();
  return (
    <footer className="appfoot">
      <p style={{ margin: 0 }}>{tr("footer.sources")}</p>
      <p style={{ margin: "var(--s2) 0 0" }}>
        <a href={GITHUB_URL} rel="noopener noreferrer" target="_blank" className="footlink">
          {tr("footer.github")}
        </a>
      </p>
    </footer>
  );
}

export function StateScreen({ icon, tone, title, body, children }: { icon: IconName; tone: "err" | "neutral"; title: string; body: string; children?: ReactNode }) {
  return (
    <>
      <main id="main" className="page statecard">
        <div className="stateicon" style={tone === "err" ? { background: "var(--err-bg)", color: "var(--err-ink)" } : { background: "var(--sunken)", color: "var(--ink)" }}>
          <Icon name={icon} size={40} />
        </div>
        <div>
          <h1 className="xlh" style={{ fontSize: 32 }}>
            {title}
          </h1>
          <p className="sub" style={{ marginTop: "var(--s3)" }}>
            {body}
          </p>
        </div>
      </main>
      {children ? (
        <div className="bottombar" style={{ flexDirection: "column", alignItems: "stretch" }}>
          {children}
        </div>
      ) : null}
    </>
  );
}

export function Loading({ label }: { label: string }) {
  return (
    <main id="main" className="page" style={{ gap: "var(--s4)", paddingTop: "var(--s4)" }} aria-busy="true">
      <p className="sr-only" role="status">
        {label}
      </p>
      <div className="skel" style={{ height: 40, width: "70%" }} />
      <div className="skel" style={{ height: 120 }} />
      <div className="skel" style={{ height: 120 }} />
      <div className="skel" style={{ height: 120 }} />
    </main>
  );
}
