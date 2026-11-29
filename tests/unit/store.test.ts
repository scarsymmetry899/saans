import { describe, expect, it, vi } from "vitest";
import { MemoryStore, SupabaseStore } from "@/lib/store";
import { linkView, nextNudgeAt } from "@/lib/server/telegram";
import { jsonResponse, NOW } from "../helpers";

describe("MemoryStore", () => {
  it("binds a pending link once, within 60 minutes", async () => {
    const s = new MemoryStore();
    await s.createLink({ code: "c".repeat(24), destination: "dm", lang: "hi", now: NOW });
    expect(await s.bindChat("c".repeat(24), 42, "private", new Date(NOW.getTime() + 59 * 60_000))).toMatchObject({ status: "linked", chatId: 42 });
    expect(await s.bindChat("c".repeat(24), 43, "private", NOW)).toBeNull();
  });
  it("refuses expired codes", async () => {
    const s = new MemoryStore();
    await s.createLink({ code: "e".repeat(24), destination: "dm", lang: "en", now: NOW });
    expect(await s.bindChat("e".repeat(24), 1, "private", new Date(NOW.getTime() + 61 * 60_000))).toBeNull();
  });
  it("revokes by chat, acknowledges deliveries once, and never acks failures", async () => {
    const s = new MemoryStore();
    const l = await s.createLink({ code: "r".repeat(24), destination: "group", lang: "te", now: NOW });
    await s.bindChat(l.code, -100, "group", NOW);
    const d = await s.addDelivery({ linkId: l.id, kind: "card", telegramMessageId: 5, status: "sent", now: NOW });
    const ack = await s.ackDelivery(d.id, "gotit", new Date(NOW.getTime() + 1000));
    expect(ack).toMatchObject({ status: "acknowledged", ackKind: "gotit" });
    expect((await s.ackDelivery(d.id, "wait", new Date(NOW.getTime() + 5000)))?.ackKind).toBe("gotit");
    const f = await s.addDelivery({ linkId: l.id, kind: "card", telegramMessageId: null, status: "failed", now: NOW });
    expect(await s.ackDelivery(f.id, "gotit", NOW)).toBeNull();
    expect(await s.revokeChat(-100)).toBe(1);
    expect((await s.getLink(l.code))?.status).toBe("revoked");
    expect((await s.getLinkById(l.id))?.code).toBe(l.code);
  });
  it("link view hides chat ids", async () => {
    const s = new MemoryStore();
    const l = await s.createLink({ code: "v".repeat(24), destination: "dm", lang: "hi", now: NOW });
    const linked = (await s.bindChat(l.code, 987654321, "private", NOW))!;
    const v = await linkView(s, linked, NOW);
    expect(JSON.stringify(v)).not.toContain("987654321");
    expect(v).toMatchObject({ status: "linked", expired: false, lang: "hi" });
  });
});

describe("nudge cooldown", () => {
  const d = (mins: number, status: "sent" | "failed" = "sent") => ({ id: String(mins), linkId: "l", kind: "card" as const, telegramMessageId: 1, status, ackKind: null, createdAt: new Date(NOW.getTime() - mins * 60_000).toISOString(), acknowledgedAt: null });
  it("is 3 hours from the last send", () => {
    expect(nextNudgeAt([d(60)], NOW)).toBe(new Date(NOW.getTime() + 120 * 60_000).toISOString());
    expect(nextNudgeAt([d(181)], NOW)).toBeNull();
  });
  it("ignores failed sends", () => expect(nextNudgeAt([d(10, "failed")], NOW)).toBeNull());
});

describe("SupabaseStore", () => {
  it("talks PostgREST with the service key in headers, never in the URL", async () => {
    const f = vi.fn().mockResolvedValue(jsonResponse([{ id: "1", code: "x".repeat(24), destination: "dm", lang: "en", chat_id: null, chat_type: null, status: "pending", expires_at: NOW.toISOString(), created_at: NOW.toISOString(), linked_at: null }]));
    vi.stubGlobal("fetch", f);
    const s = new SupabaseStore("https://abc.supabase.co/", "service-key");
    const l = await s.createLink({ code: "x".repeat(24), destination: "dm", lang: "en", now: NOW });
    expect(l.status).toBe("pending");
    const [url, init] = f.mock.calls[0]!;
    expect(url).toBe("https://abc.supabase.co/rest/v1/telegram_links");
    expect(String(url)).not.toContain("service-key");
    expect((init as RequestInit).headers).toMatchObject({ apikey: "service-key", authorization: "Bearer service-key" });
  });
  it("binds only pending, unexpired rows via filters", async () => {
    const f = vi.fn().mockResolvedValue(jsonResponse([]));
    vi.stubGlobal("fetch", f);
    const s = new SupabaseStore("https://abc.supabase.co", "k");
    expect(await s.bindChat("y".repeat(24), 1, "private", NOW)).toBeNull();
    const url = String(f.mock.calls[0]![0]);
    expect(url).toContain("status=eq.pending");
    expect(url).toContain("expires_at=gt.");
  });
  it("throws on HTTP errors so routes fail closed", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ message: "no" }, 401)));
    await expect(new SupabaseStore("https://abc.supabase.co", "k").getLink("z".repeat(24))).rejects.toThrow("supabase 401");
  });
});

describe("Telegram area and latest-link lookup", () => {
  it("returns the most recently linked row when two Hindi DMs share a chat id", async () => {
    const s = new MemoryStore();
    const earlier = new Date("2026-11-29T06:00:00.000Z");
    const later = new Date("2026-11-29T07:00:00.000Z");
    const a = await s.createLink({ code: "A".repeat(24), destination: "dm", lang: "hi", now: earlier });
    await s.bindChat(a.code, 42424242, "private", earlier);
    const b = await s.createLink({ code: "B".repeat(24), destination: "dm", lang: "hi", now: later });
    await s.bindChat(b.code, 42424242, "private", later);
    const found = await s.getLinkedByChat(42424242);
    expect(found?.id).toBe(b.id);
    expect(found?.lang).toBe("hi");
    expect(found?.status).toBe("linked");
    expect(found?.chatId).toBe(42424242);
  });
  it("ensureLinked reuses the active link and patchLink stores area without names", async () => {
    const s = new MemoryStore();
    const first = await s.ensureLinked({ chatId: 7, chatType: "private", lang: "te", now: NOW });
    const again = await s.ensureLinked({ chatId: 7, chatType: "private", lang: "en", now: NOW });
    expect(again.id).toBe(first.id);
    expect(again.lang).toBe("te");
    const patched = await s.patchLink(first.id, { lat: 28.6139, lon: 77.209, city: "Delhi", cityId: "delhi", areaLabel: "Delhi NCR" });
    expect(patched).toMatchObject({ lat: 28.6139, cityId: "delhi", areaLabel: "Delhi NCR" });
    expect(JSON.stringify(patched)).not.toMatch(/Amma|age|asthma/i);
    expect((await s.setLangForChat(7, "hi"))?.lang).toBe("hi");
  });
  it("Supabase getLinkedByChat asks for the latest linked_at and maps string chat ids", async () => {
    const f = vi.fn().mockResolvedValue(jsonResponse([{ id: "1", code: "x".repeat(24), destination: "dm", lang: "hi", chat_id: "9876543210", chat_type: "private", status: "linked", expires_at: NOW.toISOString(), created_at: NOW.toISOString(), linked_at: NOW.toISOString(), area_label: "Delhi NCR", lat: 28.6, lon: 77.2, city: "Delhi", city_id: "delhi", routine: null }]));
    vi.stubGlobal("fetch", f);
    const s = new SupabaseStore("https://abc.supabase.co", "k");
    const l = await s.getLinkedByChat(9876543210);
    expect(l?.chatId).toBe(9876543210);
    expect(l?.cityId).toBe("delhi");
    const url = String(f.mock.calls[0]![0]);
    expect(url).toContain("chat_id=eq.9876543210");
    expect(url).toContain("status=eq.linked");
    expect(url).toContain("order=linked_at.desc.nullslast,created_at.desc");
    expect(url).toContain("limit=1");
  });
});
