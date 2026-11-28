"use client";
import { useCallback, useEffect, useState } from "react";
import { LANG_TAGS, type Lang } from "@/i18n";

/** Web Speech API, in the browser only. Picks a voice for the language, else falls back to an Indian English voice. */
export function useSpeech() {
  const [speaking, setSpeaking] = useState(false);
  const [supported, setSupported] = useState(false);
  useEffect(() => {
    const ok = typeof window !== "undefined" && "speechSynthesis" in window;
    Promise.resolve().then(() => setSupported(ok));
    return () => {
      if (ok) window.speechSynthesis.cancel();
    };
  }, []);
  const speak = useCallback((text: string, lang: Lang): { fallback: boolean } => {
    const synth = window.speechSynthesis;
    synth.cancel();
    const voices = synth.getVoices();
    const want = LANG_TAGS[lang].slice(0, 2);
    const voice = voices.find((v) => v.lang.toLowerCase().startsWith(want)) ?? null;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = LANG_TAGS[lang];
    if (voice) u.voice = voice;
    u.rate = 0.92;
    u.onend = () => setSpeaking(false);
    u.onerror = () => setSpeaking(false);
    setSpeaking(true);
    synth.speak(u);
    return { fallback: !voice && lang !== "en" && voices.length > 0 };
  }, []);
  const stop = useCallback(() => {
    window.speechSynthesis.cancel();
    setSpeaking(false);
  }, []);
  return { supported, speaking, speak, stop };
}
