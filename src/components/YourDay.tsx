"use client";
import { useState } from "react";
import type { MessageKey } from "@/i18n";
import type { DayLine } from "@/lib/copy/card";
import type { ActivityDecision } from "@/lib/decision/activities";
import { useT } from "@/lib/client/i18n";
import { Icon } from "./Icon";
import { ACTIVITY_ICON } from "./RoutinePicker";
import { Sheet } from "./ui";

const TONE: Record<DayLine["action"], string> = { go: "go", shift: "care", indoors: "care", skip: "stop" };

function iconForDayId(id: string): keyof typeof ACTIVITY_ICON {
  if (id.startsWith("custom:")) return "custom";
  const base = id.split(":")[0] ?? "custom";
  return base in ACTIVITY_ICON ? (base as keyof typeof ACTIVITY_ICON) : "custom";
}

export function YourDay({ day, details, elder = false }: { day: DayLine[]; details?: ActivityDecision[]; elder?: boolean }) {
  const { tr } = useT();
  const [open, setOpen] = useState(false);
  const [focus, setFocus] = useState<string | null>(null);
  if (!day.length) return null;
  const shown = open ? day : day.slice(0, 3);
  const detailId = (d: ActivityDecision) => {
    const base = d.id === "custom" ? `custom:${d.label ?? ""}` : d.id;
    return d.time ? `${base}:${d.time}` : base;
  };
  const active = details?.find((d) => detailId(d) === focus) ?? null;
  const line = day.find((d) => d.id === focus) ?? null;

  return (
    <section className={`daylist${elder ? " elder" : ""}`} aria-labelledby="day-h">
      <h2 id="day-h" className="day-h">
        {tr("day.title")}
      </h2>
      <ul className="day-ul">
        {shown.map((item) => {
          const iconId = iconForDayId(item.id);
          return (
            <li key={item.id}>
              <button
                type="button"
                className={`dayrow tone-${TONE[item.action]}`}
                onClick={() => setFocus(item.id)}
                aria-label={tr("a11y.dayItem", { name: item.label, action: item.verdict })}
              >
                <span className="day-ico">
                  <Icon name={ACTIVITY_ICON[iconId]} size={elder ? 28 : 22} />
                </span>
                <span className="day-txt">
                  <span className="day-name">{item.label}</span>
                  <span className="day-verdict">{item.verdict}</span>
                </span>
                <Icon name="chev" size={18} />
              </button>
            </li>
          );
        })}
      </ul>
      {day.length > 3 ? (
        <button type="button" className="daymore" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          {open ? tr("day.less") : tr("day.more")}
        </button>
      ) : null}
      <Sheet open={Boolean(line)} onClose={() => setFocus(null)} label={line?.label ?? tr("day.title")}>
        {line ? (
          <div className="stack" style={{ gap: "var(--s4)", paddingRight: 8 }}>
            <h2 style={{ paddingRight: 56 }}>{line.label}</h2>
            <p className="day-detail-verdict">{line.verdict}</p>
            <p style={{ margin: 0, color: "var(--ink2)" }}>{line.why}</p>
            {line.detail ? <p className="help" style={{ margin: 0 }}>{line.detail}</p> : null}
            {active?.hints.length ? (
              <div className="day-hints">
                {active.hints.map((h) => (
                  <span key={h} className="day-hint">
                    {tr(`day.hint.${h}` as MessageKey)}
                  </span>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </Sheet>
    </section>
  );
}
