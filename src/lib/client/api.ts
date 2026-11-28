"use client";
import { useEffect, useState } from "react";
import type { CardCopy } from "@/lib/copy/card";
import type { Tip } from "@/lib/copy/tips";
import type { Decision, Lang } from "@/lib/decision/types";
import type { CompareResponse } from "@/lib/sources/compare";
import { engineProfile, type Profile } from "./profile";

export interface Bundle {
  compare: CompareResponse;
  decision: Decision;
  card: CardCopy;
  tips: Tip[];
  via: "gemini" | "fallback";
}

export type Load<T> = { state: "idle" } | { state: "loading" } | { state: "ok"; data: T } | { state: "error"; kind: "network" | "no_data" | "rate_limited" | "bad_request" };

const memo = new Map<string, Promise<Bundle>>();

export function bundleBody(p: Profile, lang: Lang) {
  return { lat: p.area!.lat, lon: p.area!.lon, city: p.area!.city, profile: engineProfile(p), lang, name: p.name || undefined };
}

async function fetchBundle(body: ReturnType<typeof bundleBody>): Promise<Bundle> {
  const res = await fetch("/api/copy", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (res.status === 429) throw new Error("rate_limited");
  if (res.status === 400) throw new Error("bad_request");
  if (!res.ok) throw new Error("network");
  const b = (await res.json()) as Bundle;
  if (b.compare.sources.length === 0) throw new Error("no_data");
  return b;
}

/** Fetch (and de-duplicate) the card bundle for a profile + language. `retry` bumps to refetch. */
export function useBundle(p: Profile, lang: Lang, hydrated: boolean, retry = 0): Load<Bundle> {
  const [state, setState] = useState<Load<Bundle>>({ state: "idle" });
  const ready = hydrated && p.area !== null;
  const key = ready ? JSON.stringify(bundleBody(p, lang)) : "";
  useEffect(() => {
    if (!key) return;
    let live = true;
    const mk = `${key}#${retry}`;
    let pr = memo.get(mk);
    if (!pr) {
      pr = fetchBundle(JSON.parse(key) as ReturnType<typeof bundleBody>);
      memo.set(mk, pr);
      pr.catch(() => memo.delete(mk));
    }
    Promise.resolve().then(() => live && setState((s) => (s.state === "ok" ? s : { state: "loading" })));
    pr.then(
      (data) => live && setState({ state: "ok", data }),
      (e: Error) => live && setState({ state: "error", kind: (["no_data", "rate_limited", "bad_request"].includes(e.message) ? e.message : "network") as "network" }),
    );
    return () => {
      live = false;
    };
  }, [key, retry]);
  if (!ready) return { state: "idle" };
  return state;
}

export async function postJson<T>(url: string, body: unknown): Promise<{ ok: boolean; status: number; data: T }> {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  let data: T;
  try {
    data = (await res.json()) as T;
  } catch {
    data = {} as T;
  }
  return { ok: res.ok, status: res.status, data };
}
