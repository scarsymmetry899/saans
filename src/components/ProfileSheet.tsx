"use client";
import Link from "next/link";
import { useId, useState } from "react";
import { LANG_NAMES } from "@/i18n";
import type { RoutineItem } from "@/lib/decision/activities";
import { useT } from "@/lib/client/i18n";
import { useProfile, type Profile } from "@/lib/client/profile";
import { cleanText } from "@/lib/validation";
import { Icon } from "./Icon";
import { RoutinePicker } from "./RoutinePicker";
import { Seg, Sheet, Switch } from "./ui";

export function ProfileSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [p] = useProfile();
  if (!open) return null;
  return <ProfileForm p={p} onClose={onClose} />;
}

function ProfileForm({ p, onClose }: { p: Profile; onClose: () => void }) {
  const { tr } = useT();
  const [, update] = useProfile();
  const [draft, setDraft] = useState({ name: p.name, lang: p.lang, textSize: p.textSize, routine: p.routine });
  const [err, setErr] = useState(false);
  const nameId = useId();
  const title = p.name ? tr("profile.title", { name: p.name }) : tr("profile.titleNoName");
  return (
    <Sheet open onClose={onClose} label={title} tall>
      <h2 style={{ marginBottom: "var(--s5)", paddingRight: 56 }}>{title}</h2>
      <form
        className="stack"
        style={{ gap: "var(--s4)" }}
        onSubmit={(e) => {
          e.preventDefault();
          const name = cleanText(draft.name);
          if (name.length > 40) return setErr(true);
          update({ name, lang: draft.lang, textSize: draft.textSize, routine: draft.routine, morningWalk: draft.routine.some((r: RoutineItem) => r.id === "walk") ? "yes" : "no" });
          onClose();
        }}
      >
        <div className="fieldrow">
          <label className="label" htmlFor={nameId}>
            {tr("setup.who.name")}
          </label>
          <div className={`input${err ? " err" : ""}`}>
            <input id={nameId} value={draft.name} maxLength={60} autoComplete="off" aria-invalid={err} onChange={(e) => (setErr(false), setDraft({ ...draft, name: e.target.value }))} />
          </div>
          {err ? (
            <p className="fielderr" role="alert">
              {tr("error.name")}
            </p>
          ) : null}
        </div>
        <div className="fieldrow">
          <span className="label">{tr("setup.who.language")}</span>
          <Seg big label={tr("setup.who.language")} value={draft.lang} onChange={(v) => setDraft({ ...draft, lang: v })} options={(["hi", "te", "en"] as const).map((l) => ({ value: l, label: LANG_NAMES[l], lang: l }))} />
        </div>
        <div className="fieldrow">
          <span className="label">{tr("profile.area")}</span>
          <div className="defrow">
            <span className="v">{p.area?.label ?? "—"}</span>
            <Link href="/setup" className="ed" style={{ minHeight: 44, textDecoration: "none" }}>
              <Icon name="edit" size={18} /> {tr("profile.edit")}
            </Link>
          </div>
        </div>
        <RoutinePicker compact value={draft.routine} onChange={(routine) => setDraft({ ...draft, routine })} />
        <div style={{ marginTop: "var(--s2)" }}>
          <Switch label={tr("profile.largeText")} on={draft.textSize === 2} onChange={(v) => setDraft({ ...draft, textSize: v ? 2 : 0 })} onText={tr("setup.yes")} offText={tr("setup.no")} />
        </div>
        <button type="submit" className="btn primary block xl">
          {tr("profile.save")}
        </button>
      </form>
    </Sheet>
  );
}
