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

## Round 14 Verification Log

Date: 2026-06-04

Scope: second-stage feature-freeze baseline after the round 13 architecture pass and the post-round-13 image preview toolbar fixes.

- [x] TypeScript check passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- [x] Production build passed with `npm run build`.
- [x] Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- [x] Image refine boundary check still passes: image-edit UI components do not import `canvas/features/image-refine/domain/*` or `canvas/features/image-refine/services/*` directly.
- [x] Knowledge boundary check still passes: business code outside `src/knowledge/*` does not import `knowledge-base/` implementation modules directly.
- [x] Image preview toolbar download path is wired to `onDownloadImage` instead of the next-phase placeholder toast.
- [x] `ImageEditWorkspace.tsx` remains at 1602 lines after the first image-refine split.
- [x] `git diff --check` reported no whitespace errors, only known LF/CRLF warnings on touched files.
- [ ] Full interactive smoke testing is still required for node CRUD, canvas gestures, provider calls, knowledge workflows, and image-refine pointer/mask behavior.
- [ ] Build output still has the known Vite chunk-size warning; this is a performance follow-up, not a round 14 functional blocker.

## Round 15 Verification Log

Date: 2026-06-04

Scope: image refine stage extraction. The stage viewport, compare view, mask overlay rendering, and result history strip moved into `ImageEditStageView.tsx`; pointer, transform, mask, and revision state orchestration remains in `ImageEditWorkspace.tsx`.

- [x] Added `src/components/canvas/image-edit/ImageEditStageView.tsx`.
- [x] `ImageEditWorkspace.tsx` dropped from 1602 lines to 1460 lines.
- [x] TypeScript check passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- [x] Production build passed with `npm run build`.
- [x] Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- [x] In-app browser opened `http://127.0.0.1:5175/` with title `牛肉丸AI画布`.
- [x] In-app browser console error log was empty after load.
- [x] Image refine boundary check still passes: image-edit UI imports image-refine behavior through the public feature boundary, not `domain/*` or `services/*`.
- [x] Knowledge boundary check still passes.
- [ ] Manual smoke is still required for layer dragging, compare slider, mask drawing, mask restore/invert/clear, and result-history output selection.
- [ ] Build output still has the known Vite chunk-size warning; this remains a later performance follow-up.

## Round 16 Verification Log

Date: 2026-06-04

Scope: image refine property/sidebar cleanup. The right-side property panel, mask manager composition, revision manager composition, provider capability display, transform controls placement, and status metadata moved into `ImageEditPropertyPanel.tsx`; state and mutation logic remains in `ImageEditWorkspace.tsx`.

- [x] Added `src/components/canvas/image-edit/ImageEditPropertyPanel.tsx`.
- [x] `ImageEditWorkspace.tsx` dropped from 1460 lines to 1416 lines.
- [x] TypeScript check passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- [x] Production build passed with `npm run build`.
- [x] Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- [x] In-app browser opened `http://127.0.0.1:5175/` with title `牛肉丸AI画布`.
- [x] In-app browser console error log was empty after load.
- [x] Image refine boundary check still passes.
- [x] Knowledge boundary check still passes.
- [ ] Manual smoke is still required for right-panel mask actions, revision actions, transform sliders, and provider capability display.
- [ ] Build output still has the known Vite chunk-size warning; this remains a later performance follow-up.

## Round 17 Verification Log

Date: 2026-06-04

Scope: `WorkflowCanvas.tsx` shell split pass 1. The global create/context menus, connection action menu, cleanup dialog, and Codex aspect-ratio dialog moved into focused canvas UI modules; node creation, image import, paste, cleanup execution, and Codex aspect-ratio promise resolution remain in `WorkflowCanvas.tsx`.

- [x] Added `src/components/canvas/CanvasContextMenus.tsx`.
- [x] Added `src/components/canvas/CanvasDialogs.tsx`.
- [x] `WorkflowCanvas.tsx` dropped to 5484 lines after moving low-risk floating UI out of the shell.
- [x] TypeScript check passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- [x] Production build passed with `npm run build`.
- [x] Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- [x] Image refine boundary check still passes.
- [x] Knowledge boundary check still passes.
- [ ] Manual smoke is still required for right-click create menu actions, connection action menu creation, cleanup dialog cancel/confirm, and Codex aspect-ratio selection.
- [ ] Build output still has the known Vite chunk-size warning; this remains a later performance follow-up.

## Round 18 Verification Log

Date: 2026-06-04

Scope: canvas interaction module split pass 1. Pure DOM hit-testing helpers and the edge-cut floating action state/timer moved out of `WorkflowCanvas.tsx`; node drag, resize, lasso selection, connection completion, and clipboard graph mutations remain in `WorkflowCanvas.tsx`.

- [x] Added `src/canvas/features/interaction/canvasInteractionTargets.ts`.
- [x] Added `src/canvas/features/connection/useCanvasEdgeCutAction.ts`.
- [x] `WorkflowCanvas.tsx` dropped from 5484 lines to 5402 lines.
- [x] TypeScript check passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- [x] Production build passed with `npm run build`.
- [x] Image refine boundary check still passes.
- [x] Knowledge boundary check still passes.
- [ ] Manual smoke is still required for edge hover/cut, canvas right-click/double-click targets, wheel zoom over controls, node drag start blocking, and lasso start blocking.
- [ ] Build output still has the known Vite chunk-size warning; this remains a later performance follow-up.

## Round 19 Verification Log

Date: 2026-06-04

Scope: node UI ownership pass 1. The image-preview quick toolbar moved into the image-preview node UI folder, and `CanvasNodeCard.tsx` now consumes the shared image-preview state helpers instead of owning duplicate preview helper functions.

- [x] Added `src/components/canvas/nodes/image-preview/ImagePreviewNodeToolbar.tsx`.
- [x] `CanvasNodeCard.tsx` dropped from 5652 lines to 5596 lines.
- [x] Image-preview toolbar actions are typed as `retouch | grid | split | download`.
- [x] Download remains a real action wired through `onDownloadImage`; grid/split remain explicitly marked as planned actions.
- [x] TypeScript check passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- [x] Production build passed with `npm run build`.
- [x] Image refine boundary check still passes.
- [x] Knowledge boundary check still passes.
- [ ] Manual smoke is still required for selected image-preview toolbar layout, retouch entry, real download, and planned-action toasts.
- [ ] Build output still has the known Vite chunk-size warning; this remains a later performance follow-up.

## Round 20 Verification Log

Date: 2026-06-04

Scope: knowledge architecture pass 2. `KnowledgeBasePanel.tsx` now imports knowledge UI-facing operations from one panel facade instead of coupling directly to storage, retrieval, ingestion, library, classification, memory, feedback, template, and tag module paths.

- [x] Added `src/knowledge/panel/knowledgePanelServices.ts`.
- [x] `KnowledgeBasePanel.tsx` now depends on `../knowledge/panel/knowledgePanelServices` for knowledge operations and types.
- [x] `src/knowledge-base/*` remains intact as the compatibility implementation layer; no storage keys or persisted shapes were changed.
- [x] TypeScript check passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- [x] Production build passed with `npm run build`.
- [x] Knowledge boundary check still passes: no business code outside `src/knowledge/*` imports `knowledge-base/` implementation modules directly.
- [x] Image refine boundary check still passes.
- [ ] Manual smoke is still required for knowledge search, create/edit/delete, import/export, file ingestion, duplicate handling, classification, vector rebuild, memory save, feedback save, template import, and canvas sync.
- [ ] Build output still has the known Vite chunk-size warning; this remains a later performance follow-up.

## Round 21 Verification Log

Date: 2026-06-04

Scope: second-stage closeout. No new behavior was introduced in this round; the focus was full automated regression gates, architecture boundary scans, residual-risk documentation, and third-stage planning.

- [x] TypeScript check passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- [x] Production build passed with `npm run build`.
- [x] Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- [x] Knowledge boundary check still passes: no business code outside `src/knowledge/*` imports `knowledge-base/` implementation modules directly.
- [x] Image refine boundary check still passes.
- [x] Old inline UI/interaction symbol scan passed for moved menu, image-preview toolbar, and edge-cut helper names.
- [x] `git diff --check` reported no whitespace errors, only known LF/CRLF warnings on touched files.
- [x] Current large-file checkpoint: `WorkflowCanvas.tsx` 5402 lines, `CanvasNodeCard.tsx` 5596 lines, `ImageEditWorkspace.tsx` 1416 lines, `KnowledgeBasePanel.tsx` 1940 lines.
- [ ] Full interactive browser smoke is still required before release; automated checks do not cover pointer behavior, provider-backed calls, canvas persistence, image-refine drawing, or knowledge import/classification side effects.
- [ ] Build output still has the known Vite chunk-size warning; this remains a later performance/code-splitting follow-up.

## Current Refactor-Specific Smoke Focus

Use this focused list first after round 21, then run the full checklist above:

- [ ] Open an existing local project and confirm nodes, edges, viewport, providers, and image assets load.
- [ ] Open Knowledge Base and confirm existing records list and search correctly.
- [ ] Create, edit, delete, and sync a selected canvas node into knowledge.
- [ ] Import/export knowledge JSON and import at least one supported source file.
- [ ] Run duplicate audit and AI classification flows.
- [ ] Rebuild/read vector index status with an embedding provider configured, and confirm keyword fallback still works without one.
- [ ] Select an image preview node and confirm the toolbar renders without overlapping node delete/action controls.
- [ ] Confirm image-preview toolbar download downloads the currently previewed image.
- [ ] Confirm image-preview toolbar retouch opens image refine for the node.
- [ ] Confirm image-preview toolbar grid and split actions still show planned-action feedback instead of silently doing nothing.
- [ ] Hover an edge, confirm the edge-cut action appears, remains when hovered, hides after leaving, and deletes the edge when clicked.
- [ ] Confirm wheel zoom ignores buttons/inputs/menus and still works on empty canvas.
- [ ] Confirm double-click create menu opens only on empty canvas, not on nodes, image preview areas, edges, buttons, or modals.
- [ ] Confirm lasso selection starts on empty canvas but not from controls, resize handles, or connection handles.
- [ ] Open the canvas context menu and confirm upload, text, ecommerce poster, image preview, image generation, video, agent, fit-screen, and paste actions still work.
- [ ] Drag from an output handle and confirm the connection action menu creates text, image, video, and agent follow-up nodes.
- [ ] Open cleanup and Codex aspect-ratio dialogs and confirm Escape/backdrop/button behavior still works.
- [ ] Select an image preview node and confirm the quick download button downloads the currently previewed image.
- [ ] Open image refine from an image node and confirm the header, stage toolbar, mask manager, revision manager, and prompt bar render.
- [ ] Add a layer, rename it, adjust opacity/blend mode, transform it, then undo/redo.
- [ ] Paint a mask, save it, restore it, invert it, and clear it.
- [ ] Generate whole-image and mask-based edits with the configured provider.
- [ ] Compare, rollback, and use a revision result.
- [ ] Export image refine workflow JSON and confirm referenced assets are included.
- [ ] Search knowledge, sync selected canvas nodes to knowledge, and run an agent with knowledge enabled.

## Round 22 Verification Log

Date: 2026-06-04

Scope: third-stage architecture baseline. No runtime behavior was changed in this round; the work established the UI-system, node-pluginization, and runtime-contract route for rounds 23-31.

- [x] Added `docs/plans/2026-06-04-canvas-third-stage-architecture.md`.
- [x] Updated `docs/plans/2026-06-03-canvas-deep-refactor.md` so the third-stage order is UI design system, node pluginization, runtime contracts, then closeout.
- [x] Current large-file checkpoint recorded: `WorkflowCanvas.tsx` 4985 lines, `CanvasNodeCard.tsx` 5271 lines, `ImageEditWorkspace.tsx` 1330 lines, `KnowledgeBasePanel.tsx` 1814 lines.
- [x] Existing third-stage boundaries recorded for shared UI primitives, canvas global UI, node-family UI, image refine, and knowledge facades.
- [x] TypeScript check passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- [x] Production build passed with `npm run build`.
- [x] Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- [x] Knowledge boundary scan still passes.
- [x] Image refine boundary scan still passes.
- [x] `git diff --check` reported only known LF/CRLF warnings.
- [ ] Full interactive browser smoke is still required before release.

## Third-Stage Smoke Focus

Use this list during rounds 23-31 in addition to the preservation checklist above:

- [ ] UI primitives keep button, icon button, toolbar, menu, panel, badge, active, disabled, danger, and loading states visually consistent.
- [ ] UI primitive replacement does not break canvas gesture blocking on buttons, inputs, menus, resize handles, connection handles, image preview controls, or modal surfaces.
- [ ] Topbar, HUD, context menus, dialogs, image-preview toolbar, selected-node mini toolbar, and node card actions keep keyboard and pointer behavior.
- [ ] Node plugin migration keeps every current node type string and existing `CanvasNodeData` field compatible.
- [ ] Prompt/text/model-call/result nodes still render, edit, copy/download text, connect, run, and show output status.
- [ ] Image/image-preview/image-generator nodes still render previews, download the active image, open retouch, show generated history, set output, and preserve persisted assets.
- [ ] Agent and API settings still open, validate provider readiness, and run through the existing provider stores.
- [ ] Runtime contract refactors keep compile errors, required-input errors, running status, stop behavior, result write-back, and batch selected-node runs visible to the user.
- [ ] Knowledge context integration keeps import/export, classification, duplicate audit, vector fallback, memories, feedback, templates, and canvas sync compatible.
- [ ] Image refine keeps layer transform, mask draw/save/restore/invert/clear, revision compare/rollback/use-result, export, and node output write-back.

## Round 23 Verification Log

Date: 2026-06-04

Scope: UI primitives foundation. The round introduced a canvas-owned UI primitive layer and routed low-risk global canvas UI through it without changing node data, runtime execution, providers, persistence, knowledge behavior, or image-refine behavior.

- [x] Added `src/components/canvas/ui/CanvasButton.tsx`.
- [x] Added `src/components/canvas/ui/CanvasIconButton.tsx`.
- [x] Added `src/components/canvas/ui/CanvasPanel.tsx`.
- [x] Added `src/components/canvas/ui/CanvasToolbar.tsx`.
- [x] Added `src/components/canvas/ui/CanvasMenu.tsx`.
- [x] Added `src/components/canvas/ui/CanvasBadge.tsx`.
- [x] Added `src/components/canvas/ui/CanvasEmptyState.tsx`.
- [x] Added `src/components/canvas/ui/classNames.ts` and `src/components/canvas/ui/index.ts`.
- [x] `CanvasTopbar.tsx`, `CanvasHud.tsx`, `CanvasContextMenus.tsx`, and `CanvasDialogs.tsx` now use the canvas UI primitive boundary.
- [x] Existing visual class names were preserved so the current CSS remains the source of visual behavior.
- [x] TypeScript check passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- [x] Production build passed with `npm run build`.
- [x] Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- [x] In-app browser smoke passed: page title loaded, console error count was 0, and topbar more menu opened with 9 items.
- [x] Knowledge boundary scan still passes.
- [x] Image-refine boundary scan still passes.
- [x] Targeted global canvas UI files no longer import `GlassButton` or `GlassPanel` directly.
- [x] `git diff --check` reported only known LF/CRLF warnings.
- [ ] Manual smoke is still required for topbar controls, HUD controls, context menus, and cleanup/Codex aspect-ratio dialogs.

## Round 24 Verification Log

Date: 2026-06-04

Scope: node UI pattern foundation. The round introduced shared node header/status/action primitives and routed stable node chrome through them without changing generation, runtime, provider, persistence, knowledge, or image-refine behavior.

- [x] Added `src/components/canvas/nodes/shared/CanvasNodeHeader.tsx`.
- [x] Added `src/components/canvas/nodes/shared/CanvasNodeStatusDot.tsx`.
- [x] Added `src/components/canvas/nodes/shared/NodeActionToolbar.tsx`.
- [x] Added `src/components/canvas/nodes/shared/NodeDeleteButton.tsx`.
- [x] Added `src/components/canvas/nodes/shared/index.ts`.
- [x] `CanvasNodeCard.tsx` now uses shared node header, status dot, title action toolbar, title action button, and standard delete button primitives.
- [x] `ImagePreviewNodeToolbar.tsx` now uses the canvas toolbar primitive while preserving existing action behavior.
- [x] Existing visual class names were preserved for node title, status, action, toolbar, and delete controls.
- [x] TypeScript check passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- [x] Production build passed with `npm run build`.
- [x] Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- [x] Knowledge boundary scan still passes.
- [x] Image-refine boundary scan still passes.
- [x] Browser smoke passed: page title loaded, console error count was 0, image-preview toolbar was reachable by role, and 5 standard node delete buttons were visible.
- [x] Node chrome scan confirmed `node-title-badge` and `node-delete-button` markup lives in `src/components/canvas/nodes/shared`.
- [ ] Manual smoke is still required for node title edit, text copy/edit/download, node delete, image-preview toolbar, and footer status display.

## Round 25 Verification Log

Date: 2026-06-04

Scope: node plugin contract. The round introduced the first runtime-side node module contract and migrated the low-risk Prompt node definition while preserving existing graph data, node UI behavior, provider state, execution behavior, and `nodeRegistry.ts` compatibility imports.

- [x] Added `src/canvas/nodes/types.ts`.
- [x] Added `src/canvas/nodes/ports.ts`.
- [x] Added `src/canvas/nodes/prompt/promptNodeModule.ts`.
- [x] Added `src/canvas/nodes/prompt/index.ts`.
- [x] Added `src/canvas/nodes/index.ts`.
- [x] `nodeRegistry.ts` now imports and re-exports `PORTS` from the node module boundary.
- [x] `nodeRegistry.ts` now consumes `promptNodeModule.definition` for the Prompt node definition.
- [x] `nodeRegistry.ts` remains the compatibility facade for `getNodeDefinition`, `getPortDefinition`, `canConnectPorts`, and existing `PORTS` imports.
- [x] TypeScript check passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- [x] Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- [x] Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- [x] Knowledge and image-refine boundary scans still pass.
- [x] Browser smoke passed: page title loaded as `牛肉丸AI画布`, console error count was 0, 5 canvas nodes were visible, Prompt text was visible, and the image-preview toolbar exposed 4 buttons.
- [ ] Manual smoke is still required for adding Prompt nodes, connecting Prompt output to a model-call prompt input, and running a downstream node.

## Round 26 Verification Log

Date: 2026-06-04

Scope: text node-family registry ownership. The round moved the low-risk `text`, `text-organize`, and `media-prompt` node definitions into text-family modules while preserving existing graph data, node type strings, port id values, UI rendering, provider state, execution behavior, and `nodeRegistry.ts` compatibility imports.

- [x] Added `src/canvas/nodes/text/textNodeModule.ts`.
- [x] Added `src/canvas/nodes/text/textOrganizeNodeModule.ts`.
- [x] Added `src/canvas/nodes/text/mediaPromptNodeModule.ts`.
- [x] Added `src/canvas/nodes/text/index.ts`.
- [x] `src/canvas/nodes/index.ts` now registers prompt plus the three text-family modules.
- [x] `nodeRegistry.ts` now consumes `textNodeModule.definition`, `textOrganizeNodeModule.definition`, and `mediaPromptNodeModule.definition`.
- [x] `nodeRegistry.ts` remains the compatibility facade for `getNodeDefinition`, `getPortDefinition`, `canConnectPorts`, and existing `PORTS` imports.
- [x] TypeScript check passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- [x] Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- [x] Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- [x] Knowledge and image-refine boundary scans still pass.
- [x] Registry scan confirmed `text`, `text-organize`, and `media-prompt` definitions no longer live inline in `nodeRegistry.ts`.
- [x] Browser smoke passed after reload: page title loaded as `牛肉丸AI画布`, console error count was 0, and 5 canvas nodes were visible.
- [ ] Manual smoke is still required for adding Text/Text organize/Media prompt nodes, connecting text outputs into model-call prompt input, and running a downstream text-generation path.

## Round 27 Verification Log

Date: 2026-06-04

Scope: image node-family registry ownership. The round moved `image`, `result`, and `generator` structural definitions into image-family modules while preserving existing graph data, node type strings, port id values, UI rendering, generated history persistence, image asset storage, retouch behavior, download behavior, provider state, and `nodeRegistry.ts` compatibility imports.

- [x] Added `src/canvas/nodes/image/imagePreviewNodeModule.ts`.
- [x] Added `src/canvas/nodes/image/imageResultNodeModule.ts`.
- [x] Added `src/canvas/nodes/image/imageGeneratorNodeModule.ts`.
- [x] Added `src/canvas/nodes/image/index.ts`.
- [x] `src/canvas/nodes/index.ts` now registers prompt, text-family modules, and image-family modules.
- [x] `nodeRegistry.ts` now consumes `imagePreviewNodeModule.definition` and `imageResultNodeModule.definition`.
- [x] `nodeRegistry.ts` now consumes `imageGeneratorNodeModule.definition` while still injecting the existing `runGenerator` executor.
- [x] `model-call`, ecommerce poster generation, generated history writes, retouch entry, asset persistence, and image download actions remain on their existing behavior paths.
- [x] `nodeRegistry.ts` remains the compatibility facade for `getNodeDefinition`, `getPortDefinition`, `canConnectPorts`, and existing `PORTS` imports.
- [x] TypeScript check passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- [x] Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- [x] Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- [x] Knowledge and image-refine boundary scans still pass.
- [x] Registry scan confirmed `image` and `result` definitions no longer live inline in `nodeRegistry.ts`; `generator` only keeps the compatibility wrapper for `runGenerator`.
- [x] Browser smoke passed after reload: page title loaded as `牛肉丸AI画布`, console error count was 0, 5 canvas nodes were visible, image preview/result/generator labels were visible, and the image-preview toolbar exposed 4 buttons.
- [ ] Manual smoke is still required for image preview toolbar actions, retouch entry, real image download, image generation with references, generated history, and result write-back.

## Round 28 Verification Log

Date: 2026-06-04

Scope: runtime contract pass 1. The round introduced a runtime contract boundary for execution context, node run outputs/results, status/error shapes, and node result write-back helpers while preserving existing executor contracts, graph data, run order, provider state, generated history behavior, and `src/types.ts` compatibility.

- [x] Added `src/canvas/runtime/executionContext.ts`.
- [x] Added `src/canvas/runtime/nodeRuntimeResult.ts`.
- [x] Added `src/canvas/runtime/resultWriter.ts`.
- [x] Added `src/canvas/runtime/index.ts`.
- [x] `canvasRunner.ts` now uses `CanvasExecutionContext` and `CanvasNodeRunResult` from the runtime boundary.
- [x] `canvasRunner.ts` now uses runtime success/failure result helpers.
- [x] `canvasRunner.ts` now uses runtime node success/failure patch helpers.
- [x] `canvasRunner.ts` now uses the shared generation-history merge helper.
- [x] Existing `CanvasRunContext`, `CanvasRunOutputs`, and `CanvasRunResult` remain in `src/types.ts` for node executor compatibility.
- [x] TypeScript check passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- [x] Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- [x] Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- [x] Knowledge and image-refine boundary scans still pass.
- [x] Runtime scan confirmed `canvasRunner.ts` now imports context/result/write-back contracts from `src/canvas/runtime`.
- [x] Browser smoke passed after reload: page title loaded as `牛肉丸AI画布`, console error count was 0, 5 canvas nodes were visible, run/stop controls were visible, and the image-preview toolbar exposed 4 buttons.
- [ ] Manual smoke is still required for successful node run write-back, failed node toast/status, ecommerce branch rerun write-back, and stop/cancel behavior.

## Round 29 Verification Log

Date: 2026-06-04

Scope: runtime contract pass 2. The round introduced run-controller helpers for selected image-generator runs, runnable filtering, batch failure counting, and manual stop patches while preserving existing UI event wiring, provider calls, executor invocation, preview-node creation, selection restoration, toast behavior, graph data, and provider ownership.

- [x] Added `src/canvas/runtime/runController.ts`.
- [x] `runController.ts` owns selected-node filtering and image-generator selection helpers.
- [x] `runController.ts` owns runnable image-generator filtering.
- [x] `runController.ts` owns batch run failure counting.
- [x] `runController.ts` owns manual stop patches for node status/error and ecommerce poster running/queued branches.
- [x] `resultWriter.ts` now exposes `createCanvasNodeCompletionPatch`.
- [x] `WorkflowCanvas.tsx` now uses runtime helpers for selected image-generator batch runs.
- [x] `WorkflowCanvas.tsx` now uses runtime helper for `Promise.allSettled` batch failure counting.
- [x] `WorkflowCanvas.tsx` now uses runtime helper for manual stop node patches.
- [x] Actual request abort/cancel semantics were not changed in this round.
- [x] TypeScript check passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- [x] Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- [x] Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- [x] Knowledge and image-refine boundary scans still pass.
- [x] Runtime scan confirmed `WorkflowCanvas.tsx` consumes `selectImageGeneratorNodes`, `selectRunnableImageGeneratorNodes`, `countCanvasBatchRunFailures`, and `createCanvasManualStopPatch` from `src/canvas/runtime`.
- [x] Browser smoke passed after reload: page title loaded as `牛肉丸AI画布`, console error count was 0, 5 canvas nodes were visible, run/stop controls were visible, and the image-preview toolbar exposed 4 buttons.
- [ ] Manual smoke is still required for multi-node image batch run, already-running skip behavior, stop button while running, ecommerce branch stop patch, preview-node creation, and selection restoration.

## Round 30 Verification Log

Date: 2026-06-04

Scope: knowledge context integration. The round added a runtime knowledge-context adapter for canvas execution while preserving the existing `src/knowledge-base` implementation layer, knowledge storage keys, import/export behavior, vector index data, knowledge panel behavior, provider ownership, and graph data.

- [x] Added `src/canvas/runtime/knowledgeContext.ts`.
- [x] `knowledgeContext.ts` owns Agent context building, project knowledge count, vector search preparation, disabled search status, Agent output knowledge save, retrieval summary, search summary, and run-log knowledge source mapping.
- [x] `src/canvas/runtime/index.ts` now exports knowledge-context helpers and related types.
- [x] `src/canvas/agent/agentContextPipeline.ts` builds Agent context through the runtime knowledge boundary.
- [x] `src/canvas/agent/agentContextPipeline.ts` keeps compatibility exports for existing Agent/Codex Agent callers.
- [x] `src/canvas/agent/agentOrchestrator.ts` now uses runtime helpers for knowledge count, vector search preparation, disabled search status, and Agent output saves.
- [x] `src/canvas/layers/NodeLayer.tsx` now consumes `KnowledgeVectorIndexStatus` from `src/canvas/runtime`.
- [x] `WorkflowCanvas.tsx` and `KnowledgeBasePanel.tsx` remain on the existing knowledge facade for UI/panel status and knowledge management behavior.
- [x] TypeScript check passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- [x] Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- [x] Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- [x] Knowledge and image-refine boundary scans still pass.
- [x] Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- [x] Browser smoke passed after reload: page title loaded as `牛肉丸AI画布`, console error count was 0, 5 canvas nodes were visible, run/stop controls were visible, and the image-preview toolbar exposed 4 buttons.
- [ ] Manual smoke is still required for Agent node runs with knowledge enabled/disabled, ecommerce poster Agent knowledge write-back, and vector rebuild reflected in Agent logs.

## Round 31 Verification Log

Date: 2026-06-04

Scope: third-stage closeout. The round documented the final third-stage architecture state, preserved contracts, remaining risks, fourth-stage candidates, and closeout verification results. No product behavior was intentionally changed.

- [x] Third-stage architecture summary added to `docs/plans/2026-06-04-canvas-third-stage-architecture.md`.
- [x] Fourth-stage candidate order documented: canvas shell split, node UI pluginization, runtime input resolver, cancelable run controller, knowledge panel workflows, and image refine coordinator split.
- [x] Current large-file checkpoint recorded: `WorkflowCanvas.tsx` 4964 lines, `CanvasNodeCard.tsx` 5268 lines, `ImageEditWorkspace.tsx` 1330 lines, `KnowledgeBasePanel.tsx` 1814 lines, `nodeRegistry.ts` 848 lines.
- [x] Preserved contracts documented: no graph migration, no node type/port migration, no storage key migration, no provider ownership migration, no `src/knowledge-base` bypass, no old workflow deletion.
- [x] TypeScript check passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- [x] Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- [x] Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- [x] Knowledge and image-refine boundary scans still pass.
- [x] Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- [x] Browser smoke passed after reload: page title loaded as `牛肉丸AI画布`, console error count was 0, 5 canvas nodes were visible, run/stop controls were visible, and the image-preview toolbar exposed 4 buttons.
- [ ] Manual smoke remains required before release for provider-backed generation, image refine mask/revision flows, file import/export, real browser downloads, and Agent knowledge runs.

## Round 51 Verification Log

Date: 2026-06-04

Scope: workflow shell thinning for selected image-preview HUD actions. The round moves selected image-preview state derivation and actions out of `WorkflowCanvas.tsx` while preserving the Round 50 fixed HUD retouch/download behavior.

- [x] Added `src/canvas/features/image-preview/useSelectedImagePreviewActions.ts`.
- [x] Moved selected image-preview discovery, retouch target, download target, hidden/collapsed counts, hide/collapse/restore, HUD retouch, and HUD download orchestration into the hook.
- [x] `WorkflowCanvas.tsx` now consumes the hook and keeps only parent-owned callbacks for patching, toast, image edit opening, and image download.
- [x] Existing selected preview hide/collapse/restore UI props into `CanvasHud` were preserved.
- [x] Existing Round 50 HUD retouch/download UI props into `CanvasHud` were preserved.
- [x] Current size checkpoint: `WorkflowCanvas.tsx` 5186 lines, `useSelectedImagePreviewActions.ts` 139 lines, `CanvasHud.tsx` 504 lines, `CanvasNodeCard.tsx` 5025 lines.
- [x] TypeScript check passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- [x] Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- [x] Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- [x] Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- [x] Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- [x] Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- [x] In-app browser smoke passed: page title loaded, console error count was 0, fixed HUD retouch/download were visible and enabled, HUD retouch opened image-refine workspace, and HUD download clicked without a front-end error.
- [x] `git diff --check` reported only the known LF/CRLF working-copy warnings and no whitespace errors.
- [ ] Manual smoke remains required for real downloads, image-refine provider-backed runs, mask painting, and file export verification.

## Round 52 Verification Log

Date: 2026-06-04

Scope: node-card thinning for image-preview stage rendering. The round extracts the large image-preview stage UI from `CanvasNodeCard.tsx` while keeping parent-owned asset rendering and image actions intact.

- [x] Added `src/components/canvas/nodes/image-preview/ImagePreviewNodeStage.tsx`.
- [x] Moved expanded image-preview stage, collapsed card, hidden placeholder, pending slots, failed slots, footer labels, and local generation-state preview fallback into the extracted component.
- [x] `CanvasNodeCard.tsx` now imports the image-preview stage/card/placeholder components instead of declaring them inline.
- [x] `CanvasAssetPreview` remains parent-owned through a `renderAssetPreview` prop, preserving existing thumbnail/full preview loading behavior.
- [x] Aspect-ratio sync still flows through `onAssetReady`.
- [x] Existing node toolbar retouch/download, fixed HUD retouch/download, hide/collapse/restore, and image preview open behavior were preserved.
- [x] Current size checkpoint: `CanvasNodeCard.tsx` 4702 lines, `ImagePreviewNodeStage.tsx` 383 lines, `WorkflowCanvas.tsx` 5186 lines.
- [x] TypeScript check passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- [x] Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- [x] Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- [x] Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- [x] Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- [x] Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- [x] In-app browser smoke passed: extracted image-preview stage rendered an asset image and expected stage text, fixed HUD retouch opened image-refine workspace, fixed HUD download clicked without a front-end error, and console error count was 0.
- [x] `git diff --check` reported only the known LF/CRLF working-copy warnings and no whitespace errors.
- [ ] Manual smoke remains required for real downloads, generated-image galleries, failed-slot rendering, image-refine provider-backed runs, and file export verification.

## Round 53 Verification Log

Date: 2026-06-04

Scope: node-card thinning for ecommerce poster / Meta Instruction output rendering. The round extracts the output stage and branch list display from `CanvasNodeCard.tsx` while keeping execution, copy, rerun, provider, image settings, and asset rendering parent-owned.

- [x] Added `src/components/canvas/nodes/meta-instruction/MetaInstructionOutput.tsx`.
- [x] Moved Meta Instruction output-stage status, queue dots, generated/total count, activity chip, branch rows, branch status labels, branch copy button, branch preview slot, and branch rerun button into the extracted module.
- [x] `CanvasNodeCard.tsx` now imports `MetaInstructionOutputStage`, `MetaInstructionBranchList`, and `metaInstructionStatusLabel`.
- [x] `CanvasAssetPreview` remains parent-owned through `renderAssetPreview(assetId, alt)`.
- [x] The output stage receives `META_INSTRUCTION_IMAGE_CONCURRENCY` from the parent so display concurrency stays aligned with the actual run configuration.
- [x] Parent-owned behavior remains unchanged for planning, generation, failed-branch retry, rerun-all, copy-one, copy-all, provider readiness, image-setting patching, and node patching.
- [x] Current size checkpoint: `CanvasNodeCard.tsx` 4529 lines, `MetaInstructionOutput.tsx` 219 lines, `WorkflowCanvas.tsx` 5186 lines.
- [x] TypeScript check passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- [x] Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- [x] Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- [x] Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- [x] Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- [x] Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- [x] In-app browser smoke passed: page title loaded, console error count was 0, 5 canvas nodes were visible, run/stop controls were visible, image-preview stage rendered, image-preview toolbar exposed 4 buttons, and no Vite error overlay was shown.
- [x] Browser screenshot saved at `artifacts/round-53-meta-instruction-output-extraction.png`.
- [x] `git diff --check` reported only the known LF/CRLF working-copy warnings and no whitespace errors.
- [ ] Current sample canvas did not render an active Meta Instruction output stage or branch list during browser smoke.
- [ ] Manual smoke remains required for real Meta Instruction planning, branch generation, branch copy, failed-branch retry, rerun-all, branch image preview opening, and provider-backed ecommerce poster generation.

## Round 54 Verification Log

Date: 2026-06-04

Scope: workflow-store slicing for contracts, defaults, image-provider normalization, persistence scheduling, and canvas undo/history helpers. The public `src/store/workflowStore.ts` entry remains compatible for existing callers.

- [x] Added `src/store/workflow/workflowStoreTypes.ts`.
- [x] Added `src/store/workflow/workflowIds.ts`.
- [x] Added `src/store/workflow/workflowImageProviders.ts`.
- [x] Added `src/store/workflow/workflowDefaults.ts`.
- [x] Added `src/store/workflow/workflowPersistence.ts`.
- [x] Added `src/store/workflow/workflowCanvasHistory.ts`.
- [x] `workflowStore.ts` still exports `useWorkflowStore`, `createWorkflowId`, `deferWorkflowPersistence`, `flushWorkflowPersistence`, `suspendWorkflowPersistence`, and `resumeWorkflowPersistence`.
- [x] Existing callers did not need import-path changes.
- [x] Provider ownership remains unchanged: text providers stay in `apiStore`; image providers stay in `workflowStore.imageProviders`.
- [x] Persisted project state shape, project storage keys, provider secret stripping/application, canvas node/edge data, node type strings, port ids, and localStorage/IndexedDB compatibility were preserved.
- [x] Current size checkpoint: `workflowStore.ts` 1552 lines, `workflowDefaults.ts` 235 lines, `workflowImageProviders.ts` 191 lines, `workflowPersistence.ts` 136 lines, `workflowStoreTypes.ts` 126 lines, `workflowCanvasHistory.ts` 47 lines, `workflowIds.ts` 4 lines.
- [x] TypeScript check passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- [x] Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- [x] Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- [x] Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- [x] Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- [x] Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- [x] In-app browser smoke passed: page title loaded, console error count was 0, 5 canvas nodes were visible, project workspace text rendered, run/stop controls were visible, edges were present, image-preview stage rendered, image-preview toolbar exposed 4 buttons, and no Vite error overlay was shown.
- [x] Browser screenshot saved at `artifacts/round-54-workflow-store-slicing.png`.
- [x] `git diff --check` reported only the known LF/CRLF working-copy warnings and no whitespace errors.
- [ ] Browser smoke did not explicitly open the log drawer because the visible button text did not match the scanner's `日志` query.
- [ ] Manual smoke remains required for project switching, project reset/clear, image provider update/test persistence, provider secret persistence, undo after node/edge changes, graph import/export, and visibility/before-unload persistence flush.

## Round 55 Verification Log

Date: 2026-06-04

Scope: node registry family split. The broad `src/canvas/nodeRegistry.ts` entry was reduced to a compatibility facade while node definitions and executor wrappers moved into focused `src/canvas/nodes/*` family modules.

- [x] Added `src/canvas/nodes/registry.ts`.
- [x] Added `src/canvas/nodes/runtimeIds.ts`.
- [x] Added meta node module ownership under `src/canvas/nodes/meta/*`.
- [x] Added model-call node module ownership under `src/canvas/nodes/model/*`.
- [x] Added Agent node module ownership under `src/canvas/nodes/agent/*`.
- [x] Added Agent executor wrapper in `src/canvas/nodes/agent/agentNodeExecutor.ts`.
- [x] Added system/API node module ownership under `src/canvas/nodes/system/*`.
- [x] Added video/audio node module ownership under `src/canvas/nodes/media/*`.
- [x] Added generator/model-call executor extraction in `src/canvas/nodes/generator/generatorNodeExecutor.ts`.
- [x] `src/canvas/nodeRegistry.ts` still exports `PORTS`, `getNodeDefinition`, `getCanvasNodeDefinitions`, `getPortDefinition`, `getDefaultOutputPort`, `getDefaultInputPort`, `inferEdgePorts`, and `canConnectPorts`.
- [x] Existing node type strings, port ids, edge type inference, provider ownership, node data shape, graph data shape, localStorage/IndexedDB compatibility, image-refine data structures, and knowledge contracts were preserved.
- [x] Current size checkpoint: `nodeRegistry.ts` 66 lines, `nodes/registry.ts` 56 lines, `generatorNodeExecutor.ts` 696 lines, `agentNodeExecutor.ts` 58 lines.
- [x] TypeScript check passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- [x] Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- [x] Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- [x] Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- [x] Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- [x] Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- [x] In-app browser DOM smoke passed: page title loaded, console error count was 0, 5 canvas nodes were visible, 3 edges were present, run/stop controls were visible, Prompt/image/Agent text rendered, image-preview stage rendered, image-preview toolbar exposed 4 buttons, and no Vite error overlay was shown.
- [x] `git diff --check` reported only the known LF/CRLF working-copy warnings and no whitespace errors.
- [ ] Browser screenshot capture timed out twice during `Page.captureScreenshot`, so no screenshot artifact was saved for this round.
- [ ] Manual/API smoke remains required for real provider-backed image generation, text generation, Codex image generation, Agent runs, Meta/ecommerce runs, graph compile behavior, and edge compatibility across imported legacy projects.

## Round 56 Verification Log

Date: 2026-06-05

Scope: canvas CSS simplification. The round reduced duplicate historical Meta/ecommerce layout overrides in `src/styles/canvasMiro.css` while preserving component markup, class names, CSS import order, dimensions, colors, persisted data, and runtime behavior.

- [x] Removed two earlier duplicate source/parameter layout blocks for Meta/ecommerce image generation settings.
- [x] Kept the later `Final applied source/parameter layout` block as the remaining intermediate override.
- [x] Raised the final combined Meta/ecommerce selector specificity with `:is(.free-node--ecommerce-poster.free-node--ecommerce-poster, .ecommerce-poster-node.ecommerce-poster-node)`.
- [x] Removed the trailing ecommerce-only duplicate final rules for settings panel, toolbar, provider column, parameter column, control row, and run button.
- [x] Existing component class names, CSS import order, color values, dimensions, responsive breakpoints, theme files, node data, and runtime behavior were preserved.
- [x] Current size checkpoint: `canvasMiro.css` 8949 lines, `theme.css` 13904 lines, `daylightBlue.css` 6293 lines, `WorkflowCanvas.tsx` 5186 lines, `CanvasNodeCard.tsx` 4528 lines.
- [x] `canvasMiro.css` was reduced by about 443 lines from the active-worktree checkpoint before this pass.
- [x] Duplicate CSS scan showed the largest exact duplicate group in `canvasMiro.css` dropped from 6 repeated blocks to 4 repeated blocks.
- [x] TypeScript check passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- [x] Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- [x] Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- [x] Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- [x] Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- [x] Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- [x] Headless Edge app-load screenshot saved at `artifacts/round-56-canvas-css-simplification.png`.
- [x] `git diff --check` reported only the known LF/CRLF working-copy warnings and no whitespace errors.
- [ ] Headless canvas-internal screenshot did not reach a populated canvas in the temporary browser profile; the blank capture was deleted.
- [ ] Manual visual smoke remains required for selected Meta/ecommerce poster nodes, image-preview selected toolbar placement, selected-node HUD image actions, light theme overrides, and mobile-width Meta/ecommerce controls.

## Round 57 Verification Log

Date: 2026-06-05

Scope: sixth-stage automated smoke closeout. This round adds a repeatable local headless browser smoke command for the current free canvas and records the sixth-stage closeout verification.

- [x] Added `scripts/canvas-smoke-check.mjs`.
- [x] Added `npm run smoke:canvas` to `package.json`.
- [x] Smoke script uses Node built-ins plus a local Chrome/Edge executable; no new npm package was added.
- [x] Smoke script seeds a temporary `Canvas Smoke Project` with existing localStorage project/view keys.
- [x] Smoke script checks `.workflow-canvas`, at least 3 canvas nodes, canvas topbar, bottom-right HUD, no Vite error overlay, and no captured runtime console errors/exceptions/log errors.
- [x] Smoke script includes CDP navigation recovery for blank/intermediate documents.
- [x] Smoke script dismisses the asynchronous system announcement modal before screenshot capture.
- [x] `npm run smoke:canvas` passed.
- [x] Smoke screenshot saved at `artifacts/round-57-canvas-smoke.png`.
- [x] Passing smoke metrics: title `牛肉丸AI画布`, readyState `complete`, 3 nodes, 1 edge, topbar present, HUD present, no Vite overlay, 0 console errors, 0 exceptions, 0 log errors.
- [x] TypeScript check passed with `.\\node_modules\\.bin\\tsc.cmd -p tsconfig.app.json --noEmit`.
- [x] Production build completed with exit code 0 and refreshed `dist/` assets.
- [x] Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- [x] Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- [x] Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- [x] Canvas knowledge dependency scan still found no direct `knowledge/(context|storage|retrieval)` imports inside `src/canvas`.
- [x] `git diff --check` reported only the known LF/CRLF working-copy warnings and no whitespace errors.
- [ ] Manual/API smoke remains required for real provider-backed text/image/Codex/Agent/Meta runs, real browser downloads, image refine mask/revision/export/refine flows, Knowledge Base workflows, and imported legacy project edge compatibility.

## Round 58 Verification Log

Date: 2026-06-05

Scope: smoke tooling split. The round keeps the new automated canvas smoke check maintainable by moving browser/CDP infrastructure out of the scenario entry script.

- [x] Added `scripts/canvas-smoke/cdpClient.mjs`.
- [x] Added `scripts/canvas-smoke/smokeBrowser.mjs`.
- [x] `scripts/canvas-smoke-check.mjs` now focuses on the canvas-specific smoke scenario instead of owning browser launch and CDP client internals.
- [x] `scripts/canvas-smoke-check.mjs` size changed from 446 lines to 241 lines.
- [x] `scripts/canvas-smoke/cdpClient.mjs` is 89 lines.
- [x] `scripts/canvas-smoke/smokeBrowser.mjs` is 133 lines.
- [x] CDP endpoint polling tolerance was widened to avoid false failures from slow local Chromium startup.
- [x] `npm run smoke:canvas` command remained unchanged.
- [x] `node --check` passed for all three smoke script files.
- [x] `npm run smoke:canvas` passed.
- [x] Smoke screenshot saved at `artifacts/round-58-canvas-smoke.png`.
- [x] Passing smoke metrics: title `牛肉丸AI画布`, readyState `complete`, 3 nodes, 1 edge, topbar present, HUD present, no Vite overlay, 0 console errors, 0 exceptions, 0 log errors.
- [x] TypeScript check passed with `.\\node_modules\\.bin\\tsc.cmd -p tsconfig.app.json --noEmit`.
- [x] Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- [x] Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- [x] Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- [x] Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- [x] `git diff --check` reported only the known LF/CRLF working-copy warnings and no whitespace errors.
- [ ] Production build was not rerun because this round only touched Node smoke tooling and documentation; Round 57 production build had completed with exit code 0.
- [ ] Manual/API smoke remains required for real provider-backed generation, real downloads, image refine workflows, Knowledge Base workflows, and imported legacy project compatibility.

## Rounds 59-63 Verification Log

Date: 2026-06-05

Scope: seventh-stage automated regression expansion. These rounds extend the local headless canvas smoke gate from basic app-load coverage into stable topbar, HUD, node selection, image-preview, image-edit entry, and Knowledge Base panel checks.

- [x] Round 59: extended smoke coverage for seeded canvas shell, graph presence, topbar, HUD, node selection, and status bar.
- [x] Round 60: added focused `data-testid` markers for canvas root, topbar actions, More menu, API popover, HUD, node frame/card, image-preview controls, Knowledge Base panel, and image-edit workspace.
- [x] Round 61: smoke selects the seeded image-preview node, verifies toolbar actions, confirms retouch/download are active and grid/split remain planned, checks selected-image HUD action enablement, and opens/closes image-edit workspace.
- [x] Round 62: smoke opens Knowledge Base from the More menu, verifies the panel renders against the seeded 4-node graph, and closes the panel.
- [x] Round 63: added `scripts/canvas-smoke/smokeAssertions.mjs`, `scripts/canvas-smoke/canvasSmokeScenarios.mjs`, `npm run typecheck`, and `npm run verify:canvas`.
- [x] `scripts/canvas-smoke-check.mjs` now seeds a temporary project-scoped workflow state with 4 nodes, 1 persisted canvas edge, and a local image-preview asset id.
- [x] `node --check` passed for `scripts/canvas-smoke-check.mjs`, `scripts/canvas-smoke/canvasSmokeScenarios.mjs`, and `scripts/canvas-smoke/smokeAssertions.mjs`.
- [x] TypeScript check passed with `.\\node_modules\\.bin\\tsc.cmd -p tsconfig.app.json --noEmit`.
- [x] Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- [x] `npm run verify:canvas` passed.
- [x] `npm run smoke:canvas` passed.
- [x] Smoke screenshot saved at `artifacts/round-63-canvas-smoke.png`.
- [x] Passing smoke metrics: 4 seeded nodes, topbar/API settings, More menu, Knowledge Base open/close, HUD pan settings, image-preview toolbar/HUD actions, image-edit workspace open/close, no Vite overlay, 0 console errors, 0 exceptions, and 0 log errors.
- [x] `git diff --check` produced only the known LF/CRLF working-copy warnings and no whitespace error lines.
- [ ] Manual/API smoke remains required for real provider-backed text/image/Codex/Agent/Meta runs, real downloads, image-edit mask/revision/export/refine flows, Knowledge Base import/classification/vector rebuild side effects, and legacy imported project compatibility.

## Rounds 64-69 Verification Log

Date: 2026-06-05

Scope: eighth-stage UI design-system pass. These rounds add a versioned canvas UI metadata layer, semantic surface markers, token-backed primitive styling hooks, and smoke coverage for the new design-system contract.

- [x] Round 64: added `src/components/canvas/ui/designSystem.ts` with `CANVAS_UI_SYSTEM_VERSION = 'phase-8-ui-v1'` and `canvasUiAttributes()`.
- [x] Round 65: wired versioned `data-canvas-ui` metadata into canvas UI primitives for buttons, icon buttons, panels, menus, menu items, toolbars, badges, empty states, and select shells.
- [x] Round 66: marked node frames/cards with semantic surfaces and `data-canvas-node-status`.
- [x] Round 67: added semantic surfaces for topbar, topbar More menu, API settings popover, HUD panels/popover, Knowledge Base, image-preview toolbar/stage, and image-edit workspace.
- [x] Round 68: added Phase 8 CSS tokens and narrow attribute-based rules for focus, active/disabled controls, panel/menu radius, selected node cards, node status borders, and mobile menu constraints.
- [x] Round 69: extended automated smoke to assert UI primitive versioning, key primitive kinds, semantic surface names, CSS token presence, API/HUD/Knowledge surfaces, image-preview metadata, and image-edit workspace metadata.
- [x] `node --check` passed for `scripts/canvas-smoke-check.mjs`, `scripts/canvas-smoke/canvasSmokeScenarios.mjs`, and `scripts/canvas-smoke/smokeAssertions.mjs`.
- [x] TypeScript check passed with `.\\node_modules\\.bin\\tsc.cmd -p tsconfig.app.json --noEmit`.
- [x] `npm run verify:canvas` passed.
- [x] Smoke confirmed `uiVersionCount: 15`, base UI kinds `panel` and `button`, More menu kind `menu`, 9 menu items marked as `menu-item`, image-preview toolbar kind `toolbar`, and the Phase 8 CSS token layer.
- [x] Smoke confirmed semantic surfaces including canvas root, topbar, HUD, API settings popover, Knowledge Base, node frame/card, image-preview toolbar/stage, and image-edit workspace.
- [x] Smoke screenshot saved at `artifacts/round-69-canvas-smoke.png`.
- [ ] Manual/API smoke remains required for real provider-backed text/image/Codex/Agent/Meta runs, real downloads, image-edit mask/revision/export/refine flows, Knowledge Base import/classification/vector rebuild side effects, legacy imported project compatibility, and dense real-project light/dark theme review.

## Round 70 Verification Log

Date: 2026-06-05

Scope: ninth-stage node plugin manifest baseline. This round adds a versioned node plugin manifest and an automated registry health check without changing node behavior, provider execution, storage keys, node type strings, ports, or rendered canvas UI.

- [x] Added `src/canvas/nodes/nodePluginManifest.json` with `phase-9-node-plugins-v1`.
- [x] Added `src/canvas/nodes/pluginManifest.ts`.
- [x] Exported the node plugin manifest and manifest types from `src/canvas/nodes/index.ts`.
- [x] Added `scripts/verify-canvas-node-plugins.mjs`.
- [x] Added `npm run verify:node-plugins`.
- [x] Updated `npm run verify:canvas` to run TypeScript, node-plugin verification, and canvas smoke.
- [x] Node plugin verification covers all 13 `CanvasNodeType` values exactly once.
- [x] Node plugin verification reports 7 registered views and 6 card-fallback views across 8 node families.
- [x] Runtime module exports, runtime family metadata, node definition registry wiring, registered view exports, and view registry wiring are checked by script.
- [x] `node --check scripts/verify-canvas-node-plugins.mjs` passed.
- [x] `npm run verify:node-plugins` passed.
- [x] TypeScript check passed with `.\\node_modules\\.bin\\tsc.cmd -p tsconfig.app.json --noEmit`.
- [x] `npm run verify:canvas` passed.
- [x] `npm run smoke:canvas` passed inside `verify:canvas`; smoke used 4 seeded nodes, 2 DOM-rendered edges, no Vite overlay, 0 console errors, 0 exceptions, and 0 browser log errors.
- [x] Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- [x] Knowledge boundary scan found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- [x] Image refine boundary scan found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- [x] Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- [ ] Manual/API smoke remains required for real provider-backed runs, real downloads, image-edit mask/revision/export/refine flows, Knowledge Base side effects, and legacy imported projects.

## Rounds 71-75 Verification Log

Date: 2026-06-05

Scope: ninth-stage node pluginization closeout. These rounds route runtime node ownership through a plugin registry facade, document card-fallback views and execution capabilities in the manifest, expose plugin metadata in rendered node cards, and extend smoke/static checks without changing node behavior, provider execution, node type strings, ports, storage keys, or persisted project compatibility.

- [x] Added `src/canvas/nodes/pluginRegistry.ts`.
- [x] `createCanvasNodeDefinitions` now builds definitions from plugin modules and injects executors by node type.
- [x] `nodePluginManifest.json` now records `viewFallback.owner` and `viewFallback.reason` for the six card-fallback node types.
- [x] Manifest entries now include explicit capabilities for graph executors, provider-backed nodes, inline actions, planned placeholders, passive nodes, registered views, and fallback views.
- [x] Added `src/components/canvas/nodes/views/pluginViewRegistry.ts`.
- [x] UI view plugin facade reads `src/canvas/nodes/pluginManifest.ts` only and does not import the runtime plugin registry.
- [x] `CanvasNodeCard` now exposes plugin DOM metadata for manifest version, family, view status, execution status, graph executor presence, and inline action presence.
- [x] `scripts/canvas-smoke/canvasSmokeScenarios.mjs` now checks seeded node plugin metadata and image-preview plugin metadata.
- [x] `scripts/verify-canvas-node-plugins.mjs` validates capabilities, fallback ownership/reasons, plugin facade exports, UI facade boundary, node-card metadata, and smoke plugin checks.
- [x] `node --check scripts/verify-canvas-node-plugins.mjs` passed.
- [x] `node --check scripts/canvas-smoke/canvasSmokeScenarios.mjs` passed.
- [x] `npm run verify:node-plugins` passed with 13 nodes, 7 registered views, 6 fallback views, 4 graph executors, 1 inline action, 2 planned placeholders, and 8 node families.
- [x] TypeScript check passed with `npm run typecheck`.
- [x] `npm run verify:canvas` passed.
- [x] Smoke confirmed 4 seeded nodes expose plugin manifest version metadata, families `text`, `generator`, `image`, and `result`, registered view statuses, and execution metadata.
- [x] Smoke confirmed selected image-preview metadata uses plugin version `phase-9-node-plugins-v1`, family `image`, and execution status `none`.
- [x] Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- [x] Knowledge, image-refine, canvas-knowledge, and component-runtime-plugin boundary scans passed.
- [x] `git diff --check` passed apart from known LF/CRLF normalization warnings.
- [ ] Manual/API smoke remains required for real provider-backed text/image/Codex/Agent/Meta runs, real downloads, image-edit mask/revision/export/refine flows, Knowledge Base side effects, and legacy imported projects.

## Rounds 76-81 Verification Log

Date: 2026-06-05

Scope: tenth-stage run-engine closeout. These rounds split the canvas runtime path into context creation, plan execution, lifecycle commits, and provider adapter boundaries without changing graph compilation rules, node type strings, ports, provider request behavior, storage keys, image asset persistence, node plugin ownership, or rendered canvas UI.

- [x] Round 76: audited the current chain from `graphCompiler` to `canvasRunner`, node executors, store updates, toast feedback, cancellation, provider calls, image assets, and logs.
- [x] Round 77: added `src/canvas/execution/runContextFactory.ts` for store-backed `CanvasExecutionContext` creation.
- [x] Round 78: added `src/canvas/execution/planExecutor.ts` for planned node iteration, executor lookup, cancellation attachment, abort handling, and success commits.
- [x] Round 79: added `src/canvas/execution/runLifecycle.ts` for failure patching, success patching, completion toast, and meta-instruction branch rerun result commits.
- [x] Round 80: added `src/canvas/runtime/providerAdapters.ts` and migrated generator, agent, and meta-instruction provider selection to runtime provider adapters.
- [x] Round 81: added `scripts/verify-canvas-run-engine.mjs`.
- [x] Added `npm run verify:run-engine`.
- [x] Updated `npm run verify:canvas` to run TypeScript, node-plugin verification, run-engine verification, and canvas smoke.
- [x] `canvasRunner.ts` no longer imports `useApiStore`, `useToastStore`, `getNodeDefinition`, result patch helpers, generation-history merge helpers, or cancellation node attachment directly.
- [x] `node --check scripts/verify-canvas-run-engine.mjs` passed.
- [x] `npm run verify:run-engine` passed with stage `phase-10-run-engine-v1`, `executionModules: 3`, `providerAdapter: true`, and `verifyCanvasGate: true`.
- [x] `npm run typecheck` passed.
- [x] `npm run verify:canvas` passed.
- [x] Node plugin verification still passed with 13 nodes, 7 registered views, 6 fallback views, 4 graph executors, 1 inline action, and 2 planned placeholders.
- [x] Canvas smoke passed with 4 seeded nodes, 2 DOM-rendered edges, plugin metadata present, no Vite overlay, 0 console errors, 0 exceptions, and 0 browser log errors.
- [x] Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- [ ] Manual/API smoke remains required for real provider-backed text/image/Codex/Agent/Meta runs, real cancellation/stop behavior, real image asset save/history behavior, image-edit refine flows, Knowledge Base side effects, and legacy imported projects.

## Rounds 82-87 Verification Log

Date: 2026-06-05

Scope: eleventh-stage release hardening. These rounds formalize real scenario regression for provider-backed runs, cancellation/failure handling, image asset/download chains, image refine, Knowledge Base, and legacy project compatibility without changing graph data, provider request behavior, storage keys, node type strings, ports, image assets, Knowledge Base formats, or image-refine state.

- [x] Round 82: added release-hardening manual/API coverage for provider-backed text, image, Codex, Agent, and Meta runs.
- [x] Round 83: added release-hardening manual/API coverage for stop, cancel, late completion suppression, and provider failure handling.
- [x] Round 84: added release-hardening manual/API coverage for generated history, image assets, IndexedDB reload, cleanup, and real download entry points.
- [x] Round 85: added release-hardening manual/API coverage and smoke entry markers for image-refine layers, masks, revisions, export, flatten, composition download, and provider-backed refine.
- [x] Round 86: added release-hardening manual/API coverage and smoke entry markers for Knowledge Base import/export, classification, vector rebuild, duplicate audit, canvas sync, and legacy localStorage projects.
- [x] Round 87: added `docs/qa/canvas-release-hardening-checklist.md`.
- [x] Added `scripts/verify-canvas-release-hardening.mjs`.
- [x] Added `npm run verify:release-hardening`.
- [x] Updated `npm run verify:canvas` to run TypeScript, node-plugin verification, run-engine verification, release-hardening verification, and canvas smoke.
- [x] Canvas smoke now checks run/stop controls, image-preview toolbar/HUD/stage download entry points, Knowledge Base release-hardening controls, and image-refine workspace controls.
- [x] `node --check scripts/verify-canvas-release-hardening.mjs` passed.
- [x] `npm run verify:release-hardening` passed with `phase-11-release-hardening-v1`.
- [x] `npm run verify:canvas` passed.
- [x] Canvas smoke passed with 4 seeded nodes, 2 DOM-rendered edges, 3 image download entry points, Knowledge Base release-hardening controls, image-refine workspace controls, 0 console errors, 0 exceptions, and 0 browser log errors.
- [x] `npm run build` passed; only the known Vite chunk-size warning was reported.
- [x] `git diff --check` passed with only known LF/CRLF working-copy warnings.
- [ ] Manual/API smoke remains required for real provider-backed text/image/Codex/Agent/Meta runs, real cancellation/stop behavior, real browser downloads, image-edit provider-backed refine flows, Knowledge Base side effects, and legacy imported projects.

## Rounds 88-93 Verification Log

Date: 2026-06-05

Scope: twelfth-stage release candidate gate. These rounds turn the release-hardening pass into a release-candidate contract for real API fixtures, legacy localStorage projects, large canvas performance, file import/export/download chains, UI/interaction polish, and final release acceptance without changing graph data, provider request behavior, storage keys, IndexedDB asset schema, node type strings, ports, Knowledge Base formats, or image-refine state.

- [x] Round 88: added release-candidate manual/API fixture requirements for provider-backed text, image, Codex, Agent, and Meta runs.
- [x] Round 89: added release-candidate compatibility requirements for legacy localStorage project migration, reload, deletion, image asset references, generation history, Knowledge Base records, and image-refine state.
- [x] Round 90: added release-candidate large canvas requirements for at least 100 nodes, 150 edges, spatial index culling, minimap, selection, dragging, lasso, edge hover, and performance notes.
- [x] Round 91: added release-candidate file-chain requirements for canvas JSON import, Knowledge Base JSON import/export, image downloads, IndexedDB asset reload, thumbnail/preview generation, and cleanup.
- [x] Round 92: added release-candidate UI/interaction requirements for overlap, disabled states, keyboard, pointer, wheel, drag, lasso, context menu, inputs, and modals.
- [x] Round 93: added `docs/qa/canvas-release-candidate-checklist.md`.
- [x] Added `scripts/verify-canvas-release-candidate.mjs`.
- [x] Added `npm run verify:release-candidate`.
- [x] Updated `npm run verify:canvas` to run TypeScript, node-plugin verification, run-engine verification, release-hardening verification, release-candidate verification, and canvas smoke.
- [x] `node --check scripts/verify-canvas-release-candidate.mjs` passed.
- [x] `npm run verify:release-candidate` passed with `phase-12-release-candidate-v1`.
- [x] `npm run verify:canvas` passed.
- [x] Canvas smoke passed with 4 seeded nodes, 2 DOM-rendered edges, 3 image download entry points, Knowledge Base release-hardening controls, image-refine workspace controls, 0 console errors, 0 exceptions, and 0 browser log errors.
- [x] `npm run build` passed; only the known Vite chunk-size warning was reported.
- [x] `git diff --check` passed with only known LF/CRLF working-copy warnings.
- [ ] Manual/API smoke remains required for real provider-backed API fixtures, legacy localStorage project samples, large project fixture testing, real imported/exported files, real system downloads, and final UI overlap sweep.

## Round 33 Verification Log

Date: 2026-06-04

Scope: workflow shell split 1. The round extracted canvas interaction session state and pure pan/resize/lasso calculations from `WorkflowCanvas.tsx` while preserving event wiring, DOM preview updates, node drag controller behavior, connection completion, store writes, graph data, and persistence.

- [x] Added `src/canvas/features/interaction/canvasInteractionSession.ts`.
- [x] Canvas interaction drag-state and resize handle session typing now live in the interaction boundary.
- [x] Pan drag-state creation and pan viewport calculation now live in the interaction boundary.
- [x] Text/image resize size calculation now lives in the interaction boundary.
- [x] Lasso selection box creation, update, click-threshold check, world-rect calculation, and selected-node extraction now live in the interaction boundary.
- [x] `WorkflowCanvas.tsx` now consumes the extracted interaction helpers.
- [x] `WorkflowCanvas.tsx` size changed from 4964 lines to 4884 lines.
- [x] TypeScript check passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- [x] Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- [x] Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- [x] Knowledge and image-refine boundary scans still pass.
- [x] Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- [x] Browser smoke passed after reload: page title loaded as `牛肉丸AI画布`, console error count was 0, 5 canvas nodes were visible, run/stop controls were visible, and the image-preview toolbar exposed 4 buttons.
- [ ] Manual smoke remains required for pan, node drag, text/image resize, lasso selection, and interaction cancel cleanup.

## Round 34 Verification Log

Date: 2026-06-04

Scope: workflow shell split 2. The round extracted image-preview gallery selection, canvas project import parsing, and connection target DOM parsing from `WorkflowCanvas.tsx` while preserving paste/import behavior, preview modal state, project JSON shape, image asset storage, store writes, graph data, node types, ports, and provider ownership.

- [x] Added `src/canvas/features/image-preview/imagePreviewGallery.ts`.
- [x] Preview gallery grouping now lives in the image-preview feature boundary.
- [x] Preview gallery duplicate filtering, fallback titles, history/output/meta-instruction/asset grouping, and current-index selection remain behavior-preserving.
- [x] Added `src/canvas/features/import-export/canvasProjectImport.ts`.
- [x] Canvas JSON import parsing and required `nodes` / `edges` validation now live in the import-export feature boundary.
- [x] Canvas import still preserves `viewport` only when `viewport.zoom` is numeric.
- [x] Extended `src/canvas/features/connection/connectionTargets.ts` with connection preview and completion target helpers.
- [x] `WorkflowCanvas.tsx` now consumes the extracted preview gallery, import parsing, and connection target helpers.
- [x] Current size checkpoint: `WorkflowCanvas.tsx` 5213 lines, `imagePreviewGallery.ts` 88 lines, `canvasProjectImport.ts` 25 lines, `connectionTargets.ts` 59 lines.
- [x] TypeScript check passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- [x] Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- [x] Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- [x] Knowledge and image-refine boundary scans still pass.
- [x] Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- [x] Browser smoke passed after reload: page title loaded as `牛肉丸AI画布`, console error count was 0, 5 canvas nodes were visible, run/stop controls were visible, and the image-preview toolbar exposed 4 buttons.
- [ ] Manual smoke remains required for preview gallery navigation, valid/invalid canvas JSON import, compatible/incompatible/self connection completion, empty-canvas connection action menu, and paste/import image persistence.

## Round 35 Verification Log

Date: 2026-06-04

Scope: node UI pluginization 1. The round introduced a React node-view registry and moved low-risk prompt/text node UI rendering out of `CanvasNodeCard.tsx` while preserving the card shell, fallback UI, inline text generation behavior, text provider selection, store patching, graph data, node types, ports, and persistence.

- [x] Added `src/components/canvas/nodes/views/types.ts`.
- [x] Added `src/components/canvas/nodes/views/registry.ts`.
- [x] Added `src/components/canvas/nodes/views/text/TextNodeView.tsx`.
- [x] Registered `prompt` and `text` node views through `src/components/canvas/nodes/views/index.ts`.
- [x] Prompt/text title action rendering now resolves through `getCanvasNodeView(node.type)`.
- [x] Text-node canvas preview rendering now resolves through the registered text view.
- [x] Prompt/text selected controls now resolve through the registered text view.
- [x] Unregistered node types still use the existing `CanvasNodeCard.tsx` fallback path.
- [x] Current size checkpoint: `CanvasNodeCard.tsx` 5572 lines, `TextNodeView.tsx` 124 lines, `views/types.ts` 47 lines, `views/registry.ts` 16 lines.
- [x] TypeScript check passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- [x] Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- [x] Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- [x] Knowledge and image-refine boundary scans still pass.
- [x] Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- [x] Browser smoke passed after reload: page title loaded as `牛肉丸AI画布`, console error count was 0, 5 canvas nodes were visible, run/stop controls were visible, prompt title action buttons were rendered through the DOM, and the image-preview toolbar exposed 4 buttons.
- [ ] Manual smoke remains required for selecting prompt/text nodes, inline text generation with a real provider, copy/edit-focus/download title actions, text output editing, and fallback rendering for every unregistered node family.

## Round 36 Verification Log

Date: 2026-06-04

Scope: node UI pluginization 2. The round registered image/result/generator/model-call/agent node families in the React node-view registry and routed complex preview ownership, image preview floating toolbar ownership, and Agent selected-control ownership through that registry while preserving image actions, Agent status/readiness behavior, provider settings, graph data, node types, ports, and persistence.

- [x] Added `src/components/canvas/nodes/views/image/ImageNodeViews.tsx`.
- [x] Added `src/components/canvas/nodes/views/agent/AgentNodeView.tsx`.
- [x] Extended node-view types with preview slots, floating toolbar slots, and Agent selected-control slots.
- [x] Registered `image`, `result`, `generator`, `model-call`, and `agent` node views.
- [x] Image preview node rendering now resolves through the image view.
- [x] Result preview rendering now resolves through the result view.
- [x] Generator/model-call preview routing now resolves through the generator/model-call views.
- [x] Image preview floating toolbar rendering now resolves through the image view.
- [x] Agent selected panel rendering now resolves through the Agent view.
- [x] Generator/result selected parameter panels remain fallback slots in `CanvasNodeCard.tsx` for a later extraction pass.
- [x] Current size checkpoint: `CanvasNodeCard.tsx` 5609 lines, `views/types.ts` 76 lines, `views/registry.ts` 28 lines, `ImageNodeViews.tsx` 24 lines, `AgentNodeView.tsx` 7 lines.
- [x] TypeScript check passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- [x] Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- [x] Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- [x] Knowledge and image-refine boundary scans still pass.
- [x] Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- [x] Browser smoke passed after reload: page title loaded as `牛肉丸AI画布`, console error count was 0, 5 canvas nodes were visible, run/stop controls were visible, the image-preview stage and toolbar rendered, and prompt title action buttons were still present.
- [ ] Manual smoke remains required for image preview refine/download actions, generated output collapsed/hidden/visible states, result image download, and Agent readiness/auth/knowledge/run states.

## Round 37 Verification Log

Date: 2026-06-04

Scope: runtime input resolver. The round extracted generator input resolution from `nodeRegistry.ts` into `src/canvas/runtime/inputResolver.ts` while preserving provider calls, generated history, output node creation, image asset loading, reference ordering, selected reference filtering, graph data, node types, ports, and persistence.

- [x] Added `src/canvas/runtime/inputResolver.ts`.
- [x] Exported generator input resolver helpers from `src/canvas/runtime/index.ts`.
- [x] Runtime resolver now owns prompt-part assembly for generator nodes.
- [x] Runtime resolver now owns connected reference asset id collection.
- [x] Runtime resolver now owns selected reference filtering through `node.referencedAssetIds`.
- [x] Runtime resolver now owns reference image loading and dimension completion.
- [x] Runtime resolver now preserves `generationConfig.referenceAssetOrder` sorting.
- [x] Runtime resolver now exposes shared prompt-required checks.
- [x] Codex image generation now consumes `resolveCanvasGeneratorInputs`.
- [x] Normal image generation now consumes `resolveCanvasGeneratorInputs`.
- [x] Text generation now consumes `resolveCanvasGeneratorInputs`.
- [x] Old inline `collectGeneratorInputs`, `sortReferenceImages`, and generator-local `textOutputForNode` were removed from `nodeRegistry.ts`.
- [x] Current size checkpoint: `inputResolver.ts` 109 lines, `nodeRegistry.ts` 854 lines, `runtime/index.ts` 61 lines.
- [x] TypeScript check passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- [x] Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- [x] Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- [x] Knowledge and image-refine boundary scans still pass.
- [x] Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- [x] Browser smoke passed after reload: page title loaded as `牛肉丸AI画布`, console error count was 0, 5 canvas nodes were visible, run/stop controls were visible, the image-preview stage and toolbar rendered, and prompt title action buttons were still present.
- [ ] Manual smoke remains required for image/text/Codex generator runs with direct prompt, connected text, connected reference images, selected references, reference ordering, and missing-prompt validation.

## Round 38 Verification Log

Date: 2026-06-04

Scope: cancelable run controller. The round added a runtime cancellation layer under canvas execution while preserving the existing manual stop state patch, graph data, node ids, port ids, provider ownership, generated history, local image storage, and persisted canvas formats.

- [x] Added `src/canvas/runtime/runCancellation.ts`.
- [x] Runtime cancellation now owns run ids, `AbortController` lifetime, active node aliases, abort helpers, abort-message normalization, and cleanup.
- [x] `CanvasRunContext` now carries optional `runId`, `signal`, `isCancelled`, and `throwIfCancelled`.
- [x] `canvasRunner.ts` now starts one cancellation record per canvas run.
- [x] `canvasRunner.ts` now attaches the target and currently executing node ids to the active cancellation record.
- [x] `canvasRunner.ts` now skips success/failure write-back after cancellation and always releases cancellation records in `finally`.
- [x] `WorkflowCanvas.tsx` now aborts runtime records from the stop button before applying `createCanvasManualStopPatch`.
- [x] Automatic image preview finalization now skips cancelled run results so late async completions cannot overwrite stopped preview/source nodes.
- [x] Text-generation calls now receive `context.signal`.
- [x] Image-generation calls now receive `context.signal`.
- [x] Agent and Codex Agent model calls now receive `context.signal`.
- [x] Meta-instruction planning and image-branch generation now receive `context.signal`.
- [x] `GenerateImageInput` now supports optional `signal`.
- [x] OpenAI-compatible image fetches and Gemini image fetches now combine provider timeout with optional external abort signals.
- [x] Codex sidecar turn/image waits and Codex asset fetches now accept optional abort signals while preserving default timeout behavior.
- [x] TypeScript check passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- [x] Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- [x] Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- [x] Knowledge and image-refine boundary scans still pass.
- [x] Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- [x] Browser smoke passed after reload: page title loaded as `牛肉丸AI画布`, 5 canvas nodes were visible, run/stop controls were visible, the image-preview stage rendered, the image-preview toolbar exposed 4 buttons, Prompt node copy/edit/download buttons were present, and no Vite error overlay was shown.
- [x] `git diff --check` reported only the known LF/CRLF working-copy warnings and no whitespace errors.
- [ ] Manual smoke remains required for stopping pending real text provider requests, OpenAI-compatible image requests, Gemini image requests, Codex sidecar image/Agent requests, and meta-instruction running/queued branches.

## Round 39 Verification Log

Date: 2026-06-04

Scope: Knowledge Base panel workflows. The round extracted panel workflow/model logic into `src/knowledge/panel/*` modules while preserving the existing panel UI layout, knowledge storage keys, `src/knowledge-base` compatibility layer, import/export formats, vector index behavior, canvas sync behavior, AI classification thresholds, and duplicate merge/keep semantics.

- [x] Added `src/knowledge/panel/knowledgePanelModel.ts`.
- [x] `knowledgePanelModel.ts` now owns knowledge type/domain/category/filter options.
- [x] `knowledgePanelModel.ts` now owns tag parsing, business metadata helpers, record domain/category detection, labels, preview text, empty draft creation, duplicate record ordering, and visible-record selection.
- [x] Added `src/knowledge/panel/knowledgePanelIngestion.ts`.
- [x] `knowledgePanelIngestion.ts` now owns ingestion decision labels, auto-apply checks, ingestion summaries, duplicate upload notices, and feed item creation.
- [x] Added `src/knowledge/panel/knowledgePanelClassificationWorkflow.ts`.
- [x] `knowledgePanelClassificationWorkflow.ts` now owns provider issue checks, classification progress shape, batch timeout, batch loop, high-confidence auto-apply, pending suggestion collection, and failure reporting.
- [x] Added `src/knowledge/panel/knowledgePanelWorkflows.ts`.
- [x] `knowledgePanelWorkflows.ts` now owns project library status/save wrappers, JSON import/export wrappers, vector index refresh/toast helpers, duplicate audit/merge/keep workflows, and canvas node/graph sync wrappers.
- [x] `KnowledgeBasePanel.tsx` now consumes the extracted modules for search/filter, library status/save/export/import, vector rebuild, AI classification, duplicate workflows, and canvas sync.
- [x] Current size checkpoint: `KnowledgeBasePanel.tsx` 1580 lines, `knowledgePanelModel.ts` 246 lines, `knowledgePanelClassificationWorkflow.ts` 170 lines, `knowledgePanelIngestion.ts` 80 lines, `knowledgePanelWorkflows.ts` 127 lines.
- [x] TypeScript check passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- [x] Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- [x] Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- [x] Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- [x] Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- [x] Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- [x] Browser smoke passed: 5 canvas nodes were visible, run/stop controls were visible, the Knowledge Base panel opened from the More menu, `.knowledge-panel` rendered, and the panel showed Agent library, project library, vector index, list, upload/feed, and keyword search UI without a Vite error overlay.
- [x] `git diff --check` reported only the known LF/CRLF working-copy warnings and no whitespace errors.
- [ ] Manual smoke remains required for keyword/tag search filters, duplicate upload/feed notices, AI classification stop behavior, vector rebuild status, JSON import/export compatibility, selected-node/full-graph sync, and duplicate audit merge/keep actions.

## Round 40 Verification Log

Date: 2026-06-04

Scope: image refine coordinator and fourth-stage closeout. The round split `ImageEditWorkspace.tsx` coordination into focused component-layer hooks while preserving image refine UI layout, provider generation flow, mask draft/snapshot structures, revision structures, local image asset persistence, workflow JSON export format, and node patch contracts.

- [x] Added `src/components/canvas/image-edit/useImageEditStageViewportSize.ts`.
- [x] Added `src/components/canvas/image-edit/useImageEditLayerController.ts`.
- [x] Added `src/components/canvas/image-edit/useImageEditMaskController.ts`.
- [x] Added `src/components/canvas/image-edit/useImageEditRevisionController.ts`.
- [x] Added `src/components/canvas/image-edit/useImageEditExportController.ts`.
- [x] Added `src/components/canvas/image-edit/useImageEditKeyboardShortcuts.ts`.
- [x] Added `src/components/canvas/image-edit/useImageEditAssetResolver.ts`.
- [x] Stage viewport sizing now lives outside `ImageEditWorkspace.tsx`.
- [x] Layer selection/visibility/lock/opacity/blend/rename/duplicate/move/transform/stage-drag logic now lives in the layer controller.
- [x] Mask paint draft, clear, snapshot save/restore/delete, invert, reset, and run-time snapshot creation now live in the mask controller.
- [x] Revision compare, rollback, use-result, and revision asset loading now live in the revision controller.
- [x] Visible composition download, flatten-to-layer, workflow JSON export, and export missing-asset checks now live in the export controller.
- [x] Keyboard shortcuts now live in `useImageEditKeyboardShortcuts`.
- [x] Cached asset lookup/hydration now lives in `useImageEditAssetResolver`.
- [x] Current size checkpoint: `ImageEditWorkspace.tsx` 894 lines, `useImageEditLayerController.ts` 256 lines, `useImageEditMaskController.ts` 199 lines, `useImageEditExportController.ts` 166 lines, `useImageEditRevisionController.ts` 160 lines.
- [x] TypeScript check passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- [x] Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- [x] Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- [x] Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- [x] Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- [x] Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- [x] Workspace function scan confirmed `ImageEditWorkspace.tsx` no longer declares local mask/revision/export/stage-pointer coordinator functions.
- [x] `git diff --check` reported only the known LF/CRLF working-copy warnings and no whitespace errors.
- [ ] Manual smoke remains required for opening image refine, layer drag/transform/keyboard nudging, mask paint/snapshot/invert, real provider refine runs, revision compare/rollback/use-result, composition download, flatten-to-layer, workflow JSON export, and uploaded-layer persistence.

## Round 41 Verification Log

Date: 2026-06-04

Scope: node UI pluginization 3. The round routed result, generator, and model-call selected controls through the node view registry while preserving the existing selected-control UI, generator settings, prompt mention editor, reference preview, generated output summary, and result prompt editing behavior.

- [x] Extended `CanvasNodeSelectedControlsSlots` with `renderResultControls` and `renderGeneratorControls`.
- [x] `imageResultNodeView`, `imageGeneratorNodeView`, and `modelCallNodeView` now expose selected controls through view routing.
- [x] `CanvasNodeCard.tsx` now renders `nodeViewSelectedControls` first and keeps old inline branches only as fallback paths.
- [x] Existing result selected controls were preserved behind `renderResultControls`.
- [x] Existing generator/model-call selected controls were preserved behind `renderGeneratorControls`.
- [x] Current size checkpoint: `CanvasNodeCard.tsx` 5627 lines, `types.ts` 78 lines, `ImageNodeViews.tsx` 27 lines.
- [x] TypeScript check passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- [x] Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- [x] Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- [x] Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- [x] Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- [x] Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- [ ] Browser smoke was not run in this turn because the in-app browser control tool was unavailable and the project does not include Playwright/Puppeteer dependencies.
- [ ] Manual smoke remains required for selecting result, generator, and model-call nodes, switching generator modes, editing prompts, changing model/ratio/size/count, opening reference previews, and running real provider-backed generation.

## Round 42 Verification Log

Date: 2026-06-04

Scope: node UI pluginization 4. The round moved reusable mode chips, result selected controls, and generator output summary into node-owned/shared UI modules while preserving existing behavior and persisted canvas data.

- [x] Added `src/components/canvas/nodes/shared/NodeModeChips.tsx`.
- [x] `NodeModeChips` now receives `onStopPointerDown` explicitly instead of relying on `CanvasNodeCard.tsx` local state.
- [x] Result selected controls now render from `imageResultNodeView.renderSelectedControls`.
- [x] Selected-control context now carries `onNextPhase` for node-owned next-phase feedback.
- [x] Removed the obsolete `renderResultControls` selected-control slot.
- [x] Added `src/components/canvas/nodes/views/image/GeneratedOutputSummary.tsx`.
- [x] Generator output summary now lives outside `CanvasNodeCard.tsx` and still opens the latest generated image through the same preview callback.
- [x] Current size checkpoint: `CanvasNodeCard.tsx` 5486 lines, `NodeModeChips.tsx` 91 lines, `GeneratedOutputSummary.tsx` 45 lines, `ImageNodeViews.tsx` 52 lines.
- [x] TypeScript check passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- [x] Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- [x] Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- [x] Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- [x] Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- [x] Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- [ ] Browser smoke was not run in this turn because the in-app browser control tool was unavailable and the project does not include Playwright/Puppeteer dependencies.
- [ ] Manual smoke remains required for result prompt editing, generator mode chips, text/reference mode switching, output summary preview, and real provider-backed generation.

## Round 43 Verification Log

Date: 2026-06-04

Scope: node UI pluginization 5. The round moved generator reference and text input preview display components into the image node view module while preserving asset preview rendering through a parent-owned render prop.

- [x] Added `src/components/canvas/nodes/views/image/GeneratorInputPreviews.tsx`.
- [x] `GeneratorReferencePreview` now lives outside `CanvasNodeCard.tsx`.
- [x] `GeneratorTextInputPreview` now lives outside `CanvasNodeCard.tsx`.
- [x] Reference image thumbnails still render through the existing `CanvasAssetPreview` path via `renderAssetPreview(assetId, alt)`.
- [x] Connected text preview excerpts now format through the moved `compactGeneratorTextInput` import in the new module.
- [x] Existing generator source row, reference hidden-count display, prompt mention editor, and asset preview click behavior were preserved.
- [x] Current size checkpoint: `CanvasNodeCard.tsx` 5421 lines, `GeneratorInputPreviews.tsx` 75 lines, `GeneratedOutputSummary.tsx` 45 lines, `ImageNodeViews.tsx` 52 lines.
- [x] TypeScript check passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- [x] Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- [x] Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- [x] Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- [x] Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- [x] Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- [ ] Browser smoke was not run in this turn because the in-app browser control tool was unavailable and the project does not include Playwright/Puppeteer dependencies.
- [ ] Manual smoke remains required for generator reference thumbnails, connected text previews, prompt mention selection/removal, and real generator runs with connected images/text.

## Round 44 Verification Log

Date: 2026-06-04

Scope: generator mention editor split. The round moved the @ reference-image mention editor out of `CanvasNodeCard.tsx` while keeping asset loading and asset preview rendering parent-owned through explicit props.

- [x] Added `src/components/canvas/nodes/views/image/GeneratorPromptMentionEditor.tsx`.
- [x] `GeneratorPromptMentionEditor` no longer lives inside `CanvasNodeCard.tsx`.
- [x] Mention-only helper logic for label normalization, cursor range detection, token removal, and option creation moved with the editor.
- [x] Parent component passes `loadReferenceAsset` so thumbnail/full asset fallback behavior is preserved.
- [x] Parent component passes `renderAssetPreview` so selected chips and mention-menu thumbnails still render through `CanvasAssetPreview`.
- [x] Parent component passes `onStopPointerDown` so mention editor controls still block canvas drag/select.
- [x] Current size checkpoint: `CanvasNodeCard.tsx` 5088 lines, `GeneratorPromptMentionEditor.tsx` 366 lines, `GeneratorInputPreviews.tsx` 75 lines, `GeneratedOutputSummary.tsx` 45 lines.
- [x] TypeScript check passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- [x] Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- [x] Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- [x] Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- [x] Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- [x] Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- [ ] Browser smoke was not run in this turn because the in-app browser control tool was unavailable and the project does not include Playwright/Puppeteer dependencies.
- [ ] Manual smoke remains required for typing `@`, keyboard selecting a reference image, removing selected mentions, and verifying `referencedAssetIds` persist through generator runs.

## Round 45 Verification Log

Date: 2026-06-04

Scope: generator toolbar controls split. The round moved low-risk generator toolbar pieces into image node view modules while leaving mode/model/aspect-ratio/provider branches in `CanvasNodeCard.tsx` for a later focused pass.

- [x] Added `src/components/canvas/nodes/views/image/GeneratorToolbarControls.tsx`.
- [x] `GeneratorCountSelect` now owns the image count selector UI.
- [x] `GeneratorOutputMetrics` now owns target dimensions and credit/quota display UI.
- [x] `GeneratorSubmitButton` now owns generator run button UI, loading icon, disabled/running state, and title selection.
- [x] Count patching still calls `patchConfig({ count })` from the parent.
- [x] Pointer blocking still flows through `onStopPointerDown`.
- [x] Current size checkpoint: `CanvasNodeCard.tsx` 5079 lines, `GeneratorToolbarControls.tsx` 94 lines, `GeneratorPromptMentionEditor.tsx` 366 lines, `GeneratorInputPreviews.tsx` 75 lines.
- [x] TypeScript check passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- [x] Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- [x] Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- [x] Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- [x] Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- [x] Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- [ ] Browser smoke was not run in this turn because the in-app browser control tool was unavailable and the project does not include Playwright/Puppeteer dependencies.
- [ ] Manual smoke remains required for count changes, credit/quota display, disabled generate state, running generate state, and real generator runs.

## Round 46 Verification Log

Date: 2026-06-04

Scope: generator toolbar selector split. The round moved generator mode, Codex backend, aspect-ratio, and image-size selector UI into the image node view toolbar module while leaving generation rules and config patching parent-owned.

- [x] Added `GeneratorModeSelect` to `src/components/canvas/nodes/views/image/GeneratorToolbarControls.tsx`.
- [x] Added `GeneratorCodexBackendSelect` to `src/components/canvas/nodes/views/image/GeneratorToolbarControls.tsx`.
- [x] Added `GeneratorAspectRatioSelect` to `src/components/canvas/nodes/views/image/GeneratorToolbarControls.tsx`.
- [x] Added `GeneratorImageSizeSelect` to `src/components/canvas/nodes/views/image/GeneratorToolbarControls.tsx`.
- [x] `CanvasNodeCard.tsx` now uses extracted selector components for mode, Codex backend, aspect ratio, and image size.
- [x] Parent-owned behavior remains in `CanvasNodeCard.tsx`: text provider fallback, image provider fallback, next-phase toasts, Codex backend config patching, GPT Image API size normalization, aspect-ratio patching, and image-size patching.
- [x] Pointer blocking still flows through `onStopPointerDown`.
- [x] Current size checkpoint: `CanvasNodeCard.tsx` 5039 lines, `GeneratorToolbarControls.tsx` 243 lines, `GeneratorPromptMentionEditor.tsx` 366 lines, `GeneratorInputPreviews.tsx` 75 lines.
- [x] TypeScript check passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- [x] Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- [x] Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- [x] Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- [x] Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- [x] Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- [x] `git diff --check` reported only the known LF/CRLF working-copy warnings and no whitespace errors.
- [ ] Browser smoke was not run in this turn because the in-app browser control tool was unavailable.
- [ ] Manual smoke remains required for generator mode switching, video/audio/Agent next-phase toasts, Codex backend switching, aspect-ratio and image-size changes, text/image model pickers, and real provider-backed generation.

## Round 47 Verification Log

Date: 2026-06-04

Scope: canvas UI design-system pass 1. The round introduced a generic select-shell primitive and migrated the generator toolbar select controls onto it without changing generation behavior.

- [x] Added `src/components/canvas/ui/CanvasSelectShell.tsx`.
- [x] `CanvasSelectShell` owns value display, chevron rendering, native select rendering, option mapping, disabled option support, and pointer-down forwarding.
- [x] `CanvasSelectShell` uses the generic `canvas-ui-select-shell` class and does not hard-code generator-specific styling classes.
- [x] Exported `CanvasSelectShell`, `CanvasSelectShellProps`, and `CanvasSelectShellOption` from `src/components/canvas/ui/index.ts`.
- [x] `GeneratorModeSelect` now renders through `CanvasSelectShell`.
- [x] `GeneratorCodexBackendSelect` now renders through `CanvasSelectShell`.
- [x] `GeneratorAspectRatioSelect` now renders through `CanvasSelectShell`.
- [x] `GeneratorImageSizeSelect` now renders through `CanvasSelectShell`.
- [x] `GeneratorCountSelect` now renders through `CanvasSelectShell`.
- [x] Existing `generator-select-shell` classes remain on the generator callers, preserving current CSS and light-theme overrides.
- [x] Parent-owned generation behavior remains unchanged in `CanvasNodeCard.tsx`.
- [x] Current size checkpoint: `CanvasNodeCard.tsx` 5039 lines, `GeneratorToolbarControls.tsx` 220 lines, `CanvasSelectShell.tsx` 63 lines.
- [x] TypeScript check passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- [x] Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- [x] Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- [x] Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- [x] Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- [x] Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- [x] `git diff --check` reported only the known LF/CRLF working-copy warnings and no whitespace errors.
- [ ] Browser smoke was not run in this turn because the in-app browser control tool was unavailable.
- [ ] Manual smoke remains required for toolbar select layout, mode/backend/ratio/size/count switching, pointer blocking, and real provider-backed generation.

## Round 48 Verification Log

Date: 2026-06-04

Scope: canvas UI design-system pass 2. The round applied `CanvasSelectShell` to the meta-instruction/ecommerce poster image parameter controls while preserving the existing workflow behavior and styling classes.

- [x] Imported `CanvasSelectShell` into `src/components/canvas/CanvasNodeCard.tsx`.
- [x] Meta-instruction image aspect-ratio select now renders through `CanvasSelectShell`.
- [x] Meta-instruction image-size select now renders through `CanvasSelectShell`.
- [x] Meta-instruction branch-count select now renders through `CanvasSelectShell`.
- [x] Existing `generator-select-shell`, `meta-instruction-image-ratio`, `meta-instruction-image-size`, and `meta-instruction-count` classes were preserved on the callers.
- [x] The image-size control still renders the compact dimension label through `meta-instruction-size-copy`.
- [x] Existing `patchMetaInstructionImageSettings` calls remain parent-owned in `CanvasNodeCard.tsx`.
- [x] Model picker menus and unrelated settings selects were intentionally left outside this round.
- [x] Current size checkpoint: `CanvasNodeCard.tsx` 5025 lines, `CanvasSelectShell.tsx` 63 lines, `GeneratorToolbarControls.tsx` 220 lines.
- [x] TypeScript check passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- [x] Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- [x] Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- [x] Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- [x] Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- [x] Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- [x] `git diff --check` reported only the known LF/CRLF working-copy warnings and no whitespace errors.
- [ ] Browser smoke was not run in this turn because the in-app browser control tool was unavailable.
- [ ] Manual smoke remains required for meta-instruction parameter layout, ratio/size/count changes, compact size text, pointer blocking, and a real meta-instruction run.

## Round 49 Verification Log

Date: 2026-06-04

Scope: fifth-stage regression closeout. This round did not intentionally change business code. It re-ran the stage verification gates, recorded the current large-file baseline, summarized fifth-stage outcomes, and documented the remaining manual smoke paths before any sixth-stage work.

- [x] Fifth-stage outcome summary added to `docs/plans/2026-06-03-canvas-deep-refactor.md`.
- [x] Current large-file checkpoint recorded: `WorkflowCanvas.tsx` 5221 lines, `CanvasNodeCard.tsx` 5025 lines, `ImageEditWorkspace.tsx` 894 lines, `KnowledgeBasePanel.tsx` 1580 lines, `nodeRegistry.ts` 872 lines.
- [x] Recorded fifth-stage preserved contracts: graph data, node type strings, port ids, provider ownership, generation config shape, localStorage/IndexedDB data, image-refine asset structures, and knowledge storage contracts.
- [x] Recorded remaining risks: large `WorkflowCanvas.tsx`/`CanvasNodeCard.tsx`, custom model picker menu triggers, meta-instruction panel still in the parent card, broad `nodeRegistry.ts`, unavailable browser smoke, known Vite chunk-size warning, and required manual provider-backed smoke.
- [x] Recommendation recorded: pause broad refactor after Round 49 and run manual user-path smoke before starting a sixth stage.
- [x] Suggested sixth-stage priorities recorded: model picker menu primitive, meta-instruction panel extraction, node registry family split, browser regression automation, and bundle/code-splitting.
- [x] TypeScript check passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- [x] Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- [x] Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- [x] Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- [x] Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- [x] Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- [x] `git diff --check` reported only the known LF/CRLF working-copy warnings and no whitespace errors.
- [ ] Browser smoke was not run in this turn because the in-app browser control tool was unavailable.
- [ ] Manual smoke remains required for prompt/model-call/result/generator/Agent/image-preview/ecommerce poster nodes, generator controls, prompt mentions, meta-instruction runs, image refine workflows, Knowledge Base workflows, and manual stop/cancel paths.

## Round 50 Verification Log

Date: 2026-06-04

Scope: sixth-stage baseline smoke and image-preview action stability. The round adds fixed HUD shortcuts for selected image-preview retouch/download so these actions remain reachable when the selected node toolbar is near a viewport edge.

- [x] Added `精修所选图片` and `下载所选图片` icon actions to `src/components/canvas/CanvasHud.tsx`.
- [x] The HUD retouch shortcut calls the existing image-edit entry path instead of duplicating image-refine logic.
- [x] The HUD download shortcut calls the existing image asset download path instead of duplicating asset lookup or download naming.
- [x] Added selected-image-preview derived action state in `src/components/WorkflowCanvas.tsx`.
- [x] HUD retouch is disabled when no selected image-preview node has local editable assets.
- [x] HUD download is disabled when no selected image-preview node has local downloadable assets.
- [x] Existing selected image-preview hide, collapse, restore, node toolbar retouch/download, and delete actions were preserved.
- [x] Adjusted selected-node mini HUD width in `src/styles/canvasMiro.css` for the additional image actions.
- [x] TypeScript check passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- [x] Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- [x] Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- [x] Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- [x] Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- [x] Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- [x] In-app browser smoke passed: page title loaded, console error count was 0, 5 canvas nodes were visible, selected-image HUD retouch/download buttons were visible and enabled, HUD retouch opened image-refine workspace, and HUD download clicked without a front-end error.
- [x] `git diff --check` reported only the known LF/CRLF working-copy warnings and no whitespace errors.
- [ ] Manual smoke remains required for real system downloads and full image-refine edit/export/provider-backed runs.

## Round 32 Verification Log

Date: 2026-06-04

Scope: fourth-stage baseline. The round starts the fourth-stage plan and records the current architecture, file sizes, high-risk areas, preserved contracts, and verification gates before deeper `WorkflowCanvas.tsx` and `CanvasNodeCard.tsx` extraction begins. No product behavior was intentionally changed.

- [x] Added `docs/plans/2026-06-04-canvas-fourth-stage-architecture.md`.
- [x] Fourth-stage order documented: baseline, workflow shell split, node UI pluginization, runtime input/cancel contracts, knowledge/image-refine thinning, closeout verification.
- [x] Round 32-40 plan documented with intended outcomes for each round.
- [x] Current large-file checkpoint recorded: `WorkflowCanvas.tsx` 4964 lines, `CanvasNodeCard.tsx` 5268 lines, `ImageEditWorkspace.tsx` 1330 lines, `KnowledgeBasePanel.tsx` 1814 lines, `nodeRegistry.ts` 848 lines.
- [x] Preserved contracts documented: no graph migration, no node type/port migration, no storage key migration, no provider ownership migration, no `src/knowledge-base` bypass, no old workflow deletion.
- [x] TypeScript check passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- [x] Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- [x] Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- [x] Knowledge and image-refine boundary scans still pass.
- [x] Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- [x] Browser smoke passed after reload: page title loaded as `牛肉丸AI画布`, console error count was 0, 5 canvas nodes were visible, run/stop controls were visible, and the image-preview toolbar exposed 4 buttons.
- [ ] Manual smoke remains required before release for provider-backed generation, image refine mask/revision flows, file import/export, real browser downloads, and Agent knowledge runs.
