import { MemoryStore } from "./memory";
import { SupabaseStore } from "./supabase";
import type { Store } from "./types";

export * from "./types";
export { MemoryStore, SupabaseStore };

let store: Store | null = null;

/** Supabase when both env vars are set, else an in-memory store. */
export function getStore(): Store {
  if (store) return store;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  store = url && key ? new SupabaseStore(url, key) : new MemoryStore();
  return store;
}

/** Test hook. */
export function setStore(s: Store | null): void {
  store = s;
}
