import type { Decision } from "@/lib/decision/types";

export type TipId = "ride" | "burn" | "errands" | "purifier" | "mop" | "cook";
export interface Tip {
  id: TipId;
  group: "routines" | "indoor";
  impact: "high" | "medium";
  source: { label: string; url: string };
}

/**
 * Every impact claim links to a primary source. Wording is deliberately soft ("about", "can")
 * and matches spec §5.4: no invented precision.
 */
export const SOURCES = {
  iitk: {
    label: "IIT Kanpur for DPCC, Delhi source apportionment (2016)",
    url: "https://home.iitk.ac.in/~mukesh/Publications/DPCC_2016_SA%20study%20IIT%20Kanpur%20report_Comprehensive%20Study%20on%20Air%20Pollution%20and%20Green%20House%20Gases%20(GHGs)%20in%20Delhi.pdf",
  },
  epaCleaners: { label: "US EPA, Guide to Air Cleaners in the Home", url: "https://www.epa.gov/indoor-air-quality-iaq/guide-air-cleaners-home" },
  epaCleanRoom: { label: "US EPA, Create a clean room", url: "https://www.epa.gov/indoor-air-quality-iaq/create-clean-room-protect-indoor-air-quality-during-wildfire" },
  epaIndoorPm: { label: "US EPA, Indoor particulate matter", url: "https://www.epa.gov/indoor-air-quality-iaq/indoor-particulate-matter" },
  openMeteo: { label: "Open-Meteo / CAMS forecast (live)", url: "https://open-meteo.com/en/docs/air-quality-api" },
  airnowMasks: { label: "AirNow (US EPA), smoke and N95 respirators", url: "https://www.airnow.gov/wildfire-guide-factsheets/" },
  cpcbNaqi: { label: "CPCB, National Air Quality Index (2014)", url: "https://cpcb.nic.in/National-Air-Quality-Index/" },
  epaAqi2024: { label: "US EPA, PM2.5 AQI update (Feb 2024)", url: "https://www.epa.gov/system/files/documents/2024-02/pm-naaqs-air-quality-index-fact-sheet.pdf" },
  who: { label: "WHO, Ambient air quality and health", url: "https://www.who.int/news-room/fact-sheets/detail/ambient-(outdoor)-air-quality-and-health" },
} as const;

export const TIPS: Record<TipId, Tip> = {
  ride: { id: "ride", group: "routines", impact: "high", source: SOURCES.iitk },
  burn: { id: "burn", group: "routines", impact: "high", source: SOURCES.iitk },
  errands: { id: "errands", group: "routines", impact: "medium", source: SOURCES.openMeteo },
  purifier: { id: "purifier", group: "indoor", impact: "high", source: SOURCES.epaCleaners },
  mop: { id: "mop", group: "indoor", impact: "medium", source: SOURCES.epaIndoorPm },
  cook: { id: "cook", group: "indoor", impact: "medium", source: SOURCES.epaIndoorPm },
};

/** Which tips to show for today's decision. Deterministic; errands only with a real cleaner slot. */
export function tipsFor(d: Decision): Tip[] {
  if (d.band === "good" || d.band === "satisfactory") return [TIPS.burn, TIPS.cook];
  const out: Tip[] = [TIPS.ride, TIPS.burn];
  if (d.walk.windowStartIst && (d.walk.cleanerPct ?? 0) > 0) out.push(TIPS.errands);
  out.push(TIPS.purifier, TIPS.mop, TIPS.cook);
  return out;
}
