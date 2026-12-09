// Saves the board and the reasoning notes in the browser, per scenario, so a reload keeps them.
// Notes are keyed by graph node id (SubmitRequest.componentNotes).
export type Store = Pick<Storage, "getItem" | "setItem">;

export type Saved = { elements: unknown[]; notes: string; componentNotes: Record<string, string>; estimates: Record<string, string> };
const key = (scenarioId: string) => `sdm:scenario:${scenarioId}`;
const empty = (): Saved => ({ elements: [], notes: "", componentNotes: {}, estimates: {} });

export function load(store: Store, scenarioId: string): Saved {
  try {
    const raw = store.getItem(key(scenarioId));
    if (!raw) return empty();
    const p = JSON.parse(raw) as Partial<Saved>;
    return {
      elements: Array.isArray(p.elements) ? p.elements : [],
      notes: typeof p.notes === "string" ? p.notes : "",
      componentNotes: p.componentNotes && typeof p.componentNotes === "object" ? p.componentNotes : {},
      estimates: p.estimates && typeof p.estimates === "object" ? p.estimates : {},
    };
  } catch {
    return empty();
  }
}

export function save(store: Store, scenarioId: string, patch: Partial<Saved>): void {
  try {
    store.setItem(key(scenarioId), JSON.stringify({ ...load(store, scenarioId), ...patch }));
  } catch {
    // Storage full or blocked (private mode): the work stays in memory for this visit.
  }
}

// Notes for nodes that no longer exist are dropped, and over-long ones cut to the contract's limit.
export function pruneNotes(notes: Record<string, string>, nodeIds: readonly string[]): Record<string, string> {
  const live = new Set(nodeIds);
  return Object.fromEntries(Object.entries(notes).filter(([id, t]) => live.has(id) && t.trim()).map(([id, t]) => [id, t.slice(0, 1000)]));
}
