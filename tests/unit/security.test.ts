import { describe, expect, it } from "vitest";
import { buildCsp } from "@/proxy";
import { clientIp, RateLimiter } from "@/lib/rate-limit";
import { sameOrigin } from "@/lib/server/http";
import { deepLink, secretMatches, telegramConfig, telegramEnabled } from "@/lib/telegram/bot";
import { a, escapeHtml } from "@/lib/telegram/html";
import { cleanText, CompareQuery, CopyBody, LinkCode, NameSchema, ProfileSchema } from "@/lib/validation";

describe("validation", () => {
  it("accepts Indian coordinates and rejects others", () => {
    expect(CompareQuery.safeParse({ lat: "28.6", lon: "77.2" }).success).toBe(true);
    expect(CompareQuery.safeParse({ lat: "51.5", lon: "-0.1" }).success).toBe(false);
    expect(CompareQuery.safeParse({ lat: "abc", lon: "77" }).success).toBe(false);
  });
  it("strips control and bidi characters from names and caps at 40", () => {
    expect(cleanText("Ra\u202Emesh\u0000  ji ")).toBe("Ramesh ji");
    expect(NameSchema.safeParse("x".repeat(41)).success).toBe(false);
    expect(NameSchema.parse("  Sunita\nji ")).toBe("Sunita ji");
    // ZWNJ/ZWJ are kept: Indic names need them
    expect(cleanText("బెడ్\u200Cరూమ్")).toBe("బెడ్\u200Cరూమ్");
  });
  it("profile enums are strict", () => {
    expect(ProfileSchema.safeParse({ ageBand: "70-79", conditions: ["asthma"], morningWalk: "yes", hasPurifier: "no" }).success).toBe(true);
    expect(ProfileSchema.safeParse({ ageBand: "20-29", conditions: [], morningWalk: "yes", hasPurifier: "no" }).success).toBe(false);
    expect(ProfileSchema.safeParse({ ageBand: "70-79", conditions: ["cancer"], morningWalk: "yes", hasPurifier: "no" }).success).toBe(false);
    expect(ProfileSchema.safeParse({ ageBand: "70-79", conditions: [], morningWalk: "yes", usualWalkTime: "25:00", hasPurifier: "no" }).success).toBe(false);
    const routineOk = ProfileSchema.safeParse({ ageBand: "70-79", conditions: ["none"], morningWalk: "yes", hasPurifier: "yes", routine: [{ id: "custom", label: "  Club meeting  ", time: "evening" }] });
    expect(routineOk.success).toBe(true);
    if (routineOk.success) expect(routineOk.data.routine?.[0]).toMatchObject({ id: "custom", label: "Club meeting", times: ["evening"] });
    expect(ProfileSchema.safeParse({ ageBand: "70-79", conditions: ["none"], morningWalk: "yes", hasPurifier: "yes", routine: [{ id: "spaceship" }] }).success).toBe(false);

  });
  it("copy body needs a supported language", () => {
    const base = { lat: 28.6, lon: 77.2, profile: { ageBand: "60-69", conditions: ["none"], morningWalk: "no", hasPurifier: "no" } };
    expect(CopyBody.safeParse({ ...base, lang: "te" }).success).toBe(true);
    expect(CopyBody.safeParse({ ...base, lang: "ta" }).success).toBe(false);
  });
  it("link codes are URL-safe and long", () => {
    expect(LinkCode.safeParse("abcDEF123_-abcDEF123_-ab").success).toBe(true);
    expect(LinkCode.safeParse("short").success).toBe(false);
    expect(LinkCode.safeParse("a".repeat(20) + "/../").success).toBe(false);
  });
});

describe("rate limiter", () => {
  it("allows the limit then blocks until the window resets", () => {
    let now = 0;
    const rl = new RateLimiter(2, 1000, () => now);
    expect(rl.take("ip").ok).toBe(true);
    expect(rl.take("ip").ok).toBe(true);
    expect(rl.take("ip")).toEqual({ ok: false, retryAfter: 1 });
    expect(rl.take("other").ok).toBe(true);
    now = 1001;
    expect(rl.take("ip").ok).toBe(true);
  });
  it("reads the first forwarded IP", () => {
    expect(clientIp(new Request("http://x", { headers: { "x-forwarded-for": "1.2.3.4, 5.6.7.8" } }))).toBe("1.2.3.4");
    expect(clientIp(new Request("http://x"))).toBe("local");
  });
});

describe("telegram security", () => {
  it("webhook secret compare is exact", () => {
    expect(secretMatches("abc", "abc")).toBe(true);
    expect(secretMatches("abc", "abd")).toBe(false);
    expect(secretMatches("abc", "ab")).toBe(false);
    expect(secretMatches(null, "abc")).toBe(false);
    expect(secretMatches("abc", null)).toBe(false);
  });
  it("is disabled without a token or a valid username", () => {
    expect(telegramEnabled(telegramConfig({} as NodeJS.ProcessEnv))).toBe(false);
    expect(telegramEnabled(telegramConfig({ TELEGRAM_BOT_TOKEN: "1:x", TELEGRAM_BOT_USERNAME: "bad name!" } as unknown as NodeJS.ProcessEnv))).toBe(false);
    expect(telegramEnabled(telegramConfig({ TELEGRAM_BOT_TOKEN: "1:x", TELEGRAM_BOT_USERNAME: "@SaansAirBot" } as unknown as NodeJS.ProcessEnv))).toBe(true);
  });
  it("deep links use start for DMs and startgroup for groups", () => {
    expect(deepLink("SaansAirBot", "CODE", "dm")).toBe("https://t.me/SaansAirBot?start=CODE");
    expect(deepLink("SaansAirBot", "CODE", "group")).toBe("https://t.me/SaansAirBot?startgroup=CODE");
  });
  it("escapes HTML and only allows https links", () => {
    expect(escapeHtml(`<a href="x">&`)).toBe("&lt;a href=&quot;x&quot;&gt;&amp;");
    expect(a("https://saans.app/?a=1&b=2", "Open")).toBe('<a href="https://saans.app/?a=1&amp;b=2">Open</a>');
    expect(() => a("javascript:alert(1)", "x")).toThrow();
  });
});

describe("CSP and origin", () => {
  it("uses a nonce with strict-dynamic and blocks framing and plugins", () => {
    const csp = buildCsp("abc", false);
    expect(csp).toContain("script-src 'self' 'nonce-abc' 'strict-dynamic'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).not.toContain("unsafe-eval");
    expect(buildCsp("abc", true)).toContain("unsafe-eval");
  });
  it("same-origin check", () => {
    expect(sameOrigin(new Request("https://saans.app/api", { headers: { origin: "https://saans.app", host: "saans.app" } }))).toBe(true);
    expect(sameOrigin(new Request("https://saans.app/api", { headers: { origin: "https://evil.example", host: "saans.app" } }))).toBe(false);
    expect(sameOrigin(new Request("https://saans.app/api"))).toBe(true);
  });
});
