import { describe, expect, it } from "vitest";
import { decide } from "@/lib/decision/engine";
import {
  adviceFromDecision,
  answersFromBits,
  ASSUMPTIONS,
  checkinCallback,
  estimateAvoided,
  packAdvice,
  parseCheckinCallback,
  questionsFor,
  unpackAdvice,
} from "@/lib/impact/checkin";
import { cigarettesFromPm, formatEquiv, timesWhoGuideline, UG_PER_CIGARETTE, WHO_PM25_24H_UG } from "@/lib/impact/metaphor";
import { input, SENSITIVE } from "../helpers";

describe("cigarette and WHO comparisons", () => {
  it("uses the Berkeley Earth 22 µg/m³ = 1 cigarette/day rule", () => {
    expect(UG_PER_CIGARETTE).toBe(22);
    expect(cigarettesFromPm(22)).toBe(1);
    expect(cigarettesFromPm(44)).toBe(2);
    expect(cigarettesFromPm(206)).toBeCloseTo(206 / 22, 10);
    expect(cigarettesFromPm(22, 12)).toBeCloseTo(0.5, 10);
    expect(cigarettesFromPm(0)).toBe(0);
    expect(cigarettesFromPm(-5)).toBe(0);
  });
  it("uses the WHO 2021 24-hour guideline of 15 µg/m³", () => {
    expect(WHO_PM25_24H_UG).toBe(15);
    expect(timesWhoGuideline(15)).toBe(1);
    expect(timesWhoGuideline(150)).toBe(10);
    expect(timesWhoGuideline(0)).toBe(0);
  });
  it("formats equivalents with one decimal under 10", () => {
    expect(formatEquiv(0.04)).toBe("0");
    expect(formatEquiv(0.4)).toBe("0.4");
    expect(formatEquiv(5.36)).toBe("5.4");
    expect(formatEquiv(9)).toBe("9");
    expect(formatEquiv(13.7)).toBe("14");
  });
});

describe("avoided-dose math", () => {
  const poor = adviceFromDecision(decide(input(118, { profile: SENSITIVE })))!;

  it("builds advice from a poor-air decision", () => {
    expect(poor.pm25).toBe(118);
    expect(poor.windowsShut).toBe(true);
    expect(poor.purifierOn).toBe(true);
    expect(poor.maskOutside).toBe(true);
    expect(questionsFor(poor).length).toBeGreaterThanOrEqual(3);
    expect(questionsFor(poor).length).toBeLessThanOrEqual(4);
  });

  it("ignored advice leaves baseline equal to outdoor PM (open windows all day)", () => {
    const d = estimateAvoided(poor, {});
    expect(d.baselinePm).toBeCloseTo(118, 6);
    expect(d.actualPm).toBeCloseTo(118, 6);
    expect(d.avoidedCigarettes).toBe(0);
    expect(d.followedSome).toBe(false);
  });

  it("windows shut alone uses a 0.5 indoor/outdoor ratio for indoor hours", () => {
    const d = estimateAvoided({ ...poor, maskOutside: false, purifierOn: false, sealRoom: false, shiftSuggested: false, stayIn: false, skipIncense: false }, { windows: true });
    const actual = (ASSUMPTIONS.hoursOut * 118 + ASSUMPTIONS.hoursIn * 118 * 0.5) / 24;
    expect(d.actualPm).toBeCloseTo(actual, 6);
    expect(d.avoidedCigarettes).toBeCloseTo(cigarettesFromPm(118 - actual), 8);
    expect(d.followedSome).toBe(true);
  });

  it("windows shut plus purifier uses the 0.25 indoor factor", () => {
    const d = estimateAvoided(
      { ...poor, maskOutside: false, shiftSuggested: false, stayIn: false, skipIncense: false, purifierOn: true, windowsShut: true },
      { windows: true, purifier: true },
    );
    const actual = (2 * 118 + 22 * 118 * 0.25) / 24;
    expect(d.actualPm).toBeCloseTo(actual, 6);
  });

  it("a worn N95 cuts outdoor hours by 70%", () => {
    const a = { ...poor, windowsShut: false, purifierOn: false, sealRoom: false, shiftSuggested: false, stayIn: false, skipIncense: false, maskOutside: true };
    const d = estimateAvoided(a, { mask: true });
    const out = 118 * 0.3;
    const actual = (2 * out + 22 * 118) / 24;
    expect(d.actualPm).toBeCloseTo(actual, 6);
  });

  it("shifting to a cleaner window uses the forecast PM for outdoor hours", () => {
    const a = { ...poor, windowsShut: false, purifierOn: false, sealRoom: false, maskOutside: false, stayIn: false, skipIncense: false, shiftSuggested: true, windowPm25: 80 };
    const d = estimateAvoided(a, { shift: true });
    const actual = (2 * 80 + 22 * 118) / 24;
    expect(d.actualPm).toBeCloseTo(actual, 6);
    expect(d.avoidedCigarettes).toBeGreaterThan(0);
  });

  it("staying indoors removes outdoor hours", () => {
    const a = { ...poor, windowsShut: false, purifierOn: false, sealRoom: false, maskOutside: false, shiftSuggested: false, skipIncense: false, stayIn: true };
    const d = estimateAvoided(a, { indoors: true });
    expect(d.actualPm).toBeCloseTo(118, 6); // still open windows, all indoor at outdoor PM
  });

  it("does not invent a cigarette number for skipping incense alone", () => {
    const a = { ...poor, windowsShut: false, purifierOn: false, sealRoom: false, maskOutside: false, shiftSuggested: false, stayIn: false, skipIncense: true };
    const d = estimateAvoided(a, { incense: true });
    expect(d.avoidedCigarettes).toBe(0);
    expect(d.followedSome).toBe(true);
  });
});

describe("telegram packing", () => {
  it("round-trips advice and parses a callback under 64 bytes", () => {
    const a = adviceFromDecision(decide(input(206, { profile: SENSITIVE })))!;
    const packed = packAdvice(a);
    expect(unpackAdvice(packed)?.pm25).toBe(Math.round(a.pm25));
    const cb = checkinCallback(0, a, "", "hi");
    expect(cb.length).toBeLessThan(64);
    const parsed = parseCheckinCallback(cb);
    expect(parsed?.lang).toBe("hi");
    expect(parsed?.answers).toBe("");
    const ids = questionsFor(a);
    expect(answersFromBits(ids, "yn").windows).toBe(true);
  });
  it("rejects a tampered callback", () => {
    expect(parseCheckinCallback("ci:0:206:80:W:en:xx")).toBeNull();
    expect(parseCheckinCallback("gotit:123")).toBeNull();
  });
});
