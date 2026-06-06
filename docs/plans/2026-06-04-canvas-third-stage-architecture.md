# Canvas Third Stage Architecture Plan

**Goal:** Make the canvas easier to evolve long term by standardizing UI, introducing node-family ownership, and then tightening runtime contracts without removing existing canvas features.

**Starting Point:** Round 22 begins after the second-stage closeout. The app already has feature boundaries for context menus, dialogs, edge-cut actions, interaction target helpers, image-preview toolbar, image-refine stage/property panels, image-refine domain/services, and knowledge facades.

**Non-Goals:** Do not migrate persisted project data, remove old workflow files, rewrite the whole canvas runner, or replace the current node canvas data model during this stage.

---

## Stage Order

The third stage should be executed in this order:

1. UI design system foundation.
2. Node pluginization by node family.
3. Runtime and execution engine contracts.
4. Closeout verification.

This order keeps risk controlled. UI normalization reduces duplicated interaction patterns first, node pluginization creates feature ownership second, and runtime changes happen only after node boundaries are clearer.

## Round Plan

| Round | Focus | Main Outcome |
| --- | --- | --- |
| 22 | Third-stage baseline | Record current architecture, risks, file sizes, and verification gates before more code movement. |
| 23 | UI primitives | Create or consolidate canvas UI primitives for buttons, icon buttons, panels, menus, badges, toolbars, and empty/error states. |
| 24 | Node UI patterns | Normalize node header, node toolbar, node status, image preview actions, and selected-node floating controls. |
| 25 | Node plugin contract | Define the node module shape and migrate one low-risk node as the first plugin-style example. |
| 26 | Text node families | Move prompt, text, model-call text mode, and result text UI/runtime declarations into owned node-family modules. |
| 27 | Image node families | Move image preview, image result, image generator, generated history, retouch entry, and download actions into image-owned modules. |
| 28 | Runtime contract pass 1 | Define execution context, node input/output result contracts, and status/error result shapes. |
| 29 | Runtime contract pass 2 | Move result write-back, stop/cancel handling, and selected batch run orchestration behind runtime helpers. |
| 30 | Knowledge context integration | Keep `src/knowledge-base` compatible while making knowledge context a clearer runtime dependency. |
| 31 | Third-stage closeout | Run automated gates, update smoke results, and document remaining fourth-stage candidates. |

## Round 22 Baseline

Date: 2026-06-04

### Current Large Files

| File | Current Size | Third-Stage Role |
| --- | ---: | --- |
| `src/components/WorkflowCanvas.tsx` | 4985 lines | Canvas shell; still owns high-risk drag, resize, lasso, paste, connection completion, and run orchestration. |
| `src/components/canvas/CanvasNodeCard.tsx` | 5271 lines | Main node UI aggregator; primary target for node-family pluginization. |
| `src/components/canvas/image-edit/ImageEditWorkspace.tsx` | 1330 lines | Image refine coordinator; still owns pointer and mask orchestration. |
| `src/components/KnowledgeBasePanel.tsx` | 1814 lines | Knowledge panel coordinator; panel workflow hooks are still future work. |

### Existing Useful Boundaries

- `src/components/ui/GlassButton.tsx` and `src/components/ui/GlassPanel.tsx` are the current shared UI primitives.
- `src/components/canvas/CanvasTopbar.tsx`, `CanvasHud.tsx`, `CanvasContextMenus.tsx`, and `CanvasDialogs.tsx` already own some global canvas UI.
- `src/components/canvas/nodes/image-preview/ImagePreviewNodeToolbar.tsx` is the first node-family UI extraction.
- `src/canvas/features/interaction/*`, `connection/*`, `clipboard/*`, `viewport/*`, `selection/*`, and `execution/*` already contain focused canvas helpers.
- `src/canvas/features/image-refine/*` already separates image-refine domain and service logic from image-edit UI.
- `src/knowledge/*` is the product-facing knowledge boundary, while `src/knowledge-base/*` remains the compatibility implementation layer.

### Main Risks To Control

- UI primitives must not silently change canvas gestures. Buttons, menus, resize handles, connection handles, and text inputs must keep event blocking behavior.
- Node pluginization must keep `CanvasNodeData`, `CanvasEdgeData`, `CanvasGenerationConfig`, and existing node type strings stable.
- Image preview download, retouch, grid placeholder, split placeholder, generated history, and image asset persistence must stay reachable.
- Image refine must keep layer transforms, mask drawing, revision compare, rollback, export, and result write-back behavior.
- Knowledge work must preserve storage keys and import/export formats.
- Runtime refactors must not change local project compatibility or provider ownership: text providers stay in `apiStore`, image providers stay in `workflowStore.imageProviders` until an explicit provider migration.

## Target Module Shape

### UI System

Planned target:

```text
src/components/canvas/ui/
  CanvasButton.tsx
  CanvasIconButton.tsx
  CanvasPanel.tsx
  CanvasToolbar.tsx
  CanvasMenu.tsx
  CanvasBadge.tsx
  CanvasEmptyState.tsx
```

Rules:

- UI primitives own visual variants and accessibility defaults.
- Business components pass actions and state, but do not duplicate button/menu styling.
- Interaction-sensitive controls keep `data-*` markers, class names, and pointer blocking behavior needed by canvas hit testing.

### Node Plugins

Planned target:

```text
src/components/canvas/nodes/
  prompt/
  text/
  model-call/
  result/
  image-preview/
  image-generator/
  agent/
  api/
```

Each node family should eventually own:

- View component.
- Header/actions component.
- Property controls.
- Preview/result rendering.
- Node-specific utility helpers.
- Runtime or registry declaration where appropriate.

### Runtime Contracts

Planned target:

```text
src/canvas/runtime/
  executionContext.ts
  nodeRuntimeResult.ts
  nodeInputResolver.ts
  resultWriter.ts
  runController.ts
```

Rules:

- `canvasRunner` should orchestrate runs, not own every detail of input resolution and result write-back.
- Node executors return typed results. State mutation should go through a narrow writer helper.
- Stop/cancel/error behavior should be explicit and testable.

## Verification Gates

Run these after each third-stage round:

```powershell
.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit
npm run build
```

Run these boundary scans when relevant:

```powershell
rg -n "knowledge-base/" src --glob "!src/knowledge/**" --glob "!src/knowledge-base/**"
rg -n "canvas/features/image-refine/(domain|services)" src\components\canvas\image-edit src\components\GenerationStudio.tsx src\components\WorkflowCanvas.tsx
```

Manual smoke remains mandatory before release because automated checks do not cover drag gestures, pointer capture, mask painting, provider-backed generation, file imports, or browser download behavior.

## ADR Notes

### ADR-1: UI System Before Runtime Surgery

Decision: Build UI primitives and node UI patterns before deeper runtime extraction.

Trade-off: This delays engine cleanup, but reduces duplicated UI behavior first and lowers the chance that node pluginization preserves inconsistent controls.

### ADR-2: Pluginize Nodes Without Data Migration

Decision: Node plugins must wrap the existing canvas node data model instead of introducing a new persisted graph shape.

Trade-off: Some legacy fields stay longer, but existing projects continue to open without migration risk.

### ADR-3: Runtime Contracts After Node Ownership

Decision: Runtime result contracts should land after node-family ownership is clearer.

Trade-off: `nodeRegistry.ts` remains large for a few more rounds, but runtime changes will be grounded in real node module boundaries instead of theoretical abstractions.

---

## Round 23 Implementation Notes

Date: 2026-06-04

Round 23 established the first canvas-specific UI primitive layer:

- `CanvasButton`
- `CanvasIconButton`
- `CanvasPanel`
- `CanvasToolbar`
- `CanvasMenu`
- `CanvasMenuItemButton`
- `CanvasBadge`
- `CanvasEmptyState`
- `canvasClassNames`

The first adoption pass intentionally targeted global canvas UI instead of node internals:

- `src/components/canvas/CanvasTopbar.tsx`
- `src/components/canvas/CanvasHud.tsx`
- `src/components/canvas/CanvasContextMenus.tsx`
- `src/components/canvas/CanvasDialogs.tsx`

Design-system decision: the new primitives wrap the existing `GlassButton` and `GlassPanel` surface for now. This preserves the existing class-based styling and gesture behavior while giving later rounds a stable canvas-owned UI import path.

Round 24 should build on this by standardizing node header, node status, node action toolbar, and image-preview action layout.

## Round 24 Implementation Notes

Date: 2026-06-04

Round 24 added the first shared node UI pattern layer under `src/components/canvas/nodes/shared`:

- `CanvasNodeHeader`
- `CanvasNodeStatusDot`
- `NodeActionToolbar`
- `NodeActionButton`
- `NodeDeleteButton`

The first adoption pass targeted the stable parts of `CanvasNodeCard.tsx`:

- Standard node title badge and title input.
- Node status dot in the header and footer.
- Inline text node title actions.
- Standard node delete buttons.
- Image-preview toolbar shell via `CanvasToolbar`.

Design-system decision: shared node components preserve the current CSS class names and only move markup ownership. Round 25 can use this shared node UI layer as the base for the first node plugin contract.

## Round 25 Implementation Notes

Date: 2026-06-04

Round 25 added the first runtime-side node module contract under `src/canvas/nodes`:

- `types.ts` defines `CanvasNodeModule`, `CanvasNodeModuleFamily`, `CanvasNodeChromeContract`, and `defineCanvasNodeModule`.
- `ports.ts` owns shared canvas port ids and is re-exported by `nodeRegistry.ts` for compatibility.
- `prompt/promptNodeModule.ts` is the first plugin-style node module.
- `index.ts` owns the initial module registry and lookup helpers.

Design decision: `nodeRegistry.ts` remains the compatibility facade used by existing canvas code. New node modules can move in gradually without forcing callers to change imports or persisted data shapes.

Verification:

- TypeScript passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- Local app health check returned HTTP 200 at `http://127.0.0.1:5175`.
- Knowledge and image-refine boundary scans still passed.
- In-app browser smoke passed: page title loaded as `牛肉丸AI画布`, console error count was 0, 5 canvas nodes were visible, Prompt text was visible, and the image-preview toolbar exposed 4 buttons.

Round 26 should use this contract to move the low-risk text-family definitions next: `text`, `text-organize`, and `media-prompt`, while keeping `model-call` and generator runtime behavior in place until the image/text generator split is safer.

## Round 26 Implementation Notes

Date: 2026-06-04

Round 26 moved the low-risk text-family registry declarations into owned node modules:

- `text/textNodeModule.ts` owns the `text` node definition.
- `text/textOrganizeNodeModule.ts` owns the `text-organize` node definition.
- `text/mediaPromptNodeModule.ts` owns the `media-prompt` node definition.
- `text/index.ts` exposes the text-family module boundary.
- `nodes/index.ts` now includes prompt plus the three text-family modules in the module lookup map.
- `nodeRegistry.ts` consumes the text-family definitions while remaining the compatibility facade for existing canvas imports.

Design decision: Round 26 intentionally did not move `model-call`, generator execution, result write-back, or node UI rendering. Those still span text/image behavior and should wait for the later runtime-contract and image-family passes.

Verification:

- TypeScript passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- Local app health check returned HTTP 200 at `http://127.0.0.1:5175`.
- Knowledge and image-refine boundary scans still passed.
- In-app browser smoke passed after reload: page title loaded as `牛肉丸AI画布`, console error count was 0, and 5 canvas nodes were visible.

## Round 27 Implementation Notes

Date: 2026-06-04

Round 27 moved image-family registry declarations into owned node modules:

- `image/imagePreviewNodeModule.ts` owns the `image` preview node definition.
- `image/imageResultNodeModule.ts` owns the `result` node definition.
- `image/imageGeneratorNodeModule.ts` owns the `generator` structural definition.
- `image/index.ts` exposes the image-family module boundary.
- `nodes/index.ts` now includes prompt, text-family modules, and image-family modules in the module lookup map.
- `nodeRegistry.ts` consumes image-family definitions while remaining the compatibility facade for existing canvas imports.

Design decision: `generator` still gets its `runGenerator` executor injected inside `nodeRegistry.ts`. Generated history writes, asset persistence, retouch entry, image download, `model-call`, and ecommerce poster generation remain on their current paths until the runtime-contract passes are ready.

Verification:

- TypeScript passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- Local app health check returned HTTP 200 at `http://127.0.0.1:5175`.
- Knowledge and image-refine boundary scans still passed.
- In-app browser smoke passed after reload: page title loaded as `牛肉丸AI画布`, console error count was 0, 5 canvas nodes were visible, image preview/result/generator labels were visible, and the image-preview toolbar exposed 4 buttons.

## Round 28 Implementation Notes

Date: 2026-06-04

Round 28 added the first runtime contract layer under `src/canvas/runtime`:

- `executionContext.ts` defines the runtime execution context entry and graph/mutation/feedback context slices.
- `nodeRuntimeResult.ts` defines node run output/result aliases, success/failure helpers, and status/error shapes.
- `resultWriter.ts` defines generation-history merge and node success/failure patch helpers.
- `index.ts` exposes the runtime contract boundary.
- `canvasRunner.ts` now consumes runtime context/result aliases and write-back helpers.

Design decision: this is still a compatibility pass. `src/types.ts` remains the public executor contract, and node executors continue to return the existing `CanvasRunResult`. The new runtime layer gives later rounds a place to move result write-back, stop/cancel handling, and run-controller orchestration without forcing a graph data migration.

Verification:

- TypeScript passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- Local app health check returned HTTP 200 at `http://127.0.0.1:5175`.
- Knowledge and image-refine boundary scans still passed.
- In-app browser smoke passed after reload: page title loaded as `牛肉丸AI画布`, console error count was 0, 5 canvas nodes were visible, run/stop controls were visible, and the image-preview toolbar exposed 4 buttons.

## Round 29 Implementation Notes

Date: 2026-06-04

Round 29 added the first run-controller helper layer under `src/canvas/runtime`:

- `runController.ts` owns selected-node filtering, image-generator selection, runnable image-generator filtering, batch failure counting, and manual stop patches.
- `resultWriter.ts` now also exposes `createCanvasNodeCompletionPatch`.
- `index.ts` exports the new run-controller helpers from the runtime boundary.
- `WorkflowCanvas.tsx` now consumes runtime helpers for selected image-generator batch runs, batch failure counting, and manual stop patches.

Design decision: this round does not implement true request abort/cancel semantics. It only moves the state patches and orchestration selection rules that already existed. Provider calls, executor invocation, preview-node creation, selection restoration, and toasts remain on their existing paths until a deeper run-controller pass.

Verification:

- TypeScript passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- Local app health check returned HTTP 200 at `http://127.0.0.1:5175`.
- Knowledge and image-refine boundary scans still passed.
- In-app browser smoke passed after reload: page title loaded as `牛肉丸AI画布`, console error count was 0, 5 canvas nodes were visible, run/stop controls were visible, and the image-preview toolbar exposed 4 buttons.

## Round 30 Implementation Notes

Date: 2026-06-04

Round 30 added a canvas runtime knowledge-context adapter while preserving the existing knowledge implementation and storage compatibility:

- `knowledgeContext.ts` owns the canvas runtime entry points for building Agent context, counting project knowledge records, preparing vector search, writing Agent output knowledge records, summarizing retrieval modes, and formatting run-log knowledge sources.
- `runtime/index.ts` exports the knowledge-context adapter functions and related types from the runtime boundary.
- `agentContextPipeline.ts` now builds Agent context through `buildCanvasRuntimeKnowledgeContext`.
- `agentOrchestrator.ts` now counts knowledge records, prepares vector search, handles disabled search status, and saves Agent output through runtime knowledge helpers.
- `NodeLayer.tsx` now consumes the vector status type from the runtime boundary.

Design decision: `src/knowledge-base` remains the compatibility implementation layer. This round did not change storage keys, IndexedDB/localStorage formats, import/export behavior, vector index data, knowledge panel behavior, Agent prompts, provider ownership, or graph data.

Verification:

- TypeScript passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- Local app health check returned HTTP 200 at `http://127.0.0.1:5175`.
- Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- Canvas knowledge dependency scan confirmed `src/canvas/runtime/knowledgeContext.ts` is the only `src/canvas` file importing knowledge context/storage/retrieval facades.
- In-app browser smoke passed after reload: page title loaded as `牛肉丸AI画布`, console error count was 0, 5 canvas nodes were visible, run/stop controls were visible, and the image-preview toolbar exposed 4 buttons.

## Round 31 Closeout

Date: 2026-06-04

Round 31 closes the third stage. No product behavior was intentionally changed in this round; the work is a verification and architecture-record pass for the UI primitive layer, node module ownership, runtime contracts, knowledge context boundary, image-refine boundary, and remaining fourth-stage candidates.

### Third-Stage Architecture Summary

The third stage landed four durable boundaries:

- Canvas UI primitives now live under `src/components/canvas/ui`, giving global canvas UI a shared button, icon button, panel, toolbar, menu, badge, and empty-state layer.
- Shared node chrome now lives under `src/components/canvas/nodes/shared`, so node header, status, action toolbar, and delete controls have one ownership point.
- Node registry ownership now starts under `src/canvas/nodes`, with prompt, text-family, and image-family declarations moved out of the monolithic registry while `nodeRegistry.ts` remains the compatibility facade.
- Runtime contracts now live under `src/canvas/runtime`, covering execution context aliases, node result shapes, result write-back patches, selected-run helpers, manual stop patches, and runtime knowledge context integration.

### Current Size Checkpoint

| File | Lines | Closeout Interpretation |
| --- | ---: | --- |
| `src/components/WorkflowCanvas.tsx` | 4964 | Still the highest-priority shell/orchestration split candidate. |
| `src/components/canvas/CanvasNodeCard.tsx` | 5268 | Still the highest-priority node UI split candidate. |
| `src/components/canvas/image-edit/ImageEditWorkspace.tsx` | 1330 | Stable enough after panel/stage extraction, but still a coordinator candidate. |
| `src/components/KnowledgeBasePanel.tsx` | 1814 | Knowledge panel workflow hooks/services are the next reasonable cleanup. |
| `src/canvas/nodeRegistry.ts` | 848 | Smaller than baseline but still owns compatibility and unmigrated node definitions. |

### Preserved Contracts

- No persisted canvas graph shape migration.
- No node type string or port id migration.
- No localStorage or IndexedDB storage key migration.
- Text provider state remains in `apiStore`.
- Image provider state remains in `workflowStore.imageProviders`.
- `src/knowledge-base` remains the compatibility implementation layer behind `src/knowledge/*`.
- Image refine domain/services stay out of image-edit component imports.
- Old director/storyboard files were not deleted during feature/refactor work.

### Remaining Risks

- `WorkflowCanvas.tsx` still owns too many UI events: drag, resize, paste, lasso, connection completion, dialogs, and run orchestration.
- `CanvasNodeCard.tsx` still aggregates too many node family views and property controls.
- `nodeRegistry.ts` remains a compatibility facade with some runtime injection, especially generator/model-call behavior.
- Stop/cancel still updates state but does not provide true provider request abort semantics.
- Manual smoke is still required for provider-backed generation, image refine mask painting, file import/export, browser downloads, and Agent knowledge runs.

### Fourth-Stage Candidates

Recommended fourth-stage order:

1. **Canvas shell split:** move drag/resize/lasso/paste/connection-completion orchestration from `WorkflowCanvas.tsx` into focused hooks and controller modules.
2. **Node UI pluginization:** move prompt/text/model-call/result/image/generator/agent/api node rendering out of `CanvasNodeCard.tsx` behind a node view registry.
3. **Runtime input resolver:** move upstream input collection, reference resolution, required-input checks, and node-specific input normalization behind `src/canvas/runtime/nodeInputResolver.ts`.
4. **Cancelable run controller:** add explicit request abort/cancel contracts for text and image providers, then wire stop behavior through real cancellation where providers support it.
5. **Knowledge panel workflows:** split `KnowledgeBasePanel.tsx` into workflow hooks for import/export, duplicate audit, classification, vector rebuild, and canvas sync.
6. **Image refine coordinator split:** continue extracting `ImageEditWorkspace.tsx` pointer/mask/revision orchestration after provider-backed image-refine smoke tests are stable.

### Verification

- TypeScript passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- Local app health check returned HTTP 200 at `http://127.0.0.1:5175`.
- Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- Canvas knowledge dependency scan confirmed `src/canvas/runtime/knowledgeContext.ts` is the only `src/canvas` file importing knowledge context/storage/retrieval facades.
- In-app browser smoke passed after reload: page title loaded as `牛肉丸AI画布`, console error count was 0, 5 canvas nodes were visible, run/stop controls were visible, and the image-preview toolbar exposed 4 buttons.
