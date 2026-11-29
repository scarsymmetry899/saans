import { describe, expect, it, vi } from "vitest";
import { TtlCache } from "@/lib/sources/cache";
import { assemble, cacheKey, pickPrimary } from "@/lib/sources/compare";
import { parseCpcbRecords } from "@/lib/sources/cpcb";
import { openMeteoUrl, parseOpenMeteo } from "@/lib/sources/open-meteo";
import { parseOpenAq, rankOpenAqLocations } from "@/lib/sources/openaq";
import { buildBreakdown } from "@/lib/sources/breakdown";
import { whyTheyDiffer } from "@/lib/decision/reasons";
import { NOW, openMeteoPayload, reading } from "../helpers";

describe("Open-Meteo", () => {
  it("builds a key-less URL with IST timezone and PM2.5", () => {
    const u = new URL(openMeteoUrl(28.6, 77.2));
    expect(u.hostname).toBe("air-quality-api.open-meteo.com");
    expect(u.searchParams.get("timezone")).toBe("Asia/Kolkata");
    expect(u.searchParams.get("hourly")).toBe("pm2_5");
  });
  it("parses current, 24 h mean, NowCast and forecast", () => {
    const r = parseOpenMeteo(openMeteoPayload(NOW), NOW);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.reading.kind).toBe("model");
    expect(r.reading.pm25).toBe(130);
    expect(r.reading.pm25_24h).toBeGreaterThan(100);
    expect(r.reading.nowcast).not.toBeNull();
    expect(r.reading.stale).toBe(false);
    expect(r.forecast!.length).toBeGreaterThan(20);
    expect(r.forecast![0]!.hourIst).toBe("10:00");
  });
  it("fails cleanly on mismatched arrays", () => {
    expect(parseOpenMeteo({ hourly: { time: ["2026-11-28T09:00"], pm2_5: [] } }, NOW)).toMatchObject({ ok: false, reason: "unavailable" });
  });
  it("marks the model stale after 3 hours", () => {
    const later = new Date(NOW.getTime() + 5 * 3_600_000);
    const p = openMeteoPayload(NOW);
    const r = parseOpenMeteo(p, later);
    expect(r.ok && r.reading.stale).toBe(true);
  });
});

describe("CPCB", () => {
  const rec = (station: string, lat: string, lon: string, v: string, at = "28-11-2026 08:00:00", extra: Record<string, string> = {}) => ({ station, city: "Delhi", latitude: lat, longitude: lon, last_update: at, pollutant_id: "PM2.5", avg_value: v, ...extra });
  it("picks the nearest station and treats pollutant_avg as a 24 h mean, not this hour", () => {
    const r = parseCpcbRecords([rec("Far", "28.9", "77.5", "90"), rec("Anand Vihar", "28.647", "77.316", "118"), rec("Broken", "28.61", "77.21", "NA")], 28.62, 77.3, NOW);
    expect(r.ok && r.reading.where).toBe("Anand Vihar");
    expect(r.ok && r.reading).toMatchObject({ pm25: null, pm25_24h: 118, stale: false, observedAt: "2026-11-28T02:30:00.000Z" });
  });
  it("accepts the catalog field name pollutant_avg", () => {
    const r = parseCpcbRecords([{ station: "ITO", city: "Delhi", latitude: "28.63", longitude: "77.24", last_update: "28-11-2026 08:00:00", pollutant_id: "PM2.5", pollutant_avg: "302" }], 28.62, 77.23, NOW);
    expect(r.ok && r.reading.pm25_24h).toBe(302);
  });
  it("never treats NA as zero", () => {
    expect(parseCpcbRecords([rec("X", "28.6", "77.2", "NA")], 28.6, 77.2, NOW)).toMatchObject({ ok: false, reason: "no_station" });
  });
  it("flags readings older than 6 h as stale", () => {
    const r = parseCpcbRecords([rec("Old", "28.6", "77.2", "100", "28-11-2026 01:00:00")], 28.6, 77.2, NOW);
    expect(r.ok && r.reading.stale).toBe(true);
    expect(r.ok && r.reading.pm25_24h).toBe(100);
  });
  it("prefers a slightly farther fresh station over a nearer stale one", () => {
    const r = parseCpcbRecords(
      [rec("Old close", "28.62", "77.30", "400", "28-11-2026 01:00:00"), rec("Fresh", "28.647", "77.316", "118", "28-11-2026 08:00:00")],
      28.62,
      77.3,
      NOW,
    );
    expect(r.ok && r.reading.where).toBe("Fresh");
    expect(r.ok && r.reading.pm25_24h).toBe(118);
  });
  it("is not configured without a key", async () => {
    vi.stubEnv("DATA_GOV_IN_API_KEY", "");
    const { fetchCpcb } = await import("@/lib/sources/cpcb");
    expect(await fetchCpcb(28.6, 77.2, "Delhi", NOW)).toMatchObject({ ok: false, reason: "not_configured" });
  });
});

describe("OpenAQ", () => {
  it("uses the nearest location's PM2.5 sensor", () => {
    const r = parseOpenAq(
      [{ id: 1, name: "R K Puram", distance: 8900, coordinates: { latitude: 28.56, longitude: 77.18 }, sensors: [{ id: 11, parameter: { name: "pm25" } }] }],
      [{ sensorsId: 11, value: 131.24, datetime: { utc: "2026-11-27T17:30:00Z" } }],
      NOW,
    );
    expect(r.ok && r.reading).toMatchObject({ id: "openaq", distanceKm: 8.9, pm25: 131.2, stale: true });
  });
  it("prefers the most recently observed PM2.5 sensor when a site has a legacy one", () => {
    const r = parseOpenAq(
      [{
        id: 2,
        name: "R K Puram, Delhi - DPCC",
        distance: 5980,
        coordinates: { latitude: 28.56, longitude: 77.18 },
        sensors: [
          { id: 35, parameter: { name: "pm25" } },
          { id: 12234787, parameter: { name: "pm25" } },
        ],
      }],
      [
        { sensorsId: 35, value: 201, datetime: { utc: "2018-02-21T00:00:00Z" } },
        { sensorsId: 12234787, value: 171, datetime: { utc: "2026-11-28T03:00:00Z" } },
      ],
      NOW,
    );
    expect(r.ok && r.reading).toMatchObject({ where: "R K Puram, Delhi - DPCC", pm25: 171, stale: false, observedAt: "2026-11-28T03:00:00.000Z" });
  });
  it("ranks freshly updated locations ahead of a nearer but dead station", () => {
    const ranked = rankOpenAqLocations(
      [
        { id: 1, name: "Mandir Marg, Delhi - DPCC", distance: 2400, datetimeLast: { utc: "2018-02-21T00:00:00Z" } },
        { id: 2, name: "R K Puram, Delhi - DPCC", distance: 5980, datetimeLast: { utc: "2026-11-28T03:00:00Z" } },
        { id: 3, name: "Older farther", distance: 9000, datetimeLast: { utc: "2020-01-01T00:00:00Z" } },
      ],
      NOW,
    );
    expect(ranked.map((l) => l.id)).toEqual([2, 1, 3]);
  });
  it("is not configured without a key", async () => {
    vi.stubEnv("OPENAQ_API_KEY", "");
    const { fetchOpenAq } = await import("@/lib/sources/openaq");
    expect(await fetchOpenAq(28.6, 77.2, NOW)).toMatchObject({ ok: false, reason: "not_configured" });
  });
});

describe("pickPrimary tie-break", () => {
  const model = reading({ id: "open-meteo", name: "Open-Meteo", kind: "model", distanceKm: null, pm25: 96, pm25_24h: 141 });
  it("prefers a fresh station", () => expect(pickPrimary([model, reading({})])?.id).toBe("cpcb"));
  it("then the model when the station is stale", () => expect(pickPrimary([model, reading({ stale: true })])?.id).toBe("open-meteo"));
  it("then the 24 h mean", () => expect(pickPrimary([{ ...model, pm25: null }])?.pm25_24h).toBe(141));
  it("closest fresh station wins", () => {
    expect(pickPrimary([reading({ id: "openaq", distanceKm: 8.9 }), reading({ distanceKm: 3.8 })])?.id).toBe("cpcb");
  });
  it("does not treat a CPCB 24 h average as a live hour, so a fresh OpenAQ station wins", () => {
    const cpcb = reading({ id: "cpcb", distanceKm: 1.7, pm25: null, pm25_24h: 318 });
    const openaq = reading({ id: "openaq", distanceKm: 6, pm25: 171 });
    const model = reading({ id: "open-meteo", name: "Open-Meteo", kind: "model", distanceKm: null, pm25: 124, pm25_24h: 162 });
    expect(pickPrimary([model, cpcb, openaq])?.id).toBe("openaq");
  });
  it("uses the CPCB 24 h mean only when no live hour is available", () => {
    const cpcb = reading({ id: "cpcb", distanceKm: 1.7, pm25: null, pm25_24h: 318 });
    expect(pickPrimary([cpcb])?.id).toBe("cpcb");
    expect(pickPrimary([cpcb, reading({ id: "open-meteo", name: "Open-Meteo", kind: "model", distanceKm: null, pm25: 124 })])?.id).toBe("open-meteo");
  });
});

describe("assemble", () => {
  it("indexes every source and records what is missing", () => {
    const c = assemble(
      [
        { ok: true, reading: reading({ id: "open-meteo", name: "Open-Meteo", kind: "model", distanceKm: null, pm25: 96, pm25_24h: 141, nowcast: 96 }), forecast: [] },
        { ok: false, id: "cpcb", reason: "not_configured" },
        { ok: false, id: "openaq", reason: "not_configured" },
      ],
      28.6,
      77.2,
      NOW,
    );
    expect(c.primary).toBe("open-meteo");
    expect(c.sources[0]!.naqi?.index).toBe(218);
    expect(c.sources[0]!.used).toBe(true);
    expect(c.missing.map((m) => m.id)).toEqual(["cpcb", "openaq"]);
    expect(c.action).toMatchObject({ pm25: 96, source: "model" });
  });
  it("cache keys round to 3 decimals", () => expect(cacheKey(28.61394, 77.20901)).toBe("28.614,77.209"));
});

describe("whyTheyDiffer", () => {
  const model = reading({ id: "open-meteo", name: "Open-Meteo", kind: "model", distanceKm: null, pm25: 96, pm25_24h: 141, nowcast: 96 });
  it("explains scales, averaging, distance, gap, staleness and grid", () => {
    const codes = whyTheyDiffer([reading({ distanceKm: 6.2 }), model, reading({ id: "openaq", name: "OpenAQ", stale: true, distanceKm: 8.9 })], reading({ distanceKm: 6.2 })).map((r) => r.code);
    expect(codes).toEqual(expect.arrayContaining(["SCALE_NAQI_VS_EPA", "AVERAGING_WINDOW", "STATION_DISTANCE", "MODEL_VS_STATION", "STALE_SOURCE", "MISSING_POLLUTANT", "MODEL_RESOLUTION"]));
  });
  it("adds the 500 cap when any source is above 430", () => {
    expect(whyTheyDiffer([reading({ pm25: 480 })], null).map((r) => r.code)).toContain("CAP_500");
  });
  it("carries real numbers in values", () => {
    const r = whyTheyDiffer([reading({})], reading({}))[0]!;
    expect(r).toEqual({ code: "SCALE_NAQI_VS_EPA", values: { pm: 118, naqi: 293, epa: 195 } });
  });
  it("returns nothing without any reading", () => expect(whyTheyDiffer([], null)).toEqual([]));
});

describe("TtlCache", () => {
  it("expires entries and evicts the oldest when full", () => {
    let t = 0;
    const c = new TtlCache<number>(100, 2, () => t);
    c.set("a", 1);
    c.set("b", 2);
    c.set("c", 3);
    expect(c.get("a")).toBeUndefined();
    expect(c.get("c")).toBe(3);
    t = 200;
    expect(c.get("c")).toBeUndefined();
  });
});

describe("buildBreakdown", () => {
  it("documents a model pick and lists unconnected sources", () => {
    const c = assemble(
      [
        { ok: true, reading: reading({ id: "open-meteo", name: "Open-Meteo", kind: "model", distanceKm: null, pm25: 96, pm25_24h: 141, nowcast: 96 }), forecast: [] },
        { ok: false, id: "cpcb", reason: "not_configured" },
        { ok: false, id: "openaq", reason: "not_configured" },
      ],
      28.6,
      77.2,
      NOW,
    );
    const b = c.breakdown;
    expect(b.pick.rule).toBe("model");
    expect(b.chosen).toMatchObject({ pm25: 96, sourceId: "open-meteo", rule: "model" });
    expect(b.naqi?.index).toBe(218);
    expect(b.epa?.index).toBeGreaterThan(0);
    expect(b.sources.map((s) => [s.id, s.status, s.pm25])).toEqual([
      ["open-meteo", "used", 96],
      ["cpcb", "not_configured", null],
      ["openaq", "not_configured", null],
    ]);
  });
  it("uses a fresh station and flags a large unused gap", () => {
    const c = assemble(
      [
        { ok: true, reading: reading({ id: "open-meteo", name: "Open-Meteo", kind: "model", distanceKm: null, pm25: 80, pm25_24h: 141 }) },
        { ok: true, reading: reading({}) },
        { ok: false, id: "openaq", reason: "unavailable" },
      ],
      28.6,
      77.2,
      NOW,
    );
    expect(c.breakdown.pick.rule).toBe("fresh_station");
    expect(c.breakdown.chosen.sourceId).toBe("cpcb");
    expect(c.breakdown.naqi?.index).toBe(293);
    expect(c.breakdown.epa?.index).toBe(195);
    const model = c.breakdown.sources.find((s) => s.id === "open-meteo")!;
    expect(model).toMatchObject({ used: false, status: "fresh", outlier: true, pm25: 80 });
    expect(c.breakdown.sources.find((s) => s.id === "openaq")?.status).toBe("unavailable");
  });
  it("falls back to the 24 h mean and to none", () => {
    const avg = assemble(
      [{ ok: true, reading: reading({ id: "open-meteo", name: "Open-Meteo", kind: "model", distanceKm: null, pm25: null, pm25_24h: 141 }) }, { ok: false, id: "cpcb", reason: "no_station" }, { ok: false, id: "openaq", reason: "not_configured" }],
      28.6,
      77.2,
      NOW,
    );
    expect(avg.breakdown.pick.rule).toBe("average24h");
    expect(avg.breakdown.naqi).not.toBeNull();
    const empty = assemble([], 28.6, 77.2, NOW);
    expect(empty.breakdown.pick.rule).toBe("none");
    expect(empty.breakdown.naqi).toBeNull();
    expect(buildBreakdown(empty).sources).toHaveLength(3);
  });
});
