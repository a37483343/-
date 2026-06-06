# Canvas Deep Refactor Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Deeply refactor the current AI node canvas without removing or weakening any existing canvas feature.

**Architecture:** Keep the node canvas as the product core, then move behavior out of `WorkflowCanvas.tsx` and `workflowStore.ts` into feature-owned modules. Persistent project/graph data stays compatible while new feature modules consume a command layer and narrow facades instead of directly mutating legacy store state.

**Tech Stack:** React 19, TypeScript, Vite, Zustand, localStorage/IndexedDB-compatible local persistence.

---

## Non-Negotiable Preservation Rules

- Preserve every current node type: `prompt`, `ecommerce-poster`, `model-call`, `result`, `text-organize`, `media-prompt`, `api`, `text`, `image`, `video`, `audio`, `agent`, `generator`.
- Preserve current graph data fields in `CanvasNodeData`, `CanvasEdgeData`, `CanvasGenerationConfig`, `CanvasImageEditState`, and agent config.
- Preserve local project compatibility. New modules may wrap legacy persistence, but must not require users to discard existing local data.
- Preserve current knowledge-base behavior: import, search, ingestion, classification, vector index fallback, context building, feedback, memories, templates, and canvas sync.
- Preserve image refine behavior: layers, transforms, mask snapshots, generation, revision compare, rollback, export, and result write-back.
- Do not delete old director/storyboard code as part of this feature refactor.

## Phase 1: Feature Freeze And Smoke Gates

**Files:**
- Create: `docs/qa/canvas-feature-freeze-checklist.md`
- Modify only if needed: `docs/canvas-architecture.md`

**Steps:**
1. Create a user-visible feature checklist for the current canvas.
2. Add an internal behavior checklist for graph, storage, execution, knowledge, and image refine links.
3. Add smoke scenarios that can be executed manually after every refactor batch.
4. Run TypeScript check before moving into code refactors.

**Verification:**
- `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`
- Manual check: the checklist covers all current high-level canvas domains before code movement starts.

## Phase 2: Command Layer And Compatibility Boundary

**Files:**
- Modify: `src/canvas/core/CanvasCommandBus.ts`
- Modify: `src/canvas/hooks/useCanvasCommands.ts`
- Add: `src/canvas/commands/graphCommands.ts`
- Add: `src/canvas/commands/viewportCommands.ts`
- Add: `src/canvas/commands/preferenceCommands.ts`

**Steps:**
1. Move existing graph commands out of `CanvasCommandBus.ts`.
2. Add viewport and canvas preference commands that wrap legacy `workflowStore` actions.
3. Keep `useCanvasCommands()` as the public hook for component usage.
4. Replace simple direct store writes in `WorkflowCanvas.tsx` with commands where low risk.

**Verification:**
- TypeScript check passes.
- Smoke: add node, move node, connect nodes, zoom, fit canvas, toggle minimap.

## Phase 3: Main Canvas Feature Split

**Files:**
- Add: `src/canvas/features/viewport/*`
- Add: `src/canvas/features/selection/*`
- Add: `src/canvas/features/connection/*`
- Add: `src/canvas/features/clipboard/*`
- Add: `src/canvas/features/image-preview/*`
- Modify: `src/components/WorkflowCanvas.tsx`

**Steps:**
1. Move pure viewport geometry helpers first.
2. Move clipboard copy/paste logic into a feature hook.
3. Move selection and alignment logic into feature modules.
4. Move connection draft/edge-cut logic into feature modules.
5. Keep `WorkflowCanvas.tsx` as the shell while props are still being untangled.

**Verification:**
- TypeScript check passes after each feature extraction.
- Smoke: drag, resize, lasso select, copy/paste, delete, connect, edge cut, context menu.

## Phase 4: Knowledge Architecture

**Files:**
- Add: `src/knowledge/domain/*`
- Add: `src/knowledge/storage/*`
- Add: `src/knowledge/ingestion/*`
- Add: `src/knowledge/retrieval/*`
- Add: `src/knowledge/context/*`
- Add: `src/knowledge/classification/*`
- Add: `src/knowledge/library/*`
- Add: `src/knowledge/canvas/*`
- Add: `src/knowledge/ui/*`
- Keep compatibility exports under: `src/knowledge-base/*`

**Steps:**
1. Move pure types and tag/category rules into `domain`.
2. Move local persistence into `storage`, preserving old storage keys.
3. Move search/vector fallback into `retrieval`.
4. Move agent context budget/building into `context`.
5. Move panel UI into smaller `ui` components.
6. Make old `knowledge-base` modules re-export or delegate during transition.

**Verification:**
- TypeScript check passes.
- Smoke: add knowledge, import file, search, classify, rebuild vector index, sync selected/all canvas nodes, agent context uses knowledge.

## Phase 5: Image Refine Architecture

**Files:**
- Add: `src/canvas/features/image-refine/domain/*`
- Add: `src/canvas/features/image-refine/services/*`
- Add: `src/canvas/features/image-refine/hooks/*`
- Add: `src/canvas/features/image-refine/ui/*`
- Modify: `src/components/canvas/image-edit/ImageEditWorkspace.tsx`
- Keep compatibility wrappers under: `src/components/canvas/image-edit/*`

**Steps:**
1. Move layer and transform state mutations into a reducer/domain module.
2. Move mask snapshot operations into a mask module.
3. Move revision compare/rollback/use-result operations into a revision module.
4. Move generation and asset composition into services.
5. Split stage, layer panel, property panel, prompt bar, mask panel, and revision panel.
6. Keep existing `ImageEditWorkspace` export until all imports are migrated.

**Verification:**
- TypeScript check passes.
- Smoke: open refine, add layer, adjust transform, paint mask, invert/save/restore mask, generate edit, compare revision, rollback, set result as output, export.

## Phase 6: Final Verification

**Files:**
- Update: `docs/qa/canvas-feature-freeze-checklist.md`

**Steps:**
1. Run TypeScript check.
2. Start local app.
3. Execute smoke checklist.
4. Record any deferred risks separately instead of hiding them in code.

**Verification:**
- `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`
- Manual smoke checklist completed.

---

## Round 13 Closure Notes

Date: 2026-06-04

This refactor has completed the first deep architecture pass through round 13. The current implementation keeps the free-form node canvas as the product path and preserves compatibility with local project storage, image asset IndexedDB records, and existing knowledge-base storage.

### Current Module Ownership

| Area | Current Owner Modules | Notes |
| --- | --- | --- |
| App shell and project switching | `src/main.tsx`, `src/App.tsx` | Still the product entry path. |
| Main canvas shell | `src/components/WorkflowCanvas.tsx` | Still large, but interaction and helper logic has started moving into `src/canvas/features/*` and command modules. |
| Canvas commands | `src/canvas/commands/*`, `src/canvas/core/CanvasCommandBus.ts`, `src/canvas/hooks/useCanvasCommands.ts` | Command layer wraps graph, viewport, and preference actions. |
| Canvas feature helpers | `src/canvas/features/viewport`, `selection`, `connection`, `clipboard`, `execution`, `image-preview`, `assets` | Pure or focused feature logic extracted from the main canvas path. |
| Knowledge facade | `src/knowledge/*` | External callers should use these facades. `src/knowledge-base/*` remains a compatibility implementation layer. |
| Image refine public boundary | `src/canvas/features/image-refine/index.ts` | UI components should import through this public boundary instead of reaching into `domain/*` and `services/*` directly. |
| Image refine domain | `src/canvas/features/image-refine/domain/*` | State transitions for layers, masks, revisions, run results, asset references, provider selection, stage geometry, and history. |
| Image refine services | `src/canvas/features/image-refine/services/*` | Layer composition, mask canvas operations, generation request preparation, generated asset persistence, export payloads, and provider capabilities. |
| Image refine UI compatibility components | `src/components/canvas/image-edit/*` | Existing import path preserved. `ImageEditWorkspace.tsx` remains the workspace container while UI panels are split. |

### Image Refine Round 5-12 Result

- Provider/model selection, stage geometry, export helpers, generation result parsing, layer operations, mask operations, revision operations, export payload assembly, run preparation, run asset persistence, and run result patch building are now outside `ImageEditWorkspace.tsx`.
- `ImageEditWorkspace.tsx` dropped from roughly 2024 lines before this sequence to roughly 1602 lines after round 12.
- The workspace imports image-refine behavior through `src/canvas/features/image-refine/index.ts`, reducing coupling to internal file layout.
- UI split started with `ImageEditWorkspaceHeader`, `ImageEditStageToolbar`, `ImageEditMaskManager`, and `ImageEditRevisionManager`.

### Knowledge Round 4-12 Result

- Product-facing knowledge calls now route through `src/knowledge/*` facades.
- `src/knowledge-base/*` is still intentionally present and should not be deleted during feature work. It preserves storage keys and implementation compatibility.
- Boundary scan after round 12 found no business external `knowledge-base/` imports outside `src/knowledge/*` compatibility facades.

### Compatibility Decisions

- `CanvasNodeData`, `CanvasEdgeData`, `CanvasGenerationConfig`, `CanvasImageEditState`, and image asset record shapes were not migrated or renamed.
- Existing localStorage and IndexedDB data remains the source of truth.
- Image providers remain in `workflowStore.imageProviders`; text providers remain in `apiStore`.
- Old director/storyboard files were not deleted as part of this refactor.

### Deferred Risks

- `WorkflowCanvas.tsx` is still a large shell and should continue to shrink only through feature-specific, typechecked passes.
- `ImageEditWorkspace.tsx` is smaller and the stage rendering has started moving out, but it still owns the high-risk stage pointer and mask orchestration.
- Full manual smoke testing requires an interactive browser session. Automated checks passed in round 13, but manual end-to-end operation should still be executed before a release checkpoint.

### Round 13 Verification Record

- TypeScript: `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`
- Local app health: `http://127.0.0.1:5175` returned HTTP 200.
- Image refine boundary scan: component layer no longer imports `canvas/features/image-refine/domain/*` or `services/*` directly.
- Knowledge boundary scan: no external `knowledge-base/` implementation imports outside `src/knowledge/*` compatibility facades.
- Whitespace: `git diff --check` reported only known LF/CRLF warnings on touched files.

---

## Second-Stage Plan: Rounds 14-21

The second stage keeps the round 13 architecture boundaries intact and moves from broad refactor closure into regression baselining, high-risk workspace extraction, and remaining large-component splits.

| Round | Focus | Intended Outcome |
| --- | --- | --- |
| 14 | Feature-freeze regression baseline | Record automated gates, verify app health, confirm architecture boundaries still hold, and keep manual smoke gaps explicit. |
| 15 | Image refine stage extraction | Split the stage viewport, layer rendering, compare view, and mask overlay from `ImageEditWorkspace.tsx` without changing pointer behavior. |
| 16 | Image refine panels and sidebar cleanup | Separate layer, property, export, and status panels so `ImageEditWorkspace.tsx` remains a coordinator. |
| 17 | `WorkflowCanvas.tsx` shell split, pass 1 | Extract topbar, project import/export, image import, preview modal, and global floating UI before touching core graph behavior. |
| 18 | Canvas interaction module split | Move selection, keyboard, drag, lasso, connection, edge-cut, delete, and copy/paste orchestration into feature hooks/modules. |
| 19 | Node UI component ownership | Split `CanvasNodeCard.tsx` by node family and make implemented quick actions real while keeping future actions clearly marked. |
| 20 | Knowledge second architecture pass | Continue separating knowledge domain, retrieval, context building, storage compatibility, and UI panels behind `src/knowledge/*`. |
| 21 | Full regression and architecture closeout | Re-run automated checks, execute manual smoke scenarios, document deferred risks, and decide whether a third stage is needed. |

## Round 14 Baseline Notes

Date: 2026-06-04

Round 14 did not move business logic. It established the second-stage verification baseline after round 13 and after the small image-preview toolbar fixes.

### Verification

- TypeScript passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`.
- Local app health check returned HTTP 200 at `http://127.0.0.1:5175`.
- Image refine boundary scan still found no UI imports of internal `domain/*` or `services/*` modules.
- Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- `ImageEditWorkspace.tsx` remains at 1602 lines.
- `WorkflowCanvas.tsx` is currently 5722 lines and remains the main second-stage large-component target.
- `CanvasNodeCard.tsx` is currently 5587 lines and remains the main node-UI split target.
- `git diff --check` reported only known LF/CRLF warnings on touched files.

### Follow-Up Risks

- Manual smoke testing is still required for real pointer/mask behavior, node CRUD, canvas gestures, and provider-backed generation.
- The production build still reports Vite chunk-size warnings. This should be handled as a later performance/code-splitting pass, not mixed into stage extraction.

## Round 15 Stage Extraction Notes

Date: 2026-06-04

Round 15 completed the first image-refine stage extraction pass.

### Changes

- Added `src/components/canvas/image-edit/ImageEditStageView.tsx`.
- Moved stage toolbar wiring, compact transform panel placement, stage viewport rendering, compare rendering, mask overlay rendering, layer image rendering, transform selection box rendering, stage badge rendering, and result history strip rendering out of `ImageEditWorkspace.tsx`.
- Kept pointer capture, layer drag math, transform mutations, mask data updates, revision compare state, and output patching in `ImageEditWorkspace.tsx`.
- Kept image-refine UI imports behind the public `src/canvas/features/image-refine` boundary.

### Size Result

- `ImageEditWorkspace.tsx`: 1602 lines -> 1460 lines.
- `ImageEditStageView.tsx`: 298 lines.

### Verification

- TypeScript passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`.
- Local app health check returned HTTP 200 at `http://127.0.0.1:5175`.
- In-app browser opened the local app and reported title `牛肉丸AI画布`.
- Browser console error log was empty after load.
- Image refine boundary scan found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.

### Remaining Manual Smoke

- Open image refine from a real image node.
- Drag an unlocked layer on the stage.
- Use the compare slider.
- Draw, hide/show, save, restore, invert, and clear a mask.
- Select a result history item and set it as node output.

## Round 16 Property Panel Notes

Date: 2026-06-04

Round 16 completed the first image-refine property/sidebar cleanup pass.

### Changes

- Added `src/components/canvas/image-edit/ImageEditPropertyPanel.tsx`.
- Moved the right-side property panel shell out of `ImageEditWorkspace.tsx`.
- Moved mask manager composition, revision manager composition, transform-control placement, provider capability display, history stack display, layer metadata, shortcut text, and output/asset labels into the property panel component.
- Kept mask mutations, revision compare/rollback/use-result operations, transform control creation, provider capability computation, and node output patching in `ImageEditWorkspace.tsx`.

### Size Result

- `ImageEditWorkspace.tsx`: 1460 lines -> 1416 lines.
- `ImageEditPropertyPanel.tsx`: 158 lines.

### Verification

- TypeScript passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`.
- Local app health check returned HTTP 200 at `http://127.0.0.1:5175`.
- In-app browser opened the local app and reported title `牛肉丸AI画布`.
- Browser console error log was empty after load.
- Image refine boundary scan still passed.
- Knowledge boundary scan still passed.

### Remaining Manual Smoke

- Open image refine from a real image node and confirm the right-side property panel renders.
- Use right-panel mask show/hide, save, invert, clear, restore, and delete actions.
- Use revision compare, rollback, and use-result actions from the panel.
- Confirm transform sliders still update the active layer from both compact and property panel placements.

## Round 17 Workflow Shell Split Notes

Date: 2026-06-04

Round 17 completed the first low-risk `WorkflowCanvas.tsx` shell split pass.

### Changes

- Added `src/components/canvas/CanvasContextMenus.tsx`.
- Moved the create/context menu, menu item renderer, connection action menu, and connection action menu state/type boundary out of `WorkflowCanvas.tsx`.
- Added `src/components/canvas/CanvasDialogs.tsx`.
- Moved the one-click cleanup dialog and Codex missing-aspect-ratio choice dialog out of `WorkflowCanvas.tsx`.
- Kept node creation, image import, paste, fit-screen, connection follow-up node creation, cleanup execution, and Codex aspect-ratio promise resolution in `WorkflowCanvas.tsx`.

### Size Result

- `WorkflowCanvas.tsx`: 5722 lines at the round 14 baseline -> 5484 lines.
- `CanvasContextMenus.tsx`: 146 lines.
- `CanvasDialogs.tsx`: 166 lines.

### Verification

- TypeScript passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`.
- Local app health check returned HTTP 200 at `http://127.0.0.1:5175`.
- Image refine boundary scan still passed.
- Knowledge boundary scan still passed.

### Remaining Manual Smoke

- Right-click create menu: upload, text, ecommerce poster, image preview, image generation, video, agent, fit-screen, and paste.
- Connection action menu: create follow-up text, image, video, and agent nodes from an output handle.
- Cleanup dialog: Escape, backdrop cancel, cancel button, and confirm.
- Codex aspect-ratio dialog: Escape, backdrop cancel, cancel button, default highlight, and ratio selection.

## Round 18 Interaction Split Notes

Date: 2026-06-04

Round 18 completed the first low-risk canvas interaction extraction pass.

### Changes

- Added `src/canvas/features/interaction/canvasInteractionTargets.ts`.
- Moved pointer coalescing, interactive-target hit testing, double-click blocking rules, and point-inside-node hit testing out of `WorkflowCanvas.tsx`.
- Added `src/canvas/features/connection/useCanvasEdgeCutAction.ts`.
- Moved edge-cut action state, hover state synchronization, hide timer cleanup, and edge deletion action into a focused connection hook.
- Kept node drag, resize, pan, lasso selection completion, connection completion, clipboard graph copy/paste, and image paste orchestration in `WorkflowCanvas.tsx`.

### Size Result

- `WorkflowCanvas.tsx`: 5484 lines after round 17 -> 5402 lines.
- `canvasInteractionTargets.ts`: 69 lines.
- `useCanvasEdgeCutAction.ts`: 106 lines.

### Verification

- TypeScript passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`.
- Image refine boundary scan still passed.
- Knowledge boundary scan still passed.

### Remaining Manual Smoke

- Edge-cut action appears on hover, stays while active, hides after leaving, and deletes the selected edge.
- Wheel zoom still ignores controls and menus but works on empty canvas.
- Double-click create menu opens only on empty canvas.
- Lasso selection and node drag still respect blocked targets such as controls, resize handles, and connection handles.

## Round 19 Node UI Ownership Notes

Date: 2026-06-04

Round 19 completed the first node-family UI ownership pass for image-preview node quick actions.

### Changes

- Added `src/components/canvas/nodes/image-preview/ImagePreviewNodeToolbar.tsx`.
- Moved the image-preview quick toolbar and its action definitions out of `CanvasNodeCard.tsx`.
- Typed image-preview toolbar actions as `retouch | grid | split | download` so future actions stay explicit.
- Kept `download` wired to the real `onDownloadImage` path.
- Kept `grid` and `split` clearly marked as planned actions.
- Replaced duplicate local image-preview helper functions in `CanvasNodeCard.tsx` with imports from `src/canvas/features/image-preview/imagePreviewState.ts`.

### Size Result

- `CanvasNodeCard.tsx`: 5652 lines -> 5596 lines.
- `ImagePreviewNodeToolbar.tsx`: 59 lines.

### Verification

- TypeScript passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`.
- Image refine boundary scan still passed.
- Knowledge boundary scan still passed.
- Removed old inline toolbar symbols from `CanvasNodeCard.tsx`.

### Remaining Manual Smoke

- Select an image-preview node and confirm the toolbar still renders in the right place.
- Confirm toolbar download downloads the current preview image.
- Confirm toolbar retouch opens image refine.
- Confirm grid and split still show planned-action feedback.

## Round 20 Knowledge Architecture Notes

Date: 2026-06-04

Round 20 completed the second knowledge architecture pass by adding a UI-facing panel facade.

### Changes

- Added `src/knowledge/panel/knowledgePanelServices.ts`.
- Routed `KnowledgeBasePanel.tsx` through the panel facade for storage, retrieval, ingestion, library sync, classification, memory, feedback, workflow templates, and tag helpers.
- Kept `src/knowledge-base/*` in place as the compatibility implementation layer.
- Did not change knowledge storage keys, record shapes, vector index data, import formats, or panel behavior.

### Size Result

- `KnowledgeBasePanel.tsx`: 1947 lines -> 1940 lines.
- `knowledgePanelServices.ts`: 74 lines.

### Verification

- TypeScript passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`.
- Knowledge boundary scan still found no external `knowledge-base/` imports outside `src/knowledge/*`.
- Image refine boundary scan still passed.

### Remaining Manual Smoke

- Existing records load, search, filter, create, edit, and delete.
- Canvas node sync and full canvas graph sync still write expected records.
- JSON import/export and source-file import still work.
- Duplicate audit, keep/merge actions, and AI classification still work.
- Vector index status/rebuild still works with an embedding provider and falls back when unavailable.
- Memory, quality feedback, and workflow template import actions still work.

## Round 21 Second-Stage Closeout

Date: 2026-06-04

Round 21 closed the second-stage architecture pass with automated regression gates and residual-risk documentation.

### Automated Verification

- TypeScript passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`.
- Local app health check returned HTTP 200 at `http://127.0.0.1:5175`.
- Knowledge boundary scan still found no external `knowledge-base/` imports outside `src/knowledge/*`.
- Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- Moved-symbol scan found no old inline menu, image-preview toolbar, or edge-cut helper names in the large shell files.
- `git diff --check` reported only known LF/CRLF warnings.

### Architecture Result

- `WorkflowCanvas.tsx`: 5722 lines at the round 14 baseline -> 5402 lines.
- `ImageEditWorkspace.tsx`: 1602 lines at the round 14 baseline -> 1416 lines.
- `CanvasNodeCard.tsx`: 5652 lines after round 19 -> 5596 lines.
- `KnowledgeBasePanel.tsx`: 1947 lines before the panel facade -> 1940 lines.
- New canvas UI/interaction boundaries now exist for context menus, dialogs, edge-cut actions, interaction target helpers, image-preview toolbar, image-refine stage view, and image-refine property panel.
- New knowledge UI boundary exists at `src/knowledge/panel/knowledgePanelServices.ts`.

### Residual Risks

- `WorkflowCanvas.tsx` still owns the high-risk drag, resize, lasso, pan, connection completion, clipboard graph copy/paste, and image paste orchestration.
- `CanvasNodeCard.tsx` still owns most node-family rendering and provider configuration UI.
- `ImageEditWorkspace.tsx` is smaller but still owns pointer/mask mutation orchestration.
- `KnowledgeBasePanel.tsx` is now behind a facade but still contains a large amount of panel state and workflow logic.
- Provider-backed generation, file system/library sync, clipboard reads, drag gestures, and mask painting require hands-on browser smoke testing.
- The production build still has the known Vite chunk-size warning.

### Third-Stage Recommendation

Proceed with a third stage, but do not start with deep runtime surgery. The safer order is:

1. Build the canvas UI design-system foundation.
2. Split node UI and behavior by node family.
3. Tighten runtime and execution contracts after node ownership is clearer.
4. Close the stage with manual smoke notes and automated gates.

The detailed third-stage architecture plan now lives in `docs/plans/2026-06-04-canvas-third-stage-architecture.md`.

## Third-Stage Plan: Rounds 22-31

The third stage keeps all current canvas functionality and avoids persisted-data migration. It is a long-term architecture cleanup stage, not a product rewrite.

| Round | Focus | Intended Outcome |
| --- | --- | --- |
| 22 | Third-stage baseline | Record current file sizes, module boundaries, risks, and verification gates before more code movement. |
| 23 | UI primitives | Consolidate canvas buttons, icon buttons, panels, menus, badges, toolbars, and empty/error states. |
| 24 | Node UI patterns | Normalize node header, node toolbar, node status, image preview actions, and selected-node floating controls. |
| 25 | Node plugin contract | Define the node module shape and migrate one low-risk node as the first plugin-style example. |
| 26 | Text node families | Move prompt, text, model-call text mode, and result text UI/runtime declarations into owned modules. |
| 27 | Image node families | Move image preview, image result, image generator, generated history, retouch entry, and download actions into image-owned modules. |
| 28 | Runtime contract pass 1 | Define execution context, node input/output result contracts, and status/error result shapes. |
| 29 | Runtime contract pass 2 | Move result write-back, stop/cancel handling, and selected batch run orchestration behind runtime helpers. |
| 30 | Knowledge context integration | Keep `src/knowledge-base` compatible while making knowledge context a clearer runtime dependency. |
| 31 | Third-stage closeout | Run automated gates, update smoke results, and document remaining fourth-stage candidates. |

## Round 22 Third-Stage Baseline

Date: 2026-06-04

Round 22 did not change runtime behavior. It created the third-stage architecture baseline and corrected the third-stage route so the next rounds start with UI system cleanup, then node pluginization, then runtime contracts.

### Current Large-File Checkpoint

- `WorkflowCanvas.tsx`: 4985 lines.
- `CanvasNodeCard.tsx`: 5271 lines.
- `ImageEditWorkspace.tsx`: 1330 lines.
- `KnowledgeBasePanel.tsx`: 1814 lines.

### Current Architecture Boundaries

- Shared UI primitives currently exist as `src/components/ui/GlassButton.tsx` and `src/components/ui/GlassPanel.tsx`, but canvas-specific variants are still scattered through canvas components and CSS.
- Global canvas UI now has focused modules for topbar, HUD, context menus, dialogs, log drawer, selection layer, and interaction layer.
- Node-family ownership has started only for image-preview toolbar.
- Image refine already has domain/services and split stage/property/header/mask/revision/prompt UI pieces.
- Knowledge product callers should use `src/knowledge/*`; `src/knowledge-base/*` remains the compatibility implementation layer.

### Third-Stage Gates

- Preserve local project, localStorage, and IndexedDB compatibility.
- Keep all existing node types reachable.
- Keep image preview download and retouch behavior reachable.
- Keep image refine layers, masks, revisions, export, and result write-back behavior reachable.
- Keep knowledge import, search, classification, vector fallback, memory, feedback, templates, and canvas sync behavior reachable.
- Run TypeScript, build, and boundary scans before closing each round.

### Round 22 Verification

- TypeScript passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`.
- Local app health check returned HTTP 200 at `http://127.0.0.1:5175`.
- Knowledge boundary scan still found no external `knowledge-base/` imports outside `src/knowledge/*`.
- Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- `git diff --check` reported only known LF/CRLF warnings.

## Round 23 UI Primitives

Date: 2026-06-04

Round 23 created the canvas-specific UI primitive layer and routed low-risk global canvas UI through it. Runtime behavior, node data, provider state, local project persistence, and image/knowledge workflows were not changed.

### Changes

- Added `src/components/canvas/ui/*` as the canvas UI primitive boundary.
- Added primitive components for button, icon button, panel, toolbar, menu, menu item, badge, empty state, and class-name composition.
- Routed `CanvasTopbar.tsx` through `CanvasButton`, `CanvasPanel`, and `CanvasMenuItemButton`.
- Routed `CanvasHud.tsx` through `CanvasButton`, `CanvasIconButton`, and `CanvasPanel`.
- Routed `CanvasContextMenus.tsx` through `CanvasMenu`, `CanvasMenuItemButton`, and `CanvasIconButton`.
- Routed `CanvasDialogs.tsx` through `CanvasButton`.
- Preserved existing visual class names such as `glass-button`, `glass-panel`, `icon-button`, `canvas-menu`, `canvas-menu-item`, `canvas-topbar`, and `canvas-hud-panel` by wrapping the existing glass primitives instead of replacing CSS behavior.

### Size Checkpoint

- `CanvasTopbar.tsx`: 255 lines.
- `CanvasHud.tsx`: 441 lines.
- `CanvasContextMenus.tsx`: 137 lines.
- `CanvasDialogs.tsx`: 156 lines.
- `src/components/canvas/ui`: 9 files.

### Remaining Manual Smoke

- Topbar: API settings, add Prompt, add ecommerce node, run, stop, more menu open/close, import, cleanup, minimap, knowledge, announcements, theme, compact mode, logs, clear.
- HUD: zoom in/out, fit view, shortcut hint expand/collapse, pan-mode settings, minimap click, selected-node batch run, selected image preview hide/collapse/restore, delete, alignment buttons.
- Context menus: canvas create menu, connection action menu, close button, follow-up node creation.
- Dialogs: cleanup cancel/confirm, Codex aspect-ratio cancel/select.

### Verification

- TypeScript passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`.
- Local app health check returned HTTP 200 at `http://127.0.0.1:5175`.
- In-app browser smoke passed: the local page loaded with title `牛肉丸AI画布`, console error count was 0, and the topbar more menu opened with 9 items.
- Knowledge boundary scan still found no external `knowledge-base/` imports outside `src/knowledge/*`.
- Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- Targeted global canvas UI files no longer import `GlassButton` or `GlassPanel` directly.
- `git diff --check` reported only known LF/CRLF warnings.

## Round 24 Node UI Patterns

Date: 2026-06-04

Round 24 continued the UI-system pass at the node level. The implementation focused on shared node header/status/action primitives and kept node data, generation controls, provider routing, runtime execution, image assets, knowledge, and image-refine behavior unchanged.

### Changes

- Added `src/components/canvas/nodes/shared/CanvasNodeHeader.tsx`.
- Added `src/components/canvas/nodes/shared/CanvasNodeStatusDot.tsx`.
- Added `src/components/canvas/nodes/shared/NodeActionToolbar.tsx`.
- Added `src/components/canvas/nodes/shared/NodeDeleteButton.tsx`.
- Added `src/components/canvas/nodes/shared/index.ts`.
- Routed the standard node title badge, title input, status dot, next-stage tag, and inline text title actions in `CanvasNodeCard.tsx` through the shared node UI boundary.
- Routed the two standard node delete buttons in `CanvasNodeCard.tsx` through `NodeDeleteButton`; the API settings close button remains separate.
- Routed `ImagePreviewNodeToolbar.tsx` through `CanvasToolbar` while preserving the existing `image-preview-future-toolbar` class and action behavior.
- Reused existing CSS classes such as `free-node-title`, `node-title-badge`, `canvas-node-status-dot`, `text-node-actions`, and `node-delete-button`.

### Size Checkpoint

- `CanvasNodeCard.tsx`: 5268 lines.
- `ImagePreviewNodeToolbar.tsx`: 53 lines.
- `src/components/canvas/nodes/shared`: 5 files.

### Remaining Manual Smoke

- Select a prompt/text node and confirm the title badge, title edit, status dot, copy, edit, and download actions still work.
- Select image/result/generator nodes and confirm the shared status dot and footer status still render correctly.
- Confirm standard node delete still deletes nodes and the API settings close button still only closes API settings.
- Select an image preview node and confirm the quick toolbar still appears without overlapping node delete/action controls.

### Verification

- TypeScript passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`.
- Local app health check returned HTTP 200 at `http://127.0.0.1:5175`.
- In-app browser smoke passed: the local page loaded with title `牛肉丸AI画布`, console error count was 0, the image-preview toolbar was reachable by role, and 5 standard node delete buttons were visible.
- Knowledge boundary scan still found no external `knowledge-base/` imports outside `src/knowledge/*`.
- Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- Node chrome scan confirmed `node-title-badge` and `node-delete-button` markup now lives in the shared node UI boundary, while `CanvasNodeCard.tsx` consumes shared wrappers.
- `git diff --check` reported only known LF/CRLF warnings.

## Round 25 Node Plugin Contract

Date: 2026-06-04

Round 25 introduced the first canvas node plugin contract. This is a contract and registry-ownership pass only: it does not change persisted node data, graph shape, execution order, provider ownership, or node UI rendering behavior.

### Changes

- Added `src/canvas/nodes/types.ts` with `CanvasNodeModule`, `CanvasNodeModuleFamily`, `CanvasNodeChromeContract`, and `defineCanvasNodeModule`.
- Added `src/canvas/nodes/ports.ts` and moved the shared `PORTS` constants behind the node module boundary.
- Added `src/canvas/nodes/prompt/promptNodeModule.ts` as the first plugin-style node module.
- Added `src/canvas/nodes/index.ts` with the initial module registry and lookup helpers.
- Updated `src/canvas/nodeRegistry.ts` to import and re-export `PORTS` from `src/canvas/nodes/ports.ts`.
- Updated `src/canvas/nodeRegistry.ts` so the `prompt` node definition comes from `promptNodeModule.definition`.
- Kept `nodeRegistry.ts` as the compatibility facade for existing callers.

### Size Checkpoint

- `nodeRegistry.ts`: 889 lines.
- `src/canvas/nodes/types.ts`: 27 lines.
- `src/canvas/nodes/prompt/promptNodeModule.ts`: 21 lines.

### Remaining Manual Smoke

- Add a Prompt node and confirm the title, output handle, text editing, copy/download actions, and connection to model-call nodes still work.
- Confirm existing imports of `PORTS` from `src/canvas/nodeRegistry.ts` still work through the compatibility re-export.
- Confirm graph compile and node run still resolve Prompt node output ports.

### Verification

- TypeScript passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- Local app health check returned HTTP 200 at `http://127.0.0.1:5175`.
- Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- In-app browser smoke passed: page title loaded as `牛肉丸AI画布`, console error count was 0, 5 canvas nodes were visible, Prompt text was visible, and the image-preview toolbar exposed 4 buttons.

## Round 26 Text Node Families

Date: 2026-06-04

Round 26 extended the node module contract to the low-risk text-family definitions. This round only moved registry declaration ownership: it did not change persisted node data, node type strings, port id values, node UI rendering, provider state, graph execution, or the `model-call` / generator runtime.

### Changes

- Added `src/canvas/nodes/text/textNodeModule.ts` for the `text` node definition.
- Added `src/canvas/nodes/text/textOrganizeNodeModule.ts` for the `text-organize` node definition.
- Added `src/canvas/nodes/text/mediaPromptNodeModule.ts` for the `media-prompt` node definition.
- Added `src/canvas/nodes/text/index.ts` as the text-family module export boundary.
- Updated `src/canvas/nodes/index.ts` so `getCanvasNodeModule` can resolve `prompt`, `text`, `text-organize`, and `media-prompt`.
- Updated `src/canvas/nodeRegistry.ts` so the `text`, `text-organize`, and `media-prompt` definitions come from text-family node modules.
- Kept `nodeRegistry.ts` as the compatibility facade for existing callers and kept `PORTS` re-export compatibility intact.

### Size Checkpoint

- `nodeRegistry.ts`: 946 lines.
- `src/canvas/nodes/text/textNodeModule.ts`: 23 lines.
- `src/canvas/nodes/text/textOrganizeNodeModule.ts`: 22 lines.
- `src/canvas/nodes/text/mediaPromptNodeModule.ts`: 22 lines.
- `src/canvas/nodes/index.ts`: 23 lines.

### Remaining Manual Smoke

- Add a Text node and confirm text editing, copy/download actions, resize, and text-result input/output behavior still work.
- Add Text organize and Media prompt nodes and confirm their input handle remains `input` and output handle remains `text`.
- Connect Prompt/Text output into a model-call prompt input and confirm graph planning still accepts the text connection.
- Run a downstream text-generation path with a configured provider.

### Verification

- TypeScript passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- Local app health check returned HTTP 200 at `http://127.0.0.1:5175`.
- Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- Registry scan confirmed `text`, `text-organize`, and `media-prompt` definitions no longer live inline in `nodeRegistry.ts`.
- In-app browser smoke passed after reload: page title loaded as `牛肉丸AI画布`, console error count was 0, and 5 canvas nodes were visible.

## Round 27 Image Node Families

Date: 2026-06-04

Round 27 extended the node module contract to image-family declarations. This round moved image preview, image result, and image generator structural definitions into owned modules while keeping image generation execution, generated history persistence, image asset storage, retouch behavior, and download behavior behind the existing compatibility paths.

### Changes

- Added `src/canvas/nodes/image/imagePreviewNodeModule.ts` for the `image` preview node definition.
- Added `src/canvas/nodes/image/imageResultNodeModule.ts` for the `result` node definition.
- Added `src/canvas/nodes/image/imageGeneratorNodeModule.ts` for the `generator` node structural definition.
- Added `src/canvas/nodes/image/index.ts` as the image-family module export boundary.
- Updated `src/canvas/nodes/index.ts` so `getCanvasNodeModule` can resolve `image`, `result`, and `generator`.
- Updated `src/canvas/nodeRegistry.ts` so `image` and `result` definitions come directly from image-family modules.
- Updated `src/canvas/nodeRegistry.ts` so `generator` uses `imageGeneratorNodeModule.definition` while still injecting the existing `runGenerator` executor in the compatibility facade.
- Kept `model-call`, ecommerce poster generation, generated history writes, retouch entry, image asset persistence, and image download actions in their current behavior paths.

### Size Checkpoint

- `nodeRegistry.ts`: 925 lines.
- `src/canvas/nodes/image/imagePreviewNodeModule.ts`: 23 lines.
- `src/canvas/nodes/image/imageResultNodeModule.ts`: 22 lines.
- `src/canvas/nodes/image/imageGeneratorNodeModule.ts`: 26 lines.
- `src/canvas/nodes/index.ts`: 27 lines.

### Remaining Manual Smoke

- Select an Image preview node and confirm preview rendering, toolbar placement, retouch, planned grid/split feedback, and real download behavior still work.
- Connect a generator image output to an Image preview node and a Result node and confirm inferred ports remain `generatedImages -> source`.
- Run an image generator node with references and confirm generated history, output assets, and result write-back remain intact.
- Confirm `model-call` image generation still runs through the existing runtime path.

### Verification

- TypeScript passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- Local app health check returned HTTP 200 at `http://127.0.0.1:5175`.
- Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- Registry scan confirmed `image` and `result` definitions no longer live inline in `nodeRegistry.ts`; `generator` only keeps the compatibility wrapper that injects `runGenerator`.
- In-app browser smoke passed after reload: page title loaded as `牛肉丸AI画布`, console error count was 0, 5 canvas nodes were visible, image preview/result/generator labels were visible, and the image-preview toolbar exposed 4 buttons.

## Round 28 Runtime Contract Pass 1

Date: 2026-06-04

Round 28 introduced the first runtime contract layer under `src/canvas/runtime`. This round defines execution context aliases, node run output/result aliases, status/error shapes, and result write-back helpers while preserving the existing `src/types.ts` compatibility contracts and the current runner execution order.

### Changes

- Added `src/canvas/runtime/executionContext.ts` with `CanvasExecutionContext` plus graph, mutation, and feedback context slices.
- Added `src/canvas/runtime/nodeRuntimeResult.ts` with `CanvasNodeRunOutputs`, `CanvasNodeRunResult`, status/error shapes, and success/failure result helpers.
- Added `src/canvas/runtime/resultWriter.ts` with generation-history merge, success patch, and failure patch helpers.
- Added `src/canvas/runtime/index.ts` as the runtime contract export boundary.
- Updated `src/canvas/execution/canvasRunner.ts` to use runtime context/result aliases.
- Updated `src/canvas/execution/canvasRunner.ts` to use runtime success/failure helpers and shared node-result patch helpers.
- Kept `CanvasRunContext`, `CanvasRunOutputs`, and `CanvasRunResult` in `src/types.ts` as the existing compatibility contracts for node executors.
- Kept graph compilation, executor invocation, stop/cancel behavior, provider routing, generated history writes, and node run order unchanged.

### Size Checkpoint

- `src/canvas/execution/canvasRunner.ts`: 123 lines.
- `src/canvas/runtime/executionContext.ts`: 18 lines.
- `src/canvas/runtime/nodeRuntimeResult.ts`: 43 lines.
- `src/canvas/runtime/resultWriter.ts`: 37 lines.
- `src/canvas/runtime/index.ts`: 25 lines.

### Remaining Manual Smoke

- Run an existing model-call/generator path and confirm success status, output assets, text output, and generation history still write back.
- Trigger a node run failure and confirm the node status, error text, and error toast still match the previous behavior.
- Rerun ecommerce poster image branches and confirm branch status, generated history merge, and success/error toast behavior remain intact.
- Confirm stop/cancel behavior remains unchanged once the deeper run-controller pass starts.

### Verification

- TypeScript passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- Local app health check returned HTTP 200 at `http://127.0.0.1:5175`.
- Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- Runtime scan confirmed `canvasRunner.ts` now imports context/result/write-back contracts from `src/canvas/runtime`.
- In-app browser smoke passed after reload: page title loaded as `牛肉丸AI画布`, console error count was 0, 5 canvas nodes were visible, run/stop controls were visible, and the image-preview toolbar exposed 4 buttons.

## Round 29 Runtime Contract Pass 2

Date: 2026-06-04

Round 29 extended the runtime layer with the first run-controller helpers. This round moved selected image-generator batching, batch failure counting, and manual stop node patches behind `src/canvas/runtime` while keeping the existing UI event wiring, executor invocation, request lifecycle, and persisted graph data unchanged.

### Changes

- Added `src/canvas/runtime/runController.ts`.
- Added runtime helpers for selected-node filtering and image-generator node selection.
- Added runtime helper for runnable image-generator filtering so already-running nodes are skipped consistently.
- Added runtime helper for batch run failure counting from `Promise.allSettled` results.
- Added runtime helper for manual stop patches, including ecommerce poster branch `running` / `queued` state updates.
- Extended `src/canvas/runtime/resultWriter.ts` with `createCanvasNodeCompletionPatch`.
- Updated `src/canvas/runtime/index.ts` to export run-controller and completion-patch helpers.
- Updated `WorkflowCanvas.tsx` so selected image-generator runs, batch failure counting, and stop patches consume runtime helpers.
- Kept actual request cancellation, executor invocation, preview-node creation, selection restoration, and toast behavior in the existing component/runner paths.

### Size Checkpoint

- `src/components/WorkflowCanvas.tsx`: 5381 lines.
- `src/canvas/runtime/runController.ts`: 56 lines.
- `src/canvas/runtime/resultWriter.ts`: 45 lines.
- `src/canvas/runtime/index.ts`: 34 lines.

### Remaining Manual Smoke

- Select multiple image-generator nodes and confirm batch run skips already-running nodes and reports failures correctly.
- Click Stop while nodes are running and confirm node status/error and ecommerce poster branch status/error are updated.
- Confirm real provider requests still behave as before because this round did not introduce request abort control.
- Confirm generated preview-node creation and selection restoration still work after batch generation.

### Verification

- TypeScript passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- Local app health check returned HTTP 200 at `http://127.0.0.1:5175`.
- Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- Runtime scan confirmed `WorkflowCanvas.tsx` consumes `selectImageGeneratorNodes`, `selectRunnableImageGeneratorNodes`, `countCanvasBatchRunFailures`, and `createCanvasManualStopPatch` from `src/canvas/runtime`.
- In-app browser smoke passed after reload: page title loaded as `牛肉丸AI画布`, console error count was 0, 5 canvas nodes were visible, run/stop controls were visible, and the image-preview toolbar exposed 4 buttons.

## Round 30 Knowledge Context Integration

Date: 2026-06-04

Round 30 added a runtime-owned knowledge context adapter for canvas execution. This keeps `src/knowledge-base` as the compatibility implementation layer while giving Agent runtime code one canvas-owned entry point for knowledge context reads, vector search preparation, run-log knowledge source formatting, and Agent output knowledge writes.

### Changes

- Added `src/canvas/runtime/knowledgeContext.ts`.
- Added runtime helpers for Agent context building, project knowledge count, vector search preparation, disabled knowledge-search status, Agent output knowledge save, retrieval mode summary, search status summary, and run-log knowledge source mapping.
- Updated `src/canvas/runtime/index.ts` to export the knowledge-context helpers and related types.
- Updated `src/canvas/agent/agentContextPipeline.ts` so Agent context construction goes through `buildCanvasRuntimeKnowledgeContext`.
- Kept `agentContextPipeline.ts` compatibility exports for `toRunLogKnowledgeSources`, `summarizeAgentRetrievalModes`, and `describeAgentKnowledgeSearch`.
- Updated `src/canvas/agent/agentOrchestrator.ts` so runtime knowledge count, vector search, disabled status, and Agent output saves go through the runtime boundary.
- Updated `src/canvas/layers/NodeLayer.tsx` so the knowledge vector status type comes from `src/canvas/runtime`.
- Kept `WorkflowCanvas.tsx` and `KnowledgeBasePanel.tsx` on the existing knowledge facade for UI/panel status and management behavior.

### Size Checkpoint

- `src/canvas/runtime/knowledgeContext.ts`: 99 lines.
- `src/canvas/agent/agentContextPipeline.ts`: 67 lines.
- `src/canvas/agent/agentOrchestrator.ts`: 326 lines.
- `src/canvas/runtime/index.ts`: 53 lines.

### Remaining Manual Smoke

- Run a normal Agent node with knowledge enabled and confirm the plan log still reports knowledge count, selected source count, and retrieval mode hits.
- Run a normal Agent node with knowledge disabled and confirm it skips vector search and still uses canvas context.
- Run an ecommerce poster Agent path and confirm generated branch prompts are still saved back as `agent-output` knowledge.
- Run the Knowledge Base panel vector rebuild flow with a configured embedding provider and confirm the Agent log reflects the updated vector index status.

### Verification

- TypeScript passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.

## Fifth-Stage Plan: Rounds 41-49

Date: 2026-06-04

The fifth stage continues the feature-preserving refactor after the fourth-stage closeout. Its purpose is to make node UI ownership and runtime contracts cleaner without changing project JSON, node type strings, port ids, provider ownership, knowledge storage, or image-refine asset formats.

| Round | Focus | Intended Outcome |
| --- | --- | --- |
| 41 | Node UI pluginization 3 | Move generator/result/model-call selected controls behind node-view routing while preserving existing controls. |
| 42 | Node UI pluginization 4 | Start extracting generator selected-control groups into node-owned view files or slot-backed subcomponents. |
| 43 | Node UI pluginization 5 | Split result/image-preview action surfaces and reduce direct type branching in `CanvasNodeCard.tsx`. |
| 44 | Node runtime contract audit | Document and narrow run-context, input, cancellation, history, and output write-back boundaries. |
| 45 | Run engine stabilization 1 | Move status/history/output patch helpers behind runtime-owned adapters. |
| 46 | Node UI pluginization 6 | Continue splitting generator toolbar selectors while keeping parent-owned generation logic intact. |
| 47 | Canvas UI design-system pass 1 | Consolidate node toolbar, buttons, chips, select shells, and dock patterns into shared primitives. |
| 48 | Canvas UI design-system pass 2 | Apply shared primitives to high-traffic node panels without changing user-visible workflows. |
| 49 | Fifth-stage regression closeout | Re-run full gates, record remaining large-file risks, and choose the next stage only from measured gaps. |

## Round 41 Node UI Pluginization 3

Date: 2026-06-04

Round 41 moved more selected-node UI ownership behind the node view registry. Existing generator, model-call, and result controls were preserved; this round changed routing boundaries, not the control behavior or persisted data.

### Changes

- Extended `CanvasNodeSelectedControlsSlots` with `renderResultControls` and `renderGeneratorControls`.
- Routed result selected controls through `imageResultNodeView.renderSelectedControls`.
- Routed generator selected controls through `imageGeneratorNodeView.renderSelectedControls`.
- Routed model-call selected controls through `modelCallNodeView.renderSelectedControls`.
- Moved the existing result and generator selected-control JSX out of the main returned dock branch into local render slots in `CanvasNodeCard.tsx`.
- Updated the selected control dock so the node view registry renders first, and legacy inline branches remain only as a fallback when a node view returns no controls.
- Preserved image generation, text generation, Agent-mode generator controls, reference previews, prompt mention editor, output summary, and result prompt editing behavior.

### Size Checkpoint

- `src/components/canvas/CanvasNodeCard.tsx`: 5627 lines.
- `src/components/canvas/nodes/views/types.ts`: 78 lines.
- `src/components/canvas/nodes/views/image/ImageNodeViews.tsx`: 27 lines.

### Verification

- TypeScript passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
  - Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
  - Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
  - Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
  - Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
  - Browser smoke was not run because the in-app browser control tool was unavailable in this turn and the project does not include Playwright/Puppeteer dependencies.

## Round 49 Fifth-Stage Regression Closeout

Date: 2026-06-04

Round 49 closed the fifth-stage refactor with a verification and architecture-risk pass. This round did not intentionally change business code. The fifth stage successfully moved more selected-node UI and generator toolbar surfaces into node-owned/shared modules, added a reusable canvas select-shell primitive, and applied that primitive to the generator toolbar plus meta-instruction image parameter controls.

### Fifth-Stage Outcomes

- Selected result/generator/model-call controls now route through node view ownership instead of living only in the parent card branch.
- Generator reference previews, text input previews, prompt mention editor, output summary, toolbar count/metrics/submit controls, mode/backend/ratio/size selectors, and select-shell rendering are split out of `CanvasNodeCard.tsx`.
- `CanvasSelectShell` now centralizes the repeated native select shell structure without hard-coding generator-only classes.
- Meta-instruction/ecommerce poster image ratio, image size, and branch-count controls now share the same select-shell primitive.
- Existing graph data, node type strings, port ids, provider ownership, generation config shape, localStorage/IndexedDB data, image-refine asset structures, and knowledge storage contracts were preserved.

### Current Large-File Checkpoint

- `src/components/WorkflowCanvas.tsx`: 5221 lines.
- `src/components/canvas/CanvasNodeCard.tsx`: 5025 lines.
- `src/components/canvas/image-edit/ImageEditWorkspace.tsx`: 894 lines.
- `src/components/KnowledgeBasePanel.tsx`: 1580 lines.
- `src/canvas/nodeRegistry.ts`: 872 lines.
- `src/components/canvas/ui/CanvasSelectShell.tsx`: 63 lines.

### Remaining Risks

- `WorkflowCanvas.tsx` and `CanvasNodeCard.tsx` are still large coordination surfaces and should not receive more unrelated feature logic.
- Text/image model picker trigger menus still use local custom menu-shell rendering and are candidates for a future menu-trigger primitive.
- Meta-instruction/ecommerce poster node UI still lives mostly inside `CanvasNodeCard.tsx`; a future extraction can move that panel into a node-owned view module.
- `nodeRegistry.ts` is still a broad registry file; deeper node pluginization can split declarations by node family.
- Browser smoke could not be run during Rounds 41-49 because the in-app browser control tool was unavailable in those turns.
- Production build still reports the known Vite chunk-size warning for the main bundle.
- Manual provider-backed smoke remains required before treating the stage as release-ready.

### Recommendation

- Pause broad refactor after Round 49 and run manual user-path smoke before starting a sixth stage.
- Only start a sixth stage if manual smoke finds instability or if the next goal is explicitly deeper pluginization/testing automation.
- If a sixth stage is approved, prioritize: model picker menu primitive, meta-instruction panel extraction, node registry family split, browser regression automation, and bundle/code-splitting.

### Verification

- TypeScript passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- `git diff --check` reported only the known LF/CRLF working-copy warnings and no whitespace errors.
- Browser smoke was not run because the in-app browser control tool was unavailable in this turn.

### Remaining Manual Smoke

- Select and run prompt, model-call, result, generator, Agent, image-preview, and ecommerce poster/meta-instruction nodes.
- Switch generator mode/backend/ratio/size/count and run real text/image generation.
- Test prompt mention editing, reference image selection/removal, and generated output preview.
- Test meta-instruction ratio/size/count changes and a real branch generation run.
- Open image refine and test layer drag, mask paint, revision compare/rollback, download/export, and use-result.
- Open Knowledge Base panel and test search/filter, import/export, vector rebuild, duplicate audit, classification, and canvas sync.
- Test manual stop/cancel on text, image, Codex sidecar, Agent, and meta-instruction runs.

## Round 48 Meta Instruction Select Shell Adoption

Date: 2026-06-04

Round 48 continued the canvas UI design-system pass by applying the shared select-shell primitive to the meta-instruction image parameter controls inside `CanvasNodeCard.tsx`. This keeps the ecommerce poster/meta-instruction node controls aligned with the generator toolbar controls without changing provider selection, run behavior, prompt generation, branch count semantics, or persisted node settings.

### Changes

- Imported `CanvasSelectShell` into `src/components/canvas/CanvasNodeCard.tsx`.
- Replaced the inline meta-instruction image aspect-ratio selector with `CanvasSelectShell`.
- Replaced the inline meta-instruction image-size selector with `CanvasSelectShell`, preserving the two-line size and compact-dimensions display through `meta-instruction-size-copy`.
- Replaced the inline meta-instruction branch-count selector with `CanvasSelectShell`.
- Preserved existing classes: `generator-select-shell`, `meta-instruction-image-ratio`, `meta-instruction-image-size`, and `meta-instruction-count`.
- Preserved existing `patchMetaInstructionImageSettings` calls for aspect ratio, image size, and branch count.
- Left model picker menus and other settings selects outside this round to avoid mixing menu-trigger work with native select shell adoption.

### Size Checkpoint

- `src/components/canvas/CanvasNodeCard.tsx`: 5025 lines.
- `src/components/canvas/ui/CanvasSelectShell.tsx`: 63 lines.
- `src/components/canvas/nodes/views/image/GeneratorToolbarControls.tsx`: 220 lines.

### Verification

- TypeScript passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- `git diff --check` reported only the known LF/CRLF working-copy warnings and no whitespace errors.
- Browser smoke was not run because the in-app browser control tool was unavailable in this turn.

### Remaining Manual Smoke

- Select an ecommerce poster/meta-instruction node and confirm the parameter row layout still matches the previous UI.
- Change image ratio, image size, and branch count, then run the meta-instruction workflow.
- Confirm the compact dimensions text still fits inside the image-size control.
- Confirm pointer-down on the native selects does not start canvas drag.

## Round 47 Canvas Select Shell Primitive

Date: 2026-06-04

Round 47 started the canvas UI design-system pass by introducing a reusable select-shell primitive. The first adoption is the generator toolbar selector group extracted in Rounds 45-46. Existing generator CSS classes, select labels, titles, icons, pointer blocking, and generation callback behavior were preserved.

### Changes

- Added `src/components/canvas/ui/CanvasSelectShell.tsx`.
- Exported `CanvasSelectShell`, `CanvasSelectShellProps`, and `CanvasSelectShellOption` from `src/components/canvas/ui/index.ts`.
- Updated `GeneratorModeSelect`, `GeneratorCodexBackendSelect`, `GeneratorAspectRatioSelect`, `GeneratorImageSizeSelect`, and `GeneratorCountSelect` to render through `CanvasSelectShell`.
- Kept `CanvasSelectShell` generic by using `canvas-ui-select-shell` as its base class and passing legacy `generator-select-shell` classes from the generator toolbar callers.
- Centralized select value display, chevron rendering, hidden native select rendering, option mapping, disabled option support, and pointer-down forwarding.
- Preserved generator mode switching, Codex backend switching, aspect-ratio selection, image-size selection, count selection, and all parent-owned config patching.

### Size Checkpoint

- `src/components/canvas/CanvasNodeCard.tsx`: 5039 lines.
- `src/components/canvas/nodes/views/image/GeneratorToolbarControls.tsx`: 220 lines.
- `src/components/canvas/ui/CanvasSelectShell.tsx`: 63 lines.
- `src/components/canvas/ui/index.ts`: 17 lines.

### Verification

- TypeScript passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- `git diff --check` reported only the known LF/CRLF working-copy warnings and no whitespace errors.
- Browser smoke was not run because the in-app browser control tool was unavailable in this turn.

### Remaining Manual Smoke

- Open a generator node and confirm toolbar select sizing and chevrons still match the previous UI.
- Switch mode, Codex backend, aspect ratio, image size, and count.
- Confirm the hidden native select still blocks canvas drag through pointer-down forwarding.
- Run real image and text generation after changing toolbar controls.

## Round 46 Generator Toolbar Selectors Split

Date: 2026-06-04

Round 46 continued the generator toolbar split by moving selector shell UI into the image node view module. The parent card still owns mode-switching rules, provider/model fallback selection, Codex backend patching, GPT Image API size normalization, aspect-ratio patching, and image-size patching.

### Changes

- Added `GeneratorModeSelect`, `GeneratorCodexBackendSelect`, `GeneratorAspectRatioSelect`, and `GeneratorImageSizeSelect` to `src/components/canvas/nodes/views/image/GeneratorToolbarControls.tsx`.
- Replaced the inline generator mode selector in `CanvasNodeCard.tsx` with `GeneratorModeSelect`.
- Replaced the inline Codex image backend selector with `GeneratorCodexBackendSelect`.
- Replaced the inline aspect-ratio selector with `GeneratorAspectRatioSelect`.
- Replaced the inline image-size selector with `GeneratorImageSizeSelect`.
- Exported the new toolbar controls from `src/components/canvas/nodes/views/image/index.ts`.
- Preserved text/model picker routing, image model picker routing, next-phase toasts for video/audio/Agent modes, Codex native vs GPT Image 2 API behavior, pointer blocking, select labels, and all generation config patch shapes.

### Size Checkpoint

- `src/components/canvas/CanvasNodeCard.tsx`: 5039 lines.
- `src/components/canvas/nodes/views/image/GeneratorToolbarControls.tsx`: 243 lines.
- `src/components/canvas/nodes/views/image/GeneratorPromptMentionEditor.tsx`: 366 lines.
- `src/components/canvas/nodes/views/image/GeneratorInputPreviews.tsx`: 75 lines.

### Verification

- TypeScript passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- `git diff --check` reported only the known LF/CRLF working-copy warnings and no whitespace errors.
- Browser smoke was not run because the in-app browser control tool was unavailable in this turn.

### Remaining Manual Smoke

- Switch generator modes between image and text.
- Confirm video/audio/Agent mode still show next-phase toast without mutating current mode.
- Switch Codex backend between native and GPT Image 2 API.
- Change image aspect ratio, image size, and count, then run a real image generation.
- Confirm text model picker and image model picker still open and select models normally.

## Round 45 Generator Toolbar Controls Split

Date: 2026-06-04

Round 45 started splitting the generator toolbar by moving low-risk control pieces into image node view modules. The complex mode/model/aspect-ratio/provider branches remain in `CanvasNodeCard.tsx` for a later focused pass, while count selection, output metrics, and the generate button now live outside the parent component.

### Changes

- Added `src/components/canvas/nodes/views/image/GeneratorToolbarControls.tsx`.
- Moved generator image count selection into `GeneratorCountSelect`.
- Moved target-dimensions and credit/quota display into `GeneratorOutputMetrics`.
- Moved the generate/run submit button into `GeneratorSubmitButton`.
- Kept mode switching, provider/model selection, aspect-ratio selection, image-size selection, and Codex backend selection in `CanvasNodeCard.tsx` for now.
- Exported the toolbar controls from `src/components/canvas/nodes/views/image/index.ts`.
- Preserved count patching, pointer blocking, running/disabled state, button title behavior, and OpenAI API quota display behavior.

### Size Checkpoint

- `src/components/canvas/CanvasNodeCard.tsx`: 5079 lines.
- `src/components/canvas/nodes/views/image/GeneratorToolbarControls.tsx`: 94 lines.
- `src/components/canvas/nodes/views/image/GeneratorPromptMentionEditor.tsx`: 366 lines.
- `src/components/canvas/nodes/views/image/GeneratorInputPreviews.tsx`: 75 lines.

### Verification

- TypeScript passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- Browser smoke was not run because the in-app browser control tool was unavailable in this turn and the project does not include Playwright/Puppeteer dependencies.

## Round 44 Generator Mention Editor Split

Date: 2026-06-04

Round 44 moved the generator prompt mention editor and its mention-specific helpers out of `CanvasNodeCard.tsx`. The parent still owns cached asset loading and image preview rendering through explicit props, so existing image cache behavior, selected reference chips, @ mention insertion/removal, keyboard navigation, and prompt patching were preserved.

### Changes

- Added `src/components/canvas/nodes/views/image/GeneratorPromptMentionEditor.tsx`.
- Moved `GeneratorPromptMentionEditor` out of `CanvasNodeCard.tsx`.
- Moved mention-only helpers for label normalization, mention range detection, token removal, and reference option creation into the new module.
- Kept parent-owned asset loading by passing `loadReferenceAsset`.
- Kept parent-owned image rendering by passing `renderAssetPreview`.
- Kept pointer blocking explicit by passing `onStopPointerDown`.
- Exported `GeneratorPromptMentionEditor` from `src/components/canvas/nodes/views/image/index.ts`.
- Preserved prompt text edits, `referencedAssetIds` patching, selected mention chips, removal buttons, keyboard mention menu navigation, and delayed blur close behavior.

### Size Checkpoint

- `src/components/canvas/CanvasNodeCard.tsx`: 5088 lines.
- `src/components/canvas/nodes/views/image/GeneratorPromptMentionEditor.tsx`: 366 lines.
- `src/components/canvas/nodes/views/image/GeneratorInputPreviews.tsx`: 75 lines.
- `src/components/canvas/nodes/views/image/GeneratedOutputSummary.tsx`: 45 lines.

### Verification

- TypeScript passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- Browser smoke was not run because the in-app browser control tool was unavailable in this turn and the project does not include Playwright/Puppeteer dependencies.

## Round 43 Node UI Pluginization 5

Date: 2026-06-04

Round 43 continued the generator selected-control split by moving input preview display components out of `CanvasNodeCard.tsx`. The parent still owns asset loading/open-preview behavior through a render prop, so existing cached image preview behavior and prompt mention behavior were preserved.

### Changes

- Added `src/components/canvas/nodes/views/image/GeneratorInputPreviews.tsx`.
- Moved `GeneratorReferencePreview` out of `CanvasNodeCard.tsx`.
- Moved `GeneratorTextInputPreview` out of `CanvasNodeCard.tsx`.
- Kept image asset rendering in `CanvasNodeCard.tsx` by passing `renderAssetPreview(assetId, alt)` into `GeneratorReferencePreview`.
- Moved `compactGeneratorTextInput` usage into the generator input preview module.
- Exported the generator input preview components from `src/components/canvas/nodes/views/image/index.ts`.
- Preserved generator reference thumbnail layout, connected text preview layout, hidden-count display, asset preview click behavior, and prompt mention editor behavior.

### Size Checkpoint

- `src/components/canvas/CanvasNodeCard.tsx`: 5421 lines.
- `src/components/canvas/nodes/views/image/GeneratorInputPreviews.tsx`: 75 lines.
- `src/components/canvas/nodes/views/image/GeneratedOutputSummary.tsx`: 45 lines.
- `src/components/canvas/nodes/views/image/ImageNodeViews.tsx`: 52 lines.

### Verification

- TypeScript passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- Browser smoke was not run because the in-app browser control tool was unavailable in this turn and the project does not include Playwright/Puppeteer dependencies.

## Round 42 Node UI Pluginization 4

Date: 2026-06-04

Round 42 continued the selected-node UI split by moving low-risk generator/result control pieces out of `CanvasNodeCard.tsx`. Existing UI text, CSS classes, pointer blocking, prompt editing, next-phase toasts, and generated-output preview behavior were preserved.

### Changes

- Added `src/components/canvas/nodes/shared/NodeModeChips.tsx`.
- Exported `NodeModeChips` from `src/components/canvas/nodes/shared/index.ts`.
- Updated `NodeModeChips` to receive `onStopPointerDown` explicitly, removing its hidden dependency on `CanvasNodeCard.tsx`.
- Moved result selected controls into `imageResultNodeView.renderSelectedControls`.
- Extended selected-control context with `onNextPhase`, so node views can trigger the same next-phase toast path without parent-owned result slots.
- Removed the now-unneeded `renderResultControls` slot from `CanvasNodeSelectedControlsSlots`.
- Added `src/components/canvas/nodes/views/image/GeneratedOutputSummary.tsx`.
- Moved the generator generated-output summary strip out of `CanvasNodeCard.tsx` and kept the same preview-open behavior through explicit props.

### Size Checkpoint

- `src/components/canvas/CanvasNodeCard.tsx`: 5486 lines.
- `src/components/canvas/nodes/shared/NodeModeChips.tsx`: 91 lines.
- `src/components/canvas/nodes/views/image/GeneratedOutputSummary.tsx`: 45 lines.
- `src/components/canvas/nodes/views/image/ImageNodeViews.tsx`: 52 lines.

### Verification

- TypeScript passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- Browser smoke was not run because the in-app browser control tool was unavailable in this turn and the project does not include Playwright/Puppeteer dependencies.
- In-app browser smoke passed after reload: page title loaded as `牛肉丸AI画布`, console error count was 0, 5 canvas nodes were visible, run/stop controls were visible, and the image-preview toolbar exposed 4 buttons.

## Round 33 Workflow Shell Split 1

Date: 2026-06-04

Round 33 completed the first workflow shell interaction split. It extracted canvas interaction session contracts and pure pan/resize/lasso calculations while keeping event wiring, DOM preview writes, store mutations, node drag controller behavior, connection completion, and persisted data unchanged.

### Changes

- Added `src/canvas/features/interaction/canvasInteractionSession.ts`.
- Moved `DragState` / resize handle session typing out of `WorkflowCanvas.tsx`.
- Moved pan drag-state creation and pan viewport calculation into the interaction feature boundary.
- Moved text/image resize size calculation into the interaction feature boundary.
- Moved lasso selection box creation, update, world-rect calculation, click threshold, and selected-node extraction into the interaction feature boundary.
- Updated `WorkflowCanvas.tsx` to consume the extracted helpers.

### Size Checkpoint

- `src/components/WorkflowCanvas.tsx`: 4964 lines -> 4884 lines.
- `src/canvas/features/interaction/canvasInteractionSession.ts`: 190 lines.

### Remaining Manual Smoke

- Pan the canvas with middle mouse and space-left mode.
- Drag one selected node and multiple selected nodes.
- Resize text and image nodes.
- Lasso-select nodes with and without additive modifiers.
- Cancel active interactions and confirm previews clean up.

### Verification

- TypeScript passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- In-app browser smoke passed after reload: page title loaded as `牛肉丸AI画布`, console error count was 0, 5 canvas nodes were visible, run/stop controls were visible, and the image-preview toolbar exposed 4 buttons.

## Round 51 Workflow Shell Thinning: Selected Image Preview Actions

Date: 2026-06-04

Round 51 continues the sixth-stage simplification by moving selected-image-preview HUD orchestration out of `WorkflowCanvas.tsx` and into the image-preview feature boundary. This preserves the Round 50 fixed HUD actions while reducing the main canvas shell's ownership of image-preview-specific state and mutation rules.

### Changes

- Added `src/canvas/features/image-preview/useSelectedImagePreviewActions.ts`.
- Moved selected image-preview node discovery, retouch target selection, download target selection, hidden/collapsed counts, hide/collapse/restore mutations, fixed-HUD retouch, and fixed-HUD download actions into the new hook.
- Updated `src/components/WorkflowCanvas.tsx` to consume the hook and pass the returned values/actions into `CanvasHud`.
- Kept image edit opening, image asset download, toast delivery, and node patching parent-owned through explicit callback injection.
- Preserved selected image-preview hide/collapse/restore behavior, Round 50 fixed HUD retouch/download behavior, node toolbar retouch/download behavior, and persisted node image-preview mode patches.

### Size Checkpoint

- `src/components/WorkflowCanvas.tsx`: 5186 lines after the extraction.
- `src/canvas/features/image-preview/useSelectedImagePreviewActions.ts`: 139 lines.
- `src/components/canvas/CanvasHud.tsx`: 504 lines.
- `src/components/canvas/CanvasNodeCard.tsx`: 5025 lines.

### Verification Notes

- TypeScript passed after the extraction with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- In-app browser smoke passed after reload: page title loaded as `牛肉丸AI画布`, console error count was 0, 5 canvas nodes were visible, fixed HUD retouch/download buttons were visible and enabled, HUD retouch opened the image-refine workspace, and HUD download clicked without a front-end error.
- `git diff --check` reported only the known LF/CRLF working-copy warnings and no whitespace errors.
- Manual/API smoke is still required for real provider-backed image refine runs, real system downloads, mask painting, and file export verification.

## Round 52 Node Card Thinning: Image Preview Stage Extraction

Date: 2026-06-04

Round 52 continues sixth-stage node-card simplification by moving the image-preview node stage UI out of `CanvasNodeCard.tsx`. The extraction keeps parent-owned asset rendering, image edit/download actions, node patching, and selected HUD behavior unchanged.

### Changes

- Added `src/components/canvas/nodes/image-preview/ImagePreviewNodeStage.tsx`.
- Moved image-preview expanded stage rendering, collapsed placeholder, hidden placeholder, pending slots, failed slots, footer labels, local preview source fallback, and primary image dimension display into the new component.
- Updated `CanvasNodeCard.tsx` to import `ImagePreviewNodeStage`, `CollapsedImagePreviewCard`, and `HiddenImagePreviewPlaceholder`.
- Kept `CanvasAssetPreview` parent-owned by passing a `renderAssetPreview(assetId, alt, options)` render prop into the extracted component.
- Preserved image-preview toolbar retouch/download behavior, fixed HUD retouch/download behavior, image preview hide/collapse/restore behavior, asset preview open behavior, and aspect-ratio sync via `onAssetReady`.

### Size Checkpoint

- `src/components/canvas/CanvasNodeCard.tsx`: 4702 lines after extraction.
- `src/components/canvas/nodes/image-preview/ImagePreviewNodeStage.tsx`: 383 lines.
- `src/components/WorkflowCanvas.tsx`: 5186 lines.

### Verification Notes

- TypeScript passed after the extraction with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- In-app browser smoke passed after reload: page title loaded as `牛肉丸AI画布`, console error count was 0, 5 canvas nodes were visible, extracted image-preview stage rendered an asset image and the `预览输出 / 1 张 / 1494 x 2048` footer, fixed HUD retouch opened the image-refine workspace, and fixed HUD download clicked without a front-end error.
- `git diff --check` reported only the known LF/CRLF working-copy warnings and no whitespace errors.
- Manual/API smoke is still required for real provider-backed image refine runs, real system downloads, failed-slot visual states, multi-image galleries, mask painting, and file export verification.

## Round 53 Node Card Thinning: Meta Instruction Output Extraction

Date: 2026-06-04

Round 53 continues sixth-stage node-card simplification by moving the ecommerce poster / Meta Instruction output-stage and branch-list display code out of `CanvasNodeCard.tsx`. The extraction keeps generation orchestration, rerun behavior, copy behavior, provider selection, image settings, node patching, and asset rendering owned by the parent card.

### Changes

- Added `src/components/canvas/nodes/meta-instruction/MetaInstructionOutput.tsx`.
- Moved Meta Instruction output-stage status rendering, generated/total count display, queue dots, activity chip, branch status labels, branch copy button, branch preview slot, and branch rerun button into the new module.
- Updated `CanvasNodeCard.tsx` to import `MetaInstructionOutputStage`, `MetaInstructionBranchList`, and `metaInstructionStatusLabel`.
- Kept branch prompt copy text, copy-all, retry-failed, rerun-all, image-setting patching, provider readiness checks, and real Meta Instruction execution parent-owned.
- Kept `CanvasAssetPreview` parent-owned through `renderAssetPreview(assetId, alt)` so asset cache, preview opening, and thumbnail/full-source loading behavior stay unchanged.
- Passed the existing `META_INSTRUCTION_IMAGE_CONCURRENCY` value into the extracted output stage instead of duplicating a local display constant.

### Size Checkpoint

- `src/components/canvas/CanvasNodeCard.tsx`: 4529 lines after extraction.
- `src/components/canvas/nodes/meta-instruction/MetaInstructionOutput.tsx`: 219 lines.
- `src/components/WorkflowCanvas.tsx`: 5186 lines.

### Verification Notes

- TypeScript passed after the extraction with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- In-app browser smoke passed after reload: page title loaded as `牛肉丸AI画布`, console error count was 0, 5 canvas nodes were visible, run/stop controls were visible, the image-preview stage rendered, the image-preview toolbar exposed 4 buttons, and no Vite error overlay was shown.
- Browser screenshot saved at `artifacts/round-53-meta-instruction-output-extraction.png`.
- The current sample canvas did not render an active Meta Instruction output stage or branch list during browser smoke, so visual branch-state coverage remains a manual smoke item.
- `git diff --check` reported only the known LF/CRLF working-copy warnings and no whitespace errors.
- Manual/API smoke is still required for real Meta Instruction planning, branch generation, branch copy, failed-branch retry, rerun-all, branch image preview opening, and provider-backed ecommerce poster generation.

## Round 54 Workflow Store Slicing: Contracts, Defaults, Providers, Persistence

Date: 2026-06-04

Round 54 starts the workflow-store slicing pass without changing the public store entry. `useWorkflowStore`, `createWorkflowId`, `deferWorkflowPersistence`, `suspendWorkflowPersistence`, and `resumeWorkflowPersistence` still export from `src/store/workflowStore.ts`, so existing callers do not need import changes. The store action body remains in the main file for now; this round moves low-risk contracts and pure helpers into `src/store/workflow/*`.

### Changes

- Added `src/store/workflow/workflowStoreTypes.ts` for `PersistedWorkflowState`, `WorkflowStore`, canvas mutation options, undo snapshot contracts, and persisted-state helper types.
- Added `src/store/workflow/workflowIds.ts` for `createWorkflowId`, re-exported through `workflowStore.ts`.
- Added `src/store/workflow/workflowImageProviders.ts` for default image providers, provider model normalization, transient image error detection, run-log cleanup, provider secret migration/application, and provider list normalization.
- Added `src/store/workflow/workflowDefaults.ts` for legacy workflow defaults, canvas prefs, persisted canvas clamp constants, recovery viewport constants, default generation configs, node type set, and node defaults.
- Added `src/store/workflow/workflowPersistence.ts` for persisted payload shaping, provider-secret stripping, debounced project persistence, flush/defer/suspend/resume behavior, before-unload flush, and visibility-hidden flush.
- Added `src/store/workflow/workflowCanvasHistory.ts` for undo snapshot capture, undo stack push, canvas edge de-dupe keys, and selected-id list comparison.
- Updated `src/store/workflowStore.ts` to consume these modules while preserving the existing `useWorkflowStore` API, persisted state shape, project storage key behavior, provider ownership, local provider secret behavior, localStorage/IndexedDB compatibility, node type strings, and port ids.

### Size Checkpoint

- `src/store/workflowStore.ts`: 1552 lines after slicing.
- `src/store/workflow/workflowDefaults.ts`: 235 lines.
- `src/store/workflow/workflowImageProviders.ts`: 191 lines.
- `src/store/workflow/workflowPersistence.ts`: 136 lines.
- `src/store/workflow/workflowStoreTypes.ts`: 126 lines.
- `src/store/workflow/workflowCanvasHistory.ts`: 47 lines.
- `src/store/workflow/workflowIds.ts`: 4 lines.

### Verification Notes

- TypeScript passed after the extraction with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- In-app browser smoke passed after reload: page title loaded as `牛肉丸AI画布`, console error count was 0, 5 canvas nodes were visible, project workspace text rendered, run/stop controls were visible, canvas edges were present, the image-preview stage rendered, the image-preview toolbar exposed 4 buttons, and no Vite error overlay was shown.
- Browser screenshot saved at `artifacts/round-54-workflow-store-slicing.png`.
- `git diff --check` reported only the known LF/CRLF working-copy warnings and no whitespace errors.
- Manual/API smoke is still required for project switching, project reset/clear, image provider add/update/test persistence, provider secret persistence, undo after node/edge changes, graph import/export, and visibility/before-unload persistence flush.

## Round 55 Node Registry Family Split

Date: 2026-06-04

Round 55 splits the broad node registry into node-family modules while preserving the existing `src/canvas/nodeRegistry.ts` compatibility surface. Existing imports for `PORTS`, node definition lookup, default port lookup, edge-port inference, and port compatibility checks still resolve from the old entry point. Runtime executors are injected into the registry factory so static node declarations and provider-backed execution are no longer owned by one large registry file.

### Changes

- Added `src/canvas/nodes/registry.ts` as the factory that assembles all node-family definitions and injects runtime executors.
- Added `src/canvas/nodes/runtimeIds.ts` for shared runtime id constants used by executor extraction.
- Added meta node ownership under `src/canvas/nodes/meta/*` while keeping Meta Instruction execution in `src/canvas/metaInstructionNode.ts`.
- Added model-call ownership under `src/canvas/nodes/model/*`.
- Added Agent node ownership under `src/canvas/nodes/agent/*`, including `agentNodeExecutor.ts` for the Agent run wrapper.
- Added API/system node ownership under `src/canvas/nodes/system/*`.
- Added video/audio placeholder node ownership under `src/canvas/nodes/media/*`.
- Added `src/canvas/nodes/generator/generatorNodeExecutor.ts` for generator/model-call text, image, and Codex image execution paths.
- Updated `src/canvas/nodes/index.ts` to register the static node modules by family.
- Updated `src/canvas/nodeRegistry.ts` to preserve the public compatibility helpers while delegating node definitions and executors to the new family modules.

### Size Checkpoint

- `src/canvas/nodeRegistry.ts`: 66 lines after extraction.
- `src/canvas/nodes/registry.ts`: 56 lines.
- `src/canvas/nodes/generator/generatorNodeExecutor.ts`: 696 lines.
- `src/canvas/nodes/agent/agentNodeExecutor.ts`: 58 lines.
- `src/canvas/nodes/runtimeIds.ts`: 3 lines.
- `src/canvas/nodes/meta/metaInstructionNodeModule.ts`: 27 lines.
- `src/canvas/nodes/model/modelCallNodeModule.ts`: 26 lines.
- `src/canvas/nodes/system/apiNodeModule.ts`: 19 lines.
- `src/canvas/nodes/media/videoNodeModule.ts`: 20 lines.
- `src/canvas/nodes/media/audioNodeModule.ts`: 20 lines.
- `src/canvas/nodes/index.ts`: 39 lines.
- `src/canvas/nodes/types.ts`: 32 lines.

### Verification Notes

- TypeScript passed after the extraction with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- In-app browser DOM smoke passed after reload: page title loaded, console error count was 0, 5 canvas nodes were visible, 3 canvas edges were present, run/stop controls were visible, Prompt/image/Agent text rendered, the image-preview stage rendered, the image-preview toolbar exposed 4 buttons, and no Vite error overlay was shown.
- Browser screenshot capture timed out twice during `Page.captureScreenshot`, so this round does not have a saved screenshot artifact.
- `git diff --check` reported only the known LF/CRLF working-copy warnings and no whitespace errors.
- Manual/API smoke is still required for real provider-backed image generation, text generation, Codex image generation, Agent runs, Meta/ecommerce runs, graph compile behavior, and edge compatibility across imported legacy projects.

## Round 56 Canvas CSS Simplification

Date: 2026-06-05

Round 56 simplifies the canvas CSS override layer without changing component markup, class names, persisted data, or the visual language. The pass focuses on duplicate historical Meta/ecommerce layout overrides in `src/styles/canvasMiro.css`, where several late-stage "final" blocks repeated the same declarations from earlier UI fixes.

### Changes

- Removed two earlier duplicate source/parameter layout blocks for Meta/ecommerce image generation settings.
- Kept the later `Final applied source/parameter layout` block as the remaining source of truth for that intermediate override.
- Raised the specificity of the final combined Meta/ecommerce selector by using `:is(.free-node--ecommerce-poster.free-node--ecommerce-poster, .ecommerce-poster-node.ecommerce-poster-node)` so it can replace the trailing ecommerce-only duplicate rules without losing cascade priority.
- Removed the trailing ecommerce-only duplicate final rules that repeated settings-panel, toolbar, provider-column, parameter-column, control-row, and run-button declarations already covered by the combined selector.
- Preserved all existing component class names, CSS import order, color values, dimensions, responsive breakpoints, theme files, node data, and runtime behavior.

### Size Checkpoint

- `src/styles/canvasMiro.css`: 8949 lines after simplification.
- Previous active-worktree checkpoint before this pass was 9392 lines.
- Net reduction in this round: about 443 lines.
- `src/styles/theme.css`: 13904 lines, unchanged.
- `src/styles/daylightBlue.css`: 6293 lines, unchanged.
- `src/components/WorkflowCanvas.tsx`: 5186 lines, unchanged.
- `src/components/canvas/CanvasNodeCard.tsx`: 4528 lines, unchanged.

### Verification Notes

- TypeScript passed after the CSS cleanup with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- Duplicate CSS scan showed the largest exact duplicate group in `canvasMiro.css` dropped from 6 repeated blocks to 4 repeated blocks; deeper Meta/ecommerce responsive overrides were intentionally left for a future visual-QA pass.
- Headless Edge screenshot for app load was saved at `artifacts/round-56-canvas-css-simplification.png`; Edge reported local extension-read warnings, but the screenshot file was generated.
- Headless canvas-internal screenshot did not succeed because the temporary profile did not reach a populated canvas; the blank capture was deleted and should not be treated as a passed visual check.
- `git diff --check` reported only the known LF/CRLF working-copy warnings and no whitespace errors.
- Manual visual smoke remains required for selected Meta/ecommerce poster nodes, image-preview selected toolbar placement, selected-node HUD image actions, light theme overrides, and mobile-width Meta/ecommerce controls.

## Round 57 Automated Smoke Closeout

Date: 2026-06-05

Round 57 closes the sixth stage by turning the basic canvas-open regression check into a repeatable local smoke command. This round does not change canvas business behavior. It adds a headless Chromium/CDP script that seeds a temporary local project, opens the free canvas, checks the core DOM surface, verifies no runtime errors were captured, dismisses the asynchronous system announcement modal, and saves a screenshot artifact for review.

### Changes

- Added `scripts/canvas-smoke-check.mjs`.
- Added `npm run smoke:canvas` as the repeatable canvas smoke entry in `package.json`.
- The smoke script uses only Node built-ins plus the local Chrome/Edge executable; no new npm dependency was added.
- The script seeds a temporary `Canvas Smoke Project` through existing localStorage keys without changing persisted data formats.
- The script verifies `.workflow-canvas`, at least 3 `.node-position` elements, the canvas topbar, the bottom-right HUD, absence of the Vite error overlay, and absence of captured runtime console errors/exceptions/log errors.
- The script includes CDP navigation recovery for blank/intermediate documents and closes the system announcement modal before saving the screenshot.
- Screenshot artifact for this round: `artifacts/round-57-canvas-smoke.png`.

### Verification Notes

- `npm run smoke:canvas` passed and saved `artifacts/round-57-canvas-smoke.png`.
- Smoke metrics from the passing run: title `牛肉丸AI画布`, readyState `complete`, 3 canvas nodes, 1 canvas edge, topbar present, HUD present, no Vite overlay, 0 console errors, 0 exceptions, 0 log errors, announcement dismissed before screenshot.
- TypeScript passed with `.\\node_modules\\.bin\\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build completed with exit code 0 and refreshed `dist/` assets.
- Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- Canvas knowledge dependency scan still found no direct `knowledge/(context|storage|retrieval)` imports inside `src/canvas`.
- `git diff --check` reported only the known LF/CRLF working-copy warnings and no whitespace errors.

### Sixth-Stage Closeout

- Rounds 50-57 preserved existing canvas feature scope while improving selected image-preview reachability, moving selected image-preview orchestration out of the workflow shell, thinning image-preview/meta output card UI, slicing low-risk workflow-store contracts/helpers, splitting node registry families, simplifying duplicate CSS, and adding repeatable automated smoke coverage.
- The remaining high-value work is now broader quality hardening rather than another immediate large extraction pass.

### Remaining Manual Smoke

- Real provider-backed text/image/Codex/Agent/Meta runs.
- Real browser download behavior outside headless smoke.
- Image refine mask, revision, export, flatten, and provider-backed refine flows.
- Knowledge Base upload/classification/vector rebuild/import/export flows.
- Imported legacy projects with dense edges and older persisted node data.

## Round 58 Smoke Tooling Split

Date: 2026-06-05

Round 58 starts the post-closeout quality-hardening pass by keeping the new automated smoke coverage maintainable. It splits the Round 57 smoke script into focused script modules without changing app business behavior, persisted data, node contracts, provider ownership, or the canvas UI.

### Changes

- Added `scripts/canvas-smoke/cdpClient.mjs` for DevTools WebSocket command dispatch, pending command timeout handling, console error collection, exception collection, log collection, fire-and-forget commands, and close cleanup.
- Added `scripts/canvas-smoke/smokeBrowser.mjs` for Chromium executable discovery, free-port allocation, CDP HTTP fetch helpers, DevTools endpoint polling, headless browser launch, browser warning collection, process-exit waiting, and temporary profile cleanup.
- Updated `scripts/canvas-smoke-check.mjs` to import these helpers and remain focused on the canvas-specific scenario: seed local project, navigate, wait for canvas DOM, summarize runtime issues, dismiss announcements, capture screenshot, and print the smoke result.
- Increased CDP endpoint polling tolerance after the split so slow local Chrome/Edge startup does not create false failures.
- Kept `npm run smoke:canvas` unchanged.

### Size Checkpoint

- `scripts/canvas-smoke-check.mjs`: 241 lines after split, down from 446 lines.
- `scripts/canvas-smoke/cdpClient.mjs`: 89 lines.
- `scripts/canvas-smoke/smokeBrowser.mjs`: 133 lines.

### Verification Notes

- `node --check` passed for `scripts/canvas-smoke-check.mjs`, `scripts/canvas-smoke/cdpClient.mjs`, and `scripts/canvas-smoke/smokeBrowser.mjs`.
- `npm run smoke:canvas` passed and saved `artifacts/round-58-canvas-smoke.png`.
- Smoke metrics from the passing run: title `牛肉丸AI画布`, readyState `complete`, 3 canvas nodes, 1 canvas edge, topbar present, HUD present, no Vite overlay, 0 console errors, 0 exceptions, 0 log errors, announcement dismissed before screenshot.
- TypeScript passed with `.\\node_modules\\.bin\\tsc.cmd -p tsconfig.app.json --noEmit`.
- Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- `git diff --check` reported only the known LF/CRLF working-copy warnings and no whitespace errors.
- Production build was not rerun in this round because only Node smoke tooling and documentation changed; the Round 57 production build had already completed with exit code 0.

### Remaining Manual Smoke

- Same as Round 57: real provider-backed text/image/Codex/Agent/Meta runs, real downloads, image refine edit/export/refine flows, Knowledge Base workflows, and imported legacy project compatibility.

## Rounds 59-63 Automated Regression Expansion

Date: 2026-06-05

Rounds 59-63 complete the seventh-stage automated regression expansion in one implementation pass. The goal is to make `npm run smoke:canvas` cover the most fragile canvas entry points without relying on the user's real local projects or calling real providers.

### Round Mapping

| Round | Focus | Completed Coverage |
| --- | --- | --- |
| 59 | Canvas interaction checks | Added automated checks for the seeded canvas shell, topbar, HUD, node selection, status bar, and graph presence. |
| 60 | Stable test selectors | Added focused `data-testid` markers to canvas root, topbar actions, more menu items, API popover, HUD controls, node frames/cards, image-preview controls, Knowledge Base panel, and image-edit workspace. |
| 61 | Image preview action path | Smoke now selects a seeded image-preview node, verifies the image-preview toolbar, confirms retouch/download are real actions while grid/split remain planned, checks selected-image HUD action enablement, and opens/closes the image-edit workspace. |
| 62 | Knowledge panel linkage | Smoke now opens the Knowledge Base panel from the topbar More menu, verifies the panel sees the seeded canvas graph, and closes it through a stable control. |
| 63 | Quality gate cleanup | Added reusable smoke assertion/scenario modules and `npm run verify:canvas` to run TypeScript plus the extended canvas smoke gate. |

### Changes

- Added `scripts/canvas-smoke/smokeAssertions.mjs` for page evaluation, selector waits, click helpers, and smoke assertions.
- Added `scripts/canvas-smoke/canvasSmokeScenarios.mjs` for the extended canvas interaction scenarios.
- Updated `scripts/canvas-smoke-check.mjs` to seed project-scoped workflow state with 4 nodes, 1 persisted canvas edge, and an image-preview asset id before running the scenario checks.
- Added `typecheck` and `verify:canvas` scripts in `package.json`.
- Added stable testing hooks across the canvas shell, topbar, HUD, node layer/card, image preview toolbar/stage, Knowledge Base panel, and image-edit workspace.

### Verification Notes

- `node --check` passed for `scripts/canvas-smoke-check.mjs`, `scripts/canvas-smoke/canvasSmokeScenarios.mjs`, and `scripts/canvas-smoke/smokeAssertions.mjs`.
- TypeScript passed with `.\\node_modules\\.bin\\tsc.cmd -p tsconfig.app.json --noEmit`.
- Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- `npm run verify:canvas` passed.
- `npm run smoke:canvas` passed and saved `artifacts/round-63-canvas-smoke.png`.
- Passing smoke scenarios covered 4 seeded nodes, topbar/API settings, More menu items, Knowledge Base open/close, HUD pan settings, image-preview selected toolbar/HUD actions, image-edit workspace open/close, no Vite overlay, 0 console errors, 0 exceptions, and 0 browser log errors.
- `git diff --check` continued to report only the known LF/CRLF working-copy warnings and no whitespace error lines.

### Remaining Manual Smoke

- Real provider-backed text/image/Codex/Agent/Meta runs.
- Real browser/system download verification outside headless smoke.
- Image-edit mask painting, revision history, export/download, flatten, and provider-backed refine flows.
- Knowledge Base import/export, file ingestion, classification, vector rebuild, and duplicate handling side effects.
- Legacy imported projects with dense graphs and older persisted node data.

## Eighth-Stage Plan: Rounds 64-69

Date: 2026-06-05

The eighth stage has 6 steps. It keeps the current free-form canvas behavior intact and focuses on a stable UI design-system layer for canvas primitives, semantic surfaces, responsive tokens, and automated checks. It is intentionally a metadata/token pass, not a broad visual redesign.

| Round | Focus | Intended Outcome |
| --- | --- | --- |
| 64 | UI design-system baseline | Add a versioned canvas UI metadata layer for shared primitives without changing their public behavior. |
| 65 | Primitive unification | Mark buttons, icon buttons, panels, menus, menu items, toolbars, badges, empty states, and select shells with stable design-system attributes. |
| 66 | Node card visual system | Add semantic node-card/frame/status hooks and token-backed selected/status styling. |
| 67 | Panel and dialog surfaces | Add semantic surface markers to topbar, HUD, API popover, Knowledge Base, image preview, and image-edit workspace. |
| 68 | Token and responsive layer | Add shared control/panel/node/focus/selection tokens and scoped attribute-based CSS rules. |
| 69 | Quality gate closeout | Extend automated smoke to assert UI metadata, semantic surfaces, CSS tokens, and image-preview/image-edit surface linkage. |

## Rounds 64-69 UI Design System Pass

Date: 2026-06-05

Rounds 64-69 completed the eighth-stage UI system pass in one implementation batch. The product UI remains the same free-form canvas, but key controls and surfaces now expose stable metadata for future style cleanup, smoke checks, and lower-risk component extraction.

### Changes

- Added `src/components/canvas/ui/designSystem.ts` with `CANVAS_UI_SYSTEM_VERSION = 'phase-8-ui-v1'` and `canvasUiAttributes()`.
- Wired versioned `data-canvas-ui` metadata into `CanvasButton`, `CanvasIconButton`, `CanvasPanel`, `CanvasMenu`, `CanvasMenuItemButton`, `CanvasSelectShell`, `CanvasBadge`, `CanvasEmptyState`, and `CanvasToolbar`.
- Added semantic `data-canvas-surface` markers for the canvas root, topbar, topbar More menu, API settings popover, HUD panels/popover, Knowledge Base panel, node frame, node card, image-preview toolbar/stage, and image-edit workspace.
- Added node status metadata through `data-canvas-node-status`.
- Added a Phase 8 token layer in `src/styles/canvasMiro.css` for shared control height, control/panel/node radius, borders, focus ring, selected ring, accent, danger, and muted values.
- Added narrow attribute-based CSS rules for active/disabled/focus primitive states, selected node-card styling, node status borders, panel/menu radius, and mobile menu constraints.
- Extended `scripts/canvas-smoke/canvasSmokeScenarios.mjs` to assert UI primitive versioning, expected primitive kinds, expected semantic surfaces, CSS token presence, API/HUD/Knowledge surfaces, image-preview toolbar/stage metadata, and image-edit workspace surface metadata.

### Verification Notes

- `node --check` passed for `scripts/canvas-smoke-check.mjs`, `scripts/canvas-smoke/canvasSmokeScenarios.mjs`, and `scripts/canvas-smoke/smokeAssertions.mjs`.
- TypeScript passed with `.\\node_modules\\.bin\\tsc.cmd -p tsconfig.app.json --noEmit`.
- `npm run verify:canvas` passed.
- Passing smoke used `http://127.0.0.1:5175/`, Chrome, 4 seeded nodes, no Vite overlay, 0 console errors, 0 exceptions, and 0 browser log errors.
- Smoke confirmed `uiVersionCount: 15`, base UI kinds `panel` and `button`, More menu UI kind `menu`, 9 menu items marked as `menu-item`, image-preview toolbar UI kind `toolbar`, and CSS tokens including `--canvas-ui-control-height`.
- Smoke confirmed semantic surfaces including `canvas-root`, `topbar`, `zoom-hud`, `bottom-hud`, `status-bar`, `node-frame`, `node-card`, `api-settings-popover`, `topbar-more-menu`, `knowledge-panel`, `pan-settings-popover`, `image-preview-stage`, `image-preview-toolbar`, and `image-edit-workspace`.
- Smoke screenshot saved at `artifacts/round-69-canvas-smoke.png`.

### Remaining Manual Smoke

- Real provider-backed text/image/Codex/Agent/Meta runs.
- Real browser/system download verification outside headless smoke.
- Image-edit mask painting, revision history, export/download, flatten, and provider-backed refine flows.
- Knowledge Base import/export, file ingestion, classification, vector rebuild, and duplicate handling side effects.
- Dense real projects on light/dark themes to confirm the new token layer does not expose layout regressions outside the seeded smoke graph.

## Ninth-Stage Plan: Rounds 70-75

Date: 2026-06-05

The ninth stage deepens node pluginization after the seventh-stage automated checks and eighth-stage UI metadata layer. It keeps all current node behavior, provider execution, storage keys, node type strings, ports, and canvas UI intact. The stage starts with an auditable plugin manifest before migrating any remaining node-family ownership.

| Round | Focus | Intended Outcome |
| --- | --- | --- |
| 70 | Node plugin manifest baseline | Add a versioned manifest and automated check covering every `CanvasNodeType`, runtime module, view ownership, execution status, and fallback state. |
| 71 | Node plugin registry facade | Route node module/view lookup through a small plugin facade while preserving existing compatibility exports. |
| 72 | Fallback node view inventory | Split remaining card-fallback node-family UI into explicit fallback modules or documented placeholders. |
| 73 | Executable node plugin contracts | Add executor capability metadata for provider-backed, inline, planned, and passive nodes without changing run output. |
| 74 | Smoke/plugin linkage | Extend smoke or static checks so seeded nodes prove their runtime and UI plugin metadata remains aligned. |
| 75 | Ninth-stage closeout | Re-run full gates, record current fallback count, and decide whether the next stage should target runtime engine or remaining UI extraction. |

## Round 70 Node Plugin Manifest Baseline

Date: 2026-06-05

Round 70 starts the ninth stage with a low-risk pluginization baseline. This round does not change business behavior. It adds a source-controlled manifest that describes which node types have runtime modules, registered node views, card fallback views, and execution capability, then adds a script gate to catch missing or stale node registrations.

### Changes

- Added `src/canvas/nodes/nodePluginManifest.json` with `phase-9-node-plugins-v1`.
- Added `src/canvas/nodes/pluginManifest.ts` as the typed manifest export.
- Exported the manifest and manifest types from `src/canvas/nodes/index.ts`.
- Added `scripts/verify-canvas-node-plugins.mjs` to validate all 13 `CanvasNodeType` values are covered exactly once.
- The verification script checks runtime module existence, runtime export names, runtime family metadata, node definition registry wiring, registered view module existence, registered view export names, and node-view registry wiring.
- Added `npm run verify:node-plugins`.
- Updated `npm run verify:canvas` so TypeScript, node-plugin verification, and headless canvas smoke run together.

### Verification Notes

- `node --check scripts/verify-canvas-node-plugins.mjs` passed.
- `npm run verify:node-plugins` passed with 13 nodes, 7 registered views, 6 card fallback views, and 8 node families.
- TypeScript passed with `.\\node_modules\\.bin\\tsc.cmd -p tsconfig.app.json --noEmit`.
- `npm run verify:canvas` passed.
- Passing smoke used `http://127.0.0.1:5175/`, Chrome, 4 seeded nodes, no Vite overlay, 0 console errors, 0 exceptions, and 0 browser log errors.
- Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- Knowledge boundary scan found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- Image refine boundary scan found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.

### Remaining Manual Smoke

- Real provider-backed text/image/Codex/Agent/Meta runs.
- Real browser/system download verification outside headless smoke.
- Image-edit mask painting, revision history, export/download, flatten, and provider-backed refine flows.
- Knowledge Base import/export, file ingestion, classification, vector rebuild, and duplicate handling side effects.
- Legacy imported projects with node types created before the manifest existed.

## Rounds 71-75 Node Pluginization Closeout

Date: 2026-06-05

Rounds 71-75 complete the ninth-stage node pluginization pass. The goal was to make node ownership auditable through plugin-style registries and manifest metadata while preserving every existing node type, port, provider path, storage key, canvas behavior, and card rendering path.

### Round Mapping

| Round | Focus | Completed Outcome |
| --- | --- | --- |
| 71 | Node plugin registry facade | Added `src/canvas/nodes/pluginRegistry.ts`; `createCanvasNodeDefinitions` now builds from plugin modules and injects executors by node type while keeping existing public exports compatible. |
| 72 | Fallback node view inventory | Extended `nodePluginManifest.json` with explicit `viewFallback` ownership and reasons for the six card-fallback node types. |
| 73 | Executable node plugin contracts | Added manifest capabilities for `graph-executor`, `provider-backed`, `inline-action`, `planned-placeholder`, `passive`, `registered-view`, and `fallback-view`. |
| 74 | Smoke/plugin linkage | Added UI plugin metadata to `CanvasNodeCard` DOM output and extended canvas smoke to prove seeded nodes expose aligned plugin metadata. |
| 75 | Ninth-stage closeout | Re-ran node-plugin, TypeScript, canvas smoke, build, boundary, and whitespace gates; recorded the current pluginization counts and remaining manual smoke. |

### Architectural Notes

- The UI view facade lives in `src/components/canvas/nodes/views/pluginViewRegistry.ts`.
- The UI facade reads only the typed manifest from `src/canvas/nodes/pluginManifest.ts`; it does not import the runtime plugin registry or the `src/canvas/nodes` barrel. This keeps component rendering from pulling in runtime executor wiring.
- `CanvasNodeCard` now exposes plugin metadata through DOM attributes so future smoke tests can detect stale node/view/executor ownership without coupling to internal React component names.
- Current plugin counts are 13 nodes, 7 registered views, 6 card-fallback views, 4 graph executors, 1 inline action, 2 planned placeholders, and 8 node families.

### Verification Notes

- `node --check scripts/verify-canvas-node-plugins.mjs` passed.
- `node --check scripts/canvas-smoke/canvasSmokeScenarios.mjs` passed.
- `npm run verify:node-plugins` passed with manifest version `phase-9-node-plugins-v1`.
- TypeScript passed with `npm run typecheck`.
- `npm run verify:canvas` passed.
- `npm run build` passed; only the known Vite chunk-size warning was reported.
- Boundary scans confirmed knowledge, image-refine, and component-to-runtime-plugin imports stayed inside the intended layers.
- `git diff --check` passed apart from known LF/CRLF normalization warnings.

### Remaining Manual Smoke

- Real provider-backed text/image/Codex/Agent/Meta runs.
- Real browser/system download verification outside headless smoke.
- Image-edit mask painting, revision history, export/download, flatten, and provider-backed refine flows.
- Knowledge Base import/export, file ingestion, classification, vector rebuild, and duplicate handling side effects.
- Legacy imported projects with node types created before the manifest existed.

### Next-Stage Recommendation

The next stage should target runtime engine contracts rather than more UI extraction first. Node plugin ownership is now visible enough to support deeper execution planning: separate executor scheduling, provider run contracts, node result persistence, retry/error normalization, and manual/API smoke fixtures without changing the canvas data model.

## Tenth-Stage Plan: Rounds 76-81

Date: 2026-06-05

The tenth stage follows the node pluginization closeout by cleaning the canvas run-engine chain. It keeps all current canvas features, node type strings, ports, provider behavior, storage keys, local project compatibility, image assets, Knowledge Base flows, and image refine data structures intact. The stage focuses on making the runtime path easier to reason about: compile graph, create run context, execute planned nodes, write node results, normalize failure handling, and select providers.

| Round | Focus | Intended Outcome |
| --- | --- | --- |
| 76 | Runtime chain audit | Reconfirm the current chain from `graphCompiler` to `canvasRunner`, node executors, store updates, toast feedback, cancellation, provider calls, image assets, and logs. |
| 77 | Store-backed run context | Move workflow/api/toast store binding into a focused context factory while preserving mutation options and running-state persistence behavior. |
| 78 | Plan executor split | Move the per-node execution loop, cancellation attachment, executor lookup, abort handling, and success commit calls out of the entry runner. |
| 79 | Run lifecycle writer | Move failure patching, success patching, completion toast, and meta-branch rerun commit behavior into a lifecycle module. |
| 80 | Provider adapter boundary | Move shared text/image provider resolution into runtime provider adapters used by generator, agent, and meta-instruction executors. |
| 81 | Run-engine verification closeout | Add a static run-engine boundary gate, wire it into `verify:canvas`, and rerun full gates. |

## Rounds 76-81 Run Engine Closeout

Date: 2026-06-05

Rounds 76-81 complete the tenth-stage run-engine cleanup. This pass did not change graph compilation rules, node executability, node plugin ownership, provider request payloads, node ports, project persistence, IndexedDB image storage, or rendered canvas UI. It separated the runner entry from store binding, plan execution, lifecycle commits, and provider selection.

### Changes

- Added `src/canvas/execution/runContextFactory.ts` for store-backed `CanvasExecutionContext` creation.
- Added `src/canvas/execution/planExecutor.ts` for plan node iteration, executor lookup, cancellation attachment, abort normalization, and success commits.
- Added `src/canvas/execution/runLifecycle.ts` for failure patches, success patches, completion toast, and meta-instruction branch rerun result commits.
- Added `src/canvas/runtime/providerAdapters.ts` for shared text provider, image provider, Codex OpenAI image provider, and settings-backed image provider resolution.
- Updated `src/canvas/execution/canvasRunner.ts` so it now coordinates compile/start/finish only and delegates the execution internals.
- Updated generator, agent, and meta-instruction executors to use runtime provider adapters instead of local duplicate provider selection helpers.
- Added `scripts/verify-canvas-run-engine.mjs`.
- Added `npm run verify:run-engine`.
- Updated `npm run verify:canvas` to run TypeScript, node-plugin verification, run-engine verification, and canvas smoke.

### Architectural Notes

- `canvasRunner.ts` no longer imports `useApiStore`, `useToastStore`, `getNodeDefinition`, node result patch helpers, generation-history merge helpers, or cancellation node attachment directly.
- Provider selection logic now has a single runtime-facing adapter boundary for text, image, Codex OpenAI image fallback, and meta-instruction settings-backed image providers.
- Result writing remains behavior-compatible: running node patches still avoid persistence, successful nodes still merge generated history through the existing writer, and failure toasts still use the existing copy.
- Meta-instruction branch reruns keep their specialized branch-state behavior; only their final commit and provider lookup boundaries moved.

### Verification Notes

- `node --check scripts/verify-canvas-run-engine.mjs` passed.
- `npm run verify:run-engine` passed with stage `phase-10-run-engine-v1`.
- TypeScript passed with `npm run typecheck`.
- `npm run verify:canvas` passed.
- `npm run build` passed; only the known Vite chunk-size warning was reported.

### Remaining Manual Smoke

- Real provider-backed text/image/Codex/Agent/Meta runs.
- Real cancellation/stop behavior during long text, image, Codex, Agent, and meta-instruction runs.
- Real image asset save/history behavior after provider-backed image generation.
- Image-edit mask painting, revision history, export/download, flatten, and provider-backed refine flows.
- Knowledge Base import/export, file ingestion, classification, vector rebuild, and duplicate handling side effects.
- Legacy imported projects with pre-refactor node data.

### Next-Stage Recommendation

The next stage should focus on real scenario regression and release-hardening rather than more architecture churn: provider-backed manual smoke fixtures, cancellation/retry test cases, legacy project import samples, image refine manual QA scripts, and Knowledge Base side-effect checks.

## Eleventh-Stage Plan: Rounds 82-87

Date: 2026-06-05

The eleventh stage follows the run-engine cleanup with release hardening. This stage intentionally avoids broad architecture churn. It keeps all current canvas features, provider request behavior, node type strings, ports, project storage, IndexedDB image assets, Knowledge Base data, and image refine state intact while making release-critical scenarios explicit and harder to regress.

| Round | Focus | Intended Outcome |
| --- | --- | --- |
| 82 | Real provider run regression | Define manual/API coverage for provider-backed text, image, Codex, Agent, and Meta runs. |
| 83 | Stop/cancel/failure regression | Define manual/API coverage for stop, cancel, late completion suppression, and provider failure handling. |
| 84 | Image asset chain regression | Cover generated history, persisted assets, reload behavior, cleanup, and real download entry points. |
| 85 | Image refine full regression | Cover workspace entry, layers, transforms, masks, revisions, export, flatten, composition download, and provider-backed refine. |
| 86 | Knowledge Base and legacy compatibility regression | Cover Knowledge Base import/export, ingestion, classification, vector rebuild, duplicate audit, canvas sync, and old project loading. |
| 87 | Release closeout gates | Add release-hardening documentation and static gates, then rerun automated verification. |

## Rounds 82-87 Release Hardening Closeout

Date: 2026-06-05

Rounds 82-87 formalize the release-hardening pass after the tenth-stage runtime cleanup. The code changes are intentionally small: stable UI test markers, expanded smoke assertions, a manual/API hardening checklist, and a static verification gate. Real provider success remains a manual/API responsibility because local smoke cannot honestly prove external OpenAI-compatible, Gemini, Codex, Agent, or Meta execution.

### Changes

- Added `docs/qa/canvas-release-hardening-checklist.md` for the Round 82-87 manual/API regression contract.
- Added `scripts/verify-canvas-release-hardening.mjs` to validate the checklist, smoke coverage, package gate, Knowledge Base entry markers, and image-refine entry markers.
- Added `npm run verify:release-hardening`.
- Updated `npm run verify:canvas` to include release-hardening verification before canvas smoke.
- Extended `scripts/canvas-smoke/canvasSmokeScenarios.mjs` to check run/stop controls, image-preview toolbar/HUD/stage download entry points, Knowledge Base release-hardening entry points, and image-refine workspace controls.
- Added stable `data-testid` markers to Knowledge Base import/export, advanced tools, vector rebuild, duplicate audit, canvas sync, and classification controls.
- Added stable `data-testid` markers to image-refine undo/redo, output, flatten, workflow export, composition download, prompt controls, mask controls, and revision manager.

### Preserved Contracts

- No node type strings, port ids, graph data, localStorage keys, IndexedDB asset formats, provider request payloads, Knowledge Base storage formats, or image-refine persisted state were changed.
- Real provider-backed text/image/Codex/Agent/Meta calls still use the existing runtime/provider paths.
- Knowledge Base import/export, vector rebuild, duplicate audit, classification, and canvas sync behavior remains behind the existing panel workflows.
- Image refine layer, mask, revision, export, composition, and node output behavior remains behind the existing image-edit workspace controllers.

### Verification Notes

- `node --check scripts/verify-canvas-release-hardening.mjs` passed.
- `npm run verify:release-hardening` passed with `phase-11-release-hardening-v1`.
- `npm run verify:canvas` passed and now includes TypeScript, node-plugin verification, run-engine verification, release-hardening verification, and canvas smoke.
- Canvas smoke passed with 4 seeded nodes, 2 DOM-rendered edges, run/stop controls present, Knowledge Base release-hardening controls present, image-preview download entry point count 3, image-refine workspace controls present, 0 console errors, 0 exceptions, and 0 browser log errors.
- `npm run build` passed; the known Vite chunk-size warning remains a performance follow-up.
- `git diff --check` passed with only known LF/CRLF working-copy warnings.

### Remaining Manual/API Smoke

- Real provider-backed text, image, Codex, Agent, and Meta runs.
- Real stop/cancel behavior during long provider, Codex, Agent, and Meta runs.
- Real browser/system downloads from image-preview toolbar, selected-image HUD, preview stage footer, and image-refine composition export.
- Full image-refine mask painting, provider-backed refine, revision compare/rollback/use-result, flatten, and workflow JSON export.
- Knowledge Base import/export, file ingestion, AI classification, vector rebuild, duplicate audit, and canvas sync side effects.
- Legacy localStorage project loading with existing nodes, edges, providers, viewport, image assets, generation history, Knowledge Base records, and image-refine state.

## Twelfth-Stage Plan: Rounds 88-93

Date: 2026-06-05

The twelfth stage turns the release-hardening gate into a release-candidate gate. It does not start another deep refactor. It keeps the existing canvas behavior, project storage, provider contracts, image asset formats, Knowledge Base formats, and image-refine state intact while locking down the evidence needed for real project acceptance.

| Round | Focus | Intended Outcome |
| --- | --- | --- |
| 88 | Real API fixture evidence | Record manual/API fixture requirements for provider-backed text, image, Codex, Agent, and Meta runs. |
| 89 | Legacy project compatibility | Lock the compatibility contract for localStorage projects, migrations, project deletion, image assets, and reload behavior. |
| 90 | Large canvas performance | Lock the large canvas contract for spatial index culling, minimap, visible-node counts, and interaction responsiveness. |
| 91 | File import/export/download/cleanup | Lock canvas JSON import, Knowledge Base JSON import/export, image downloads, IndexedDB assets, and cleanup protection. |
| 92 | UI and interaction polish | Lock the final visual/interaction checklist for overlap, disabled states, pointer, wheel, keyboard, lasso, and modals. |
| 93 | Release candidate acceptance | Add the release-candidate checklist and static gate, then rerun full verification. |

## Rounds 88-93 Release Candidate Closeout

Date: 2026-06-05

Rounds 88-93 complete the release-candidate gate after the release-hardening pass. The implementation adds documentation and static verification around the areas most likely to break in real projects: API fixtures, old localStorage projects, large canvases, image assets, import/download/export paths, cleanup protection, UI overlap, and release acceptance.

### Changes

- Added `docs/qa/canvas-release-candidate-checklist.md` for the Round 88-93 release-candidate contract.
- Added `scripts/verify-canvas-release-candidate.mjs`.
- Added `npm run verify:release-candidate`.
- Updated `npm run verify:canvas` to run TypeScript, node-plugin verification, run-engine verification, release-hardening verification, release-candidate verification, and canvas smoke.
- The release-candidate static gate checks project compatibility sources, image asset sources, file import/download/Knowledge Base export sources, cleanup protection, large canvas spatial/edge indexing, smoke continuity, and package scripts.

### Preserved Contracts

- No node type strings, port ids, graph data, localStorage keys, IndexedDB schema, provider request payloads, Knowledge Base storage formats, or image-refine persisted state were changed.
- The new release-candidate gate is additive and does not weaken the existing release-hardening gate.
- Real API fixture success remains manual/API evidence because local static checks cannot prove external provider success.

### Verification Notes

- `node --check scripts/verify-canvas-release-candidate.mjs` passed.
- `npm run verify:release-candidate` passed with `phase-12-release-candidate-v1`.
- `npm run verify:canvas` passed and now includes the release-candidate gate.
- Canvas smoke passed with 4 seeded nodes, 2 DOM-rendered edges, run/stop controls present, Knowledge Base release-hardening controls present, image-preview download entry point count 3, image-refine workspace controls present, 0 console errors, 0 exceptions, and 0 browser log errors.
- `npm run build` passed; the known Vite chunk-size warning remains a performance follow-up.
- `git diff --check` passed with only known LF/CRLF working-copy warnings.

### Remaining Manual/API Smoke

- Real provider-backed API fixtures for text, image, Codex image, Codex Agent, Agent with Knowledge Base, and Meta/ecommerce poster branch generation.
- Legacy localStorage project samples created before the current refactor.
- Large project fixture with at least 100 nodes and 150 edges.
- Real system downloads and imported/exported files opened in a fresh project.
- UI overlap sweep across selected node HUD, image-preview toolbar, delete buttons, Knowledge Base, image-refine header/prompt bar, and bottom HUD.

## Sixth-Stage Plan: Rounds 50-57

Date: 2026-06-04

The sixth stage starts after the fifth-stage closeout and focuses on measured simplification rather than feature removal. Existing canvas features, node data, provider ownership, local project storage, image-refine data structures, and knowledge contracts remain preserved.

| Round | Focus | Intended Outcome |
| --- | --- | --- |
| 50 | Baseline smoke and image-preview action stability | Re-check the current canvas surface and make image-preview retouch/download actions reachable even when the selected node is near a viewport edge. |
| 51 | Workflow shell thinning | Continue moving preview, modal, keyboard, panel, and viewport orchestration out of `WorkflowCanvas.tsx`. |
| 52 | Node card thinning | Continue extracting image-preview, prompt, model-call, result, and generator card sections from `CanvasNodeCard.tsx`. |
| 53 | Ecommerce/meta-instruction panel extraction | Move the remaining high-risk ecommerce poster/meta-instruction panel UI into node-owned modules. |
| 54 | Workflow store slicing | Split `workflowStore.ts` by project, node/edge, provider, run state, history, and persistence responsibilities. |
| 55 | Node registry family split | Split `nodeRegistry.ts` by node family while keeping one compatibility export surface. |
| 56 | Canvas CSS simplification | Consolidate repeated node, toolbar, panel, and image-preview style rules without changing the visual language. |
| 57 | Automated smoke closeout | Add/record repeatable smoke checks and close the sixth stage with type/build/browser verification. |

## Round 50 Baseline Smoke and Image Preview Action Stability

Date: 2026-06-04

Round 50 starts the sixth stage with a focused interaction fix rather than a broad refactor. The previous browser baseline showed that the image-preview node toolbar can become difficult to reach when the selected image node is close to the viewport edge. This round adds fixed HUD access to the same image-preview actions while preserving the existing node toolbar callbacks.

### Changes

- Added selected-image-preview retouch and download shortcuts to `src/components/canvas/CanvasHud.tsx`.
- Routed the new HUD retouch action through the existing `openImageEdit(node)` path.
- Routed the new HUD download action through the existing `downloadImageAsset(assetId, title)` path.
- Added derived selected-image-preview action state in `src/components/WorkflowCanvas.tsx` so HUD buttons enable only when the selected image preview has a usable edit node or downloadable asset.
- Slightly widened the selected-node mini HUD in `src/styles/canvasMiro.css` so the added image action buttons do not crowd the selected-node title.
- Preserved node-level image-preview toolbar behavior, image-refine workspace state, download naming, image asset lookup, and selected preview hide/collapse/restore actions.

### Verification Notes

- TypeScript passed after the code change with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- In-app browser smoke passed after reload: page title loaded as `牛肉丸AI画布`, console error count was 0, 5 canvas nodes were visible, the fixed selected-image HUD exposed enabled retouch/download buttons, HUD retouch opened the image-refine workspace, and HUD download clicked without a front-end error.
- `git diff --check` reported only the known LF/CRLF working-copy warnings and no whitespace errors.
- Manual/API smoke is still required for real provider-backed image refine runs, real system downloads, mask painting, and file export verification.

## Round 34 Workflow Shell Split 2

Date: 2026-06-04

Round 34 continued the workflow shell split by extracting low-risk pure helpers for image-preview gallery selection, canvas project import parsing, and connection target detection. The round keeps all current canvas features, graph data, node data, provider behavior, project persistence, and image asset persistence unchanged.

### Changes

- Added `src/canvas/features/image-preview/imagePreviewGallery.ts` for preview gallery item grouping, fallback titles, duplicate filtering, and current-image selection.
- Added `src/canvas/features/import-export/canvasProjectImport.ts` for JSON file parsing and `nodes` / `edges` validation.
- Extended `src/canvas/features/connection/connectionTargets.ts` with DOM target helpers for connection preview and completion.
- Updated `WorkflowCanvas.tsx` to call the new helpers instead of owning these details inline.

### Size Checkpoint

- `src/components/WorkflowCanvas.tsx`: current active-worktree checkpoint is 5213 lines.
- `src/canvas/features/image-preview/imagePreviewGallery.ts`: 88 lines.
- `src/canvas/features/import-export/canvasProjectImport.ts`: 25 lines.
- `src/canvas/features/connection/connectionTargets.ts`: 59 lines.

### Remaining Manual Smoke

- Open image preview from asset, history, output, and meta-instruction branch images.
- Navigate image preview gallery previous/next states.
- Import a valid canvas JSON file with viewport data and an invalid file missing `nodes` or `edges`.
- Complete connections to compatible and incompatible targets, self targets, reference slots, and empty-canvas action menu.
- Paste/import images and confirm saved image assets survive reload.

### Verification

- TypeScript passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- In-app browser smoke passed after reload: page title loaded as `牛肉丸AI画布`, console error count was 0, 5 canvas nodes were visible, run/stop controls were visible, and the image-preview toolbar exposed 4 buttons.

## Round 35 Node UI Pluginization 1

Date: 2026-06-04

Round 35 moved the low-risk prompt/text node UI behind a node-view registry. The goal is to stop adding node-family UI logic directly to `CanvasNodeCard.tsx` while keeping the existing card shell, fallback rendering, store updates, provider selection, inline text generation, and persisted canvas data unchanged.

### Changes

- Added the node-view contract under `src/components/canvas/nodes/views/types.ts`.
- Added the node-view registry under `src/components/canvas/nodes/views/registry.ts`.
- Added prompt/text view ownership under `src/components/canvas/nodes/views/text/TextNodeView.tsx`.
- Registered `prompt` and `text` node views through `src/components/canvas/nodes/views/index.ts`.
- `CanvasNodeCard.tsx` now resolves registered node views for title actions, custom preview rendering, and selected controls.
- Unregistered node types still use the existing `CanvasNodeCard.tsx` fallback.

### Size Checkpoint

- `src/components/canvas/CanvasNodeCard.tsx`: current active-worktree checkpoint is 5572 lines.
- `src/components/canvas/nodes/views/text/TextNodeView.tsx`: 124 lines.
- `src/components/canvas/nodes/views/types.ts`: 47 lines.
- `src/components/canvas/nodes/views/registry.ts`: 16 lines.
- `src/components/canvas/nodes/views/index.ts`: 9 lines.

### Remaining Manual Smoke

- Select prompt and text nodes and confirm the selected control dock still exposes the prompt editor, model picker, and inline generation button.
- Confirm title actions still copy, focus, and download prompt/text content.
- Confirm text node output editing still writes `textOutput`.
- Confirm generator/image/result/Agent/meta-instruction nodes still render through fallback UI.

### Verification

- TypeScript passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- In-app browser smoke passed after reload: page title loaded as `牛肉丸AI画布`, console error count was 0, 5 canvas nodes were visible, run/stop controls were visible, prompt title action buttons were rendered through the DOM, and the image-preview toolbar exposed 4 buttons.

## Round 36 Node UI Pluginization 2

Date: 2026-06-04

Round 36 registered the complex image/result/generator/model-call/agent node families in the node-view registry. The implementation uses slots so the large existing image preview widgets, generator parameter panel, image actions, and Agent panel stay behavior-compatible while the node-family ownership decision moves out of ad hoc `CanvasNodeCard.tsx` branching.

### Changes

- Added image node view ownership under `src/components/canvas/nodes/views/image/ImageNodeViews.tsx`.
- Added Agent node view ownership under `src/components/canvas/nodes/views/agent/AgentNodeView.tsx`.
- Extended the node-view contract with preview slots, floating toolbar slots, and selected-control slots.
- Registered `image`, `result`, `generator`, `model-call`, and `agent` node views.
- `NodePreviewStage` now asks the registry to route image preview, result preview, generator preview, model-call preview, and Agent empty preview.
- Image preview toolbar rendering now goes through the registered image view.
- Agent selected controls now go through the registered Agent view.

### Size Checkpoint

- `src/components/canvas/CanvasNodeCard.tsx`: current active-worktree checkpoint is 5609 lines.
- `src/components/canvas/nodes/views/types.ts`: 76 lines.
- `src/components/canvas/nodes/views/registry.ts`: 28 lines.
- `src/components/canvas/nodes/views/image/ImageNodeViews.tsx`: 24 lines.
- `src/components/canvas/nodes/views/agent/AgentNodeView.tsx`: 7 lines.
- `src/components/canvas/nodes/views/text/TextNodeView.tsx`: 124 lines.

### Remaining Manual Smoke

- Image preview refine/download toolbar actions.
- Result node image download and prompt editing.
- Generator collapsed/hidden/visible output preview states.
- Agent selected panel readiness, auth, knowledge, template, and run-button states.

### Verification

- TypeScript passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- In-app browser smoke passed after reload: page title loaded as `牛肉丸AI画布`, console error count was 0, 5 canvas nodes were visible, run/stop controls were visible, the image-preview stage and toolbar rendered, and prompt title action buttons were still present.

## Round 37 Runtime Input Resolver

Date: 2026-06-04

Round 37 extracted generator runtime input resolution from `nodeRegistry.ts` into `src/canvas/runtime/inputResolver.ts`. The goal is to keep node executors focused on provider calls and output writing while one runtime boundary owns upstream prompt text, upstream reference images, selected references, reference image dimensions, reference ordering, and prompt-required checks.

### Changes

- Added `src/canvas/runtime/inputResolver.ts`.
- `resolveCanvasGeneratorInputs` now returns prompt text, prompt parts, connected reference asset ids, selected reference asset ids, effective reference asset ids, and resolved reference image records.
- `canvasGeneratorPromptMissing` and `canvasGeneratorPromptError` centralize required-prompt checks.
- `nodeRegistry.ts` now uses the resolver for Codex image generation, normal image generation, and text generation.
- Removed the old inline `collectGeneratorInputs`, `sortReferenceImages`, and generator-local `textOutputForNode` from `nodeRegistry.ts`.
- Kept Agent and meta-instruction input collection unchanged in this round.

### Size Checkpoint

- `src/canvas/runtime/inputResolver.ts`: 109 lines.
- `src/canvas/nodeRegistry.ts`: current active-worktree checkpoint is 854 lines.
- `src/canvas/runtime/index.ts`: 61 lines.

### Remaining Manual Smoke

- Image generation with node prompt only.
- Image generation with connected prompt/text upstream nodes.
- Image generation with connected reference image nodes and selected reference subsets.
- Text generation with connected text nodes.
- Codex image generation with reference images.
- Missing prompt validation for image and text generator modes.

### Verification

- TypeScript passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- In-app browser smoke passed after reload: page title loaded as `牛肉丸AI画布`, console error count was 0, 5 canvas nodes were visible, run/stop controls were visible, the image-preview stage and toolbar rendered, and prompt title action buttons were still present.

## Round 38 Cancelable Run Controller

Date: 2026-06-04

Round 38 added the first true cancelable run-control layer for canvas execution. The implementation preserves the existing manual stop UI state patch from Round 29, but adds a runtime `AbortSignal` contract underneath it so executors and provider gateways can stop work instead of only changing visible node status.

### Changes

- Added `src/canvas/runtime/runCancellation.ts`.
- `runCancellation.ts` owns run ids, target-node registration, active node aliases, `AbortController` lifetime, run abort helpers, abort-message normalization, and cleanup.
- `CanvasRunContext` now carries optional `runId`, `signal`, `isCancelled`, and `throwIfCancelled`.
- `canvasRunner.ts` creates one cancellation record per run, attaches each executing node to that record, avoids success/failure write-back after cancellation, and releases the record in `finally`.
- `WorkflowCanvas.tsx` calls `abortCanvasNodeRuns` from the stop button before applying `createCanvasManualStopPatch`.
- Automatic image preview finalization now skips cancelled run results, preventing late async completions from overwriting stopped preview/source nodes.
- Text LLM calls, image-generation calls, Codex image calls, Agent calls, Codex Agent calls, and meta-instruction planning/branch generation now receive the run signal where supported.
- `GenerateImageInput` now supports optional `signal`; `generateImagesByCount`, OpenAI-compatible image fetches, Gemini image fetches, Codex sidecar turn/image waits, and Codex asset fetches all preserve default behavior when no signal is supplied.
- Kept graph compile behavior, node result shapes, generated history, image asset persistence, provider ownership, node type strings, port ids, localStorage, and IndexedDB compatibility unchanged.

### Verification

- TypeScript passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- In-app browser smoke passed after reload: page title loaded as `牛肉丸AI画布`, 5 canvas nodes were visible, run/stop controls were visible, the image-preview stage rendered, the image-preview toolbar exposed 4 buttons, Prompt node copy/edit/download buttons were present, and no Vite error overlay was shown.
- `git diff --check` reported only the known LF/CRLF working-copy warnings and no whitespace errors.

### Remaining Manual Smoke

- Stop a pending real provider text request.
- Stop pending OpenAI-compatible and Gemini image requests.
- Stop a pending Codex sidecar image or Agent request.
- Stop a meta-instruction branch batch while branches are running/queued.
- Confirm late provider completions do not rewrite stopped source or preview nodes.

## Round 39 Knowledge Panel Workflows

Date: 2026-06-04

Round 39 continued the fourth-stage feature-preserving refactor by moving Knowledge Base panel workflow logic out of the large panel component. The UI remains the same user-facing panel, but the panel now delegates model/filter helpers, ingestion helpers, AI classification batching, vector refresh, duplicate cleanup, import/export, library snapshot, and canvas sync operations to focused `src/knowledge/panel/*` modules.

### Changes

- Added `src/knowledge/panel/knowledgePanelModel.ts` for panel options, tag parsing, business metadata, record labels, record previews, empty draft creation, duplicate record ordering, and visible-record selection.
- Added `src/knowledge/panel/knowledgePanelIngestion.ts` for ingestion decision labels, auto-apply thresholds, duplicate upload notices, ingestion summaries, and feed item creation.
- Added `src/knowledge/panel/knowledgePanelClassificationWorkflow.ts` for provider issue detection, classification progress, batch timeout, batch execution, auto-apply behavior, pending suggestion collection, and failure reporting.
- Added `src/knowledge/panel/knowledgePanelWorkflows.ts` for project library status/save, JSON import/export, vector index refresh and toasts, duplicate audit/merge/keep flows, and canvas node/graph sync wrappers.
- Updated `src/components/KnowledgeBasePanel.tsx` to consume these modules for search/filter, library save/import/export, vector rebuild, AI classification, duplicate workflows, and canvas sync.
- Kept JSX layout extraction out of this round to avoid mixing workflow decomposition with visual changes.
- Preserved knowledge storage keys, the `src/knowledge-base` compatibility implementation layer, existing import/export formats, vector index behavior, canvas sync semantics, AI classification thresholds, and duplicate merge/keep behavior.

### Size Checkpoint

- `src/components/KnowledgeBasePanel.tsx`: current active-worktree checkpoint is 1580 lines.
- `src/knowledge/panel/knowledgePanelModel.ts`: 246 lines.
- `src/knowledge/panel/knowledgePanelClassificationWorkflow.ts`: 170 lines.
- `src/knowledge/panel/knowledgePanelIngestion.ts`: 80 lines.
- `src/knowledge/panel/knowledgePanelWorkflows.ts`: 127 lines.

### Verification

- TypeScript passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- In-app browser smoke passed: 5 canvas nodes were visible, run/stop controls were visible, the Knowledge Base panel opened from the More menu, `.knowledge-panel` rendered, and the panel showed Agent library, project library, vector index, list, upload/feed, and keyword search UI without a Vite error overlay.
- `git diff --check` reported only the known LF/CRLF working-copy warnings and no whitespace errors.

### Remaining Manual Smoke

- Keyword/tag search with domain/category filters.
- Upload/feed duplicate text and confirm duplicate notices and pending review counts.
- AI classification with a configured text provider, including stop mid-run.
- Vector index rebuild and Agent retrieval status refresh.
- Knowledge JSON export/import compatibility with existing files.
- Selected-node and full-graph sync into knowledge.
- Duplicate audit merge and keep-only actions.

## Round 40 Image Refine Coordinator Closeout

Date: 2026-06-04

Round 40 closed the fourth-stage implementation by splitting image-refine workspace coordination into focused component-layer controllers. The existing workspace UI, provider run path, asset persistence, mask/revision data structures, workflow export format, and node patch contracts were preserved.

### Changes

- Added `src/components/canvas/image-edit/useImageEditStageViewportSize.ts` for `ResizeObserver` viewport sizing.
- Added `src/components/canvas/image-edit/useImageEditLayerController.ts` for layer operations, transform sliders, stage pointer dragging, continuous edit history, and keyboard nudging targets.
- Added `src/components/canvas/image-edit/useImageEditMaskController.ts` for mask draft persistence, reset, clear, snapshot, restore, delete, invert, and run-time mask snapshot creation.
- Added `src/components/canvas/image-edit/useImageEditRevisionController.ts` for revision asset loading, compare, rollback, and use-result node patching.
- Added `src/components/canvas/image-edit/useImageEditExportController.ts` for visible composition download, flatten-to-layer, workflow JSON export, missing asset checks, and saved composition assets.
- Added `src/components/canvas/image-edit/useImageEditKeyboardShortcuts.ts` for undo/redo, Esc close, brush/eraser switching, brush-size changes, and arrow-key layer nudging.
- Added `src/components/canvas/image-edit/useImageEditAssetResolver.ts` for cached image asset lookup and local state hydration.
- Reduced `ImageEditWorkspace.tsx` to the workspace shell, provider controls, upload flow, and generation run orchestration.
- Preserved facade-only image-refine imports from the image-edit component layer; no direct domain/service imports were introduced.

### Size Checkpoint

- `src/components/canvas/image-edit/ImageEditWorkspace.tsx`: current active-worktree checkpoint is 894 lines.
- `src/components/canvas/image-edit/useImageEditLayerController.ts`: 256 lines.
- `src/components/canvas/image-edit/useImageEditMaskController.ts`: 199 lines.
- `src/components/canvas/image-edit/useImageEditExportController.ts`: 166 lines.
- `src/components/canvas/image-edit/useImageEditRevisionController.ts`: 160 lines.
- `src/components/canvas/image-edit/useImageEditKeyboardShortcuts.ts`: 115 lines.
- `src/components/canvas/image-edit/useImageEditStageViewportSize.ts`: 37 lines.
- `src/components/canvas/image-edit/useImageEditAssetResolver.ts`: 20 lines.

### Verification

- TypeScript passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- Workspace function scan confirmed `ImageEditWorkspace.tsx` no longer declares local mask/revision/export/stage-pointer coordinator functions.
- `git diff --check` reported only the known LF/CRLF working-copy warnings and no whitespace errors.

### Remaining Manual Smoke

- Image refine workspace open/close from image nodes.
- Stage layer drag, transform sliders, keyboard nudging, lock behavior, and compare toggle.
- Brush and eraser mask painting, clear, save/restore/delete snapshots, and invert.
- Real whole-image and mask-mode refine requests.
- Revision compare, rollback, and use-result actions.
- Visible composition download, flatten-to-layer, workflow JSON export, and uploaded-layer persistence.

## Fourth-Stage Plan: Rounds 32-40

Date: 2026-06-04

The fourth stage continues the feature-preserving deep refactor after the third-stage closeout. It focuses on thinning the remaining large coordinators, moving node rendering toward plugin-style ownership, and tightening runtime execution without changing persisted canvas data.

| Round | Focus | Intended Outcome |
| --- | --- | --- |
| 32 | Fourth-stage baseline | Record current architecture, risks, file sizes, and verification gates before deeper extraction. |
| 33 | Workflow shell split 1 | Move viewport, selection, drag, resize, and lasso orchestration into focused hooks/controllers. |
| 34 | Workflow shell split 2 | Move paste, image import/paste, connection completion, preview modal, and project import/export orchestration out of the shell. |
| 35 | Node UI pluginization 1 | Move low-risk prompt/text-family node views behind a node-view registry. |
| 36 | Node UI pluginization 2 | Move image/result/generator/agent node views behind the node-view registry while preserving image actions and Agent status. |
| 37 | Runtime input resolver | Centralize upstream text/image/reference input resolution and required-input checks. |
| 38 | Cancelable run controller | Introduce provider-aware cancel/abort contracts behind runtime run control. |
| 39 | Knowledge panel workflows | Split import/export, search/filter, duplicate audit, classification, vector rebuild, and canvas sync workflows out of the panel. |
| 40 | Image refine coordinator and closeout | Extract image-refine pointer/mask/revision/export coordinators and close the stage with full verification. |

## Round 32 Fourth-Stage Baseline

Date: 2026-06-04

Round 32 started the fourth stage with a baseline-only architecture pass. This round did not intentionally change product behavior.

### Changes

- Added `docs/plans/2026-06-04-canvas-fourth-stage-architecture.md`.
- Recorded the fourth-stage order, round plan, target module shapes, verification gates, preserved contracts, and high-risk areas.
- Recorded current large-file sizes for the next split passes.
- Kept code behavior, persisted data, node type strings, port ids, provider ownership, knowledge storage, and image-refine formats unchanged.

### Size Checkpoint

- `src/components/WorkflowCanvas.tsx`: 4964 lines.
- `src/components/canvas/CanvasNodeCard.tsx`: 5268 lines.
- `src/components/canvas/image-edit/ImageEditWorkspace.tsx`: 1330 lines.
- `src/components/KnowledgeBasePanel.tsx`: 1814 lines.
- `src/canvas/nodeRegistry.ts`: 848 lines.

### Verification

- TypeScript passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- In-app browser smoke passed after reload: page title loaded as `牛肉丸AI画布`, console error count was 0, 5 canvas nodes were visible, run/stop controls were visible, and the image-preview toolbar exposed 4 buttons.

## Round 31 Third-Stage Closeout

Date: 2026-06-04

Round 31 closed the third-stage refactor with verification, architecture summary, remaining-risk documentation, and fourth-stage candidate planning. This round did not intentionally change product behavior.

### Closed Third-Stage Outcomes

- UI primitive boundary is established under `src/components/canvas/ui`.
- Shared node chrome boundary is established under `src/components/canvas/nodes/shared`.
- Node module ownership has started under `src/canvas/nodes` for prompt, text-family, and image-family declarations.
- Runtime contract boundary is established under `src/canvas/runtime`.
- Runtime knowledge context integration is centralized in `src/canvas/runtime/knowledgeContext.ts`.
- `src/knowledge-base` remains the compatibility implementation layer behind `src/knowledge/*`.
- Image refine domain/services remain separated from image-edit UI imports.

### Current Large-File Checkpoint

- `src/components/WorkflowCanvas.tsx`: 4964 lines.
- `src/components/canvas/CanvasNodeCard.tsx`: 5268 lines.
- `src/components/canvas/image-edit/ImageEditWorkspace.tsx`: 1330 lines.
- `src/components/KnowledgeBasePanel.tsx`: 1814 lines.
- `src/canvas/nodeRegistry.ts`: 848 lines.

### Fourth-Stage Recommendation

The next stage should not start by deleting old files. It should continue feature-preserving extraction in this order:

1. Split `WorkflowCanvas.tsx` shell orchestration into focused hooks/controllers.
2. Move node family views out of `CanvasNodeCard.tsx` behind a node view registry.
3. Add a runtime input resolver for upstream inputs, reference assets, required-input checks, and node-specific normalization.
4. Add true provider-aware cancel/abort contracts behind the run controller.
5. Split Knowledge Base panel workflows into focused hooks/services.
6. Continue image refine coordinator extraction after mask/revision/provider smoke paths are stable.

### Verification

- TypeScript passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- Local app health check returned `HTTP 200` at `http://127.0.0.1:5175`.
- Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- Canvas knowledge dependency scan confirmed only `src/canvas/runtime/knowledgeContext.ts` imports knowledge context/storage/retrieval facades from inside `src/canvas`.
- In-app browser smoke passed after reload: page title loaded as `牛肉丸AI画布`, console error count was 0, 5 canvas nodes were visible, run/stop controls were visible, and the image-preview toolbar exposed 4 buttons.
