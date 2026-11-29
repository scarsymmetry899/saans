"use client";
import { useId, useState } from "react";
import type { MessageKey } from "@/i18n";
import { ACTIVITY_IDS, CUSTOM_LABEL_MAX, DEFAULT_TIME, DAY_PARTS, sanitizeLabel, timesOf, type ActivityId, type DayPart, type RoutineItem } from "@/lib/decision/activities";
import { useT } from "@/lib/client/i18n";
import { Icon, type IconName } from "./Icon";

export const ACTIVITY_ICON: Record<ActivityId | "custom", IconName> = {
  walk: "walk",
  park: "sun",
  yoga: "wind",
  worship: "building",
  market: "basket",
  garden: "leaf",
  pickup: "users",
  doctor: "stethoscope",
  transit: "bus",
  cook: "flame",
  clean: "wind",
  incense: "spark",
  tea: "cup",
  custom: "plus",
};

export function RoutinePicker({ value, onChange, compact = false }: { value: RoutineItem[]; onChange: (next: RoutineItem[]) => void; compact?: boolean }) {
  const { tr } = useT();
  const [draft, setDraft] = useState("");
  const [err, setErr] = useState(false);
  const customId = useId();
  const selected = (id: ActivityId | "custom", label?: string) =>
    id === "custom" ? value.find((x) => x.id === "custom" && x.label === label) : value.find((x) => x.id === id);

  const toggle = (id: ActivityId) => {
    onChange(selected(id) ? value.filter((x) => x.id !== id) : [...value, { id, times: [DEFAULT_TIME[id]] }]);
  };
  const setTimes = (item: RoutineItem, times: DayPart[]) => {
    onChange(value.map((x) => (x.id === item.id && x.label === item.label ? { ...x, times } : x)));
  };
  const toggleTime = (item: RoutineItem, part: DayPart) => {
    const cur = new Set(timesOf(item));
    if (cur.has(part)) cur.delete(part);
    else cur.add(part);
    setTimes(item, DAY_PARTS.filter((p) => cur.has(p)));
  };
  const toggleAllDay = (item: RoutineItem) => {
    setTimes(item, timesOf(item).length === DAY_PARTS.length ? [] : [...DAY_PARTS]);
  };
  const addCustom = () => {
    const label = sanitizeLabel(draft);
    if (label.length < 1 || label.length > CUSTOM_LABEL_MAX) return setErr(true);
    if (value.some((x) => x.id === "custom" && (x.label ?? "").toLowerCase() === label.toLowerCase())) {
      setDraft("");
      return;
    }
    onChange([...value, { id: "custom", label, times: ["morning"] }]);
    setDraft("");
    setErr(false);
  };
  const customs = value.filter((x) => x.id === "custom");

  return (
    <div className="stack" style={{ gap: "var(--s4)" }}>
      <div>
        <div className="label" id={`${customId}-l`}>
          {tr("setup.day.routine")}
        </div>
        <p className="help" style={{ marginTop: 2 }}>
          {tr("setup.day.routineHelp")}
        </p>
        <div className="rchips" role="group" aria-labelledby={`${customId}-l`}>
          {ACTIVITY_IDS.map((id) => {
            const on = Boolean(selected(id));
            return (
              <button key={id} type="button" aria-pressed={on} className={`rchip${on ? " sel" : ""}`} onClick={() => toggle(id)}>
                <Icon name={ACTIVITY_ICON[id]} size={18} />
                {tr(`day.act.${id}`)}
                {on ? <Icon name="check" size={16} sw={2.6} /> : null}
              </button>
            );
          })}
          {customs.map((c) => (
            <button key={`custom:${c.label}`} type="button" aria-pressed="true" className="rchip sel" onClick={() => onChange(value.filter((x) => !(x.id === "custom" && x.label === c.label)))}>
              <Icon name="plus" size={18} />
              {c.label}
              <Icon name="check" size={16} sw={2.6} />
            </button>
          ))}
        </div>
      </div>
      {value.length ? (
        <div className="stack" style={{ gap: "var(--s3)" }}>
          <div className="label">{tr("day.when")}</div>
          <p className="help" style={{ marginTop: 2 }}>
            {tr("day.whenHelp")}
          </p>
          {value.map((item) => {
            const name = item.id === "custom" && item.label ? item.label : tr(`day.act.${item.id}` as MessageKey);
            const key = item.id === "custom" ? `custom:${item.label}` : item.id;
            const selectedTimes = timesOf(item);
            const all = selectedTimes.length === DAY_PARTS.length;
            return (
              <div key={key} className="rtime">
                <span className="rtime-l">
                  <Icon name={ACTIVITY_ICON[item.id]} size={18} />
                  {name}
                </span>
                <div className="tchips" role="group" aria-label={`${name}, ${tr("day.when")}`}>
                  {DAY_PARTS.map((p) => {
                    const on = selectedTimes.includes(p);
                    return (
                      <button key={p} type="button" className={`tchip${on ? " sel" : ""}`} aria-pressed={on} onClick={() => toggleTime(item, p)}>
                        {tr(`day.part.${p}`)}
                      </button>
                    );
                  })}
                  <button type="button" className={`tchip${all ? " sel" : ""}`} aria-pressed={all} onClick={() => toggleAllDay(item)}>
                    {tr("day.part.all")}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : null}
      <div>
        <label className="label" htmlFor={customId}>
          {tr("setup.day.custom")}
        </label>
        <div className="row" style={{ gap: "var(--s3)", alignItems: "center" }}>
          <div className={`input${err ? " err" : ""}`} style={{ flex: 1 }}>
            <input
              id={customId}
              value={draft}
              maxLength={CUSTOM_LABEL_MAX + 8}
              autoComplete="off"
              placeholder={tr("setup.day.customPh")}
              aria-invalid={err}
              onChange={(e) => {
                setErr(false);
                setDraft(e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addCustom();
                }
              }}
            />
          </div>
          <button type="button" className="btn secondary" onClick={addCustom} style={{ flex: "none" }}>
            {tr("setup.day.customAdd")}
          </button>
        </div>
        {err ? (
          <p className="fielderr" role="alert">
            {tr("setup.day.customErr")}
          </p>
        ) : null}
        {compact ? null : <p className="help">{tr("setup.day.skipHint")}</p>}
      </div>
    </div>
  );
}
