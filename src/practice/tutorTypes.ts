// The tutor's route shapes come from GH-67's contract; this file only adds what the page needs.
import type { z } from "zod";
import type { TutorExplainRequest as ExplainSchema, TutorHintRequest as HintSchema } from "@/src/contracts/tutor";

export { TUTOR_LIMITS } from "@/src/contracts/tutor";
export type { TutorExplainResponse, TutorHintResponse, TutorStartResponse } from "@/src/contracts/tutor";

// What the page sends: the requests before zod fills their defaults (showMe is optional here).
export type TutorHintRequest = z.input<typeof HintSchema>;
export type TutorExplainRequest = z.input<typeof ExplainSchema>;
export type TutorDesign = TutorExplainRequest["design"];
export type ExplainTrigger = TutorExplainRequest["trigger"];
export type TutorPrediction = NonNullable<TutorExplainRequest["prediction"]>;

export const EXPLAIN_MAX = 600;
