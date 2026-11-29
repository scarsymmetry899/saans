import { describe, expect, it } from "vitest";
import { answerQuestion, fallbackFromTools, validateAskText } from "@/lib/telegram/ask";
import type { Link } from "@/lib/store";
import { NOW } from "../helpers";

const link: Link = {
  id: "l1",
  code: "c".repeat(24),
  destination: "dm",
  lang: "en",
  chatId: 1,
  chatType: "private",
  status: "linked",
  expiresAt: NOW.toISOString(),
  createdAt: NOW.toISOString(),
  linkedAt: NOW.toISOString(),
  areaLabel: "Delhi NCR",
  lat: 28.6139,
  lon: 77.209,
  city: "Delhi",
  cityId: "delhi",
  routine: null,
};

const air = { city: "Delhi NCR", pm25: 171, naqi: 339, epa: 246, cigarettes: "9.4", whoTimes: "14", primarySource: "station", stale: false, sources: [] };
const decision = { city: "Delhi NCR", walk: { action: "wait", window: "14:00–16:00" }, windows: "shut", purifier: "on", mask: "n95", situation: "The air is severe." };

describe("ask text guard", () => {
  const json = JSON.stringify([air, decision]);
  it("allows numbers that appeared in tool results", () => {
    expect(validateAskText("Delhi NCR: PM2.5 171, India 339, about 9.4 cigarettes. Walk: wait until 14:00–16:00.", json)).toBeTruthy();
  });
  it("rejects unsourced numbers", () => {
    expect(validateAskText("The AQI is 512 today.", json)).toBeNull();
  });
  it("strips markup", () => {
    expect(validateAskText("<b>171</b> is the reading", json)).toBe("171 is the reading");
  });
});

describe("answerQuestion with a mocked Gemini", () => {
  it("calls tools and only keeps a reply whose numbers came from them", async () => {
    const tools: string[] = [];
    const generate = async (body: unknown) => {
      const contents = (body as { contents: { parts: { functionCall?: { name: string }; text?: string; functionResponse?: { name: string } }[] }[] }).contents;
      const last = contents.at(-1)!;
      const hasResponses = last.parts.some((p) => p.functionResponse);
      if (!hasResponses) {
        return { candidates: [{ content: { parts: [{ functionCall: { name: "getAir", args: {} } }, { functionCall: { name: "getDecision", args: {} } }] } }] };
      }
      return { candidates: [{ content: { parts: [{ text: "In Delhi NCR the reading is 171, India 339. Please wait for a walk. Safer 14:00–16:00." }] } }] };
    };
    const runTool = async (name: string) => {
      tools.push(name);
      return name === "getDecision" ? decision : air;
    };
    const out = await answerQuestion("Can I walk this evening?", { link, now: NOW, generate, runTool });
    expect(out.via).toBe("gemini");
    expect(out.text).toContain("171");
    expect(out.text).toContain("339");
    expect(out.text).not.toMatch(/512|999/);
    expect(tools).toContain("getAir");
    expect(tools).toContain("getDecision");
  });

  it("falls back to the template when Gemini invents a number", async () => {
    const generate = async () => ({ candidates: [{ content: { parts: [{ text: "AQI is 999, worse than 40 cigarettes." }] } }] });
    const runTool = async (name: string) => (name === "getDecision" ? decision : air);
    const out = await answerQuestion("How bad is it?", { link, now: NOW, generate, runTool });
    expect(out.via).toBe("fallback");
    expect(out.text).toContain("171");
    expect(out.text).not.toContain("999");
    expect(fallbackFromTools("en", air, decision)).toMatch(/339/);
  });

  it("asks for a city when the link has no area", async () => {
    const bare = { ...link, lat: null, lon: null, city: null, cityId: null };
    const out = await answerQuestion("How is the air?", { link: bare, now: NOW, generate: async () => ({}) });
    expect(out.via).toBe("fallback");
    expect(out.text).toMatch(/city/i);
    expect(out.usedTools).toEqual([]);
  });
});
