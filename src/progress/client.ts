// The browser's side of progress. Signed out, attempts stay in localStorage. Signed in, they are sent
// in batches (every five, or when the page is left) and mastery is read once a visit, so Neon wakes as
// rarely as it can.
import type { MeResponse } from "@/src/contracts";
import { add, drop, mastery, read, write, type Local } from "./store";
import { MAX_PER_CALL, type AttemptInput, type Mastery, type MasteryMap, type ProgressResponse } from "./types";

export const BATCH = 5;

let session: Promise<boolean> | undefined;
let known: boolean | undefined; // the answer, for the page-leave handler, which cannot wait
let server: Promise<MasteryMap> | undefined;
let sending: Promise<void> = Promise.resolve();

export function signedIn(): Promise<boolean> {
  return (session ??= fetch("/api/me")
    .then((r) => (r.ok ? (r.json() as Promise<MeResponse>) : null))
    .then((me) => Boolean(me?.signedIn))
    .catch(() => false)
    .then((v) => (known = v)));
}

const byPattern = (rows: Mastery[]): MasteryMap => Object.fromEntries(rows.map((m) => [m.patternId, m]));

async function post(attempts: AttemptInput[]): Promise<boolean> {
  try {
    // keepalive lets the request outlive the page it was sent from.
    const res = await fetch("/api/progress", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ attempts }), keepalive: true });
    if (!res.ok) return false;
    const { mastery: rows } = (await res.json()) as ProgressResponse;
    write(window.localStorage, drop(read(window.localStorage), new Set(attempts.map((a) => a.id))));
    if (server) server = server.then((m) => ({ ...m, ...byPattern(rows) }));
    return true;
  } catch {
    return false; // kept, and sent with the next batch
  }
}

async function send(list: (l: Local) => AttemptInput[]) {
  let rest = list(read(window.localStorage));
  while (rest.length && (await post(rest.slice(0, MAX_PER_CALL)))) rest = list(read(window.localStorage));
}

// One send at a time, so a batch is never posted twice at once.
const queue = (list: (l: Local) => AttemptInput[]) => (sending = sending.then(() => send(list)));

export function flush(): Promise<void> {
  if (!known || !read(window.localStorage).pending.length) return sending;
  return queue((l) => l.pending);
}

let watching = false;
function watch() {
  if (watching) return;
  watching = true;
  window.addEventListener("pagehide", () => void flush());
  document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && void flush());
}

// One practice run or capstone submit. The id and time are added here; sending is looked after.
export async function recordAttempt(a: Omit<AttemptInput, "id" | "createdAt">): Promise<void> {
  const attempt = { ...a, id: crypto.randomUUID(), createdAt: new Date().toISOString() };
  const mine = await signedIn();
  write(window.localStorage, add(read(window.localStorage), attempt, mine));
  if (!mine) return;
  watch();
  if (read(window.localStorage).pending.length >= BATCH) await flush();
}

export type Snapshot = { signedIn: boolean; mastery: MasteryMap; waiting: number; offline: boolean };

export async function snapshot(): Promise<Snapshot> {
  const mine = await signedIn();
  let offline = false;
  let saved: MasteryMap = {};
  if (mine) {
    server ??= fetch("/api/progress").then(async (r) => {
      if (!r.ok) throw new Error(String(r.status));
      return byPattern(((await r.json()) as ProgressResponse).mastery);
    });
    try {
      saved = await server;
    } catch {
      server = undefined;
      offline = true;
    }
  }
  const local = read(window.localStorage);
  return { signedIn: mine, mastery: mastery(saved, local, mine), waiting: mine ? local.anon.length : 0, offline };
}

// First sign-in: send what was done while signed out.
export const upload = () => queue((l) => l.anon);
