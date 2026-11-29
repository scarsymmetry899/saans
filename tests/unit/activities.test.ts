import { describe, expect, it } from "vitest";
import { decideActivities, migrateRoutine, sanitizeRoutine, worthShifting } from "@/lib/decision/activities";
import { bestSlot, decide } from "@/lib/decision/engine";
import { forecast, input, NOW, SENSITIVE, TYPICAL } from "../helpers";

const dip = forecast({ 13: 60, 14: 62, 15: 64 });

describe("sanitizeRoutine", () => {
  it("keeps known activities, drops junk, and caps custom labels", () => {
    expect(sanitizeRoutine([{ id: "walk", time: "morning" }, { id: "laser" }, { id: "walk" }])).toEqual([{ id: "walk", time: "morning" }]);
    const custom = sanitizeRoutine([{ id: "custom", label: "  Club   meeting  https://evil.example " }]);
    expect(custom[0]).toMatchObject({ id: "custom", label: "Club meeting" });
    expect(sanitizeRoutine([{ id: "custom", label: "!!!" }])).toEqual([]);
    expect(sanitizeRoutine([{ id: "custom", label: "x".repeat(80) }])[0]!.label).toHaveLength(32);
  });
  it("migrates old morningWalk-only profiles", () => {
    expect(migrateRoutine({ morningWalk: "no" })).toEqual([]);
    expect(migrateRoutine({ morningWalk: "yes", setupDone: true })).toEqual([{ id: "walk", time: "morning" }]);
  });
});

describe("worthShifting", () => {
  it("accepts a clearly cleaner afternoon slot and rejects a tiny wobble", () => {
    const good = bestSlot(dip, NOW, { fromHour: 12, toHour: 16, lengthHours: 2 })!;
    expect(good.startIst).toBe("13:00");
    expect(worthShifting(200, good)).toBe(true);
    expect(worthShifting(200, { ...good, meanPm25: 190, band: "very_poor" })).toBe(false);
  });
});

describe("decideActivities", () => {
  const routine = [
    { id: "walk" as const, time: "morning" as const },
    { id: "market" as const, time: "morning" as const },
    { id: "cook" as const, time: "morning" as const },
    { id: "incense" as const, time: "morning" as const },
    { id: "doctor" as const, time: "morning" as const },
    { id: "yoga" as const, time: "morning" as const },
  ];

  it("shifts outdoor errands to a cleaner afternoon when today is very poor", () => {
    const acts = decideActivities(input(206, { profile: { ...SENSITIVE, routine }, hourlyForecast: dip }));
    const market = acts.find((a) => a.id === "market")!;
    expect(market.action).toBe("shift");
    expect(market.windowStartIst).toBe("13:00");
    expect(market.windowEndIst).toBe("15:00");
  });

  it("skips a morning walk when the air is very poor and no clean slot exists", () => {
    const flat = forecast(Object.fromEntries([...Array(24).keys()].map((h) => [h, 200])));
    const walk = decideActivities(input(200, { profile: { ...SENSITIVE, routine: [{ id: "walk", time: "morning" }] }, hourlyForecast: flat })).find((a) => a.id === "walk")!;
    expect(walk.action).toBe("skip");
    expect(walk.windowStartIst).toBeUndefined();
  });

  it("never skips a doctor visit; it adds a mask hint instead", () => {
    const doctor = decideActivities(input(206, { profile: { ...SENSITIVE, routine: [{ id: "doctor", time: "morning" }] }, hourlyForecast: forecast(Object.fromEntries([...Array(24).keys()].map((h) => [h, 200]))) })).find((a) => a.id === "doctor")!;
    expect(doctor.action).toBe("go");
    expect(doctor.reasonCode).toBe("DAY_MUST_MASK");
    expect(doctor.hints).toEqual(expect.arrayContaining(["mask", "short_route"]));
  });

  it("skips incense on polluted days and seals cooking", () => {
    const acts = decideActivities(input(150, { profile: { ...TYPICAL, routine } }));
    expect(acts.find((a) => a.id === "incense")!.action).toBe("skip");
    expect(acts.find((a) => a.id === "cook")).toMatchObject({ action: "go", reasonCode: "DAY_COOK_SEAL" });
  });

  it("moves yoga indoors when no cleaner window exists", () => {
    const flat = forecast(Object.fromEntries([...Array(24).keys()].map((h) => [h, 150])));
    const yoga = decideActivities(input(150, { profile: { ...SENSITIVE, routine: [{ id: "yoga", time: "morning" }] }, hourlyForecast: flat })).find((a) => a.id === "yoga")!;
    expect(yoga.action).toBe("indoors");
  });

  it("says go on a clean morning", () => {
    const walk = decideActivities(input(20, { profile: { ...TYPICAL, routine: [{ id: "walk", time: "morning" }] } })).find((a) => a.id === "walk")!;
    expect(walk).toMatchObject({ action: "go", reasonCode: "DAY_GO" });
  });

  it("is attached to decide() and stays deterministic", () => {
    const profile = { ...SENSITIVE, routine };
    expect(decide(input(206, { profile, hourlyForecast: dip })).activities).toEqual(decide(input(206, { profile, hourlyForecast: dip })).activities);
    expect(decide(input(20, { profile: TYPICAL })).activities).toEqual([]);
  });

  it("uses no-data reasons when there is no PM2.5", () => {
    const acts = decide(input(null, { pm25_24h: null, profile: { ...TYPICAL, routine: [{ id: "walk", time: "morning" }] } })).activities;
    expect(acts[0]).toMatchObject({ action: "skip", reasonCode: "DAY_NO_DATA" });
  });
});
