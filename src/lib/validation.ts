import { z } from "zod";

/** Strip control characters (incl. bidi overrides) and collapse whitespace. */
export function cleanText(s: string): string {
  return s.replace(/[\t\n\r\f\v]/g, " ").replace(/[\u0000-\u001F\u007F-\u009F\u200B\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, "").replace(/\s+/g, " ").trim();
}

export const LangSchema = z.enum(["en", "hi", "te"]);
export const LatSchema = z.coerce.number().min(6).max(38); // India bounding box, generous
export const LonSchema = z.coerce.number().min(68).max(98);
export const NameSchema = z.string().max(200).transform(cleanText).pipe(z.string().max(40));
export const CitySchema = z.string().max(80).transform(cleanText).pipe(z.string().max(60));
export const HHMM = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export const CompareQuery = z.object({ lat: LatSchema, lon: LonSchema, city: CitySchema.optional() });

const ActivityIdSchema = z.enum([
  "walk", "park", "yoga", "worship", "market", "garden",
  "pickup", "doctor", "transit", "cook", "clean", "incense", "tea", "custom",
]);
export const DayPartSchema = z.enum(["morning", "afternoon", "evening"]);
export const RoutineItemSchema = z
  .object({
    id: ActivityIdSchema,
    label: z.string().max(80).transform(cleanText).pipe(z.string().max(32)).optional(),
    time: DayPartSchema.optional(),
    times: z.array(DayPartSchema).max(3).optional(),
  })
  .transform((item) => {
    const listed = item.times ?? [];
    const times = listed.length
      ? (["morning", "afternoon", "evening"] as const).filter((p) => listed.includes(p))
      : item.time
        ? [item.time]
        : [];
    return { id: item.id, ...(item.label ? { label: item.label } : {}), times };
  });
export const ProfileSchema = z.object({
  ageBand: z.enum(["50-59", "60-69", "70-79", "80+"]),
  conditions: z.array(z.enum(["none", "asthma", "copd", "heart", "diabetes", "other-respiratory"])).max(6).default(["none"]),
  morningWalk: z.enum(["yes", "no", "sometimes"]),
  usualWalkTime: HHMM.optional(),
  hasPurifier: z.enum(["yes", "no", "unsure"]),
  routine: z.array(RoutineItemSchema).max(16).optional(),
});

export const DecideBody = z.object({ lat: LatSchema, lon: LonSchema, city: CitySchema.optional(), profile: ProfileSchema });
export const CopyBody = DecideBody.extend({ lang: LangSchema, name: NameSchema.optional() });

export const LinkCode = z.string().regex(/^[A-Za-z0-9_-]{16,64}$/);
export const LinkBody = z.object({ destination: z.enum(["dm", "group"]), lang: LangSchema });
export const SendBody = CopyBody.extend({ code: LinkCode, voice: z.boolean().optional() });
export const NudgeBody = z.object({ code: LinkCode, lang: LangSchema });

export const AdviceSchema = z.object({
  pm25: z.number().min(0).max(2000),
  windowPm25: z.number().min(0).max(2000).nullable(),
  basedOn24h: z.boolean(),
  windowsShut: z.boolean(),
  purifierOn: z.boolean(),
  sealRoom: z.boolean(),
  maskOutside: z.boolean(),
  shiftSuggested: z.boolean(),
  stayIn: z.boolean(),
  skipIncense: z.boolean(),
});
export const CheckinAnswersSchema = z.object({
  windows: z.boolean().optional(),
  purifier: z.boolean().optional(),
  mask: z.boolean().optional(),
  shift: z.boolean().optional(),
  indoors: z.boolean().optional(),
  incense: z.boolean().optional(),
});
export const CheckinBody = z.object({ advice: AdviceSchema, answers: CheckinAnswersSchema });

export type Profile = z.infer<typeof ProfileSchema>;

/** Uniform 400 body. Never echoes input back. */
export function badRequest(issues: z.ZodError): Response {
  return Response.json({ error: "invalid_request", fields: [...new Set(issues.issues.map((i) => i.path.join(".") || "body"))] }, { status: 400 });
}
