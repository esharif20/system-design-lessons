# GH-5: Canvas to graph, and palette elements

Milestone M1 (chapter 1 slice, core logic). Lane B.

`src/whiteboard/toGraph.ts`: `canvasToGraph(elements): { graph: DesignGraph; warnings: string[] }`. Only shapes with `customData.sdm = { type, profile, params }` become nodes; only arrows bound at both ends to typed shapes become edges (edge fields from arrow `customData.sdm`). Doodles, unbound arrows and deleted elements are ignored with a warning each. Cache-aside inference: when a node has edges to a cache and to the store behind that cache (and the cache has no edge to it), set the store edge `order` one higher and `missOf` the cache edge.
`src/whiteboard/palette.ts`: `createComponent(type, x, y)` returns plain Excalidraw element skeletons with customData and default profile; look is a placeholder until the UI round. `graphToElements(graph)` lays out a graph (left to right) for reference solutions.
Acceptance: round trip graph -> elements -> graph is equal by `graphHash`; doodles ignored; cache-aside inferred.

Verify: `pnpm vitest run src/whiteboard`
