import { describe, expect, it, vi } from "vitest";
import { MemoryStore, hasArea, type Link } from "@/lib/store";
import { handleUpdate, type Outcome, type Update } from "@/lib/telegram/webhook";
import type { TelegramApi } from "@/lib/telegram/bot";
import type { AskResult } from "@/lib/telegram/ask";
import { t } from "@/i18n";
import { NOW } from "../helpers";

interface Call { method: string; payload: Record<string, unknown> }

function apiLog() {
  const calls: Call[] = [];
  const api = (async (method, payload) => {
    calls.push({ method, payload: payload as Record<string, unknown> });
    return { ok: true, result: { message_id: 99 } };
  }) as TelegramApi;
  return { api, calls };
}

function msg(text: string, chatId: number, type = "private"): Update {
  return { update_id: 1, message: { message_id: 1, text, chat: { id: chatId, type } } };
}

async function linked(store: MemoryStore, chatId: number, lang: "en" | "hi" | "te" = "hi", area = true): Promise<Link> {
  const link = await store.ensureLinked({ chatId, chatType: "private", lang, now: NOW });
  if (!area) return link;
  return (await store.patchLink(link.id, { lat: 28.6139, lon: 77.209, city: "Delhi", cityId: "delhi", areaLabel: "Delhi NCR" }))!;
}

function harness() {
  const store = new MemoryStore();
  const { api, calls } = apiLog();
  const delivered: { mode: string; id: string }[] = [];
  const asked: string[] = [];
  const deliverCard = async (_s: unknown, _a: unknown, link: Link, _now: Date, mode: "card" | "day" = "card") => {
    delivered.push({ mode, id: link.id });
    return mode;
  };
  const answerAsk = async (text: string): Promise<AskResult> => {
    asked.push(text);
    return { text: "Delhi: PM2.5 171, India 339.", via: "gemini", usedTools: ["getAir"] };
  };
  const startCheckin = async () => "checkin" as const;
  const run = (u: Update) => handleUpdate(u, { store, api, now: NOW, deliverCard, answerAsk, startCheckin });
  const texts = () => calls.filter((c) => c.method === "sendMessage").map((c) => String(c.payload.text));
  return { store, api, calls, delivered, asked, run, texts };
}

describe("linked vs unlinked commands", () => {
  it("finds the latest of two linked Hindi DMs and sends today's card on /start, real help on /help", async () => {
    const h = harness();
    const early = new Date(NOW.getTime() - 3600_000);
    const a = await h.store.createLink({ code: "Z7fWyy8g3S2HoSo9mBucyUgA", destination: "dm", lang: "hi", now: early });
    await h.store.bindChat(a.code, 111222333, "private", early);
    const b = await h.store.createLink({ code: "1CoKbsJqYF-BVY6NYqcvGvrX", destination: "dm", lang: "hi", now: NOW });
    await h.store.bindChat(b.code, 111222333, "private", NOW);
    await h.store.patchLink(b.id, { lat: 28.6139, lon: 77.209, city: "Delhi", cityId: "delhi", areaLabel: "Delhi NCR" });
    expect((await h.store.getLinkedByChat(111222333))?.id).toBe(b.id);

    expect(await h.run(msg("/help", 111222333))).toBe("help");
    const help = h.texts().at(-1)!;
    expect(help).toMatch(/[\u0900-\u097F]/);
    expect(help).not.toMatch(/वेबसाइट का लिंक/);
    expect(help).toMatch(/\/start|आज/);

    h.delivered.length = 0;
    expect(await h.run(msg("/start", 111222333))).toBe("card");
    expect(h.delivered).toEqual([{ mode: "card", id: b.id }]);
  });

  it("unlinked /start offers language then city, and never says to open the website", async () => {
    const h = harness();
    expect(await h.run(msg("/start", 50))).toBe("setup");
    const t0 = h.texts()[0]!;
    expect(t0).not.toMatch(/website|वेबसाइट/i);
    const kb = (h.calls[0]!.payload.reply_markup as { inline_keyboard: { callback_data: string }[][] }).inline_keyboard;
    expect(kb.flat().map((b) => b.callback_data)).toEqual(["lang:hi", "lang:te", "lang:en"]);

    expect(await h.run({ update_id: 2, callback_query: { id: "c1", data: "lang:te", message: { message_id: 1, chat: { id: 50, type: "private" } } } })).toBe("language");
    const link = await h.store.getLinkedByChat(50);
    expect(link?.lang).toBe("te");
    expect(hasArea(link)).toBe(false);
    expect(h.texts().some((x) => x.includes("తెలుగు") || /language|భాష/i.test(x))).toBe(true);

    expect(await h.run({ update_id: 3, callback_query: { id: "c2", data: "city:delhi", message: { message_id: 2, chat: { id: 50, type: "private" } } } })).toBe("city");
    const saved = await h.store.getLinkedByChat(50);
    expect(saved?.cityId).toBe("delhi");
    expect(saved?.lang).toBe("te");
    expect(h.delivered).toHaveLength(1);
  });

  it("an expired start code on an already-linked chat still sends today's card", async () => {
    const h = harness();
    const link = await linked(h.store, 88, "en");
    const out = await h.run(msg("/start already-used-code-xx", 88));
    expect(out).toBe("card");
    expect(h.delivered[0]?.id).toBe(link.id);
  });

  it("/language and the Language menu persist a new language on the link", async () => {
    const h = harness();
    await linked(h.store, 21, "en");
    expect(await h.run(msg("/language", 21))).toBe("language");
    expect(await h.run({ update_id: 4, callback_query: { id: "c3", data: "lang:hi", message: { message_id: 3, chat: { id: 21, type: "private" } } } })).toBe("language");
    expect((await h.store.getLinkedByChat(21))?.lang).toBe("hi");
    expect(h.texts().at(-1)).toMatch(/हिंदी/);
  });

  it("menu buttons send the card, the day, check-in, help and stop", async () => {
    const h = harness();
    await linked(h.store, 22, "en");
    expect(await h.run(msg(t("en", "tg.menu.air"), 22))).toBe("card");
    expect(await h.run(msg(t("en", "tg.menu.day"), 22))).toBe("day");
    expect(await h.run(msg(t("en", "tg.menu.checkin"), 22))).toBe("checkin");
    expect(await h.run(msg(t("en", "tg.menu.help"), 22))).toBe("help");
    expect(await h.run(msg(t("en", "tg.menu.stop"), 22))).toBe("stopped");
    expect((await h.store.getLinkedByChat(22))).toBeNull();
  });

  it("linked but no city is prompted in Telegram, not sent to the website", async () => {
    const h = harness();
    await linked(h.store, 23, "hi", false);
    expect(await h.run(msg("/start", 23))).toBe("need_city");
    expect(h.texts().join("\n")).toMatch(/शहर|city/i);
    expect(h.texts().join("\n")).not.toMatch(/वेबसाइट/);
  });

  it("free-text in a linked chat goes to the AI, groups are ignored, and the hourly cap is enforced", async () => {
    const h = harness();
    await linked(h.store, 24, "en");
    expect(await h.run(msg("Is a walk all right this evening?", 24))).toBe("asked");
    expect(h.asked).toEqual(["Is a walk all right this evening?"]);
    expect(h.texts().at(-1)).toContain("PM2.5 171");
    expect(await h.run(msg("hello from the group", 24, "group"))).toBe("ignored");

    const limited = harness();
    await linked(limited.store, 25, "en");
    const outcomes: Outcome[] = [];
    for (let i = 0; i < 11; i++) outcomes.push(await limited.run(msg(`question ${i} about the air`, 25)));
    expect(outcomes.filter((o) => o === "asked")).toHaveLength(10);
    expect(outcomes.at(-1)).toBe("rate_limited");
  });
});
