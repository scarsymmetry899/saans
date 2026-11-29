"use client";
import { useSyncExternalStore } from "react";
import { istParts } from "@/lib/time";
import type { AdviceSnapshot, Answers } from "@/lib/impact/checkin";
import { estimateAvoided } from "@/lib/impact/checkin";

const KEY = "saans.checkin.v1";
const listeners = new Set<() => void>();
let cache: Store = { entries: [] };
let raw: string | null = null;
let booted = false;

export interface CheckInEntry {
  dateIst: string;
  answers: Answers;
  avoidedCigarettes: number;
  followedSome: boolean;
  pm25: number;
}

interface Store {
  entries: CheckInEntry[];
}

function parse(r: string | null): Store {
  try {
    const p = r ? (JSON.parse(r) as Store) : { entries: [] };
    return { entries: Array.isArray(p.entries) ? p.entries.filter((e) => typeof e?.dateIst === "string") : [] };
  } catch {
    return { entries: [] };
  }
}

function read(): Store {
  if (typeof window === "undefined") return { entries: [] };
  const r = window.localStorage.getItem(KEY);
  if (booted && r === raw) return cache;
  booted = true;
  raw = r;
  cache = parse(r);
  return cache;
}

function emit() {
  listeners.forEach((l) => l());
}

function write(s: Store) {
  const entries = s.entries.slice().sort((a, b) => a.dateIst.localeCompare(b.dateIst)).slice(-60);
  cache = { entries };
  raw = JSON.stringify(cache);
  window.localStorage.setItem(KEY, raw);
  emit();
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function todayIst(now = new Date()): string {
  return istParts(now).ymd;
}

export function getEntry(dateIst: string, store?: Store): CheckInEntry | null {
  return (store ?? read()).entries.find((e) => e.dateIst === dateIst) ?? null;
}

export function recordCheckIn(dateIst: string, advice: AdviceSnapshot, answers: Answers): CheckInEntry {
  const dose = estimateAvoided(advice, answers);
  const entry: CheckInEntry = {
    dateIst,
    answers,
    avoidedCigarettes: dose.avoidedCigarettes,
    followedSome: dose.followedSome,
    pm25: advice.pm25,
  };
  const s = read();
  const next = s.entries.filter((e) => e.dateIst !== dateIst);
  next.push(entry);
  write({ entries: next });
  return entry;
}

function prevIstDay(ymd: string): string {
  const noon = new Date(`${ymd}T12:00:00+05:30`);
  return istParts(new Date(noon.getTime() - 86_400_000)).ymd;
}

export function streakOn(dateIst: string, store?: Store): number {
  const set = new Set((store ?? read()).entries.filter((e) => e.followedSome).map((e) => e.dateIst));
  let n = 0;
  let d = dateIst;
  while (set.has(d)) {
    n++;
    d = prevIstDay(d);
  }
  return n;
}

export function weekTotal(dateIst: string, store?: Store): number {
  const start = new Date(`${dateIst}T12:00:00+05:30`);
  const days = new Set<string>();
  for (let i = 0; i < 7; i++) days.add(istParts(new Date(start.getTime() - i * 86_400_000)).ymd);
  return (store ?? read()).entries.filter((e) => days.has(e.dateIst)).reduce((s, e) => s + (e.avoidedCigarettes || 0), 0);
}

export function useCheckIns(): Store {
  return useSyncExternalStore(subscribe, read, () => ({ entries: [] }));
}
