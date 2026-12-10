// The shapes shared by the browser store, the API and the database (GH-63): signed out, everything
// lives in localStorage with the same fields the tables hold.
import { z } from "zod";
import { PatternId } from "@/src/contracts/problem";

export const MAX_MS = 86_400_000;

export const AttemptInput = z.object({
  id: z.string().min(8).max(64), // made by the browser, so a repeated send is ignored
  itemKind: z.enum(["problem", "capstone"]),
  itemId: z.string().min(1).max(100),
  patternIds: z.array(PatternId).max(4),
  seed: z.number().int().min(0).max(1_000_000),
  passed: z.boolean(),
  ms: z.number().int().min(0).max(MAX_MS),
  createdAt: z.iso.datetime(),
});
export type AttemptInput = z.infer<typeof AttemptInput>;

export const MAX_PER_CALL = 20;
export const ProgressRequest = z.object({ attempts: z.array(AttemptInput).min(1).max(MAX_PER_CALL) });

// A ts-fsrs card with its dates as ISO strings, so it survives JSON.
export type StoredCard = {
  due: string;
  stability: number;
  difficulty: number;
  scheduled_days: number;
  learning_steps: number;
  reps: number;
  lapses: number;
  state: number;
  last_review?: string;
};

export type Mastery = { patternId: string; pKnown: number; fsrs: StoredCard; dueAt: string; lastSeen: string };
export type MasteryMap = Record<string, Mastery>;
export type ProgressResponse = { mastery: Mastery[] };
