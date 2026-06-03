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
- `ImageEditWorkspace.tsx` is smaller but still owns the high-risk stage pointer/mask canvas orchestration. Stage extraction should be a dedicated future pass with visual QA.
- Full manual smoke testing requires an interactive browser session. Automated checks passed in round 13, but manual end-to-end operation should still be executed before a release checkpoint.

### Round 13 Verification Record

- TypeScript: `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`
- Local app health: `http://127.0.0.1:5175` returned HTTP 200.
- Image refine boundary scan: component layer no longer imports `canvas/features/image-refine/domain/*` or `services/*` directly.
- Knowledge boundary scan: no external `knowledge-base/` implementation imports outside `src/knowledge/*` compatibility facades.
- Whitespace: `git diff --check` reported only known LF/CRLF warnings on touched files.
