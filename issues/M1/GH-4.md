# GH-4: Spike: Excalidraw customData and arrow bindings

Milestone M1 (chapter 1 slice, core logic). Lane B.

In a test (jsdom or the Excalidraw data utilities, no page needed), check with @excalidraw/excalidraw 0.18 and React 19.3: `customData` on shapes and on arrows survives serialise -> restore (save and reload), and arrow `startBinding`/`endBinding` survive and identify the bound shapes. Write the result to `docs/spikes/excalidraw-customdata.md` (what works, what does not, versions).
If customData or bindings do not survive, stop and report `blocked: ADR 0003` to the Lead with the evidence.

Verify: `pnpm vitest run src/whiteboard`
