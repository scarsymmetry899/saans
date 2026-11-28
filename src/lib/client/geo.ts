"use client";
import { haversineKm } from "@/lib/aqi";
import { CITIES } from "@/data/cities";
import type { Area } from "./profile";

/** Browser geolocation → Area. The nearest starter city within 60 km supplies the CPCB filter. */
export function locate(myLocationLabel: string): Promise<Area> {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) return reject(new Error("unsupported"));
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Math.round(pos.coords.latitude * 1000) / 1000;
        const lon = Math.round(pos.coords.longitude * 1000) / 1000;
        const near = [...CITIES].sort((a, b) => haversineKm(lat, lon, a.lat, a.lon) - haversineKm(lat, lon, b.lat, b.lon))[0];
        const close = near && haversineKm(lat, lon, near.lat, near.lon) < 60 ? near : undefined;
        resolve({ label: close ? `${myLocationLabel} · ${close.name}` : myLocationLabel, lat, lon, city: close?.cpcb });
      },
      (err) => reject(err),
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 600_000 },
    );
  });
}

export function cityArea(id: string): Area | null {
  const c = CITIES.find((x) => x.id === id);
  return c ? { label: c.name, lat: c.lat, lon: c.lon, city: c.cpcb, cityId: c.id } : null;
}
