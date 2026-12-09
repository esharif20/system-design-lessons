// One process at a time on the local book index (.pglite-rag): two PGlite instances on one directory
// corrupt it. The lock is a file beside the directory holding the opener's pid, created exclusively.
// A lock whose process has died is taken over. Neon needs none.
import { closeSync, openSync, readFileSync, unlinkSync, writeSync } from "node:fs";

export class IndexBusy extends Error {
  override name = "IndexBusy";
}

type Deps = { pid?: number; isAlive?: (pid: number) => boolean };

const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM"; // exists, owned by someone else
  }
};

const holder = (file: string) => {
  try {
    return Number(readFileSync(file, "utf8").trim());
  } catch {
    return NaN;
  }
};

export function acquireLock(file: string, deps: Deps = {}): () => void {
  const pid = deps.pid ?? process.pid;
  const isAlive = deps.isAlive ?? alive;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const fd = openSync(file, "wx");
      writeSync(fd, String(pid));
      closeSync(fd);
      return () => {
        if (holder(file) === pid) unlinkSync(file);
      };
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
      const other = holder(file);
      if (Number.isInteger(other) && other > 0 && other !== pid && isAlive(other)) {
        throw new IndexBusy(`the book index is busy: process ${other} has it open (rag:mcp, rag:ask, rag:ingest or next dev). Close it and try again.`);
      }
      unlinkSync(file); // stale: its process has gone
    }
  }
  throw new IndexBusy("the book index is busy: could not take its lock");
}
