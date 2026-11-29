import { clientIp, limiters, tooMany } from "@/lib/rate-limit";
import { readJson } from "@/lib/server/http";
import { estimateAvoided, formatAvoided, questionsFor } from "@/lib/impact/checkin";
import { badRequest, CheckinBody } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const rl = limiters.checkin.take(clientIp(req));
  if (!rl.ok) return tooMany(rl.retryAfter);
  const body = await readJson(req);
  if (body instanceof Response) return body;
  const parsed = CheckinBody.safeParse(body);
  if (!parsed.success) return badRequest(parsed.error);
  const { advice, answers } = parsed.data;
  const dose = estimateAvoided(advice, answers);
  return Response.json(
    {
      questions: questionsFor(advice),
      avoidedCigarettes: dose.avoidedCigarettes,
      avoidedLabel: formatAvoided(dose.avoidedCigarettes),
      followedSome: dose.followedSome,
      followedMost: dose.followedMost,
      baselinePm: dose.baselinePm,
      actualPm: dose.actualPm,
    },
    { headers: { "cache-control": "no-store" } },
  );
}
