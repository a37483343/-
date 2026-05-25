# Canvas Architecture

The free canvas must keep graph data, interaction state, rendering, and persistence under separate ownership. This prevents performance fixes from becoming one-off patches in `WorkflowCanvas.tsx`.

## Ownership

- `workflowStore` owns project shell compatibility, providers, logs, preferences, and persisted project payloads.
- `canvasDataStore` exposes normalized graph data for render selectors. It mirrors the persisted graph until the graph store can become the only source of truth.
- `canvasInteractionStore` owns low-frequency transient UI state such as selection, hover, selection boxes, and connection drafts.
- `CanvasCommandBus` is the command boundary for graph mutations. Components should not call graph mutators directly.
- `useNodeDragController` owns node drag sessions. Pointer down/move must not write dragging ids to React state or Zustand; drag visuals are DOM classes and transforms.
- `EdgeRenderController` owns drag-time edge invalidation. It keeps the node-to-edge index and only mutates connected SVG paths.
- Render layers display state. They should not decide persistence, undo, or graph mutation behavior.

## Command Rules

- Graph changes go through a command: add node, patch node, move nodes, delete nodes, add edge, delete edge.
- Drag and resize are transactions. They begin on pointer down, preview through refs and `requestAnimationFrame`, and commit one command on pointer up.
- Undo and persistence happen only for committed graph commands.
- Pointer move must not write React state, Zustand graph state, localStorage, or IndexedDB.
- Existing pending persistence is suspended while a canvas transaction is active, then resumed after commit or cancel.

## Render Rules

- Node rendering lives in `src/canvas/layers/NodeLayer.tsx`.
- Edge rendering lives in `src/canvas/layers/EdgeLayer.tsx`; drag-time updates must go through `EdgeRenderController`, not ad hoc edge loops.
- The legacy `src/components/canvas/NodeLayer.tsx` is retained for compatibility only and is not the main canvas path.
- Heavy side panels should consume deferred selected nodes, stable summaries, or narrow selectors, not raw drag session data.
- Drag previews move the real node frame. Do not reintroduce a separate drag proxy layer or hide the SVG edge layer during node drag.

## Diagnostics

- Dev render diagnostics are off by default.
- Enable them with `localStorage.setItem('dark-ai-canvas-render-diagnostics', '1')` and refresh, or append `?canvasRenderDebug=1`.
- Read counters with `window.__canvasRenderDiagnostics.dump()` and reset with `window.__canvasRenderDiagnostics.reset()`.

## Next Boundary

The next major performance step is replacing the SVG edge layer with a Canvas2D edge renderer and keeping SVG/DOM only for interaction overlays.
