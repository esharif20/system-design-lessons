// Stand-in for GH-67's src/contracts/tutor.ts, written from the route shapes the Lead sent, until it
// lands on main. Then this file becomes re-exports of the contract (or is deleted).
import type { DataModel, DesignGraph } from "@/src/contracts";
import type { PublicRef } from "@/src/content/public";

export const TUTOR_LIMITS = { hintsPerAttempt: 6, explainsPerAttempt: 3, maxCeiling: 4, minutesPerRung: 2 } as const;

// POST /api/tutor/start
export type TutorStartRequest = { problemId: string };
export type TutorStartResponse = { sessionId: string; remainingToday: number };

// POST /api/tutor
export type TutorDesign = { graph: DesignGraph } | { model: DataModel };
export type TutorHintRequest = { sessionId: string; problemId: string; design: TutorDesign; runs: number; values?: Record<string, number>; showMe?: boolean };
// Cites reach the browser without PDF page numbers (publicRef).
export type TutorHintResponse = { rung: 1 | 2 | 3 | 4 | 5; hintMd: string; cites?: PublicRef[]; ceiling: number; hintsLeft: number };

// POST /api/tutor/explain
export type ExplainTrigger = "prediction_missed" | "solved";
export type TutorExplainRequest = { sessionId: string; problemId: string; trigger: ExplainTrigger; text: string };
export type TutorExplainResponse = { points: { point: string; covered: boolean }[]; nudgeMd: string };

export const EXPLAIN_MAX = 600;
