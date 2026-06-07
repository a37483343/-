# WorkflowCanvas Under 1000 Lines Split Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Reduce `src/components/WorkflowCanvas.tsx` from the current 5347-line working-tree size to a stable shell under 1000 lines without changing canvas behavior, persisted project data, provider contracts, node type strings, port ids, or image asset formats.

**Architecture:** Keep `WorkflowCanvas.tsx` as the page shell only. Move pure helpers, feature orchestration, controller state, and view composition into feature-owned modules under `src/canvas/features/*`, `src/canvas/hooks/*`, and small component hosts under `src/components/canvas/*`. Avoid creating a replacement god hook; extracted files should stay focused and preferably under 800 lines.

**Tech Stack:** React 19, TypeScript, Vite, Zustand, localStorage/IndexedDB-compatible local persistence.

---

## Current Baseline

- `src/components/WorkflowCanvas.tsx`: 5347 lines in the current working tree.
- `WorkflowCanvas` component starts at line 1216.
- Top-level constants, types, and helpers: about 1215 lines.
- Component body/render/controller logic: about 4132 lines.
- `src/components/canvas/CanvasNodeCard.tsx`: 4732 lines.
- `src/store/workflowStore.ts`: 1549 lines.
- `src/canvas`: 129 files, about 11530 lines.

The line-count target is a maintainability target, not a total-code reduction target. The expected result is more files with smaller ownership boundaries.

## Non-Negotiable Rules

- Preserve localStorage and IndexedDB compatibility.
- Preserve all `CanvasNodeData`, `CanvasEdgeData`, generation config, image edit state, provider payload, and graph fields.
- Preserve node type strings and port ids.
- Keep text provider ownership in `apiStore`.
- Keep image provider ownership in `workflowStore.imageProviders`.
- Do not delete old director/storyboard workflow files in this refactor.
- Do not mix behavior changes, UI redesign, cleanup deletion, or provider migration into shell-splitting batches.
- Every extracted feature must pass review and acceptance before the next feature extraction starts.
- A batch is not complete until the feature owner, reviewer, and verification evidence all agree that existing behavior is preserved.
- If a regression appears, stop the refactor sequence and fix that regression before continuing. Do not stack more refactor work on top of a known failure.
- Run TypeScript after every batch:
  `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`
- For UI-touching batches, also run:
  `npm run smoke:canvas`
- Before release-candidate closeout, run:
  `npm run verify:canvas`

## Functional Preservation Strategy

This refactor is feature-preserving. The primary success condition is not line-count reduction; it is line-count reduction while existing canvas workflows continue to work.

For each feature extraction:

1. Record the exact behavior being moved.
2. Move only that behavior and its direct helper code.
3. Keep public data contracts unchanged.
4. Run automated checks.
5. Run the feature-specific acceptance checklist.
6. Review the diff for accidental behavior changes.
7. Confirm the feature works before moving to the next extraction.

Do not batch unrelated extractions just because they touch nearby code.

## Per-Feature Acceptance Gate

Each extraction must close with this gate:

| Gate | Required Evidence |
| --- | --- |
| Scope check | The diff only touches the planned files for the current feature. |
| Contract check | No node type strings, port ids, persisted fields, storage keys, provider payloads, or asset formats changed. |
| Type check | `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit` passes. |
| Smoke check | `npm run smoke:canvas` passes for UI/interaction/rendering changes. |
| Feature check | The moved feature's manual checklist passes. |
| Regression check | Adjacent high-risk workflows still pass their quick checks. |
| Review check | A reviewer confirms the extracted module owns one clear responsibility and no replacement god file was created. |

No phase can start until the previous phase's gate is closed.

## Acceptance Matrix

| Feature Area | Must Still Work After Any Related Extraction |
| --- | --- |
| Project shell | Open app, switch/create project, enter canvas, reload existing project. |
| Nodes | Create node, select node, move node, resize node, delete node, edit node content/config. |
| Edges | Connect compatible ports, reject incompatible ports, move connected nodes, delete/cut edge. |
| Selection | Single select, multi-select, lasso, keyboard delete, selected HUD actions. |
| Clipboard | Copy/paste selected graph, paste text, paste/drop images. |
| Viewport | Pan, zoom, fit canvas, minimap viewport indicator, large-canvas culling. |
| Import/export | Export canvas JSON, import existing canvas JSON, preserve old project data. |
| Image assets | Imported images render, generated images render, previews load, downloads work. |
| Runtime | Run selected node, run generator batch, stop/cancel, no late completion overwrite after stop. |
| Providers | Text providers stay in `apiStore`; image providers stay in `workflowStore.imageProviders`. |
| Assistant/Codex | Sidecar opens, selected/upstream context is included, image workflow entry still works. |
| Knowledge Base | Panel opens, search/import/export/classification/vector/canvas-sync entry points remain intact. |
| Image refine | Workspace opens, layer/mask/revision/export controls remain reachable. |
| UI | No obvious overlap in topbar, HUD, panels, modals, node controls, or image preview toolbar. |

## Review Protocol

For every batch:

1. **Pre-review:** Confirm the planned extraction target and affected files.
2. **Implementation review:** Inspect the diff for contract changes and accidental behavior changes.
3. **Line-count review:** Record `WorkflowCanvas.tsx` line count and any new file over 500 lines.
4. **Verification review:** Attach command results and manual checklist notes.
5. **Decision:** Mark the batch accepted, rejected, or accepted with documented manual/API gaps.

Accepted with gaps is allowed only for external-provider/API behavior that cannot be proven locally. The gap must name the exact provider path and manual test still required.

## Batch Report Template

Each completed batch should report:

```markdown
### Batch N Acceptance Report

- Feature moved:
- Files changed:
- `WorkflowCanvas.tsx` line count before:
- `WorkflowCanvas.tsx` line count after:
- New largest extracted file:
- TypeScript:
- Smoke:
- Manual feature checks:
- Adjacent regression checks:
- Preserved contracts:
- Known gaps:
- Decision:
```

## Target Architecture

```mermaid
flowchart TD
  WorkflowCanvas["WorkflowCanvas.tsx<br/>page shell <= 1000 lines"]
  Controller["useWorkflowCanvasController<br/>thin aggregator only"]
  View["WorkflowCanvasView<br/>layout composition"]
  Runtime["run / stop / rerun controllers"]
  ProjectIO["import / export / drag-drop / paste controllers"]
  Viewport["viewport / minimap / culling controllers"]
  Connection["connection / edge action controllers"]
  Assistant["assistant / Codex sidecar bridge"]
  Modals["modal and floating UI hosts"]
  Layers["NodeLayer / EdgeLayer / overlays"]
  Stores["workflowStore / canvasDataStore / canvasInteractionStore"]
  Commands["CanvasCommandBus / useCanvasCommands"]

  WorkflowCanvas --> Controller
  WorkflowCanvas --> View
  Controller --> Runtime
  Controller --> ProjectIO
  Controller --> Viewport
  Controller --> Connection
  Controller --> Assistant
  View --> Modals
  View --> Layers
  Runtime --> Commands
  ProjectIO --> Commands
  Viewport --> Stores
  Connection --> Commands
  Assistant --> Stores
  Commands --> Stores
```

## Ownership Map

| Area | Target Owner | Rule |
| --- | --- | --- |
| Page bootstrapping | `src/components/WorkflowCanvas.tsx` | Read high-level selectors, initialize controller, render view. |
| Derived controller model | `src/canvas/hooks/useWorkflowCanvasController.ts` | Aggregator only; delegate to feature hooks. Do not let this exceed 800 lines. |
| Layout composition | `src/components/canvas/WorkflowCanvasView.tsx` | JSX structure only; no graph mutation. |
| Layer stack | `src/components/canvas/CanvasLayerStack.tsx` | Render NodeLayer, EdgeLayer, overlays, raster layer, selection box. |
| Floating panels/HUD | `src/components/canvas/CanvasFloatingUiHost.tsx` | HUD, menus, log drawer trigger, knowledge trigger, sidecar trigger. |
| Modal orchestration | `src/components/canvas/CanvasModalHost.tsx` | Lazy modal mounting and modal props only. |
| Assistant/Codex bridge | `src/canvas/features/assistant/*` | Context formatting, selected/upstream summaries, sidecar message shaping. |
| Project IO | `src/canvas/features/project-io/*` | Canvas JSON import/export, file drop, image drop, image paste. |
| Downloads/assets | `src/canvas/features/assets/*` | Image download names, blob/data URL helpers, supported file checks. |
| Connection geometry | `src/canvas/features/connection/*` | Port matching, handle points, edge path geometry, DOM target parsing. |
| Minimap/viewport model | `src/canvas/features/viewport/*` | Bounds, viewport style, zoom/pan helpers, culling refresh model. |
| Snap/alignment | `src/canvas/features/selection/*` | Bounds, snap guide matching, distribution/grid helpers. |
| Runtime actions | `src/canvas/features/execution/*` | Run selected, stop selected, failure counting, rerun branch orchestration. |

## File Size Targets

| File | Current | Target |
| --- | ---: | ---: |
| `src/components/WorkflowCanvas.tsx` | 5347 | <= 1000 |
| `src/canvas/hooks/useWorkflowCanvasController.ts` | new | <= 800 |
| `src/components/canvas/WorkflowCanvasView.tsx` | new | <= 700 |
| `src/components/canvas/CanvasLayerStack.tsx` | new | <= 500 |
| `src/components/canvas/CanvasFloatingUiHost.tsx` | new | <= 700 |
| `src/components/canvas/CanvasModalHost.tsx` | new | <= 600 |
| Any new feature helper file | new | <= 500 preferred, <= 800 max |

If a target file approaches its cap, split by feature before continuing.

---

## Phase 0: Baseline And Guardrails

**Goal:** Freeze the current known-good behavior before moving code.

**Files:**
- Create: `docs/qa/workflow-canvas-under-1000-checklist.md`
- Modify: `docs/canvas-architecture.md`
- Modify: `docs/plans/2026-06-07-workflow-canvas-under-1000-split-plan.md`

**Tasks:**
1. Record current file sizes and dirty worktree status.
2. Record smoke checklist for node creation, move, resize, lasso, connect, edge delete, paste, import/export, image preview, run/stop, Knowledge Base, image refine, assistant sidecar.
3. Add an architecture note that `WorkflowCanvas.tsx` is now a shell target, not a feature owner.
4. Run TypeScript.
5. Run canvas smoke if the local app can start.

**Exit Criteria:**
- Baseline checklist exists.
- TypeScript passes.
- Any smoke gap is written down instead of implied.

## Phase 1: Top-Level Pure Helper Extraction

**Goal:** Remove the first 700-1000 lines without touching React behavior.

**Files:**
- Create: `src/canvas/features/assets/canvasAssetDownloads.ts`
- Create: `src/canvas/features/assistant/canvasAssistantContext.ts`
- Create: `src/canvas/features/connection/connectionGeometry.ts`
- Create: `src/canvas/features/viewport/minimapModel.ts`
- Create: `src/canvas/features/selection/canvasSnapModel.ts`
- Modify: `src/components/WorkflowCanvas.tsx`

**Move Candidates:**
- `blobToDataUrl`
- `isSupportedImageFile`
- `imageAssetExtension`
- `safeDownloadName`
- `imageDownloadName`
- assistant text truncation constants and selected/upstream context helpers
- `nodeConnectionFrame`
- `visibleConnectionHandleForEdgeHandle`
- `visibleConnectionHandleCenterPoint`
- `nodeHandlePoint`
- `edgePath`
- `sourcePortForNode`
- `generatorInputPortForSource`
- `compatibleInputPortForTarget`
- `minimapBoundsForCanvas`
- `minimapViewportStyle`
- snap guide helpers

**Tasks:**
1. Move one helper family at a time.
2. Export only the functions consumed by `WorkflowCanvas.tsx`.
3. Keep type imports explicit and local to the new module.
4. Run TypeScript after each family.
5. Do not change call sites beyond import replacement.

**Expected Line Result:**
- `WorkflowCanvas.tsx`: 5347 -> about 4300-4600.

**Exit Criteria:**
- TypeScript passes.
- No behavior logic changed.
- New helper files are pure and unit-testable.

## Phase 2: Project IO And Asset Flow Extraction

**Goal:** Move import/export/drop/paste/image asset orchestration out of the shell.

**Files:**
- Create: `src/canvas/features/project-io/useCanvasProjectIo.ts`
- Create: `src/canvas/features/project-io/canvasDropHandlers.ts`
- Create: `src/canvas/features/project-io/canvasPasteHandlers.ts`
- Modify: `src/components/WorkflowCanvas.tsx`

**Scope:**
- Canvas JSON import.
- Canvas JSON export.
- Image file drop.
- Image paste.
- Codex skill transfer detection.
- Asset node creation orchestration.

**Rules:**
- Do not alter project JSON shape.
- Do not alter image asset IndexedDB records.
- Hook returns stable callbacks and compact status only.

**Expected Line Result:**
- `WorkflowCanvas.tsx`: about 4300-4600 -> about 3600-4000.

**Exit Criteria:**
- TypeScript passes.
- Smoke covers import/export and image drop/paste.

## Phase 3: Assistant And Codex Sidecar Bridge Extraction

**Goal:** Move selected-node context, upstream context, Codex sidecar send/stitch state, and assistant prompt assembly out of the shell.

**Files:**
- Create: `src/canvas/features/assistant/useCanvasAssistantBridge.ts`
- Create: `src/canvas/features/assistant/codexCanvasBridge.ts`
- Modify: `src/components/WorkflowCanvas.tsx`
- Modify only if needed: `src/components/CodexSidecarPanel.tsx`

**Rules:**
- Preserve current message text, selected-node context limits, and sidecar source labels.
- Preserve Codex image workflow behavior and timeout defaults.
- Do not move provider ownership.

**Expected Line Result:**
- `WorkflowCanvas.tsx`: about 3600-4000 -> about 3000-3400.

**Exit Criteria:**
- TypeScript passes.
- Sidecar opens, receives selected context, and existing image workflow UI still renders.

## Phase 4: Runtime Action Controller Extraction

**Goal:** Move run selected, stop selected, branch rerun, active-run patching, and run status derivation out of the shell.

**Files:**
- Create: `src/canvas/features/execution/useCanvasRunActions.ts`
- Create: `src/canvas/features/execution/canvasRunSelection.ts`
- Modify: `src/components/WorkflowCanvas.tsx`

**Rules:**
- Preserve `runCanvasNode`, `rerunMetaInstructionNodeBranches`, cancellation, and manual stop patch behavior.
- Do not change provider request payloads.
- Do not change node status/result shapes.

**Expected Line Result:**
- `WorkflowCanvas.tsx`: about 3000-3400 -> about 2500-3000.

**Exit Criteria:**
- TypeScript passes.
- Smoke covers run and stop controls.
- Manual/API smoke gap remains documented for real providers.

## Phase 5: Viewport, Minimap, And Culling Controller Extraction

**Goal:** Move pan/zoom/fit/minimap/culling refresh orchestration out of the shell while preserving drag performance rules.

**Files:**
- Create: `src/canvas/features/viewport/useCanvasViewportController.ts`
- Create: `src/canvas/features/viewport/canvasCullingModel.ts`
- Modify: `src/components/WorkflowCanvas.tsx`

**Rules:**
- Pointer move must not write React state, Zustand graph state, localStorage, or IndexedDB.
- Preserve existing culling thresholds unless a separate performance task changes them.
- Keep drag previews DOM-driven.

**Expected Line Result:**
- `WorkflowCanvas.tsx`: about 2500-3000 -> about 2000-2400.

**Exit Criteria:**
- TypeScript passes.
- Smoke covers pan, zoom, fit, minimap viewport, large-canvas visible node count.

## Phase 6: Connection And Selection Controller Extraction

**Goal:** Move connection draft/completion, edge action menu, selection box, alignment, delete, and keyboard orchestration into focused hooks.

**Files:**
- Create: `src/canvas/features/connection/useCanvasConnectionController.ts`
- Create: `src/canvas/features/selection/useCanvasSelectionController.ts`
- Modify: `src/components/WorkflowCanvas.tsx`
- Reuse existing: `src/canvas/features/keyboard/useCanvasKeyboardShortcuts.ts`
- Reuse existing: `src/canvas/features/clipboard/canvasClipboard.ts`

**Rules:**
- Graph changes still go through command boundaries.
- Connection completion must preserve port compatibility checks.
- Lasso and drag transactions must preserve undo/persistence behavior.

**Expected Line Result:**
- `WorkflowCanvas.tsx`: about 2000-2400 -> about 1500-1900.

**Exit Criteria:**
- TypeScript passes.
- Smoke covers lasso, select, delete, copy/paste, connect, edge cut.

## Phase 7: JSX Host Extraction

**Goal:** Move large render regions out of `WorkflowCanvas.tsx` without moving business logic.

**Files:**
- Create: `src/components/canvas/WorkflowCanvasView.tsx`
- Create: `src/components/canvas/CanvasLayerStack.tsx`
- Create: `src/components/canvas/CanvasFloatingUiHost.tsx`
- Create: `src/components/canvas/CanvasModalHost.tsx`
- Modify: `src/components/WorkflowCanvas.tsx`

**Rules:**
- View components receive props and render only.
- View components do not import `workflowStore` directly.
- If prop count becomes unmanageable, group props by feature model.

**Expected Line Result:**
- `WorkflowCanvas.tsx`: about 1500-1900 -> about 900-1200.

**Exit Criteria:**
- TypeScript passes.
- Smoke covers full canvas open and modal/panel entry points.

## Phase 8: Final Shell Pass

**Goal:** Reduce `WorkflowCanvas.tsx` below 1000 lines and lock the boundary.

**Files:**
- Create: `src/canvas/hooks/useWorkflowCanvasController.ts`
- Modify: `src/components/WorkflowCanvas.tsx`
- Modify: `docs/canvas-architecture.md`
- Modify: `docs/qa/workflow-canvas-under-1000-checklist.md`

**Final Shell Shape:**

```tsx
export function WorkflowCanvas() {
  const controller = useWorkflowCanvasController();

  return (
    <WorkflowCanvasView
      model={controller.model}
      actions={controller.actions}
      refs={controller.refs}
    />
  );
}
```

The real implementation may keep a few selectors and lazy imports in the shell, but no feature owner logic should remain.

**Expected Line Result:**
- `WorkflowCanvas.tsx`: <= 1000.

**Exit Criteria:**
- `WorkflowCanvas.tsx` is under 1000 lines.
- No new extracted file exceeds 800 lines without a written reason.
- TypeScript passes.
- `npm run smoke:canvas` passes.
- `npm run verify:canvas` passes or any failure is documented with exact cause.

---

## Suggested Work Division

### Track A: Pure Model And Helper Extraction

Owner profile: TypeScript-heavy, low UI risk.

Phases:
- Phase 1 helper extraction.
- Phase 5 minimap/culling model helpers.
- Phase 6 connection/selection pure helpers.

Primary risk:
- Import cycles and accidentally changing geometry math.

Review focus:
- Exact return values.
- No store writes.
- No DOM dependency in pure modules.

### Track B: IO, Runtime, And Side Effects

Owner profile: Comfortable with async flows, persistence, provider calls.

Phases:
- Phase 2 project IO.
- Phase 3 assistant bridge.
- Phase 4 runtime actions.

Primary risk:
- Breaking local project import/export, image asset persistence, run cancellation, or sidecar context.

Review focus:
- Storage keys unchanged.
- Provider payloads unchanged.
- Cancellation still suppresses late completion writes.

### Track C: Interaction Controllers

Owner profile: Comfortable with pointer events, refs, performance.

Phases:
- Phase 5 viewport controller.
- Phase 6 connection/selection controller.

Primary risk:
- Reintroducing React/Zustand writes during pointer move.

Review focus:
- Pointer move remains ref/DOM/RAF-driven.
- Undo/persistence commit only on transaction end.
- Edge updates still use `EdgeRenderController`.

### Track D: View Composition

Owner profile: React component structure and prop design.

Phases:
- Phase 7 JSX host extraction.
- Phase 8 final shell pass.

Primary risk:
- Creating huge prop bags or view components that start owning business logic.

Review focus:
- View components render only.
- Store access stays in controller/shell.
- Feature models are grouped and stable.

## Merge Order

1. Track A Phase 1 first.
2. Track B Phase 2 after asset helpers land.
3. Track B Phase 3 and Phase 4 can run separately after Phase 1.
4. Track C Phase 5 must happen before Phase 6 if viewport state is still shared with selection.
5. Track D Phase 7 should wait until the major controllers are extracted.
6. Phase 8 is last and should be a small cleanup pass.

Avoid parallel edits to `WorkflowCanvas.tsx` in the same lines. If multiple people work concurrently, split by phase and merge between phases.

## Review Checklist For Every Batch

- Does this batch preserve behavior?
- Does it reduce `WorkflowCanvas.tsx` ownership?
- Did it create a new large coordinator?
- Are storage keys, node types, ports, provider ownership, and asset formats unchanged?
- Did TypeScript pass?
- If UI paths changed, did canvas smoke pass?
- Is the remaining manual/API smoke gap documented?

## Stop Conditions

Stop and reassess if any of these happen:

- A batch requires changing persisted data shape.
- A batch requires changing provider request payloads.
- An extracted controller exceeds 800 lines.
- `WorkflowCanvas.tsx` shrinks but a new single file grows past 1200 lines.
- TypeScript failures require broad unrelated edits.
- Smoke reveals a pointer, drag, run, import/export, or image asset regression.

## Definition Of Done

- `src/components/WorkflowCanvas.tsx` is under 1000 lines.
- Main behavior is owned by focused modules with explicit boundaries.
- No extracted file becomes a replacement god module.
- Existing local projects still load.
- Existing image assets still render and download.
- Node add/move/resize/lasso/connect/delete/copy/paste still work.
- Text/image/Codex/Agent/Meta run and stop contracts are preserved.
- Knowledge Base and image refine entry points still work.
- `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit` passes.
- `npm run smoke:canvas` passes.
- `npm run verify:canvas` passes or documented external/API gaps remain explicit.
