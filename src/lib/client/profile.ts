"use client";
import { useCallback, useSyncExternalStore } from "react";
import { DEFAULT_ROUTINE, migrateRoutine, sanitizeRoutine, type RoutineItem } from "@/lib/decision/activities";
import type { AgeBand, Condition, Lang } from "@/lib/decision/types";

export interface Area {
  label: string;
  lat: number;
  lon: number;
  /** CPCB city filter, when known. */
  city?: string;
  cityId?: string;
}
export interface SavedLink {
  code: string;
  url: string;
  expiresAt: string;
}
export interface Profile {
  v: 1;
  area: Area | null;
  name: string;
  ageBand: AgeBand;
  lang: Lang;
  uiLang: Lang;
  morningWalk: "yes" | "no";
  usualWalkTime: string;
  hasPurifier: "yes" | "no";
  room: "bedroom" | "living" | "whole-home" | "unsure";
  conditions: Condition[];
  routine: RoutineItem[];
  /** 0 = A, 1 = A+, 2 = A++ (elder layout). */
  textSize: 0 | 1 | 2;
  setupDone: boolean;
  links: { dm?: SavedLink; group?: SavedLink };
}

export const DEFAULT_PROFILE: Profile = {
  v: 1,
  area: null,
  name: "",
  ageBand: "70-79",
  lang: "hi",
  uiLang: "en",
  morningWalk: "yes",
  usualWalkTime: "06:30",
  hasPurifier: "yes",
  room: "bedroom",
  conditions: ["none"],
  routine: DEFAULT_ROUTINE.map((x) => ({ ...x })),
  textSize: 0,
  setupDone: false,
  links: {},
};

const KEY = "saans.profile.v1";
const listeners = new Set<() => void>();
let cache: Profile | null = null;
let raw: string | null = null;

function read(): Profile {
  if (typeof window === "undefined") return DEFAULT_PROFILE;
  const r = window.localStorage.getItem(KEY);
  if (cache && r === raw) return cache;
  raw = r;
  try {
    const parsed = r ? (JSON.parse(r) as Partial<Profile>) : {};
    cache = { ...DEFAULT_PROFILE, ...parsed, links: { ...(parsed.links ?? {}) }, routine: migrateRoutine(parsed) };
  } catch {
    cache = DEFAULT_PROFILE;
  }
  return cache;
}

export function saveProfile(next: Profile): void {
  const s = JSON.stringify(next);
  window.localStorage.setItem(KEY, s);
  raw = s;
  cache = next;
  listeners.forEach((l) => l());
}

export function clearProfile(): void {
  window.localStorage.removeItem(KEY);
  cache = null;
  raw = null;
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => e.key === KEY && cb();
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

/** Profile lives only in this browser (no login wall, nothing personal on the server). */
export function useProfile(): [Profile, (patch: Partial<Profile>) => void, boolean] {
  const profile = useSyncExternalStore(subscribe, read, () => DEFAULT_PROFILE);
  const hydrated = useSyncExternalStore(subscribe, () => true, () => false);
  const update = useCallback((patch: Partial<Profile>) => saveProfile({ ...read(), ...patch }), []);
  return [profile, update, hydrated];
}

/** The engine slice sent to the API. Name stays separate and optional. */
export function engineProfile(p: Profile) {
  const routine = sanitizeRoutine(p.routine ?? []);
  const walks = routine.some((r) => r.id === "walk");
  return {
    ageBand: p.ageBand,
    conditions: p.conditions.length ? p.conditions : (["none"] as Condition[]),
    morningWalk: walks ? "yes" : routine.length ? "no" : p.morningWalk,
    usualWalkTime: walks ? p.usualWalkTime || "07:00" : undefined,
    hasPurifier: p.hasPurifier,
    routine,
  };
}
