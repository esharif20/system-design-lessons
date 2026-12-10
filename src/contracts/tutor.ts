// HTTP contract for the practice tutor (GH-67): a hint ladder and explain-back on /practice/<id>.
// Signed in, inside an AI session started for the problem; every model call goes through the ledger.
import { z } from "zod";
import { DesignGraph } from "./graph";

// POST /api/tutor/start: one attempt at a problem, counted against the per-person daily sessions.
export const TutorStartRequest = z.object({ problemId: z.string().min(1) });
export type TutorStartResponse = { sessionId: string; remainingToday: number };

// The learner's current design: a graph for simulator problems, a data model for count problems
// (validated against the problem's domain on the server).
export const TutorDesign = z.union([z.object({ graph: DesignGraph }), z.object({ model: z.unknown() })]);

// POST /api/tutor: the next hint. The server sets the rung, never the model: one more than the hints
// given so far, capped by a ceiling of runs this attempt plus one per two minutes, at most 4. Rung 5
// (the reference approach) needs `showMe`. At most TUTOR_LIMITS.hintsPerAttempt hints per session.
export const TutorHintRequest = z.object({
  sessionId: z.string(),
  problemId: z.string(),
  design: TutorDesign,
  runs: z.number().int().nonnegative().max(1000), // runs of this design in the attempt, counted by the page
  values: z.record(z.string(), z.number()).optional(), // the variant's params, if not the defaults
  showMe: z.boolean().default(false),
});
export type TutorHintRequest = z.infer<typeof TutorHintRequest>;
export const TUTOR_RUNGS = ["metric", "concept", "question", "partial", "reveal"] as const;
export type TutorHintResponse = {
  rung: 1 | 2 | 3 | 4 | 5; // TUTOR_RUNGS[rung - 1]
  hintMd: string;
  cites: { book: string; chapter: number; section?: string }[]; // PageRef without the page (publicRef)
  ceiling: number; // the highest rung open now, before "show me"
  hintsLeft: number;
};

// POST /api/tutor/explain: after a prediction that missed by more than 3 times, or after solving, the
// learner says why in one to three sentences. The answer says which points were covered and gives one
// nudge; it never gives a score.
export const TutorExplainRequest = z.object({
  sessionId: z.string(),
  problemId: z.string(),
  trigger: z.enum(["prediction_missed", "solved"]),
  text: z.string().min(1).max(600),
});
export type TutorExplainRequest = z.infer<typeof TutorExplainRequest>;
export type TutorExplainResponse = { points: { point: string; covered: boolean }[]; nudgeMd: string };

export const TUTOR_LIMITS = { hintsPerAttempt: 6, explainsPerAttempt: 3, maxCeiling: 4, minutesPerRung: 2 } as const;
