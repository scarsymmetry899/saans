import { describe, expect, it } from "vitest";
import { DICTS, format, formatRange, formatTime, isLang, LANGS, placeholders, t, type MessageKey } from "@/i18n";

const keys = Object.keys(DICTS.en) as MessageKey[];

describe("dictionaries", () => {
  it("have the same keys in en, hi and te", () => {
    for (const l of LANGS) expect(Object.keys(DICTS[l]).sort()).toEqual([...keys].sort());
  });
  it.each(["hi", "te"] as const)("%s uses the same placeholders as English for every key", (l) => {
    const bad = keys.filter((k) => placeholders(DICTS[l][k]).join() !== placeholders(DICTS.en[k]).join());
    expect(bad).toEqual([]);
  });
  it("have no empty strings", () => {
    for (const l of LANGS) expect(keys.filter((k) => DICTS[l][k].trim() === "")).toEqual([]);
  });
  it("Hindi and Telugu card verdicts are actually translated", () => {
    for (const k of ["card.walk.wait", "card.windows.shut", "card.purifier.on-closed-room", "band.poor"] as MessageKey[]) {
      expect(DICTS.hi[k]).not.toBe(DICTS.en[k]);
      expect(DICTS.te[k]).not.toBe(DICTS.en[k]);
    }
  });
  it("Hindi strings are in Devanagari and Telugu in Telugu script", () => {
    expect(DICTS.hi["card.walk.wait"]).toMatch(/[\u0900-\u097F]/);
    expect(DICTS.te["card.walk.wait"]).toMatch(/[\u0C00-\u0C7F]/);
  });
  it("contain no replacement characters", () => {
    for (const l of LANGS) expect(keys.filter((k) => DICTS[l][k].includes("\uFFFD"))).toEqual([]);
  });
  it("never invent tighter impact numbers than the spec allows", () => {
    for (const l of LANGS) {
      for (const k of keys.filter((x) => x.includes("impact") || x.includes("whyBody"))) {
        const nums = DICTS[l][k].match(/\d+/g) ?? [];
        for (const n of nums) expect(["2", "5", "9", "90", "95", "1"]).toContain(n);
      }
    }
  });
});

describe("format and t", () => {
  it("fills placeholders and leaves unknown ones visible", () => {
    expect(format("Hi {name}, {x}", { name: "A" })).toBe("Hi A, {x}");
    expect(t("en", "card.hello", { name: "Ramesh ji" })).toBe("Namaste, Ramesh ji");
  });
  it("isLang guards", () => {
    expect(isLang("te")).toBe(true);
    expect(isLang("fr")).toBe(false);
  });
});

describe("times use Western digits and local day parts", () => {
  it.each([
    ["en", "13:00", "1:00 PM"],
    ["en", "00:30", "12:30 AM"],
    ["hi", "13:00", "दोपहर 1:00"],
    ["hi", "06:30", "सुबह 6:30"],
    ["te", "13:00", "మధ్యాహ్నం 1:00"],
    ["te", "18:00", "సాయంత్రం 6:00"],
  ] as const)("%s %s → %s", (l, hhmm, out) => expect(formatTime(l, hhmm)).toBe(out));

  it("ranges share one label when they can", () => {
    expect(formatRange("en", "13:00", "15:00")).toEqual({ start: "1:00", end: "3:00 PM" });
    expect(formatRange("en", "11:00", "13:00")).toEqual({ start: "11:00 AM", end: "1:00 PM" });
    expect(formatRange("hi", "13:00", "15:00")).toEqual({ start: "दोपहर 1:00", end: "3:00" });
  });
});
