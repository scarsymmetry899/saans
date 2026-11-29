import { describe, expect, it, vi } from "vitest";
import { applyWords, buildCard, plainText, telegramHtml, voiceScript, wordsOf } from "@/lib/copy/card";
import { reword, validateWords } from "@/lib/copy/gemini";
import { reasonText } from "@/lib/copy/reasons";
import { SOURCES, TIPS, tipsFor } from "@/lib/copy/tips";
import { decide } from "@/lib/decision/engine";
import { input, jsonResponse, SENSITIVE } from "../helpers";

const poor = decide(input(118, { profile: SENSITIVE }));
const good = decide(input(20));

describe("buildCard", () => {
  it("English poor-air card matches the approved design copy", () => {
    const c = buildCard(poor, "en", { name: "Ramesh ji" });
    expect(c.hello).toBe("Namaste, Ramesh ji");
    expect(c.situation).toBe("Air is poor right now.");
    expect(c.common).toBe("PM2.5 118 · India 293 · US 195");
    expect(c.rows.map((r) => r.verdict)).toEqual(["Wait", "Keep shut", "Switch on", "Wear N95"]);
    expect(c.rows[0]!.detail).toBe("Safer 10:00 AM–12:00 PM · ~30% cleaner");
    expect(c.myth?.myth).toContain("immunity");
    expect(c.via).toBe("fallback");
    expect(c.rel?.cigLabel).toMatch(/5\.4 cigarettes/);
    expect(c.rel?.whoLabel).toMatch(/7.9× the WHO/);
  });
  it("Hindi and Telugu cards use their own words", () => {
    expect(buildCard(poor, "hi").rows[0]!.verdict).toBe("रुकिए");
    expect(buildCard(poor, "te").rows[0]!.verdict).toBe("ఆగండి");
    expect(buildCard(poor, "hi").hello).toBe("नमस्ते");
  });
  it("good-air card opens windows and has no myth", () => {
    const c = buildCard(good, "en");
    expect(c.rows.map((r) => r.verdict)).toEqual(["Go ahead", "Open them", "Optional", "Not needed"]);
    expect(c.myth).toBeNull();
  });
  it("unknown data says so and shows no numbers", () => {
    const c = buildCard(decide(input(null, { pm25_24h: null })), "en");
    expect(c.situation).toBe("We could not get a reading.");
    expect(c.common).toBeNull();
  });
  it("stale readings carry a caution line", () => {
    const c = buildCard(decide(input(118, { stale: true })), "en");
    expect(c.stale).toMatch(/Reading from 8:30 AM/);
  });
});

describe("output formats", () => {
  it("Telegram HTML escapes names and only uses b/i", () => {
    const html = telegramHtml(buildCard(poor, "en", { name: "<script>x</script>" }), { city: "Delhi & NCR" });
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("Delhi &amp; NCR");
    const tags = new Set([...html.matchAll(/<\/?([a-z]+)/g)].map((m) => m[1]));
    expect([...tags].every((x) => x === "b" || x === "i" || x === "a")).toBe(true);
  });
  it("puts each why on its own line so Hindi does not wrap mid-word", () => {
    const card = buildCard(poor, "hi");
    const html = telegramHtml(card);
    for (const r of card.rows) {
      expect(html).toContain(`: ${r.verdict}</b>`);
      expect(html).not.toContain(`${r.verdict}</b>. ${r.why}`);
      const after = html.split(`: ${r.verdict}</b>`)[1] ?? "";
      expect(after.startsWith("\n")).toBe(true);
      expect(after).toContain(r.why);
    }
  });
  it("plain text and voice script include every verdict", () => {
    const c = buildCard(poor, "en");
    for (const r of c.rows) {
      expect(plainText(c)).toContain(r.verdict);
      expect(voiceScript(c)).toContain(r.verdict);
    }
    expect(voiceScript(c)).not.toMatch(/[🚶🪟]/u);
  });
});

describe("Gemini wording guard", () => {
  const card = buildCard(poor, "en");
  const tmpl = wordsOf(card);
  it("accepts rewording without new numbers", () => {
    const w = { ...tmpl, situation: "The air outside is poor at the moment." };
    expect(validateWords(w, tmpl)).toEqual(w);
  });
  it("rejects invented numbers", () => expect(validateWords({ ...tmpl, maskWhy: "Blocks 99% of dust." }, tmpl)).toBeNull());
  it("rejects markup and extra keys", () => {
    expect(validateWords({ ...tmpl, situation: "<b>bad</b>" }, tmpl)).toBeNull();
    expect(validateWords({ ...tmpl, extra: "x" }, tmpl)).toBeNull();
  });
  it("applyWords changes reasons only, never verdicts or impacts", () => {
    const out = applyWords(card, { ...tmpl, walkWhy: "Mornings are dirtiest today." });
    expect(out.rows[0]!.verdict).toBe(card.rows[0]!.verdict);
    expect(out.rows[0]!.detail).toBe(card.rows[0]!.detail);
    expect(out.rows[0]!.why).toBe("Mornings are dirtiest today.");
    expect(out.via).toBe("gemini");
  });
  it("without a key it returns the template card and makes no call", async () => {
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    expect((await reword(card, { band: "poor", walk: "wait" }, {})).via).toBe("fallback");
    expect(f).not.toHaveBeenCalled();
  });
  it("uses Gemini output when valid", async () => {
    const words = { ...tmpl, situation: "Outside air is poor just now." };
    const f = vi.fn().mockResolvedValue(jsonResponse({ candidates: [{ content: { parts: [{ text: JSON.stringify(words) }] } }] }));
    vi.stubGlobal("fetch", f);
    const out = await reword(buildCard(poor, "en", { name: "unique-1" }), { band: "poor", walk: "wait" }, { apiKey: "k" });
    expect(out.via).toBe("gemini");
    expect(out.situation).toBe("Outside air is poor just now.");
    const [url, init] = f.mock.calls[0]!;
    expect(String(url)).toContain(":generateContent");
    expect(String(url)).not.toContain("k");
    expect((init as RequestInit).headers).toMatchObject({ "x-goog-api-key": "k" });
    expect(JSON.parse(String((init as RequestInit).body)).generationConfig.temperature).toBe(0.2);
  });
  it("falls back on HTTP errors, bad JSON and network failures", async () => {
    const c = buildCard(decide(input(100)), "te");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({}, 500)));
    expect((await reword(c, { band: "poor", walk: "wait" }, { apiKey: "k" })).via).toBe("fallback");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ candidates: [{ content: { parts: [{ text: "not json" }] } }] })));
    expect((await reword(c, { band: "poor", walk: "wait" }, { apiKey: "k" })).via).toBe("fallback");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("boom")));
    expect((await reword(c, { band: "poor", walk: "wait" }, { apiKey: "k" })).via).toBe("fallback");
  });
});

describe("tips", () => {
  it("every tip cites an https source", () => {
    for (const tip of Object.values(TIPS)) expect(tip.source.url).toMatch(/^https:\/\//);
    for (const s of Object.values(SOURCES)) expect(s.url).toMatch(/^https:\/\//);
  });
  it("errands only appear with a real cleaner slot", () => {
    expect(tipsFor(poor).map((x) => x.id)).toContain("errands");
    const flat = decide(input(118, { hourlyForecast: [] }));
    expect(tipsFor(flat).map((x) => x.id)).not.toContain("errands");
  });
  it("clean days get a short list", () => expect(tipsFor(good)).toHaveLength(2));
});

describe("reason text", () => {
  it("renders the scale reason with real numbers in each language", () => {
    const r = { code: "SCALE_NAQI_VS_EPA" as const, values: { pm: 118, naqi: 293, epa: 195 } };
    expect(reasonText("en", r).body).toBe("118 µg/m³ is 293 in India and 195 in the US. Same air, different scales.");
    expect(reasonText("hi", r).body).toContain("293");
    expect(reasonText("te", r).title).toBe("రెండు స్కేల్‌లు");
  });
  it("formats stale times in IST", () => {
    expect(reasonText("en", { code: "STALE_SOURCE", values: { name: "OpenAQ", observedAt: "2026-11-27T20:50:00Z" } }).body).toContain("2:20 AM");
  });
});
