import { CITIES } from "@/data/cities";
import { haversineKm, roundDistanceKm } from "@/lib/aqi";
import { hoursBetween, parseCpcb as parseCpcbTime } from "@/lib/time";
import https from "node:https";
import tls from "node:tls";
import { ISRG_GEN_Y_PEMS } from "./certs/isrg-gen-y";
import { logUpstream } from "./fetch";
import type { AdapterResult } from "./types";

/** data.gov.in resource "Real time Air Quality Index from various locations". */
export const CPCB_RESOURCE = "3b01bcb8-0b14-4abf-b6f2-c1bfd384ba69";
export const STATION_STALE_HOURS = 6;
/** data.gov.in can be slower than Open-Meteo; city-filtered calls usually finish in ~2 s. */
const CPCB_TIMEOUT_MS = 12_000;

export interface CpcbRecord {
  station?: string;
  city?: string;
  state?: string;
  latitude?: string;
  longitude?: string;
  last_update?: string;
  pollutant_id?: string;
  /** API field id; the catalog name is pollutant_avg (typically a 24 h PM2.5 mean). */
  avg_value?: string;
  pollutant_avg?: string;
}

/** Prefer the official catalog name, then the API's avg_value alias. "NA" is never a number. */
export function cpcbAvgValue(r: CpcbRecord): number | null {
  const raw = r.avg_value ?? r.pollutant_avg;
  if (raw == null) return null;
  const value = Number(String(raw).trim());
  return Number.isFinite(value) && value >= 0 ? value : null;
}

function cityFilter(lat: number, lon: number, city: string | undefined): string | undefined {
  const named = city?.trim();
  if (named) return named;
  const near = [...CITIES].sort((a, b) => haversineKm(lat, lon, a.lat, a.lon) - haversineKm(lat, lon, b.lat, b.lon))[0];
  return near?.cpcb;
}

/** Pure: pick the nearest fresh station with a numeric PM2.5 average. "NA" is never treated as zero. */
export function parseCpcbRecords(records: CpcbRecord[], lat: number, lon: number, now: Date): AdapterResult {
  const candidates = records
    .filter((r) => (r.pollutant_id ?? "PM2.5") === "PM2.5")
    .map((r) => {
      const value = cpcbAvgValue(r);
      const sLat = Number(r.latitude);
      const sLon = Number(r.longitude);
      const at = r.last_update ? parseCpcbTime(r.last_update) : null;
      return { r, value, sLat, sLon, at };
    })
    .filter((c): c is typeof c & { value: number; at: Date } => c.value !== null && Number.isFinite(c.sLat) && Number.isFinite(c.sLon) && c.at !== null);
  if (candidates.length === 0) return { ok: false, id: "cpcb", reason: "no_station" };

  const kmOf = (c: (typeof candidates)[number]) => haversineKm(lat, lon, c.sLat, c.sLon);
  const fresh = candidates.filter((c) => hoursBetween(c.at, now) <= STATION_STALE_HOURS);
  const pool = (fresh.length > 0 ? fresh : candidates).slice().sort((a, b) => kmOf(a) - kmOf(b));
  const best = pool[0]!;
  const bestKm = kmOf(best);

  return {
    ok: true,
    reading: {
      id: "cpcb",
      name: "CPCB station",
      kind: "station",
      where: best.r.station ?? best.r.city ?? "CPCB station",
      lat: best.sLat,
      lon: best.sLon,
      distanceKm: roundDistanceKm(bestKm),
      // pollutant_avg is a period mean (typically 24 h for PM2.5), not this hour.
      pm25: null,
      pm25_24h: best.value,
      nowcast: null,
      observedAt: best.at.toISOString(),
      stale: hoursBetween(best.at, now) > STATION_STALE_HOURS,
      pm25Only: true,
    },
  };
}


const CPCB_HEADERS = {
  accept: "application/json",
  "user-agent": "Saans/1.0 (air quality assistant; +https://github.com/scarsymmetry899/saans)",
};

/** GET api.data.gov.in with ISRG Root YR added to Node's default CAs (Gen Y is not in every store yet). */
function fetchCpcbHttp(url: string, ms: number): Promise<Response> {
  return new Promise((resolve, reject) => {
    const req = https.request(
      url,
      { method: "GET", headers: CPCB_HEADERS, ca: [...tls.rootCertificates, ISRG_GEN_Y_PEMS], timeout: ms },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          resolve(
            new Response(Buffer.concat(chunks), {
              status: res.statusCode ?? 0,
              headers: { "content-type": res.headers["content-type"] ?? "application/json" },
            }),
          );
        });
      },
    );
    req.on("timeout", () => {
      req.destroy();
      reject(Object.assign(new Error("Timeout"), { name: "AbortError" }));
    });
    req.on("error", reject);
    req.end();
  });
}

export async function fetchCpcb(lat: number, lon: number, city: string | undefined, now: Date): Promise<AdapterResult> {
  const key = process.env.DATA_GOV_IN_API_KEY;
  if (!key) return { ok: false, id: "cpcb", reason: "not_configured" };
  const q = new URLSearchParams({ "api-key": key, format: "json", limit: "200", "filters[pollutant_id]": "PM2.5" });
  const filter = cityFilter(lat, lon, city);
  if (filter) q.set("filters[city]", filter);
  const url = `https://api.data.gov.in/resource/${CPCB_RESOURCE}?${q.toString()}`;
  try {
    let res: Response;
    try {
      res = await fetchCpcbHttp(url, CPCB_TIMEOUT_MS);
    } catch (first) {
      logUpstream("cpcb", first);
      res = await fetchCpcbHttp(url, CPCB_TIMEOUT_MS);
    }
    if (!res.ok) return { ok: false, id: "cpcb", reason: "unavailable" };
    const json = (await res.json()) as { records?: CpcbRecord[] };
    return parseCpcbRecords(json.records ?? [], lat, lon, now);
  } catch (err) {
    logUpstream("cpcb", err);
    return { ok: false, id: "cpcb", reason: "unavailable" };
  }
}
