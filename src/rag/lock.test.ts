import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { acquireLock, IndexBusy } from "./lock";

const tmp = () => path.join(mkdtempSync(path.join(os.tmpdir(), "sdm-lock-")), "index.lock");

describe("acquireLock", () => {
  it("takes the lock, writes its pid and removes it on release", () => {
    const file = tmp();
    const release = acquireLock(file, { pid: 111, isAlive: () => true });
    expect(readFileSync(file, "utf8")).toBe("111");
    release();
    expect(existsSync(file)).toBe(false);
  });

  it("refuses a second opener while the holder is alive, with a clear 'index busy' error", () => {
    const file = tmp();
    acquireLock(file, { pid: 111, isAlive: () => true });
    expect(() => acquireLock(file, { pid: 222, isAlive: (p) => p === 111 })).toThrow(IndexBusy);
    expect(() => acquireLock(file, { pid: 222, isAlive: (p) => p === 111 })).toThrow(/book index is busy: process 111 has it open/);
    expect(readFileSync(file, "utf8")).toBe("111");
  });

  it("takes over a lock left by a process that has died", () => {
    const file = tmp();
    writeFileSync(file, "111");
    acquireLock(file, { pid: 222, isAlive: () => false });
    expect(readFileSync(file, "utf8")).toBe("222");
  });

  it("release leaves a lock that another process now holds", () => {
    const file = tmp();
    const release = acquireLock(file, { pid: 111, isAlive: () => false });
    writeFileSync(file, "333");
    release();
    expect(readFileSync(file, "utf8")).toBe("333");
  });
});
