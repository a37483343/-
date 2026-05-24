# Canvas Performance Architecture Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Fix the 1-second interaction stall when switching between image nodes and dragging, while preserving existing canvas features.

**Architecture:** Keep the current free-canvas data model and React app. Move heavy image and side-panel work out of the immediate pointer-down/drag path by adding instrumentation, persistent thumbnails, deferred selection consumers, lightweight drag rendering, and cached minimap geometry.

**Tech Stack:** React, TypeScript, Vite, Zustand, IndexedDB image assets, DOM/SVG canvas interaction layer.

---

## Non-Negotiable Constraints

- Do not rewrite `WorkflowCanvas.tsx` wholesale.
- Do not change localStorage or IndexedDB shape without backward-compatible fallback.
- Do not remove node drag, selection, connect, resize, preview, download, generation history, undo, copy, or paste behavior.
- Keep full-resolution images available for preview/download/generation references.
- The visible canvas should use lightweight preview sources, not full 2K/4K data URLs.
- All performance changes must be measurable before and after.

## Current Diagnosis

The drag frame itself is already optimized through direct DOM updates in `src/hooks/useCanvasInteractionLayer.ts`.

The observed stall happens before smooth dragging starts:

1. Pointer down on another image node triggers selection switch.
2. Selection switch causes `WorkflowCanvas` to recompute selected nodes, culling, minimap bounds, HUD data, side panels, selected classes, and visible node props.
3. Image nodes are DOM `<img>` layers, so selection/hover/style changes can trigger expensive image compositing.
4. Runtime thumbnail generation may still decode large original images on the main thread.
5. Minimap and assistant/inspector are coupled to the immediate selection state.

This is an architecture problem in the rendering and interaction layers, not a single event-handler bug.

## Target Architecture

### Immediate Interaction Layer

Pointer down and drag start should only do the minimum required work:

- Capture pointer.
- Mark interaction active.
- Start drag preview.
- Apply selected visual state to the node.
- Defer side panels, minimap highlight, history panel, and expensive derived UI.

### Image Asset Layer

Every image asset should have two representations:

- `dataUrl`: original/full-resolution source for modal preview, download, generation references, and persistence.
- `previewDataUrl`: small canvas display source, max edge around 512-720px, persisted once and reused.

Canvas nodes should render `previewDataUrl` by default.

### Canvas UI Consumers

Selection should have two levels:

- `activeSelection`: immediate, used by node border and keyboard operations.
- `deferredSelection`: delayed by `requestAnimationFrame` or short idle timeout, used by Inspector, AI sidebar, HUD details, and history panels.

### Minimap

Minimap node rectangles should be cached from `nodes` and `minimapBounds`. Selection changes should not rebuild all geometry.

### Drag Mode

During node drag:

- The dragged image node should use a lightweight drag class.
- Expensive shadows, hover effects, toolbar transitions, history content, and heavy side panel updates should be disabled/deferred.
- The DOM transform preview remains in `useCanvasInteractionLayer`.

---

## Phase 1: Add Performance Instrumentation

**Purpose:** Confirm exact stall location before changing behavior.

**Files:**

- Modify: `src/components/WorkflowCanvas.tsx`
- Modify: `src/components/canvas/CanvasNodeCard.tsx`
- Create: `src/utils/canvasPerf.ts`

### Task 1.1: Create a dev-only performance helper

Create `src/utils/canvasPerf.ts`.

Implementation requirements:

- Export `markCanvasPerf(name: string)`.
- Export `measureCanvasPerf(name: string, start: string, end?: string)`.
- Export `timeCanvasPerf<T>(name: string, fn: () => T): T`.
- No-op in production unless `import.meta.env.DEV` is true.
- Log measurements above 16ms with `[canvas-perf]`.

### Task 1.2: Instrument drag and selection paths

Add marks around:

- `startNodeDrag`
- first `flushDragFrame` for a node drag
- `selectCanvasNode`
- `selectedNodes` derived calculation
- `visibleNodes` derived calculation
- `CanvasHud` render path if practical
- `CanvasAssetPreview` asset load and preview source resolution

Do not keep noisy logs forever. Gate behind a local constant:

```ts
const CANVAS_PERF_DEBUG = import.meta.env.DEV;
```

### Task 1.3: Verify baseline

Run:

```powershell
.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit
npm run build
```

Manual verification:

- Open the project with the same image-heavy canvas.
- Click image A, then immediately click and drag image B.
- Record the largest `[canvas-perf]` entries.

Expected outcome:

- We know whether the 1-second stall is selection render, image preview decode, minimap/HUD, or side panel update.

---

## Phase 2: Persist Canvas Thumbnails

**Purpose:** Stop decoding and downscaling full 2K/4K images during normal canvas interaction.

**Files:**

- Modify: `src/types.ts`
- Modify: `src/utils/imageAssets.ts`
- Modify: `src/components/canvas/CanvasNodeCard.tsx`
- Modify call sites that create image assets from import, drag/drop, generation result, and assistant image pool.

### Task 2.1: Extend image asset type backward-compatibly

Add optional fields to image asset records:

```ts
previewDataUrl?: string;
previewWidth?: number;
previewHeight?: number;
previewGeneratedAt?: string;
```

Existing assets without these fields must still load.

### Task 2.2: Add thumbnail generation utility

In `src/utils/imageAssets.ts`, add:

- `createImagePreviewDataUrl(dataUrl, maxEdge)`
- `ensureImageAssetPreview(asset)`

Rules:

- Max edge: 720px initially.
- Prefer WebP at quality around 0.82.
- Fall back to original `dataUrl` if browser canvas export fails.
- Preserve original image dimensions.
- Never block pointer interaction paths.

### Task 2.3: Generate preview when assets are created

Update asset creation paths:

- image import
- drag/drop image import
- generated result converted to image node
- assistant image attachment converted to image node

When saving the image asset, also save preview fields.

### Task 2.4: Lazy-upgrade old assets

When `CanvasAssetPreview` loads an old asset without `previewDataUrl`:

- Render the current fallback first.
- Schedule preview creation in idle time.
- Save the upgraded asset back to IndexedDB.
- Replace rendered source only after preview is ready.

### Task 2.5: Ensure full preview still uses original

`ImagePreviewModal` must continue to use the original `dataUrl`.

Canvas nodes, history thumbnails, reference thumbnails, and minimap-like image previews should use `previewDataUrl`.

### Task 2.6: Verify thumbnail persistence

Run:

```powershell
.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit
npm run build
```

Manual verification:

- Import portrait, landscape, and square images.
- Reload the app.
- Confirm canvas image nodes load from preview without regenerating every time.
- Open modal preview and confirm full image still displays.

---

## Phase 3: Defer Heavy Selection Consumers

**Purpose:** Make pointer-down/drag-start responsive even when side panels are heavy.

**Files:**

- Modify: `src/components/WorkflowCanvas.tsx`
- Modify: `src/components/AIAssistantSidebar.tsx` only if needed
- Modify: `src/components/canvas/CanvasInspector.tsx` only if needed
- Modify: `src/components/canvas/CanvasHud.tsx` only if needed

### Task 3.1: Split immediate and deferred selection

In `WorkflowCanvas.tsx`, keep `selectedCanvasNodeIds` as immediate state for:

- node selected class
- keyboard operations
- copy/paste/delete
- drag group calculation
- connect/resize logic

Add local deferred state:

```ts
const [deferredSelectedNodeIds, setDeferredSelectedNodeIds] = useState(selectedCanvasNodeIds);
```

Update it after interaction idle:

- If not dragging or panning, update after `requestAnimationFrame`.
- During drag, update after pointer up.
- If selection is cleared by canvas click, allow fast clear but still avoid heavy recompute during pointer move.

### Task 3.2: Route heavy UI to deferred selection

Use deferred selection for:

- `selectedNodes` passed to `AIAssistantSidebar`
- `CanvasInspector`
- `CanvasHud` selected-node mini panel
- generation history panel expansion decisions if they are expensive

Continue using immediate selection for node border and direct commands.

### Task 3.3: Preserve user-visible behavior

Expected behavior:

- Node border updates immediately.
- Drag starts immediately.
- Inspector/sidebar may update a fraction later, but should not feel broken.
- Keyboard shortcuts act on the actual immediate selection.

### Task 3.4: Verify selection latency

Manual verification:

- Click image A, click/drag image B immediately.
- Drag should start on first pointer movement.
- Inspector/sidebar should update after drag begins or after pointer up.

---

## Phase 4: Add Lightweight Drag Mode for Image Nodes

**Purpose:** Reduce paint/compositing cost while dragging large image nodes.

**Files:**

- Modify: `src/components/WorkflowCanvas.tsx`
- Modify: `src/components/canvas/CanvasNodeCard.tsx`
- Modify: `src/styles/canvasMiro.css`
- Modify: `src/styles/theme.css`

### Task 4.1: Add drag rendering hint to nodes

Pass a new prop to `MemoCanvasNode`:

```ts
isDragging={draggingNodeIds.includes(node.id)}
```

Update `CanvasNodeProps` and `areCanvasNodePropsEqual`.

### Task 4.2: Collapse expensive image-node subviews while dragging

For image/result nodes while `isDragging`:

- Keep the image visible.
- Hide non-essential controls that are not used during drag.
- Disable generated history inline panels.
- Disable hover-only visual layers.

Do not hide connection handles if the current behavior expects them visible on selected nodes, unless CSS only hides visual decoration and keeps hit targets correct.

### Task 4.3: Add CSS interaction mode

In CSS, for:

- `.workflow-canvas.is-interacting .free-node--image`
- `.node-position.is-dragging .free-node--image`

Disable:

- heavy shadows
- transitions
- backdrop filters
- animated overlays
- hover transforms

Keep:

- selected outline
- resize handle hit area
- connection handle hit area
- cursor feedback

### Task 4.4: Verify drag appearance

Manual verification:

- Drag an image node.
- Node should not visually flash.
- No black rectangle should appear.
- Selected border and connection anchors remain aligned.

---

## Phase 5: Cache Minimap Geometry

**Purpose:** Prevent selection changes from rebuilding all minimap node rectangles.

**Files:**

- Modify: `src/components/WorkflowCanvas.tsx`
- Modify: `src/components/canvas/CanvasHud.tsx`

### Task 5.1: Build minimap items in WorkflowCanvas

Create memoized minimap items:

```ts
type MinimapNodeItem = {
  id: string;
  left: string;
  top: string;
  width: string;
  height: string;
};
```

Memo dependency:

- `nodes`
- `minimapBounds`

Not dependency:

- `selectedCanvasNodeIds`

### Task 5.2: Pass selected IDs separately

`CanvasHud` should render cached geometry and only apply selected class from a `Set`.

Use:

```ts
const selectedNodeIdSet = useMemo(() => new Set(selectedCanvasNodeIds), [selectedCanvasNodeIds]);
```

### Task 5.3: Verify minimap behavior

Manual verification:

- Select different nodes.
- Minimap selected rectangle updates.
- Drag nodes.
- Minimap position updates after commit, not necessarily every drag frame.

---

## Phase 6: Remove Remaining Expensive Dynamic CSS Selectors

**Purpose:** Avoid broad style recalculation on every selection/hover/layout change.

**Files:**

- Modify: `src/components/WorkflowCanvas.tsx`
- Modify: `src/styles/theme.css`
- Modify: `src/styles/canvasMiro.css`

### Task 6.1: Replace remaining `:has()` selectors in canvas styles

Current known examples:

- `.workflow-canvas:has(.canvas-minimap) .selected-node-mini`

Replace with explicit root classes:

- `has-minimap`
- `has-selection`
- `is-interacting`
- `is-image-heavy`

### Task 6.2: Verify no broad canvas `:has()` remains

Run:

```powershell
rg -n ":has\\(" src/styles src/components
```

Expected:

- No `:has()` selectors affecting `.workflow-canvas`.

---

## Phase 7: Strengthen Viewport Virtualization

**Purpose:** Reduce active DOM image count when image-heavy canvases grow.

**Files:**

- Modify: `src/components/WorkflowCanvas.tsx`

### Task 7.1: Track visible image node count

Add dev-only debug output or perf measurement:

- total nodes
- total image nodes
- visible nodes
- visible image nodes
- forced visible nodes

### Task 7.2: Tighten image-heavy overscan

Keep current low-risk behavior:

- Selected nodes always visible.
- Dragging nodes always visible.
- Menu/connection endpoints always visible.

For image-heavy canvases:

- Overscan should be based on viewport size and zoom.
- Avoid keeping many offscreen images mounted.

### Task 7.3: Verify culling

Manual verification:

- Pan across a canvas with many images.
- No blank visible nodes inside viewport.
- Far-offscreen image DOM nodes are unmounted.
- Selection and connection endpoints do not disappear.

---

## Phase 8: Final Validation

**Commands:**

```powershell
.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit
npm run build
```

**Manual scenarios:**

- Click image A, immediately click/drag image B.
- Drag a 4K portrait image node.
- Drag a 4K landscape image node.
- Zoom canvas in/out with 10+ images visible.
- Pan across image-heavy canvas.
- Generate an image, convert result to image node, drag it.
- Open full image preview and confirm full resolution is preserved.
- Copy/paste image nodes.
- Undo drag with Ctrl+Z.
- Resize image node and confirm anchors/edges align.

**Acceptance target:**

- Drag starts on the first pointer movement after clicking another image node.
- No 1-second dead period when switching selected image nodes.
- Visible canvas uses thumbnails.
- Full preview/download still uses original image.
- No black hover rectangle or stale image boundary.
- Minimap, selected border, connection anchors, and edges stay synchronized.

## Rollback Plan

Each phase should be committed separately.

Recommended commit sequence:

1. `perf: add canvas interaction instrumentation`
2. `perf: persist image thumbnails for canvas previews`
3. `perf: defer heavy canvas selection consumers`
4. `perf: lighten image node dragging`
5. `perf: cache minimap geometry`
6. `perf: remove heavy canvas style selectors`
7. `perf: tighten image viewport virtualization`

If a regression appears, revert only the latest phase.

## Decision Record

Decision: Keep React/DOM canvas for now.

Rationale:

- Current product behavior is already implemented in React and DOM.
- A WebGL/canvas renderer would be a larger rewrite and higher regression risk.
- The immediate bottleneck can be reduced by decoupling image decoding, selection consumers, and drag rendering.

Trade-off:

- DOM canvas will still have an upper bound with very large image boards.
- If the app later needs hundreds of visible images, the image layer should move to Canvas/WebGL with DOM controls only for selected nodes.

