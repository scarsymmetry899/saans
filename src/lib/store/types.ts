import type { Lang } from "@/lib/decision/types";

export type LinkStatus = "pending" | "linked" | "revoked";
export interface Link {
  id: string;
  code: string;
  destination: "dm" | "group";
  lang: Lang;
  chatId: number | null;
  chatType: string | null;
  status: LinkStatus;
  expiresAt: string;
  createdAt: string;
  linkedAt: string | null;
}
export type DeliveryStatus = "sent" | "failed" | "acknowledged";
export interface Delivery {
  id: string;
  linkId: string;
  kind: "card" | "nudge";
  telegramMessageId: number | null;
  status: DeliveryStatus;
  ackKind: string | null;
  createdAt: string;
  acknowledgedAt: string | null;
}

export const LINK_TTL_MS = 60 * 60_000;
export const NUDGE_INTERVAL_MS = 3 * 60 * 60_000;

/** Persistence for Telegram links and deliveries only. No names, ages or health data are stored server-side. */
export interface Store {
  readonly kind: "supabase" | "memory";
  createLink(input: { code: string; destination: Link["destination"]; lang: Lang; now: Date }): Promise<Link>;
  getLink(code: string): Promise<Link | null>;
  getLinkById(id: string): Promise<Link | null>;
  /** Bind a chat to a pending, unexpired link. Returns null when the code is unknown, used or expired. */
  bindChat(code: string, chatId: number, chatType: string, now: Date): Promise<Link | null>;
  /** Most recently linked row for this chat, if any. */
  getLinkedByChat(chatId: number): Promise<Link | null>;
  revokeChat(chatId: number): Promise<number>;
  addDelivery(input: { id?: string; linkId: string; kind: Delivery["kind"]; telegramMessageId: number | null; status: DeliveryStatus; now: Date }): Promise<Delivery>;
  getDelivery(id: string): Promise<Delivery | null>;
  ackDelivery(id: string, ackKind: string, now: Date): Promise<Delivery | null>;
  /** Most recent deliveries for a link, newest first. */
  deliveries(linkId: string, limit?: number): Promise<Delivery[]>;
}
