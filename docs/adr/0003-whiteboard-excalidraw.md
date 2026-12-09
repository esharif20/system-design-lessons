# 0003 Excalidraw whiteboard with typed components

Status: accepted, 9 December 2026

## Context
Interviews use whiteboards, and I like Excalidraw's hand-drawn feel. A freehand sketch cannot be simulated, though. tldraw needs a paid licence or a watermark in production. React Flow is MIT-licensed, but it looks like a diagram tool rather than a whiteboard.

## Decision
`@excalidraw/excalidraw` (MIT), loaded client-side only, with our own palette of typed components. Each component carries its type and parameters in `customData`. The simulator runs only typed shapes and the arrows bound to them. Doodles are allowed but ignored. React Flow is used only for the read-only animated explainers.

## Consequences
- We build the system-design shape palette ourselves, because none exists.
- First spike: check that `customData` survives a save and reload, and that arrow bindings convert reliably into a graph.
- The bundle adds about 350 KB gzipped, so it's loaded only on scenario pages.
- `mermaid-to-excalidraw` draws reference solutions, and later narrate-to-draw.
