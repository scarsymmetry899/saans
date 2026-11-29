import { randomBytes, randomUUID } from "node:crypto";
import { LINK_TTL_MS, type Delivery, type Link, type LinkPatch, type Store } from "./types";

const blankArea = {
  areaLabel: null as string | null,
  lat: null as number | null,
  lon: null as number | null,
  city: null as string | null,
  cityId: null as string | null,
  routine: null as Link["routine"],
};

/** Fallback when Supabase is not configured. Per-instance and non-durable; the UI says so. */
export class MemoryStore implements Store {
  readonly kind = "memory" as const;
  private links = new Map<string, Link>();
  private dels = new Map<string, Delivery>();

  async createLink({ code, destination, lang, now }: Parameters<Store["createLink"]>[0]): Promise<Link> {
    const link: Link = { id: randomUUID(), code, destination, lang, chatId: null, chatType: null, status: "pending", expiresAt: new Date(now.getTime() + LINK_TTL_MS).toISOString(), createdAt: now.toISOString(), linkedAt: null, ...blankArea };
    this.links.set(code, link);
    return { ...link, routine: link.routine ? [...link.routine] : null };
  }
  async getLink(code: string) {
    const l = this.links.get(code);
    return l ? this.clone(l) : null;
  }
  async getLinkById(id: string) {
    for (const l of this.links.values()) if (l.id === id) return this.clone(l);
    return null;
  }
  async bindChat(code: string, chatId: number, chatType: string, now: Date) {
    const l = this.links.get(code);
    if (!l || l.status !== "pending" || new Date(l.expiresAt) <= now) return null;
    Object.assign(l, { chatId, chatType, status: "linked", linkedAt: now.toISOString() });
    return this.clone(l);
  }
  async getLinkedByChat(chatId: number) {
    const matches = [...this.links.values()].filter((l) => l.chatId === chatId && l.status === "linked");
    matches.sort((a, b) => (b.linkedAt ?? b.createdAt).localeCompare(a.linkedAt ?? a.createdAt));
    return matches[0] ? this.clone(matches[0]) : null;
  }
  async ensureLinked({ chatId, chatType, lang, now }: Parameters<Store["ensureLinked"]>[0]) {
    const existing = await this.getLinkedByChat(chatId);
    if (existing) return existing;
    const code = randomBytes(18).toString("base64url");
    const link: Link = { id: randomUUID(), code, destination: "dm", lang, chatId, chatType, status: "linked", expiresAt: new Date(now.getTime() + LINK_TTL_MS).toISOString(), createdAt: now.toISOString(), linkedAt: now.toISOString(), ...blankArea };
    this.links.set(code, link);
    return this.clone(link);
  }
  async patchLink(id: string, patch: LinkPatch) {
    for (const l of this.links.values()) {
      if (l.id !== id) continue;
      Object.assign(l, patch);
      return this.clone(l);
    }
    return null;
  }
  async setLangForChat(chatId: number, lang: Link["lang"]) {
    let latest: Link | null = null;
    for (const l of this.links.values()) {
      if (l.chatId === chatId && l.status === "linked") {
        l.lang = lang;
        if (!latest || (l.linkedAt ?? "") > (latest.linkedAt ?? "")) latest = l;
      }
    }
    return latest ? this.clone(latest) : null;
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
  private clone(l: Link): Link {
    return { ...l, routine: l.routine ? l.routine.map((r) => ({ ...r, times: r.times ? [...r.times] : r.times })) : null };
  }
}
