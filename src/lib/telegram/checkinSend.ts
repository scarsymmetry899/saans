import { t, type MessageKey } from "@/i18n";
import {
  answersFromBits,
  checkinCallback,
  estimateAvoided,
  formatAvoided,
  questionsFor,
  type QuestionId,
} from "@/lib/impact/checkin";
import { b, escapeHtml, i } from "./html";
import { sendHtml, type TelegramApi } from "./bot";
import type { Lang } from "@/lib/decision/types";
import type { AdviceSnapshot } from "@/lib/impact/checkin";

const Q_KEY: Record<QuestionId, MessageKey> = {
  windows: "checkin.q.windows",
  purifier: "checkin.q.purifier",
  mask: "checkin.q.mask",
  shift: "checkin.q.shift",
  indoors: "checkin.q.indoors",
  incense: "checkin.q.incense",
};

export async function sendCheckinStep(
  api: TelegramApi,
  chatId: number,
  ci: { lang: Lang; advice: AdviceSnapshot; answers: string },
): Promise<boolean> {
  const qs = questionsFor(ci.advice);
  const { lang, advice, answers } = ci;
  if (qs.length === 0 || answers.length >= qs.length) {
    const dose = estimateAvoided(advice, answersFromBits(qs, answers));
    const n = formatAvoided(dose.avoidedCigarettes);
    const head = !dose.followedSome
      ? `${t(lang, "checkin.resultNone")}\n\n${t(lang, "checkin.warn")}\n\n${t(lang, "checkin.warnNext")}`
      : dose.avoidedCigarettes >= 0.5
        ? t(lang, "checkin.result", { n })
        : t(lang, "checkin.resultSmall");
    await sendHtml(api, chatId, escapeHtml(`${head}\n\n${t(lang, "checkin.notMedical")}`));
    return true;
  }
  const q = qs[answers.length]!;
  const html = [escapeHtml(t(lang, "checkin.title")), "", b(t(lang, Q_KEY[q])), i(t(lang, "checkin.progress", { n: answers.length + 1, total: qs.length }))].join("\n");
  await sendHtml(api, chatId, html, [
    [
      { text: t(lang, "checkin.yes"), callback_data: checkinCallback(answers.length + 1, advice, answers + "y", lang) },
      { text: t(lang, "checkin.no"), callback_data: checkinCallback(answers.length + 1, advice, answers + "n", lang) },
    ],
  ]);
  return false;
}
