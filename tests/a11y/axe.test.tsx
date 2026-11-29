// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { buildCard } from "@/lib/copy/card";
import { decide } from "@/lib/decision/engine";
import { assemble } from "@/lib/sources/compare";
import { DecisionCard, ElderCard, GroupCard, Myth } from "@/components/Card";
import { HowSheet, SourceChips } from "@/components/How";
import { SourceList, WhySheet } from "@/components/Sources";
import { RoutinePicker } from "@/components/RoutinePicker";
import { YourDay } from "@/components/YourDay";
import { CheckInCard } from "@/components/CheckIn";
import { ImpactLine } from "@/components/ImpactLine";
import { adviceFromDecision } from "@/lib/impact/checkin";
import { Seg, Sheet, StateScreen, Switch } from "@/components/ui";
import { input, NOW, reading, SENSITIVE } from "../helpers";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/",
}));

beforeAll(() => {
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener: vi.fn(), removeEventListener: vi.fn(), onchange: null, addListener: vi.fn(), removeListener: vi.fn(), dispatchEvent: () => false })) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});

/** jsdom has no layout, so colour contrast is checked in the design system instead (README). */
async function violations(node: Element = document.body) {
  const r = await axe.run(node, { rules: { "color-contrast": { enabled: false }, region: { enabled: false } } });
  return r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
}

const poor = decide(input(118, { profile: SENSITIVE }));
const compare = assemble(
  [
    { ok: true, reading: reading({}) },
    { ok: true, reading: reading({ id: "open-meteo", name: "Open-Meteo model", kind: "model", where: "Grid cell", pm25: 92, distanceKm: null, pm25Only: true }) },
    { ok: false, id: "openaq", reason: "not_configured" },
  ],
  28.65,
  77.31,
  NOW,
);

describe("axe: decision card", () => {
  for (const lang of ["en", "hi", "te"] as const) {
    it(`DecisionCard has no violations (${lang})`, async () => {
      render(<main><DecisionCard card={buildCard(poor, lang, { name: "Amma" })} decision={poor} h1 /></main>);
      expect(await violations()).toEqual([]);
    });
  }
  it("DecisionCard declares the card language", () => {
    const { container } = render(<DecisionCard card={buildCard(poor, "te")} decision={poor} />);
    expect(container.querySelector("article")?.getAttribute("lang")).toBe("te");
  });
  it("ElderCard has no violations", async () => {
    render(<main><ElderCard card={buildCard(poor, "hi")} /></main>);
    expect(await violations()).toEqual([]);
  });
  it("GroupCard has no violations", async () => {
    render(<main><GroupCard card={buildCard(poor, "hi")} decision={poor} kicker="Family group" /></main>);
    expect(await violations()).toEqual([]);
  });
  it("Myth block has no violations", async () => {
    const card = buildCard(poor, "en");
    render(<main>{card.myth ? <Myth lang="en" myth={card.myth} /> : null}</main>);
    expect(await violations()).toEqual([]);
  });
});

describe("axe: sources", () => {
  it("SourceList has no violations", async () => {
    render(<main><SourceList c={compare} lang="en" /></main>);
    expect(await violations()).toEqual([]);
  });
  it("WhySheet is a labelled modal dialog", async () => {
    render(<WhySheet c={compare} lang="hi" open onClose={() => {}} />);
    const dialog = screen.getByRole("dialog");
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(dialog.getAttribute("aria-label") || dialog.getAttribute("aria-labelledby")).toBeTruthy();
    expect(await violations()).toEqual([]);
  });
});

describe("axe: how we got this number", () => {
  it("SourceChips have no violations and never invent a value", async () => {
    render(
      <main>
        <SourceChips breakdown={compare.breakdown} lang="en" now={NOW} onOpen={() => {}} />
      </main>,
    );
    expect(await violations()).toEqual([]);
    expect(screen.getByRole("button", { name: /OpenAQ/i }).textContent).toMatch(/Not connected/i);
    expect(screen.getByRole("button", { name: /CPCB|Anand Vihar/i }).textContent).toMatch(/118|µg/);
  });
  it("HowSheet is a labelled modal dialog", async () => {
    render(<HowSheet compare={compare} lang="en" open onClose={() => {}} />);
    const dialog = screen.getByRole("dialog");
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(dialog.getAttribute("aria-label")).toMatch(/how we got this number/i);
    expect(dialog.textContent).toMatch(/293/);
    expect(dialog.textContent).toMatch(/195/);
    expect(await violations()).toEqual([]);
  });
  it("Escape closes the HowSheet", () => {
    const onClose = vi.fn();
    render(<HowSheet compare={compare} lang="en" open onClose={onClose} />);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
  });
  it("renders nothing when the HowSheet is closed", () => {
    render(<HowSheet compare={compare} lang="en" open={false} onClose={() => {}} />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("Sheet behaviour", () => {
  it("Escape closes the sheet", () => {
    const onClose = vi.fn();
    render(<Sheet open onClose={onClose} label="Why"><button>One</button><button>Two</button></Sheet>);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
  });
  it("renders nothing when closed", () => {
    render(<Sheet open={false} onClose={() => {}} label="Why"><p>Hidden</p></Sheet>);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("axe: controls", () => {
  it("Seg is an accessible radio-like group", async () => {
    render(<main><Seg label="Language" value="hi" onChange={() => {}} options={[{ value: "hi", label: "हिंदी", lang: "hi" }, { value: "te", label: "తెలుగు", lang: "te" }, { value: "en", label: "English" }]} /></main>);
    expect(await violations()).toEqual([]);
  });
  it("Switch exposes its state", async () => {
    render(<main><Switch on label="Morning walk" onChange={() => {}} onText="Yes" offText="No" /></main>);
    const sw = screen.getByRole("switch");
    expect(sw.getAttribute("aria-checked")).toBe("true");
    expect(await violations()).toEqual([]);
  });
  it("StateScreen has no violations", async () => {
    render(<StateScreen icon="warn" tone="err" title="Couldn't load air data" body="Try again in a minute." />);
    expect(await violations()).toEqual([]);
  });
});

describe("axe: routine and your day", () => {
  const day = [
    { id: "walk", label: "Morning walk", verdict: "Skip today", why: "Skip this outdoor plan today.", action: "skip" as const },
    { id: "market", label: "Vegetable market", verdict: "Shift to 1:00–3:00 PM", why: "The air is usually cleaner 1:00–3:00 PM.", action: "shift" as const },
    { id: "cook", label: "Cooking", verdict: "Go", why: "Keep the kitchen closed.", action: "go" as const },
    { id: "tea", label: "Tea outside", verdict: "Do indoors", why: "Better done indoors today.", action: "indoors" as const },
  ];
  it("RoutinePicker has no violations", async () => {
    render(
      <main>
        <RoutinePicker value={[{ id: "walk", times: ["morning"] }, { id: "cook", times: ["morning", "evening"] }]} onChange={() => {}} />
      </main>,
    );
    expect(await violations()).toEqual([]);
    expect(screen.getByRole("button", { name: /Morning walk/i }).getAttribute("aria-pressed")).toBe("true");
    const cookTimes = screen.getByRole("group", { name: /Cooking, Usual time/i });
    expect(cookTimes.querySelector('[aria-pressed="true"]')?.textContent).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /^Morning$/i }).some((b) => b.getAttribute("aria-pressed") === "true")).toBe(true);
    expect(screen.getAllByRole("button", { name: /^Evening$/i }).some((b) => b.getAttribute("aria-pressed") === "true")).toBe(true);
  });
  it("YourDay lists the top activities and can expand", async () => {
    render(
      <main>
        <YourDay day={day} />
      </main>,
    );
    expect(await violations()).toEqual([]);
    expect(screen.getByRole("button", { name: /Morning walk/i })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Tea outside/i })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Show all/i }));
    expect(screen.getByRole("button", { name: /Tea outside/i })).toBeTruthy();
  });
});

describe("axe: screens", () => {
  it("Setup step 1 has no violations", async () => {
    const { SetupScreen } = await import("@/components/screens/Setup");
    render(<SetupScreen />);
    expect(await violations()).toEqual([]);
  });
  it("Home has no violations", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 503 })));
    const { HomeScreen } = await import("@/components/screens/Home");
    render(<HomeScreen />);
    expect(await violations()).toEqual([]);
  });
});

describe("axe: impact and check-in", () => {
  it("ImpactLine and CheckInCard have no violations", async () => {
    const advice = adviceFromDecision(poor)!;
    const { findByRole } = render(
      <main>
        <ImpactLine pm25={118} lang="en" basedOn24h={false} />
        <CheckInCard advice={advice} lang="en" />
      </main>,
    );
    await findByRole("heading", { name: /how did today go/i });
    expect(await violations()).toEqual([]);
    expect(screen.getByText(/cigarettes today/i)).toBeTruthy();
  });
});
