"use client";
import { useEffect, useState } from "react";
import type { LinkView } from "@/lib/server/telegram";

export interface Health {
  ok: boolean;
  sources: { openMeteo: boolean; cpcb: boolean; openaq: boolean };
  gemini: boolean;
  telegram: { send: boolean; webhook: boolean };
  store: "supabase" | "memory";
}

let healthP: Promise<Health | null> | null = null;
export function useHealth(): Health | null | undefined {
  const [h, setH] = useState<Health | null | undefined>(undefined);
  useEffect(() => {
    healthP ??= fetch("/api/health")
      .then((r) => (r.ok ? (r.json() as Promise<Health>) : null))
      .catch(() => null);
    let live = true;
    healthP.then((x) => live && setH(x));
    return () => {
      live = false;
    };
  }, []);
  return h;
}

export type LinkState = { state: "none" } | { state: "loading" } | { state: "missing" } | { state: "ok"; view: LinkView };

/** Poll a link's status. Polls every `everyMs` while `poll` is true. */
export function useLinkStatus(code: string | undefined, poll: boolean, everyMs = 3000, bump = 0): LinkState {
  const [s, setS] = useState<LinkState>({ state: "loading" });
  useEffect(() => {
    if (!code) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      try {
        const r = await fetch(`/api/telegram/link?code=${encodeURIComponent(code)}`, { cache: "no-store" });
        if (!live) return;
        if (r.status === 404) setS({ state: "missing" });
        else if (r.ok) setS({ state: "ok", view: (await r.json()) as LinkView });
      } catch {
        /* keep last state */
      }
      if (live && poll) timer = setTimeout(tick, everyMs);
    };
    tick();
    return () => {
      live = false;
      if (timer) clearTimeout(timer);
    };
  }, [code, poll, everyMs, bump]);
  if (!code) return { state: "none" };
  return s;
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export async function shareOrCopy(text: string, url?: string): Promise<"shared" | "copied" | "failed"> {
  if (typeof navigator.share === "function") {
    try {
      await navigator.share(url ? { text, url } : { text });
      return "shared";
    } catch {
      /* cancelled → fall through to copy */
    }
  }
  return (await copyText(url ? `${text}\n${url}` : text)) ? "copied" : "failed";
}
