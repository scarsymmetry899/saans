import { describe, expect, it } from "vitest";
import { epaFromPm25, explainEpa, explainNaqi, haversineKm, indexFromExplanation, mean, naqiFromPm25, nearest, nowcast, roundDistanceKm, substituteScale } from "@/lib/aqi";

describe("NAQI PM2.5 sub-index (CPCB 2014)", () => {
  it.each([
    [0, 0, "good"],
    [30, 50, "good"],
    [30.9, 50, "good"],
    [31, 51, "satisfactory"],
    [60, 100, "satisfactory"],
    [61, 101, "moderate"],
    [90, 200, "moderate"],
    [91, 201, "poor"],
    [118, 293, "poor"],
    [120, 300, "poor"],
    [121, 301, "very_poor"],
    [250, 400, "very_poor"],
    [251, 401, "severe"],
    [430, 500, "severe"],
  ])("%s µg/m³ → %s (%s)", (pm, idx, cat) => {
    const r = naqiFromPm25(pm);
    expect(r.index).toBe(idx);
    expect(r.category).toBe(cat);
    expect(r.capped).toBe(false);
  });

  it("caps above 430 at 500 and flags it", () => {
    expect(naqiFromPm25(431)).toMatchObject({ index: 500, category: "severe", capped: true });
    expect(naqiFromPm25(900).index).toBe(500);
  });

  it("truncates rather than rounds (60.9 stays satisfactory)", () => {
    expect(naqiFromPm25(60.9).category).toBe("satisfactory");
  });

  it("rejects negative and non-finite input", () => {
    expect(() => naqiFromPm25(-1)).toThrow();
    expect(() => naqiFromPm25(Number.NaN)).toThrow();
  });
});

describe("US EPA AQI PM2.5 (2024 breakpoints)", () => {
  it.each([
    [0, 0, "good"],
    [9.0, 50, "good"],
    [9.1, 51, "moderate"],
    [35.4, 100, "moderate"],
    [35.5, 101, "usg"],
    [55.4, 150, "usg"],
    [55.5, 151, "unhealthy"],
    [125.4, 200, "unhealthy"],
    [125.5, 201, "very_unhealthy"],
    [225.4, 300, "very_unhealthy"],
    [225.5, 301, "hazardous"],
    [325.4, 500, "hazardous"],
  ])("%s µg/m³ → %s (%s)", (pm, idx, cat) => {
    const r = epaFromPm25(pm);
    expect(r.index).toBe(idx);
    expect(r.category).toBe(cat);
  });

  it("uses the 2024 Good ceiling of 9.0 (12.0 is moderate now)", () => {
    expect(epaFromPm25(12).category).toBe("moderate");
  });

  it("truncates to one decimal (9.09 → 9.0 → good)", () => {
    expect(epaFromPm25(9.09).category).toBe("good");
  });

  it("caps above 325.4", () => {
    expect(epaFromPm25(400)).toMatchObject({ index: 500, capped: true });
  });

  it("same air reads very differently on the two scales", () => {
    expect(naqiFromPm25(118).index).toBe(293);
    expect(epaFromPm25(118).index).toBe(195);
  });
});

describe("NowCast and mean", () => {
  it("returns null without 2 of the last 3 hours", () => {
    expect(nowcast([null, null, 50, 60])).toBeNull();
  });
  it("equals the value for a flat series", () => {
    expect(nowcast([100, 100, 100, 100])).toBe(100);
  });
  it("leans to recent hours when air is changing", () => {
    const n = nowcast([200, 100, 100, 100, 100, 100])!;
    expect(n).toBeGreaterThan(mean([200, 100, 100, 100, 100, 100])!);
    expect(n).toBeLessThan(200);
  });
  it("uses a minimum weight of 0.5", () => {
    // range/max = 0.9 → weight would be 0.1, clamps to 0.5
    expect(nowcast([10, 100])).toBeCloseTo((10 + 100 * 0.5) / 1.5, 1);
  });
  it("mean ignores nulls and returns null when empty", () => {
    expect(mean([1, null, 3])).toBe(2);
    expect(mean([null])).toBeNull();
  });
});

describe("distance", () => {
  it("Delhi to Noida is about 19 km", () => {
    expect(haversineKm(28.6139, 77.209, 28.5355, 77.391)).toBeGreaterThan(18);
    expect(haversineKm(28.6139, 77.209, 28.5355, 77.391)).toBeLessThan(21);
  });
  it("zero for the same point", () => expect(haversineKm(10, 10, 10, 10)).toBe(0));
  it("rounds to 1 decimal under 10 km, whole km above", () => {
    expect(roundDistanceKm(3.84)).toBe(3.8);
    expect(roundDistanceKm(12.6)).toBe(13);
  });
  it("nearest picks the closest item", () => {
    const r = nearest(28.6, 77.2, [
      { lat: 19, lon: 72.8, id: "mum" },
      { lat: 28.65, lon: 77.31, id: "av" },
    ]);
    expect(r?.item.id).toBe("av");
    expect(nearest(0, 0, [])).toBeNull();
  });
});

describe("index explanations", () => {
  it("walks the NAQI and EPA 2024 maths for 118 µg/m³", () => {
    const n = explainNaqi(118);
    const e = explainEpa(118);
    expect(n).toMatchObject({ truncated: 118, cLo: 91, cHi: 120, iLo: 201, iHi: 300, index: 293, category: "poor", capped: false });
    expect(e).toMatchObject({ truncated: 118, cLo: 55.5, cHi: 125.4, iLo: 151, iHi: 200, index: 195, category: "unhealthy", capped: false });
    expect(indexFromExplanation(n)).toBe(293);
    expect(indexFromExplanation(e)).toBe(195);
    expect(substituteScale(n)).toContain("293");
    expect(substituteScale(e)).toContain("195");
  });
  it("shows the official truncation rules", () => {
    expect(explainNaqi(60.9).truncated).toBe(60);
    expect(explainNaqi(60.9).category).toBe("satisfactory");
    expect(explainEpa(9.09).truncated).toBe(9);
    expect(explainEpa(9.09).category).toBe("good");
  });
  it("pins the last band and flags a cap", () => {
    expect(explainNaqi(431)).toMatchObject({ index: 500, capped: true });
    expect(substituteScale(explainNaqi(431))).toBe("500");
    expect(explainEpa(400)).toMatchObject({ index: 500, capped: true });
  });
});
