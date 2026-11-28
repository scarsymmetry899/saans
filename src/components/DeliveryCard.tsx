"use client";
import { formatTime, LANG_NAMES } from "@/i18n";
import { useT } from "@/lib/client/i18n";
import type { LinkView } from "@/lib/server/telegram";
import { istHHMM } from "@/lib/time";
import { Icon } from "./Icon";
import { Badge } from "./ui";

export type DeliveryState = "waiting" | "acked" | "failed" | "none";

export function deliveryState(v: LinkView | null): DeliveryState {
  if (!v) return "none";
  if (v.status === "revoked") return "failed";
  const card = v.deliveries.find((d) => d.kind === "card");
  if (!card) return "none";
  if (card.status === "failed") return "failed";
  return card.status === "acknowledged" ? "acked" : "waiting";
}

export function DeliveryCard({ v, who, sub, group }: { v: LinkView; who: string; sub: string; group?: boolean }) {
  const { lang, tr } = useT();
  const st = deliveryState(v);
  const card = v.deliveries.find((d) => d.kind === "card");
  const nudge = v.deliveries.find((d) => d.kind === "nudge" && card && d.createdAt > card.createdAt);
  const tm = (iso: string) => formatTime(lang, istHHMM(new Date(iso)));
  let detail: string | null = null;
  if (st === "acked" && card?.acknowledgedAt) detail = tr("status.acked", { time: tm(card.acknowledgedAt) });
  else if (st === "waiting" && card) detail = nudge ? `${tr("status.cardSent", { time: tm(card.createdAt) })} ${tr("status.reminderSub", { time: tm(nudge.createdAt) })}` : tr("status.cardSent", { time: tm(card.createdAt) });
  return (
    <div className="card" style={{ padding: "var(--s4) var(--s5)" }}>
      <div className="srow" style={{ minHeight: 56 }}>
        <div className="avatar">
          <Icon name={group ? "users" : "user"} />
        </div>
        <div className="grow">
          <div className="nm" style={{ font: "700 var(--fs-lg)/1.2 var(--f-text)" }}>
            {who}
          </div>
          <div className="small muted">{sub || `Telegram · ${LANG_NAMES[v.lang]}`}</div>
        </div>
        {st === "acked" ? (
          <Badge kind="fresh" icon="check">
            {tr("status.gotIt")}
          </Badge>
        ) : st === "failed" ? (
          <Badge kind="err" icon="x">
            {tr("status.failed")}
          </Badge>
        ) : st === "waiting" ? (
          <Badge kind="wait" icon="clock">
            {tr("status.waiting")}
          </Badge>
        ) : null}
      </div>
      {detail ? (
        <div className="small" style={{ color: "var(--ink2)", marginTop: "var(--s3)" }}>
          {detail}
        </div>
      ) : null}
    </div>
  );
}
