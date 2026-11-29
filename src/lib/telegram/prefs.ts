import { cityById, type City } from "@/data/cities";
import { DEFAULT_ROUTINE, sanitizeRoutine, type RoutineItem } from "@/lib/decision/activities";
import type { EngineProfile } from "@/lib/decision/types";
import type { Link } from "@/lib/store";
import { hasArea } from "@/lib/store";

export { hasArea };

export function areaFromCity(city: City): Pick<Link, "areaLabel" | "lat" | "lon" | "city" | "cityId"> {
  return { areaLabel: city.name, lat: city.lat, lon: city.lon, city: city.cpcb, cityId: city.id };
}

export function cityOf(link: Link): City | undefined {
  if (link.cityId) return cityById(link.cityId);
  return undefined;
}

/** Light profile for Telegram: no medical data is stored; a typical elder preset is used. */
export function profileFromLink(link: Link): EngineProfile {
  const routine = sanitizeRoutine(link.routine ?? DEFAULT_ROUTINE);
  const walks = routine.some((r: RoutineItem) => r.id === "walk");
  return {
    ageBand: "70-79",
    conditions: ["none"],
    morningWalk: walks ? "yes" : "sometimes",
    hasPurifier: "unsure",
    routine,
  };
}
