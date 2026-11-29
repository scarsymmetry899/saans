"use client";
import type { Lang } from "@/i18n";
import { t } from "@/i18n";
import { REASON_ICON, reasonText } from "@/lib/copy/reasons";
import { headlinePm } from "@/lib/sources/breakdown";
import type { CompareResponse, IndexedReading } from "@/lib/sources/compare";
import { ageLabel } from "@/lib/time";
import { Icon } from "./Icon";
import { Badge, Band, Sheet, SheetRow } from "./ui";

export function SourceRow({ s, lang, now }: { s: IndexedReading; lang: Lang; now: Date }) {
  const age = s.observedAt ? ageLabel(new Date(s.observedAt), now) : null;
  const head = headlinePm(s);
  return (
    <article className={`srcr${s.used ? " used" : ""}${s.stale ? " old" : ""}`} aria-label={s.name}>
      <div>
        <div className="nm">{s.name}</div>
        <div className="meta">{s.kind === "model" ? t(lang, "air.model") : t(lang, head?.averaging === "24h" ? "air.station24h" : "air.station", { km: s.distanceKm ?? "?" })}</div>
        {s.kind === "station" ? <div className="meta">{s.where}</div> : null}
      </div>
      <div className="pmv">
        <span className="num">
          <span className="tn">{head ? Math.round(head.pm25) : "—"}</span>
        </span>
        <small>{head?.averaging === "24h" ? t(lang, "air.unit24h") : t(lang, "air.unit")}</small>
      </div>
      <div className="idx">
        {s.naqi ? <Band band={s.naqi.category} lang={lang} /> : null}
        {s.naqi && s.epa ? <span className="num">{t(lang, "air.indexes", { naqi: s.naqi.index, epa: s.epa.index })}</span> : null}
      </div>
      <div style={{ gridColumn: "1/-1", display: "flex", gap: "var(--s2)", flexWrap: "wrap" }}>
        {age ? (
          s.stale ? (
            <Badge kind="stale" icon="clock">
              {t(lang, "air.stale", { age })}
            </Badge>
          ) : (
            <Badge kind="fresh" icon="check">
              {t(lang, "air.fresh", { age })}
            </Badge>
          )
        ) : null}
        {s.used ? (
          <Badge kind="used" icon="check">
            {t(lang, "air.used")}
          </Badge>
        ) : null}
      </div>
    </article>
  );
}

export function SourceList({ c, lang }: { c: CompareResponse; lang: Lang }) {
  const now = new Date(c.generatedAt);
  const order = [...c.sources].sort((a, b) => Number(b.used) - Number(a.used));
  return (
    <div className="stack" style={{ gap: "var(--s3)" }}>
      {order.map((s) => (
        <SourceRow key={s.id} s={s} lang={lang} now={now} />
      ))}
    </div>
  );
}

export function WhySheet({ c, lang, open, onClose }: { c: CompareResponse; lang: Lang; open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} label={t(lang, "why.title")}>
      <h2 style={{ marginBottom: "var(--s5)", paddingRight: 56 }}>{t(lang, "why.title")}</h2>
      <div className="stack" style={{ gap: "var(--s5)" }}>
        {c.reasons.map((r) => {
          const x = reasonText(lang, r);
          return (
            <SheetRow key={r.code} icon={REASON_ICON[r.code]} title={x.title}>
              {x.body}
            </SheetRow>
          );
        })}
      </div>
      <p className="help" style={{ marginTop: "var(--s5)" }}>
        {t(lang, "why.foot")}
      </p>
    </Sheet>
  );
}

export function WhyLine({ lang, onOpen }: { lang: Lang; onOpen: () => void }) {
  return (
    <p className="whyline">
      <Icon name="scale" />
      <span>
        {t(lang, "air.whyLine")}{" "}
        <button type="button" className="lk" onClick={onOpen}>
          {t(lang, "air.why")}
        </button>
      </span>
    </p>
  );
}
