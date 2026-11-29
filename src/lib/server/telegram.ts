import { randomBytes, randomUUID } from "node:crypto";
import { t } from "@/i18n";
import { telegramHtml, type CardCopy } from "@/lib/copy/card";
import type { Lang } from "@/lib/decision/types";
import { NUDGE_INTERVAL_MS, type Delivery, type Link, type Store } from "@/lib/store";
import { deepLink, isBlocked, sendHtml, type TelegramApi, type TelegramConfig } from "@/lib/telegram/bot";
import { escapeHtml } from "@/lib/telegram/html";
import { checkinCallback, questionsFor, type AdviceSnapshot } from "@/lib/impact/checkin";

export const newCode = () => randomBytes(18).toString("base64url");

export interface LinkView {
  status: Link["status"];
  destination: Link["destination"];
  chatType: string | null;
  lang: Lang;
  expiresAt: string;
  expired: boolean;
  linkedAt: string | null;
  deliveries: Pick<Delivery, "id" | "kind" | "status" | "ackKind" | "createdAt" | "acknowledgedAt">[];
  nextNudgeAt: string | null;
}

/** Public view of a link. Never includes chat_id. */
export async function linkView(store: Store, link: Link, now: Date): Promise<LinkView> {
  const ds = await store.deliveries(link.id, 10);
  return {
    status: link.status,
    destination: link.destination,
    chatType: link.chatType,
    lang: link.lang,
    expiresAt: link.expiresAt,
    expired: link.status === "pending" && new Date(link.expiresAt) <= now,
    linkedAt: link.linkedAt,
    deliveries: ds.map(({ id, kind, status, ackKind, createdAt, acknowledgedAt }) => ({ id, kind, status, ackKind, createdAt, acknowledgedAt })),
    nextNudgeAt: nextNudgeAt(ds, now),
  };
}

/** One reminder per 3 hours, counted from the last card or reminder. */
export function nextNudgeAt(ds: readonly Delivery[], now: Date): string | null {
  const last = ds.find((d) => d.status !== "failed");
  if (!last) return null;
  const next = new Date(new Date(last.createdAt).getTime() + NUDGE_INTERVAL_MS);
  return next > now ? next.toISOString() : null;
}

export async function createLink(store: Store, cfg: TelegramConfig, input: { destination: Link["destination"]; lang: Lang }, now: Date) {
  const code = newCode();
  const link = await store.createLink({ code, destination: input.destination, lang: input.lang, now });
  return { code, url: deepLink(cfg.username!, code, input.destination), expiresAt: link.expiresAt, destination: link.destination };
}

export function cardButtons(lang: Lang, deliveryId: string, walk: string, advice?: AdviceSnapshot | null) {
  const second = walk === "short_window" ? { text: t(lang, "tg.goLater"), callback_data: `later:${deliveryId}` } : { text: t(lang, "tg.willWait"), callback_data: `wait:${deliveryId}` };
  const rows = [[{ text: t(lang, "tg.gotIt"), callback_data: `gotit:${deliveryId}` }, second]];
  if (advice && questionsFor(advice).length) {
    rows.push([{ text: t(lang, "tg.checkIn"), callback_data: checkinCallback(0, advice, "", lang) }]);
  }
  return rows;
}

export type SendOutcome = { status: "sent"; delivery: Delivery } | { status: "failed"; blocked: boolean } | { status: "not_linked" };

export async function sendCard(store: Store, api: TelegramApi, link: Link, card: CardCopy, walk: string, now: Date, opts: { city?: string; advice?: AdviceSnapshot | null } = {}): Promise<SendOutcome> {
  if (link.status !== "linked" || link.chatId === null) return { status: "not_linked" };
  const id = randomUUID();
  const res = await sendHtml(api, link.chatId, telegramHtml(card, { city: opts.city }), cardButtons(card.lang, id, walk, opts.advice));
  if (!res.ok) {
    await store.addDelivery({ id, linkId: link.id, kind: "card", telegramMessageId: null, status: "failed", now });
    const blocked = isBlocked(res);
    if (blocked) await store.revokeChat(link.chatId);
    return { status: "failed", blocked };
  }
  const delivery = await store.addDelivery({ id, linkId: link.id, kind: "card", telegramMessageId: res.result?.message_id ?? null, status: "sent", now });
  return { status: "sent", delivery };
}

export type NudgeOutcome = SendOutcome | { status: "cooldown"; nextAt: string } | { status: "nothing_to_nudge" };

export async function sendNudge(store: Store, api: TelegramApi, link: Link, now: Date): Promise<NudgeOutcome> {
  if (link.status !== "linked" || link.chatId === null) return { status: "not_linked" };
  const ds = await store.deliveries(link.id, 10);
  const card = ds.find((d) => d.kind === "card" && d.status !== "failed");
  if (!card || card.status === "acknowledged") return { status: "nothing_to_nudge" };
  const next = nextNudgeAt(ds, now);
  if (next) return { status: "cooldown", nextAt: next };
  const res = await sendHtml(api, link.chatId, escapeHtml(t(link.lang, "tg.reminder")), [[{ text: t(link.lang, "tg.gotIt"), callback_data: `gotit:${card.id}` }]]);
  if (!res.ok) {
    const blocked = isBlocked(res);
    if (blocked) await store.revokeChat(link.chatId);
    return { status: "failed", blocked };
  }
  const delivery = await store.addDelivery({ linkId: link.id, kind: "nudge", telegramMessageId: res.result?.message_id ?? null, status: "sent", now });
  return { status: "sent", delivery };
}
