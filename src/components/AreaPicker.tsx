"use client";
import { useId, useMemo, useState } from "react";
import { CITIES } from "@/data/cities";
import { cityArea, locate } from "@/lib/client/geo";
import { useT } from "@/lib/client/i18n";
import type { Area } from "@/lib/client/profile";
import { Icon } from "./Icon";

/** City search with chip suggestions and an optional "Use my location". */
export function AreaPicker({ value, onChange, showLocate = true, chipLabel }: { value: Area | null; onChange: (a: Area) => void; showLocate?: boolean; chipLabel?: string }) {
  const { tr } = useT();
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [denied, setDenied] = useState(false);
  const inputId = useId();
  const listId = useId();
  const matches = useMemo(() => {
    const s = q.trim().toLowerCase();
    const list = s ? CITIES.filter((c) => c.name.toLowerCase().includes(s)) : CITIES;
    return list.slice(0, s ? 6 : 4);
  }, [q]);
  const chips = value?.cityId && !matches.some((m) => m.id === value.cityId) ? [CITIES.find((c) => c.id === value.cityId)!, ...matches.slice(0, 3)] : matches;

  return (
    <div className="stack" style={{ gap: "var(--s4)" }}>
      <label htmlFor={inputId} className="sr-only">
        {tr("home.areaLabel")}
      </label>
      <div className="input">
        <Icon name="pin" />
        <input
          id={inputId}
          type="search"
          autoComplete="address-level2"
          placeholder={value?.label ?? tr("home.areaLabel")}
          value={q}
          maxLength={60}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && matches[0]) {
              e.preventDefault();
              onChange(cityArea(matches[0].id)!);
              setQ("");
            }
          }}
          aria-describedby={listId}
        />
      </div>
      <div>
        {chipLabel ? <div className="label">{chipLabel}</div> : null}
        <div className="chips" id={listId} role="group" aria-label={chipLabel ?? tr("setup.area.nearby")}>
          {chips.length === 0 ? <span className="help">—</span> : null}
          {chips.map((c) => {
            const sel = value?.cityId === c.id;
            return (
              <button
                key={c.id}
                type="button"
                className={`chip${sel ? " sel" : ""}`}
                aria-pressed={sel}
                onClick={() => {
                  onChange(cityArea(c.id)!);
                  setQ("");
                }}
              >
                {sel ? <Icon name="check" size={18} sw={2.6} /> : null}
                {c.name}
              </button>
            );
          })}
        </div>
      </div>
      {showLocate ? (
        <div>
          <button
            type="button"
            className="btn ghost block"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setDenied(false);
              try {
                onChange(await locate(tr("home.useLocation")));
              } catch {
                setDenied(true);
              } finally {
                setBusy(false);
              }
            }}
          >
            <Icon name="pin" />
            <span className="t">{busy ? tr("home.locating") : tr("home.useLocation")}</span>
          </button>
          {denied ? (
            <p className="help center" role="alert">
              {tr("home.locationDenied")}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
