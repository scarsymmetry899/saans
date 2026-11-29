import { randomUUID } from "node:crypto";
import { LINK_TTL_MS, type Delivery, type Link, type Store } from "./types";

/** Fallback when Supabase is not configured. Per-instance and non-durable; the UI says so. */
export class MemoryStore implements Store {
  readonly kind = "memory" as const;
  private links = new Map<string, Link>();
  private dels = new Map<string, Delivery>();

  async createLink({ code, destination, lang, now }: Parameters<Store["createLink"]>[0]): Promise<Link> {
    const link: Link = { id: randomUUID(), code, destination, lang, chatId: null, chatType: null, status: "pending", expiresAt: new Date(now.getTime() + LINK_TTL_MS).toISOString(), createdAt: now.toISOString(), linkedAt: null };
    this.links.set(code, link);
    return { ...link };
  }
  async getLink(code: string) {
    const l = this.links.get(code);
    return l ? { ...l } : null;
  }
  async getLinkById(id: string) {
    for (const l of this.links.values()) if (l.id === id) return { ...l };
    return null;
  }
  async bindChat(code: string, chatId: number, chatType: string, now: Date) {
    const l = this.links.get(code);
    if (!l || l.status !== "pending" || new Date(l.expiresAt) <= now) return null;
    Object.assign(l, { chatId, chatType, status: "linked", linkedAt: now.toISOString() });
    return { ...l };
  }
  async getLinkedByChat(chatId: number) {
    const matches = [...this.links.values()].filter((l) => l.chatId === chatId && l.status === "linked");
    matches.sort((a, b) => (b.linkedAt ?? "").localeCompare(a.linkedAt ?? ""));
    return matches[0] ? { ...matches[0] } : null;
  }
  async revokeChat(chatId: number) {
    let n = 0;
    for (const l of this.links.values()) if (l.chatId === chatId && l.status === "linked") {
      l.status = "revoked";
      n++;
    }
    return n;
  }
  async addDelivery({ id, linkId, kind, telegramMessageId, status, now }: Parameters<Store["addDelivery"]>[0]) {
    const d: Delivery = { id: id ?? randomUUID(), linkId, kind, telegramMessageId, status, ackKind: null, createdAt: now.toISOString(), acknowledgedAt: null };
    this.dels.set(d.id, d);
    return { ...d };
  }
  async getDelivery(id: string) {
    const d = this.dels.get(id);
    return d ? { ...d } : null;
  }
  async ackDelivery(id: string, ackKind: string, now: Date) {
    const d = this.dels.get(id);
    if (!d || d.status === "failed") return null;
    if (d.status !== "acknowledged") Object.assign(d, { status: "acknowledged", ackKind, acknowledgedAt: now.toISOString() });
    return { ...d };
  }
  async deliveries(linkId: string, limit = 10) {
    return [...this.dels.values()].filter((d) => d.linkId === linkId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit).map((d) => ({ ...d }));
  }
}
