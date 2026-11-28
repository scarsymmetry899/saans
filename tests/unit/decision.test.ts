import { describe, expect, it } from "vitest";
import { bestWindow, decide, isSensitive } from "@/lib/decision/engine";
import { forecast, input, NOW, SENSITIVE, TYPICAL } from "../helpers";

describe("isSensitive", () => {
  it("is true for any condition or age 70+", () => {
    expect(isSensitive(TYPICAL)).toBe(false);
    expect(isSensitive({ ...TYPICAL, conditions: ["heart"] })).toBe(true);
    expect(isSensitive({ ...TYPICAL, ageBand: "80+" })).toBe(true);
    expect(isSensitive({ ...TYPICAL, ageBand: "70-79" })).toBe(true);
  });
});

describe("bestWindow", () => {
  it("finds the cleanest 2 h between 10:00 and 16:00 IST", () => {
    const w = bestWindow(forecast({ 13: 60, 14: 62 }), NOW);
    expect(w).toMatchObject({ startIst: "13:00", endIst: "15:00", meanPm25: 61 });
  });
  it("skips hours already past", () => {
    const at = new Date("2026-11-28T07:40:00.000Z"); // 13:10 IST
    const w = bestWindow(forecast({ 10: 10, 11: 10 }), at);
    expect(w?.startIst).toBe("14:00");
  });
  it("plans for tomorrow after 16:00 IST", () => {
    const evening = new Date("2026-11-28T15:00:00.000Z"); // 20:30 IST
    const w = bestWindow([...forecast(), ...forecast({ 12: 40, 13: 40 }, "2026-11-29")], evening);
    expect(w?.startIst).toBe("12:00");
  });
  it("returns null with no forecast", () => expect(bestWindow([], NOW)).toBeNull());
});

describe("decide: walk", () => {
  it.each([
    [20, TYPICAL, "go"],
    [50, SENSITIVE, "go"],
    [75, TYPICAL, "short_window"],
    [75, SENSITIVE, "wait"],
    [110, TYPICAL, "short_window"],
    [110, SENSITIVE, "wait"],
    [200, TYPICAL, "wait"],
    [300, SENSITIVE, "wait"],
  ] as const)("PM2.5 %s → %s", (pm, profile, action) => {
    expect(decide(input(pm, { profile })).walk.action).toBe(action);
  });

  it("moderate + sensitive goes later only when the slot is a cleaner band", () => {
    const d = decide(input(75, { profile: SENSITIVE, hourlyForecast: forecast({ 12: 45, 13: 45 }) }));
    expect(d.walk).toMatchObject({ action: "short_window", windowStartIst: "12:00" });
  });

  it("moderate + sensitive waits when no cleaner slot exists", () => {
    const flat = forecast(Object.fromEntries([...Array(24).keys()].map((h) => [h, 80])));
    expect(decide(input(75, { profile: SENSITIVE, hourlyForecast: flat })).walk.action).toBe("wait");
  });

  it("poor + typical waits without a cleaner slot", () => {
    const flat = forecast(Object.fromEntries([...Array(24).keys()].map((h) => [h, 115])));
    expect(decide(input(110, { hourlyForecast: flat })).walk.action).toBe("wait");
  });

  it("attaches the window and % cleaner to a short window", () => {
    const d = decide(input(118));
    expect(d.walk).toMatchObject({ action: "short_window", windowStartIst: "10:00", windowEndIst: "12:00", windowPm25: 83, cleanerPct: 30 });
  });

  it("keeps window info on wait when a cleaner slot exists (sensitive, poor)", () => {
    const d = decide(input(118, { profile: SENSITIVE }));
    expect(d.walk.action).toBe("wait");
    expect(d.walk.cleanerPct).toBe(30);
  });

  it("very poor waits with the severe reason and no window", () => {
    const d = decide(input(200, { hourlyForecast: forecast(Object.fromEntries([...Array(24).keys()].map((h) => [h, 190]))) }));
    expect(d.walk.reasonCode).toBe("WALK_WAIT_SEVERE");
    expect(d.walk.windowStartIst).toBeUndefined();
  });
});

describe("decide: windows, purifier, mask", () => {
  it("opens windows only at good/satisfactory", () => {
    expect(decide(input(40)).windows.action).toBe("ok_to_open");
    expect(decide(input(61)).windows.action).toBe("shut");
  });
  it("purifier: on in a closed room if owned, else seal one room, optional on clean days", () => {
    expect(decide(input(100)).purifier.action).toBe("on-closed-room");
    expect(decide(input(100, { profile: { ...TYPICAL, hasPurifier: "no" } })).purifier).toMatchObject({ action: "seal-one-room", tipCodes: ["TIP_ONE_ROOM", "TIP_WET_MOP", "TIP_NO_INCENSE"] });
    expect(decide(input(20)).purifier.action).toBe("optional");
  });
  it("mask: not needed when good, optional at satisfactory, N95 at moderate+", () => {
    expect(decide(input(20)).mask.action).toBe("not_needed");
    expect(decide(input(45)).mask.action).toBe("optional");
    expect(decide(input(65)).mask.action).toBe("needed");
  });
});

describe("decide: myths, impacts and data quality", () => {
  it("adds both myths on a polluted morning", () => {
    expect(decide(input(118, { profile: SENSITIVE })).mythCodes).toEqual(["MYTH_IMMUNITY", "MYTH_FRESH_MORNING_AIR"]);
  });
  it("no myths on a clean day", () => expect(decide(input(20)).mythCodes).toEqual([]));
  it("impact codes follow the actions", () => {
    const d = decide(input(118, { profile: SENSITIVE }));
    expect(d.impactCodes).toEqual(expect.arrayContaining(["IMPACT_WAIT", "IMPACT_WALK_WINDOW", "IMPACT_SHUT_WINDOWS", "IMPACT_PURIFIER_CLOSED", "IMPACT_N95"]));
  });
  it("falls back to the 24 h mean and flags it", () => {
    const d = decide(input(null, { pm25_24h: 100 }));
    expect(d).toMatchObject({ basedOn24h: true, pm25Source: "average24h", pm25Used: 100, band: "poor" });
    expect(d.impactCodes).toContain("IMPACT_STALE");
  });
  it("returns unknown with no data at all, never guessing a walk", () => {
    const d = decide(input(null, { pm25_24h: null }));
    expect(d.band).toBe("unknown");
    expect(d.walk.action).toBe("unknown");
    expect(d.naqi).toBeNull();
  });
  it("is deterministic", () => {
    expect(decide(input(118))).toEqual(decide(input(118)));
  });
  it("reports both indexes for the PM2.5 used", () => {
    expect(decide(input(118))).toMatchObject({ naqi: 293, epaAqi: 195 });
  });
});
