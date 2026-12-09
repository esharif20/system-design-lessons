// jsdom has neither a canvas nor FontFace. Excalidraw touches both when it builds bound labels,
// so tests that convert kit shapes import this before Excalidraw.
HTMLCanvasElement.prototype.getContext = (() => ({ measureText: (t: string) => ({ width: t.length * 8 }) })) as never;
class FakeFontFace {
  constructor(public family: string) {}
  load() { return Promise.resolve(this); }
}
(globalThis as Record<string, unknown>).FontFace = FakeFontFace;
Object.defineProperty(document, "fonts", { value: { add() {}, has: () => true, load: () => Promise.resolve([]), check: () => true, ready: Promise.resolve() }, configurable: true });
