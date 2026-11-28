"use client";
import { useCallback, useEffect } from "react";
import { LANG_TAGS, t, type Lang, type MessageKey, type Vars } from "@/i18n";
import { useProfile } from "./profile";

/** UI-language translator bound to the saved site language. Keeps <html lang> in sync. */
export function useT(): { lang: Lang; tr: (k: MessageKey, v?: Vars) => string; setLang: (l: Lang) => void } {
  const [p, update] = useProfile();
  const lang = p.uiLang;
  useEffect(() => {
    document.documentElement.lang = LANG_TAGS[lang];
  }, [lang]);
  useEffect(() => {
    document.body.classList.toggle("xl", p.textSize >= 1);
  }, [p.textSize]);
  const tr = useCallback((k: MessageKey, v?: Vars) => t(lang, k, v), [lang]);
  const setLang = useCallback((l: Lang) => update({ uiLang: l }), [update]);
  return { lang, tr, setLang };
}
