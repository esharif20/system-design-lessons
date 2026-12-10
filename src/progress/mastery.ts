// How well each pattern is known and when to come back to it. Pure.
//   - p(known): Bayesian knowledge tracing with hand-set parameters, observing pass or fail.
//   - review date: FSRS with its default parameters, one card per pattern.
// See .tsf/research/adaptive-learning.md, section 4, for why nothing here is fitted from data.
import { createEmptyCard, fsrs, Rating, type Card, type Grade } from "ts-fsrs";
import type { AttemptInput, Mastery, MasteryMap, StoredCard } from "./types";

export const BKT = { init: 0.2, learn: 0.15, slip: 0.1, guess: 0.2 } as const;

export function updateKnown(p: number, passed: boolean): number {
  const known = p * (passed ? 1 - BKT.slip : BKT.slip);
  const unknown = (1 - p) * (passed ? BKT.guess : 1 - BKT.guess);
  const posterior = known / (known + unknown);
  return posterior + (1 - posterior) * BKT.learn;
}

// `retried`: the last attempt at this item before this one failed.
export const ratingFor = (passed: boolean, retried: boolean): Grade => (!passed ? Rating.Again : retried ? Rating.Hard : Rating.Good);

const scheduler = fsrs();
const store = ({ due, last_review, ...c }: Card): StoredCard => ({ ...c, due: due.toISOString(), ...(last_review && { last_review: last_review.toISOString() }) });
const revive = ({ due, last_review, ...c }: StoredCard): Card => ({ ...c, due: new Date(due), ...(last_review && { last_review: new Date(last_review) }) }) as Card;

// An attempt can arrive after a later one is already counted (another device, or an upload of old
// signed-out work). It still counts, but as of the last review: FSRS refuses to go back in time, and
// "last practised" must not move backwards.
export function applyAttempt(prev: Mastery | undefined, patternId: string, passed: boolean, retried: boolean, when: Date): Mastery {
  const card = prev ? revive(prev.fsrs) : createEmptyCard(when);
  const at = card.last_review && card.last_review > when ? card.last_review : when;
  const next = scheduler.next(card, at, ratingFor(passed, retried)).card;
  return {
    patternId,
    pKnown: updateKnown(prev?.pKnown ?? BKT.init, passed),
    fsrs: store(next),
    dueAt: next.due.toISOString(),
    lastSeen: at.toISOString(),
  };
}

export const byTime = <T extends { createdAt: string }>(xs: readonly T[]) => [...xs].sort((a, b) => a.createdAt.localeCompare(b.createdAt));

// `failedLast` says, per item id, whether the attempt before these ones failed.
export function applyAttempts(mastery: MasteryMap, attempts: readonly AttemptInput[], failedLast: ReadonlyMap<string, boolean> = new Map()): MasteryMap {
  const out = { ...mastery };
  const failed = new Map(failedLast);
  for (const a of byTime(attempts)) {
    const retried = failed.get(a.itemId) ?? false;
    failed.set(a.itemId, !a.passed);
    for (const p of new Set(a.patternIds)) out[p] = applyAttempt(out[p], p, a.passed, retried, new Date(a.createdAt));
  }
  return out;
}
