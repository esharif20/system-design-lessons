// The browser's side of progress. Signed out, attempts stay in localStorage. Signed in, they are sent
// in batches (every five, or when the page is left) and mastery is read once a visit, so Neon wakes as
// rarely as it can.
import type { MeResponse } from "@/src/contracts";
import { add, drop, mastery, read, write, type Local } from "./store";
import { MAX_MS, MAX_PER_CALL, type AttemptInput, type Mastery, type MasteryMap, type ProgressResponse } from "./types";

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

// "refused" is the server saying the batch itself is wrong: sending it again cannot help.
async function post(attempts: AttemptInput[]): Promise<"sent" | "refused" | "later"> {
  try {
    // keepalive lets the request outlive the page it was sent from.
    const res = await fetch("/api/progress", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ attempts }), keepalive: true });
    if (res.status === 400) return "refused";
    if (!res.ok) return "later";
    const { mastery: rows } = (await res.json()) as ProgressResponse;
    forget(attempts);
    if (server) server = server.then((m) => ({ ...m, ...byPattern(rows) }));
    return "sent";
  } catch {
    return "later"; // kept, and sent with the next batch
  }
}

const forget = (attempts: AttemptInput[]) => write(window.localStorage, drop(read(window.localStorage), new Set(attempts.map((a) => a.id))));

async function send(list: (l: Local) => AttemptInput[]) {
  let size = MAX_PER_CALL;
  let rest = list(read(window.localStorage));
  while (rest.length) {
    const batch = rest.slice(0, size);
    const result = await post(batch);
    if (result === "later") return;
    // Find the bad one by sending singly, and drop only it.
    if (result === "refused") {
      if (batch.length > 1) size = 1;
      else forget(batch);
    }
    rest = list(read(window.localStorage));
  }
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
  // A tab left open for days would otherwise report more time than the server accepts.
  const ms = Math.min(MAX_MS, Math.max(0, Math.round(a.ms)));
  const attempt = { ...a, ms, id: crypto.randomUUID(), createdAt: new Date().toISOString() };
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
