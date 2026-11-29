import { describe, expect, it } from "vitest";
import { decideActivities, migrateRoutine, sanitizeRoutine, worthShifting } from "@/lib/decision/activities";
import { bestSlot, decide } from "@/lib/decision/engine";
import { forecast, input, NOW, SENSITIVE, TYPICAL } from "../helpers";

const dip = forecast({ 13: 60, 14: 62, 15: 64 });

describe("sanitizeRoutine", () => {
  it("keeps known activities, drops junk, and caps custom labels", () => {
    expect(sanitizeRoutine([{ id: "walk", time: "morning" }, { id: "laser" }, { id: "walk" }])).toEqual([{ id: "walk", times: ["morning"] }]);
    const custom = sanitizeRoutine([{ id: "custom", label: "  Club   meeting  https://evil.example " }]);
    expect(custom[0]).toMatchObject({ id: "custom", label: "Club meeting" });
    expect(sanitizeRoutine([{ id: "custom", label: "!!!" }])).toEqual([]);
    expect(sanitizeRoutine([{ id: "custom", label: "x".repeat(80) }])[0]!.label).toHaveLength(32);
  });
  it("migrates old morningWalk-only profiles", () => {
    expect(migrateRoutine({ morningWalk: "no" })).toEqual([]);
    expect(migrateRoutine({ morningWalk: "yes", setupDone: true })).toEqual([{ id: "walk", times: ["morning"] }]);
  });
  it("migrates a single time into a times array and keeps several slots", () => {
    expect(sanitizeRoutine([{ id: "cook", time: "morning" }])).toEqual([{ id: "cook", times: ["morning"] }]);
    expect(sanitizeRoutine([{ id: "cook", times: ["evening", "morning", "morning"] }])).toEqual([{ id: "cook", times: ["morning", "evening"] }]);
    expect(sanitizeRoutine([{ id: "cook", times: [] }])).toEqual([{ id: "cook", times: [] }]);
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
  const routine: import("@/lib/decision/activities").RoutineItem[] = [
    { id: "walk" as const, times: ["morning"] },
    { id: "market" as const, times: ["morning"] },
    { id: "cook" as const, times: ["morning"] },
    { id: "incense" as const, times: ["morning"] },
    { id: "doctor" as const, times: ["morning"] },
    { id: "yoga" as const, times: ["morning"] },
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
    const walk = decideActivities(input(200, { profile: { ...SENSITIVE, routine: [{ id: "walk", times: ["morning"] }] }, hourlyForecast: flat })).find((a) => a.id === "walk")!;
    expect(walk.action).toBe("skip");
    expect(walk.windowStartIst).toBeUndefined();
  });

  it("never skips a doctor visit; it adds a mask hint instead", () => {
    const doctor = decideActivities(input(206, { profile: { ...SENSITIVE, routine: [{ id: "doctor", times: ["morning"] }] }, hourlyForecast: forecast(Object.fromEntries([...Array(24).keys()].map((h) => [h, 200]))) })).find((a) => a.id === "doctor")!;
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
    const yoga = decideActivities(input(150, { profile: { ...SENSITIVE, routine: [{ id: "yoga", times: ["morning"] }] }, hourlyForecast: flat })).find((a) => a.id === "yoga")!;
    expect(yoga.action).toBe("indoors");
  });

  it("says go on a clean morning", () => {
    const walk = decideActivities(input(20, { profile: { ...TYPICAL, routine: [{ id: "walk", times: ["morning"] }] } })).find((a) => a.id === "walk")!;
    expect(walk).toMatchObject({ action: "go", reasonCode: "DAY_GO" });
  });

  it("is attached to decide() and stays deterministic", () => {
    const profile = { ...SENSITIVE, routine };
    expect(decide(input(206, { profile, hourlyForecast: dip })).activities).toEqual(decide(input(206, { profile, hourlyForecast: dip })).activities);
    expect(decide(input(20, { profile: TYPICAL })).activities).toEqual([]);
  });

  it("uses no-data reasons when there is no PM2.5", () => {
    const acts = decide(input(null, { pm25_24h: null, profile: { ...TYPICAL, routine: [{ id: "walk", times: ["morning"] }] } })).activities;
    expect(acts[0]).toMatchObject({ action: "skip", reasonCode: "DAY_NO_DATA" });
  });

  it("gives one decision for each selected time of day", () => {
    const acts = decideActivities(input(150, { profile: { ...TYPICAL, routine: [{ id: "cook", times: ["morning", "evening"] }] } }));
    expect(acts).toHaveLength(2);
    expect(acts.map((a) => a.time)).toEqual(["morning", "evening"]);
    expect(acts.every((a) => a.id === "cook" && a.reasonCode === "DAY_COOK_SEAL")).toBe(true);
  });
});
