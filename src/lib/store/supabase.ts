import { randomBytes } from "node:crypto";
import type { Lang } from "@/lib/decision/types";
import { sanitizeRoutine } from "@/lib/decision/activities";
import { fetchWithTimeout } from "@/lib/sources/fetch";
import { LINK_TTL_MS, type Delivery, type Link, type LinkPatch, type Store } from "./types";

type Row = Record<string, unknown>;

function num(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

const toLink = (r: Row): Link => ({
  id: String(r.id),
  code: String(r.code),
  destination: r.destination as Link["destination"],
  lang: r.lang as Lang,
  chatId: r.chat_id == null ? null : Number(r.chat_id),
  chatType: (r.chat_type as string) ?? null,
  status: r.status as Link["status"],
  expiresAt: String(r.expires_at),
  createdAt: String(r.created_at),
  linkedAt: (r.linked_at as string) ?? null,
  areaLabel: (r.area_label as string) ?? null,
  lat: num(r.lat),
  lon: num(r.lon),
  city: (r.city as string) ?? null,
  cityId: (r.city_id as string) ?? null,
  routine: Array.isArray(r.routine) ? sanitizeRoutine(r.routine) : null,
});
const toDelivery = (r: Row): Delivery => ({
  id: String(r.id),
  linkId: String(r.link_id),
  kind: r.kind as Delivery["kind"],
  telegramMessageId: r.telegram_message_id == null ? null : Number(r.telegram_message_id),
  status: r.status as Delivery["status"],
  ackKind: (r.ack_kind as string) ?? null,
  createdAt: String(r.created_at),
  acknowledgedAt: (r.acknowledged_at as string) ?? null,
});

function patchBody(patch: LinkPatch): Row {
  const b: Row = {};
  if (patch.lang !== undefined) b.lang = patch.lang;
  if (patch.areaLabel !== undefined) b.area_label = patch.areaLabel;
  if (patch.lat !== undefined) b.lat = patch.lat;
  if (patch.lon !== undefined) b.lon = patch.lon;
  if (patch.city !== undefined) b.city = patch.city;
  if (patch.cityId !== undefined) b.city_id = patch.cityId;
  if (patch.routine !== undefined) b.routine = patch.routine;
  return b;
}

/** Supabase over PostgREST with the service-role key. Server-only; RLS is on with no anon policies. */
export class SupabaseStore implements Store {
  readonly kind = "supabase" as const;
  constructor(private readonly url: string, private readonly key: string) {}

  private async req(path: string, init: RequestInit & { prefer?: string } = {}): Promise<Row[]> {
    const res = await fetchWithTimeout(`${this.url.replace(/\/$/, "")}/rest/v1/${path}`, {
      ...init,
      headers: { apikey: this.key, authorization: `Bearer ${this.key}`, "content-type": "application/json", prefer: init.prefer ?? "return=representation" },
    });
    if (!res.ok) throw new Error(`supabase ${res.status}`);
    const text = await res.text();
    return text ? (JSON.parse(text) as Row[]) : [];
  }

  async createLink({ code, destination, lang, now }: Parameters<Store["createLink"]>[0]) {
    const [r] = await this.req("telegram_links", { method: "POST", body: JSON.stringify({ code, destination, lang, status: "pending", expires_at: new Date(now.getTime() + LINK_TTL_MS).toISOString() }) });
    return toLink(r!);
  }
  async getLink(code: string) {
    const [r] = await this.req(`telegram_links?code=eq.${encodeURIComponent(code)}&limit=1`, { method: "GET" });
    return r ? toLink(r) : null;
  }
  async getLinkById(id: string) {
    const [r] = await this.req(`telegram_links?id=eq.${encodeURIComponent(id)}&limit=1`, { method: "GET" });
    return r ? toLink(r) : null;
  }
  async bindChat(code: string, chatId: number, chatType: string, now: Date) {
    const q = `telegram_links?code=eq.${encodeURIComponent(code)}&status=eq.pending&expires_at=gt.${encodeURIComponent(now.toISOString())}`;
    const [r] = await this.req(q, { method: "PATCH", body: JSON.stringify({ chat_id: chatId, chat_type: chatType, status: "linked", linked_at: now.toISOString() }) });
    return r ? toLink(r) : null;
  }
  async getLinkedByChat(chatId: number) {
    const q = `telegram_links?chat_id=eq.${chatId}&status=eq.linked&order=linked_at.desc.nullslast,created_at.desc&limit=1`;
    const [r] = await this.req(q, { method: "GET" });
    return r ? toLink(r) : null;
  }
  async ensureLinked({ chatId, chatType, lang, now }: Parameters<Store["ensureLinked"]>[0]) {
    const existing = await this.getLinkedByChat(chatId);
    if (existing) return existing;
    const code = randomBytes(18).toString("base64url");
    const [r] = await this.req("telegram_links", {
      method: "POST",
      body: JSON.stringify({
        code,
        destination: "dm",
        lang,
        chat_id: chatId,
        chat_type: chatType,
        status: "linked",
        linked_at: now.toISOString(),
        expires_at: new Date(now.getTime() + LINK_TTL_MS).toISOString(),
      }),
    });
    return toLink(r!);
  }
  async patchLink(id: string, patch: LinkPatch) {
    const body = patchBody(patch);
    if (!Object.keys(body).length) return this.getLinkById(id);
    const [r] = await this.req(`telegram_links?id=eq.${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(body) });
    return r ? toLink(r) : null;
  }
  async setLangForChat(chatId: number, lang: Lang) {
    await this.req(`telegram_links?chat_id=eq.${chatId}&status=eq.linked`, { method: "PATCH", body: JSON.stringify({ lang }), prefer: "return=minimal" });
    return this.getLinkedByChat(chatId);
  }
  async revokeChat(chatId: number) {
    const rows = await this.req(`telegram_links?chat_id=eq.${chatId}&status=eq.linked`, { method: "PATCH", body: JSON.stringify({ status: "revoked" }) });
    return rows.length;
  }
  async addDelivery({ id, linkId, kind, telegramMessageId, status, now }: Parameters<Store["addDelivery"]>[0]) {
    const [r] = await this.req("deliveries", { method: "POST", body: JSON.stringify({ ...(id ? { id } : {}), link_id: linkId, kind, telegram_message_id: telegramMessageId, status, created_at: now.toISOString() }) });
    return toDelivery(r!);
  }
  async getDelivery(id: string) {
    const [r] = await this.req(`deliveries?id=eq.${encodeURIComponent(id)}&limit=1`, { method: "GET" });
    return r ? toDelivery(r) : null;
  }
  async ackDelivery(id: string, ackKind: string, now: Date) {
    const [r] = await this.req(`deliveries?id=eq.${encodeURIComponent(id)}&status=eq.sent`, { method: "PATCH", body: JSON.stringify({ status: "acknowledged", ack_kind: ackKind, acknowledged_at: now.toISOString() }) });
    if (r) return toDelivery(r);
    return this.getDelivery(id).then((d) => (d && d.status === "acknowledged" ? d : null));
  }
  async deliveries(linkId: string, limit = 10) {
    const rows = await this.req(`deliveries?link_id=eq.${encodeURIComponent(linkId)}&order=created_at.desc&limit=${limit}`, { method: "GET" });
    return rows.map(toDelivery);
  }
}

