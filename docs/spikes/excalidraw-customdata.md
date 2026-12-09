# Spike: Excalidraw customData and arrow bindings (GH-4)

Versions: @excalidraw/excalidraw 0.18.1, React 19.3.1, vitest 5.1.2, jsdom 31.

## Result: works, ADR 0003 is not blocked

Tested in `src/whiteboard/customdata.spike.test.ts` with `convertToExcalidrawElements` -> `serializeAsJSON`
-> `JSON.parse` -> `restoreElements`.

- `customData` on rectangles and on arrows survives the round trip unchanged (nested objects included).
- Arrow `startBinding.elementId` and `endBinding.elementId` survive and equal the ids of the bound shapes.
  The shapes' `boundElements` list the arrow.

## Gotchas

- `convertToExcalidrawElements` ignores the ids you give it and generates new ones. Identify shapes by
  `customData` (our node id), never by element id. `graphToElements` must put the node id in `customData`.
- The package cannot be imported under plain Node vitest:
  - `open-color.json` is imported without an import attribute. Needs `test.server.deps.inline: [/@excalidraw/, /open-color/]`
    in `vitest.config.ts` (Lead-owned).
  - At import it probes `canvas.getContext("2d")`, which jsdom lacks. The test stubs
    `HTMLCanvasElement.prototype.getContext` and uses a dynamic import afterwards.
- Tests need `// @vitest-environment jsdom` (the default environment is `node`).
