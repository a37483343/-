# Canvas Feature Freeze Checklist

This checklist is the preservation contract for the canvas deep refactor. A refactor batch is not done if any checked behavior disappears, becomes unreachable, or breaks local project compatibility.

## Canvas Graph

- [ ] All node types remain available: `prompt`, `ecommerce-poster`, `model-call`, `result`, `text-organize`, `media-prompt`, `api`, `text`, `image`, `video`, `audio`, `agent`, `generator`.
- [ ] Node CRUD works: create, select, multi-select, move, resize, align, delete, copy, paste.
- [ ] Edge CRUD works: connect compatible ports, prevent invalid connections, delete selected edge, cut edge from hover action.
- [ ] Dynamic reference image input slots keep ordering and labels.
- [ ] Imported or pasted images create image nodes with persisted assets and previews.
- [ ] Image preview nodes can be created, hidden, collapsed, restored, navigated, and downloaded.
- [ ] Generated history can expand, set output, create new nodes, and delete history items.

## Viewport And Interaction

- [ ] Wheel pan/zoom mode works.
- [ ] Space-left pan mode works.
- [ ] Zoom in, zoom out, fit content, minimap focus, and viewport persistence work.
- [ ] Lasso selection works.
- [ ] Context menu opens from canvas double click and node/edge context.
- [ ] Keyboard shortcuts work for copy, paste, delete, and undo.
- [ ] Large canvas culling still renders visible nodes and edges correctly.

## Execution And Providers

- [ ] A single runnable node can run and update status.
- [ ] Selected generator nodes can run as a batch.
- [ ] Running nodes can be stopped.
- [ ] Logs open/close and display execution output.
- [ ] Text providers remain sourced from `apiStore`.
- [ ] Image providers remain compatible with existing `workflowStore.imageProviders` data until provider migration is explicit.
- [ ] Image generation preserves prompt, reference images, model, size, aspect ratio, count, strength, and target dimensions.
- [ ] Codex image workflow creation, stitching, aspect-ratio choice, and generated image import still work.

## Agent And Knowledge

- [ ] Agent nodes still run with the selected engine.
- [ ] Agent knowledge settings preserve enabled/scope/limit/source display behavior.
- [ ] Knowledge panel opens, closes, and restores its persisted open state.
- [ ] Knowledge records can be created, edited, searched, deleted, and synced from selected/all canvas nodes.
- [ ] Knowledge file import, ingestion decisions, duplicate handling, classification, and library import/export work.
- [ ] Vector index rebuild works when an embedding provider is configured and falls back to keyword retrieval otherwise.
- [ ] Agent context building still respects token budgets and source selection.
- [ ] Memory, prompt templates, workflow templates, and quality feedback remain available.

## Image Refine

- [ ] Image refine opens from an image node and restores the correct node session.
- [ ] Layers can be added, removed, renamed, duplicated, reordered, hidden, locked, and adjusted for opacity/blend mode.
- [ ] Layer transforms work: move, scale, rotate, flip, center, reset, and keyboard nudge.
- [ ] Visible layers can be composed, flattened, downloaded, and set as output.
- [ ] Mask mode supports brush/eraser, brush size, clear, invert, save snapshot, restore snapshot, and delete snapshot.
- [ ] Edit generation works for whole image, region, and brush workflows according to provider capabilities.
- [ ] Revisions can be compared, rolled back, used as result, and exported in workflow JSON.
- [ ] Result assets are persisted and remain linked from `CanvasImageEditState`.

## Persistence And Compatibility

- [ ] Existing local projects open without data loss.
- [ ] Existing canvas nodes, edges, viewport, preferences, providers, logs, generation history, and image edit state normalize correctly.
- [ ] Existing knowledge storage keys remain readable.
- [ ] Existing IndexedDB image assets remain loadable.
- [ ] Cleanup removes orphaned canvas assets without deleting referenced images.

## Required Verification Command

Run after every refactor batch:

```powershell
.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit
```

## Round 13 Verification Log

Date: 2026-06-04

- [x] TypeScript check passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- [x] Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- [x] Image refine component boundary check passed: UI components no longer import `canvas/features/image-refine/domain/*` or `canvas/features/image-refine/services/*` directly.
- [x] Knowledge boundary check passed: business code outside `src/knowledge/*` does not import `knowledge-base/` implementation modules directly.
- [x] `git diff --check` reported no whitespace errors, only known LF/CRLF warnings on touched files.
- [ ] Full manual smoke checklist still needs an interactive browser pass before release. The automated checks above are the round 13 closure gate, not a replacement for hands-on canvas testing.

## Current Refactor-Specific Smoke Focus

Use this focused list first after round 13, then run the full checklist above:

- [ ] Open an existing local project and confirm nodes, edges, viewport, providers, and image assets load.
- [ ] Open image refine from an image node and confirm the header, stage toolbar, mask manager, revision manager, and prompt bar render.
- [ ] Add a layer, rename it, adjust opacity/blend mode, transform it, then undo/redo.
- [ ] Paint a mask, save it, restore it, invert it, and clear it.
- [ ] Generate whole-image and mask-based edits with the configured provider.
- [ ] Compare, rollback, and use a revision result.
- [ ] Export image refine workflow JSON and confirm referenced assets are included.
- [ ] Search knowledge, sync selected canvas nodes to knowledge, and run an agent with knowledge enabled.
