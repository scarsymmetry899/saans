import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as health } from "@/app/api/health/route";
import { GET as compareRoute } from "@/app/api/compare/route";
import { GET as airRoute } from "@/app/api/air/route";
import { POST as decide } from "@/app/api/decide/route";
import { POST as copy } from "@/app/api/copy/route";
import { GET as linkGet, POST as linkPost } from "@/app/api/telegram/link/route";
import { POST as send } from "@/app/api/telegram/send/route";
import { POST as nudge } from "@/app/api/telegram/nudge/route";
import { POST as webhook } from "@/app/api/telegram/webhook/route";
import { POST as checkin } from "@/app/api/checkin/route";
import { MemoryStore, setStore } from "@/lib/store";
import { jsonRequest, jsonResponse, openMeteoPayload } from "../helpers";

const BASE = "https://saans.test";
const SECRET = "s3cret-token_abc";
let ipSeq = 0;
let latSeq = 0;
const ip = () => ({ "x-forwarded-for": `10.0.${Math.floor(++ipSeq / 250)}.${ipSeq % 250}` });
/** A fresh coordinate per test so the per-instance compare cache never leaks between tests. */
const lat = () => 20 + ++latSeq * 0.01;
const PROFILE = { ageBand: "70-79", conditions: ["none"], morningWalk: "yes", usualWalkTime: "06:30", hasPurifier: "yes" };

interface TgCall { method: string; payload: Record<string, unknown> }
let tgCalls: TgCall[];
let tgReply: (method: string) => unknown;
let omUp: boolean;

function stubNetwork() {
  vi.stubGlobal("fetch", vi.fn(async (url: string | URL, init?: RequestInit) => {
    const u = String(url);
    if (u.startsWith("https://air-quality-api.open-meteo.com")) return omUp ? jsonResponse(openMeteoPayload(new Date())) : jsonResponse({ error: true }, 500);
    if (u.startsWith("https://api.telegram.org/")) {
      const method = u.split("/").pop()!;
      tgCalls.push({ method, payload: JSON.parse(String(init?.body ?? "{}")) });
      return jsonResponse(tgReply(method));
    }
    return jsonResponse({}, 404);
  }));
}

function telegramOn() {
  vi.stubEnv("TELEGRAM_BOT_TOKEN", "123:abc");
  vi.stubEnv("TELEGRAM_BOT_USERNAME", "SaansTestBot");
  vi.stubEnv("TELEGRAM_WEBHOOK_SECRET", SECRET);
}

const hook = (update: unknown, secret: string | null = SECRET) =>
  webhook(jsonRequest(`${BASE}/api/telegram/webhook`, update, secret ? { "x-telegram-bot-api-secret-token": secret } : {}));

async function linkedCode(lang: "en" | "hi" | "te" = "hi", chatId = 777) {
  const res = await linkPost(jsonRequest(`${BASE}/api/telegram/link`, { destination: "dm", lang }, ip()));
  const { code } = (await res.json()) as { code: string };
  await hook({ update_id: 1, message: { message_id: 1, text: `/start ${code}`, chat: { id: chatId, type: "private" } } });
  return code;
}

beforeEach(() => {
  setStore(new MemoryStore());
  tgCalls = [];
  tgReply = (m) => (m === "sendMessage" ? { ok: true, result: { message_id: 42 } } : { ok: true, result: true });
  omUp = true;
  vi.stubEnv("TELEGRAM_BOT_TOKEN", "");
  vi.stubEnv("TELEGRAM_BOT_USERNAME", "");
  vi.stubEnv("TELEGRAM_WEBHOOK_SECRET", "");
  vi.stubEnv("GEMINI_API_KEY", "");
  vi.stubEnv("DATA_GOV_IN_API_KEY", "");
  vi.stubEnv("OPENAQ_API_KEY", "");
  stubNetwork();
});

describe("GET /api/health", () => {
  it("reports booleans only", async () => {
    const body = await (await health()).json();
    expect(body).toEqual({ ok: true, sources: { openMeteo: true, cpcb: false, openaq: false }, gemini: false, telegram: { send: false, webhook: false }, store: "memory" });
  });
  it("never echoes secrets", async () => {
    telegramOn();
    vi.stubEnv("GEMINI_API_KEY", "AIza-very-secret");
    const text = await (await health()).text();
    expect(text).not.toContain("123:abc");
    expect(text).not.toContain("AIza");
    expect(text).not.toContain(SECRET);
    expect(JSON.parse(text).telegram).toEqual({ send: true, webhook: true });
  });
  it("is not cached", async () => {
    expect((await health()).headers.get("cache-control")).toBe("no-store");
  });
});

describe("GET /api/compare", () => {
  it("returns indexed sources with CDN caching", async () => {
    const res = await compareRoute(new Request(`${BASE}/api/compare?lat=${lat()}&lon=77.2&city=Delhi`, { headers: ip() }));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("s-maxage=900");
    const body = await res.json();
    expect(body.sources[0].id).toBe("open-meteo");
    expect(body.sources[0].naqi.index).toBeGreaterThan(0);
    expect(body.sources[0].epa.index).toBeGreaterThan(0);
    expect(body.missing.map((m: { id: string }) => m.id).sort()).toEqual(["cpcb", "openaq"]);
  });
  it("rejects coordinates outside India", async () => {
    const res = await compareRoute(new Request(`${BASE}/api/compare?lat=51.5&lon=-0.1`, { headers: ip() }));
    expect(res.status).toBe(400);
  });
  it("rejects missing coordinates", async () => {
    expect((await compareRoute(new Request(`${BASE}/api/compare`, { headers: ip() }))).status).toBe(400);
  });
  it("returns 503 no_data when every source is down", async () => {
    omUp = false;
    const res = await compareRoute(new Request(`${BASE}/api/compare?lat=${lat()}&lon=77.2`, { headers: ip() }));
    expect(res.status).toBe(503);
    expect((await res.json()).error).toBe("no_data");
  });
  it("rate-limits at 30 per minute per IP", async () => {
    const h = ip();
    const l = lat();
    for (let i = 0; i < 30; i++) expect((await compareRoute(new Request(`${BASE}/api/compare?lat=${l}&lon=77.2`, { headers: h }))).status).toBe(200);
    const res = await compareRoute(new Request(`${BASE}/api/compare?lat=${l}&lon=77.2`, { headers: h }));
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
  });
});

describe("GET /api/air", () => {
  it("returns the compare result plus a how-we-got-this-number breakdown", async () => {
    const res = await airRoute(new Request(`${BASE}/api/air?lat=${lat()}&lon=77.2&city=Delhi`, { headers: ip() }));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("s-maxage=900");
    const body = await res.json();
    expect(body.breakdown.pick.rule).toBe("model");
    expect(body.breakdown.chosen.sourceId).toBe("open-meteo");
    expect(body.breakdown.naqi.index).toBeGreaterThan(0);
    expect(body.breakdown.epa.index).toBeGreaterThan(0);
    expect(body.breakdown.sources.map((s: { id: string; status: string }) => [s.id, s.status])).toEqual([
      ["open-meteo", "used"],
      ["cpcb", "not_configured"],
      ["openaq", "not_configured"],
    ]);
  });
  it("rejects coordinates outside India", async () => {
    expect((await airRoute(new Request(`${BASE}/api/air?lat=51.5&lon=-0.1`, { headers: ip() }))).status).toBe(400);
  });
  it("returns 503 no_data when every source is down", async () => {
    omUp = false;
    const res = await airRoute(new Request(`${BASE}/api/air?lat=${lat()}&lon=77.2`, { headers: ip() }));
    expect(res.status).toBe(503);
    expect((await res.json()).error).toBe("no_data");
  });
});

describe("POST /api/decide", () => {
  it("returns a deterministic decision", async () => {
    const res = await decide(jsonRequest(`${BASE}/api/decide`, { lat: lat(), lon: 77.2, profile: PROFILE }, ip()));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.decision.band).toBeTruthy();
    expect(body.decision.walk.action).toBeTruthy();
    expect(body.primary).toBe("open-meteo");
  });
  it("415 without a JSON content type", async () => {
    const res = await decide(new Request(`${BASE}/api/decide`, { method: "POST", body: "{}", headers: ip() }));
    expect(res.status).toBe(415);
  });
  it("400 on malformed JSON", async () => {
    const res = await decide(new Request(`${BASE}/api/decide`, { method: "POST", body: "{nope", headers: { "content-type": "application/json", ...ip() } }));
    expect(res.status).toBe(400);
  });
  it("413 on an oversized body", async () => {
    const res = await decide(jsonRequest(`${BASE}/api/decide`, { pad: "x".repeat(9000) }, ip()));
    expect(res.status).toBe(413);
  });
  it("400 on an unknown age band", async () => {
    const res = await decide(jsonRequest(`${BASE}/api/decide`, { lat: lat(), lon: 77.2, profile: { ...PROFILE, ageBand: "20-29" } }, ip()));
    expect(res.status).toBe(400);
  });
});

describe("POST /api/copy", () => {
  it("returns a Hindi template card when Gemini is off", async () => {
    const res = await copy(jsonRequest(`${BASE}/api/copy`, { lat: lat(), lon: 77.2, city: "Delhi", profile: PROFILE, lang: "hi", name: "Sunita ji" }, ip()));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.via).toBe("fallback");
    expect(body.card.lang).toBe("hi");
    expect(body.card.hello).toContain("Sunita ji");
    expect(Array.isArray(body.tips)).toBe(true);
  });
  it("cleans hostile names", async () => {
    const res = await copy(jsonRequest(`${BASE}/api/copy`, { lat: lat(), lon: 77.2, profile: PROFILE, lang: "en", name: "Ma\u202Eji\u0000" }, ip()));
    const body = await res.json();
    expect(body.card.hello).not.toMatch(/[\u202E\u0000]/);
  });
  it("rejects an unsupported language", async () => {
    const res = await copy(jsonRequest(`${BASE}/api/copy`, { lat: lat(), lon: 77.2, profile: PROFILE, lang: "fr" }, ip()));
    expect(res.status).toBe(400);
  });
  it("rate-limits at 10 per minute", async () => {
    const h = ip();
    const l = lat();
    for (let i = 0; i < 10; i++) await copy(jsonRequest(`${BASE}/api/copy`, { lat: l, lon: 77.2, profile: PROFILE, lang: "en" }, h));
    expect((await copy(jsonRequest(`${BASE}/api/copy`, { lat: l, lon: 77.2, profile: PROFILE, lang: "en" }, h))).status).toBe(429);
  });
});

describe("Telegram disabled", () => {
  it("link POST is 503 telegram_disabled", async () => {
    const res = await linkPost(jsonRequest(`${BASE}/api/telegram/link`, { destination: "dm", lang: "hi" }, ip()));
    expect(res.status).toBe(503);
    expect((await res.json()).error).toBe("telegram_disabled");
  });
  it("send and nudge are 503", async () => {
    expect((await send(jsonRequest(`${BASE}/api/telegram/send`, {}, ip()))).status).toBe(503);
    expect((await nudge(jsonRequest(`${BASE}/api/telegram/nudge`, {}, ip()))).status).toBe(503);
  });
  it("webhook is 503 without token and secret", async () => {
    expect((await hook({ update_id: 1 })).status).toBe(503);
  });
});

describe("POST/GET /api/telegram/link", () => {
  beforeEach(telegramOn);
  it("creates a one-time deep link", async () => {
    const res = await linkPost(jsonRequest(`${BASE}/api/telegram/link`, { destination: "dm", lang: "te" }, ip()));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.code).toMatch(/^[A-Za-z0-9_-]{24}$/);
    expect(body.url).toBe(`https://t.me/SaansTestBot?start=${body.code}`);
    expect(new Date(body.expiresAt).getTime() - Date.now()).toBeGreaterThan(59 * 60_000);
  });
  it("uses startgroup for a family group", async () => {
    const body = await (await linkPost(jsonRequest(`${BASE}/api/telegram/link`, { destination: "group", lang: "hi" }, ip()))).json();
    expect(body.url).toContain("?startgroup=");
  });
  it("refuses cross-origin calls", async () => {
    const res = await linkPost(jsonRequest(`${BASE}/api/telegram/link`, { destination: "dm", lang: "hi" }, { origin: "https://evil.example", host: "saans.test", ...ip() }));
    expect(res.status).toBe(403);
  });
  it("GET shows status without the chat id", async () => {
    const code = await linkedCode("hi", 98765);
    const res = await linkGet(new Request(`${BASE}/api/telegram/link?code=${code}`));
    const text = await res.text();
    expect(JSON.parse(text).status).toBe("linked");
    expect(text).not.toContain("98765");
  });
  it("GET 404 for an unknown code", async () => {
    expect((await linkGet(new Request(`${BASE}/api/telegram/link?code=${"a".repeat(24)}`))).status).toBe(404);
  });
  it("GET 400 for a malformed code", async () => {
    expect((await linkGet(new Request(`${BASE}/api/telegram/link?code=../etc`))).status).toBe(400);
  });
  it("rate-limits link creation at 10 per 10 minutes", async () => {
    const h = ip();
    for (let i = 0; i < 10; i++) await linkPost(jsonRequest(`${BASE}/api/telegram/link`, { destination: "dm", lang: "hi" }, h));
    expect((await linkPost(jsonRequest(`${BASE}/api/telegram/link`, { destination: "dm", lang: "hi" }, h))).status).toBe(429);
  });
});

describe("POST /api/telegram/webhook", () => {
  beforeEach(telegramOn);
  it("401 with a wrong secret", async () => {
    expect((await hook({ update_id: 1 }, "wrong")).status).toBe(401);
  });
  it("401 with no secret header", async () => {
    expect((await hook({ update_id: 1 }, null)).status).toBe(401);
  });
  it("/start <code> binds the chat and welcomes in the link language", async () => {
    const res = await linkPost(jsonRequest(`${BASE}/api/telegram/link`, { destination: "dm", lang: "hi" }, ip()));
    const { code } = await res.json();
    const out = await (await hook({ update_id: 2, message: { message_id: 1, text: `/start ${code}`, chat: { id: 5, type: "private" } } })).json();
    expect(out.outcome).toBe("linked");
    const msg = tgCalls.find((c) => c.method === "sendMessage")!;
    expect(msg.payload.chat_id).toBe(5);
    expect(String(msg.payload.text)).toMatch(/[\u0900-\u097F]/);
  });
  it("a code cannot be used twice", async () => {
    const code = await linkedCode();
    const out = await (await hook({ update_id: 3, message: { message_id: 2, text: `/start ${code}`, chat: { id: 6, type: "private" } } })).json();
    expect(out.outcome).toBe("link_invalid");
  });
  it("plain /start on an unlinked chat starts in-Telegram setup", async () => {
    const out = await (await hook({ update_id: 4, message: { message_id: 1, text: "/start", chat: { id: 5, type: "private" } } })).json();
    expect(out.outcome).toBe("setup");
    const msg = tgCalls.find((c) => c.method === "sendMessage");
    expect(String(msg?.payload.text)).toMatch(/language|भाषा|భాష/i);
    const kb = (msg?.payload.reply_markup as { inline_keyboard?: { callback_data: string }[][] })?.inline_keyboard;
    expect(kb?.flat().map((b) => b.callback_data)).toEqual(["lang:hi", "lang:te", "lang:en"]);
  });
  it("/help replies, and uses the chat's language once linked", async () => {
    const unlinked = await (await hook({ update_id: 14, message: { message_id: 1, text: "/help", chat: { id: 77, type: "private" } } })).json();
    expect(unlinked.outcome).toBe("help");
    const helpEn = tgCalls.find((c) => c.method === "sendMessage" && c.payload.chat_id === 77);
    expect(String(helpEn?.payload.text)).toMatch(/I am Saans/i);
    expect(String(helpEn?.payload.text)).not.toMatch(/Saans website/i);
    expect(String(helpEn?.payload.text)).toMatch(/\/language/);
    await linkedCode("hi", 78);
    tgCalls.length = 0;
    const out = await (await hook({ update_id: 15, message: { message_id: 2, text: "/help", chat: { id: 78, type: "private" } } })).json();
    expect(out.outcome).toBe("help");
    const helpHi = tgCalls.find((c) => c.method === "sendMessage");
    expect(String(helpHi?.payload.text)).toMatch(/[\u0900-\u097F]/);
  });
  it("/stop after a Hindi link replies in Hindi", async () => {
    await linkedCode("hi", 79);
    tgCalls.length = 0;
    const out = await (await hook({ update_id: 16, message: { message_id: 3, text: "/stop", chat: { id: 79, type: "private" } } })).json();
    expect(out.outcome).toBe("stopped");
    expect(String(tgCalls.find((c) => c.method === "sendMessage")?.payload.text)).toMatch(/[\u0900-\u097F]/);
  });
  it("Got it acknowledges the card and leaves the Check in button", async () => {
    const code = await linkedCode("en", 31);
    const sent = await (await send(jsonRequest(`${BASE}/api/telegram/send`, { code, lat: lat(), lon: 77.2, profile: PROFILE, lang: "en" }, ip()))).json();
    const out = await (await hook({ update_id: 5, callback_query: { id: "cq1", data: `gotit:${sent.deliveryId}`, message: { message_id: 42, chat: { id: 31 }, reply_markup: { inline_keyboard: [[{ text: "Got it", callback_data: `gotit:${sent.deliveryId}` }, { text: "Wait", callback_data: `wait:${sent.deliveryId}` }], [{ text: "Check in", callback_data: "ci:0:100:50:W:en:" }]] } } } })).json();
    expect(out.outcome).toBe("acked");
    const edit = tgCalls.find((c) => c.method === "editMessageReplyMarkup");
    const keyboard = (edit?.payload as { reply_markup?: { inline_keyboard?: unknown } }).reply_markup?.inline_keyboard;
    expect(keyboard).toEqual([[{ text: "Check in", callback_data: "ci:0:100:50:W:en:" }]]);
    const view = await (await linkGet(new Request(`${BASE}/api/telegram/link?code=${code}`))).json();
    expect(view.deliveries[0].status).toBe("acknowledged");
    expect(view.deliveries[0].ackKind).toBe("gotit");
  });
  it("unknown callback data is ignored", async () => {
    const out = await (await hook({ update_id: 6, callback_query: { id: "cq2", data: "drop table" } })).json();
    expect(out.outcome).toBe("ignored");
  });
  it("/stop revokes the link", async () => {
    const code = await linkedCode("en", 44);
    const out = await (await hook({ update_id: 7, message: { message_id: 3, text: "/stop", chat: { id: 44, type: "private" } } })).json();
    expect(out.outcome).toBe("stopped");
    expect((await (await linkGet(new Request(`${BASE}/api/telegram/link?code=${code}`))).json()).status).toBe("revoked");
  });
  it("being removed from a group revokes the link", async () => {
    const code = await linkedCode("en", -100123);
    const out = await (await hook({ update_id: 8, my_chat_member: { chat: { id: -100123, type: "supergroup" }, new_chat_member: { status: "left" } } })).json();
    expect(out.outcome).toBe("revoked");
    expect((await (await linkGet(new Request(`${BASE}/api/telegram/link?code=${code}`))).json()).status).toBe("revoked");
  });
  it("malformed JSON still returns 200 so Telegram does not retry", async () => {
    const res = await webhook(new Request(`${BASE}/api/telegram/webhook`, { method: "POST", body: "{bad", headers: { "x-telegram-bot-api-secret-token": SECRET } }));
    expect(res.status).toBe(200);
  });
});

describe("POST /api/telegram/send and /nudge", () => {
  beforeEach(telegramOn);
  const body = (code: string) => ({ code, lat: lat(), lon: 77.2, city: "Delhi", profile: PROFILE, lang: "hi", name: "Amma" });
  it("sends an escaped HTML card with Got-it buttons", async () => {
    const code = await linkedCode("hi", 900);
    const res = await send(jsonRequest(`${BASE}/api/telegram/send`, body(code), ip()));
    expect(res.status).toBe(200);
    const out = await res.json();
    expect(out.status).toBe("sent");
    const msg = tgCalls.filter((c) => c.method === "sendMessage").pop()!;
    expect(msg.payload.parse_mode).toBe("HTML");
    const kb = (msg.payload.reply_markup as { inline_keyboard: { callback_data: string }[][] }).inline_keyboard;
    expect(kb[0]![0]!.callback_data).toBe(`gotit:${out.deliveryId}`);
    expect(kb[1]![0]!.callback_data).toMatch(/^ci:0:\d+:\d+:[WPRMSDIX]+:hi:$/);
    expect(String(msg.payload.text)).toMatch(/सिगरेट|cigarette/i);
  });
  it("409 when the link is not yet connected", async () => {
    const { code } = await (await linkPost(jsonRequest(`${BASE}/api/telegram/link`, { destination: "dm", lang: "hi" }, ip()))).json();
    expect((await send(jsonRequest(`${BASE}/api/telegram/send`, body(code), ip()))).status).toBe(409);
  });
  it("404 for an unknown code", async () => {
    expect((await send(jsonRequest(`${BASE}/api/telegram/send`, body("b".repeat(24)), ip()))).status).toBe(404);
  });
  it("a 403 from Telegram marks failed and revokes the link", async () => {
    const code = await linkedCode("hi", 901);
    tgReply = () => ({ ok: false, error_code: 403, description: "Forbidden: bot was blocked by the user" });
    const res = await send(jsonRequest(`${BASE}/api/telegram/send`, body(code), ip()));
    expect(res.status).toBe(502);
    expect((await res.json()).blocked).toBe(true);
    expect((await (await linkGet(new Request(`${BASE}/api/telegram/link?code=${code}`))).json()).status).toBe("revoked");
  });
  it("rate-limits sends per code at 5 per 10 minutes", async () => {
    const code = await linkedCode("hi", 902);
    for (let i = 0; i < 5; i++) await send(jsonRequest(`${BASE}/api/telegram/send`, body(code), ip()));
    expect((await send(jsonRequest(`${BASE}/api/telegram/send`, body(code), ip()))).status).toBe(429);
  });
  it("nudge right after a card is on cooldown (429)", async () => {
    const code = await linkedCode("hi", 903);
    await send(jsonRequest(`${BASE}/api/telegram/send`, body(code), ip()));
    const res = await nudge(jsonRequest(`${BASE}/api/telegram/nudge`, { code, lang: "hi" }, ip()));
    expect(res.status).toBe(429);
    expect((await res.json()).nextAt).toBeTruthy();
  });
  it("nudge with nothing sent is 409 nothing_to_nudge", async () => {
    const code = await linkedCode("hi", 904);
    const res = await nudge(jsonRequest(`${BASE}/api/telegram/nudge`, { code, lang: "hi" }, ip()));
    expect(res.status).toBe(409);
    expect((await res.json()).status).toBe("nothing_to_nudge");
  });
  it("nudge sends after three hours when still unacknowledged", async () => {
    const code = await linkedCode("hi", 905);
    await send(jsonRequest(`${BASE}/api/telegram/send`, body(code), ip()));
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 3 * 60 * 60_000 + 1000);
    const res = await nudge(jsonRequest(`${BASE}/api/telegram/nudge`, { code, lang: "hi" }, ip()));
    expect(res.status).toBe(200);
    expect((await res.json()).status).toBe("sent");
  });
});

describe("POST /api/checkin", () => {
  const advice = {
    pm25: 118,
    windowPm25: 83,
    basedOn24h: false,
    windowsShut: true,
    purifierOn: true,
    sealRoom: false,
    maskOutside: true,
    shiftSuggested: true,
    stayIn: false,
    skipIncense: false,
  };
  it("returns avoided cigarettes computed in code", async () => {
    const res = await checkin(jsonRequest(`${BASE}/api/checkin`, { advice, answers: { windows: true, purifier: true, mask: true, shift: true } }, ip()));
    expect(res.status).toBe(200);
    const out = await res.json();
    expect(out.followedSome).toBe(true);
    expect(out.avoidedCigarettes).toBeGreaterThan(1);
    expect(out.avoidedLabel).toMatch(/^\d/);
    expect(out.questions).toContain("windows");
  });
  it("returns zero avoided when nothing was followed", async () => {
    const out = await (await checkin(jsonRequest(`${BASE}/api/checkin`, { advice, answers: {} }, ip()))).json();
    expect(out.followedSome).toBe(false);
    expect(out.avoidedCigarettes).toBe(0);
  });
  it("400 on a bad body", async () => {
    expect((await checkin(jsonRequest(`${BASE}/api/checkin`, { advice: { pm25: -1 } }, ip()))).status).toBe(400);
  });
});
