# Canvas Fourth Stage Architecture Plan

**Goal:** Continue the feature-preserving deep refactor by thinning the remaining large coordinators, moving node rendering toward plugin-style ownership, and tightening runtime execution without changing persisted canvas data.

**Starting Point:** Round 32 begins after the third-stage closeout. The project already has canvas UI primitives, shared node chrome, node-family registry modules, runtime result/run/knowledge helpers, knowledge facades, and image-refine stage/property extraction.

**Non-Goals:** Do not migrate stored projects, change node type strings, change port ids, change localStorage/IndexedDB keys, remove old workflow files, or consolidate text/image provider stores during this stage.

---

## Stage Order

Fourth-stage work should be executed in this order:

1. Fourth-stage baseline and risk lock.
2. `WorkflowCanvas.tsx` shell and interaction thinning.
3. `CanvasNodeCard.tsx` node-view pluginization.
4. Runtime input resolution and cancel contracts.
5. Knowledge panel and image refine coordinator thinning.
6. Closeout verification.

This order keeps the highest-coupling files first while preserving the runtime and data contracts that existing local projects depend on.

## Round Plan

| Round | Focus | Main Outcome |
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

## Round 32 Baseline

Date: 2026-06-04

Round 32 is a baseline-only round. It records the fourth-stage starting point and does not intentionally change product behavior.

### Current Large Files

| File | Current Size | Fourth-Stage Role |
| --- | ---: | --- |
| `src/components/WorkflowCanvas.tsx` | 4964 lines | Highest-priority canvas shell and orchestration split target. |
| `src/components/canvas/CanvasNodeCard.tsx` | 5268 lines | Highest-priority node view pluginization target. |
| `src/components/canvas/image-edit/ImageEditWorkspace.tsx` | 1330 lines | Image refine coordinator split target after workflow/node runtime work. |
| `src/components/KnowledgeBasePanel.tsx` | 1814 lines | Knowledge workflow hook/service split target. |
| `src/canvas/nodeRegistry.ts` | 848 lines | Compatibility facade; remaining definitions and runtime injection should move gradually. |

### Existing Boundaries To Preserve

- `src/components/canvas/ui/*` owns canvas UI primitives.
- `src/components/canvas/nodes/shared/*` owns shared node chrome.
- `src/components/canvas/nodes/image-preview/ImagePreviewNodeToolbar.tsx` owns image-preview quick actions.
- `src/canvas/nodes/*` owns prompt, text-family, and image-family registry declarations.
- `src/canvas/runtime/*` owns runtime context/result/write-back/run-controller/knowledge-context helpers.
- `src/knowledge/*` is the product-facing knowledge boundary.
- `src/knowledge-base/*` remains the compatibility implementation layer.
- `src/canvas/features/image-refine/*` remains the image-refine domain/service boundary.
- `src/components/canvas/image-edit/*` owns image refine UI composition.

### High-Risk Areas

- Canvas pointer behavior: pan, drag, resize, lasso, edge hover, connection creation, wheel zoom, and double-click create.
- Clipboard and imports: graph paste, image paste, image upload, project import/export, asset persistence.
- Node rendering: text editing, image preview, generated history, retouch entry, download, provider readiness, Agent status, API settings.
- Runtime execution: graph compile, required inputs, result write-back, generation history, stop/manual cancel state, provider error logs.
- Knowledge: storage keys, import/export JSON, vector fallback, Agent context, canvas sync, duplicate audit, classification.
- Image refine: layer transform, mask paint, saved masks, revisions, compare, rollback, export, output write-back.

### Preserved Contracts

- No persisted graph migration.
- No node type string migration.
- No port id migration.
- No storage key migration.
- No provider store migration.
- No direct `knowledge-base` imports outside `src/knowledge/*`.
- No direct image-refine domain/service imports from image-edit UI components.
- No old workflow deletion during feature/refactor rounds.

## Target Module Shape

### Canvas Shell

Planned target:

```text
src/canvas/features/
  viewport/
  selection/
  drag/
  resize/
  lasso/
  clipboard/
  connection/
  import-export/
```

Rules:

- `WorkflowCanvas.tsx` should become a shell that wires stores, controllers, and view components.
- Feature hooks/controllers own local state transitions and event rules.
- Data shape and local project compatibility remain unchanged.

### Node Views

Planned target:

```text
src/components/canvas/nodes/
  registry.ts
  prompt/
  text/
  model-call/
  result/
  image-preview/
  image-generator/
  agent/
  api/
```

Rules:

- `CanvasNodeCard.tsx` should become a node frame/dispatcher.
- Node families own their view, property controls, action toolbar, and preview rendering.
- Shared node chrome stays in `nodes/shared`.

### Runtime

Planned target additions:

```text
src/canvas/runtime/
  nodeInputResolver.ts
  runCancellation.ts
```

Rules:

- Upstream input resolution should be testable outside `WorkflowCanvas.tsx`.
- Stop/cancel behavior should distinguish manual stop, provider abort, timeout, input error, and provider failure.
- Provider APIs should get cancellation support incrementally where safe.

### Knowledge And Image Refine

Planned target:

```text
src/knowledge/panel/
  useKnowledgeImportExport.ts
  useKnowledgeSearch.ts
  useKnowledgeDuplicateAudit.ts
  useKnowledgeClassification.ts
  useKnowledgeVectorRebuild.ts
  useKnowledgeCanvasSync.ts

src/components/canvas/image-edit/hooks/
  useImageEditPointerController.ts
  useImageEditMaskController.ts
  useImageEditRevisionController.ts
  useImageEditExportController.ts
```

Rules:

- Knowledge panel workflows must preserve storage formats and facade boundaries.
- Image refine coordinator extraction must preserve mask/revision/export formats and node output write-back.

## Verification Gates

Run these after each fourth-stage round:

```powershell
.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit
npm run build
```

Run these boundary scans when relevant:

```powershell
rg -n "knowledge-base/" src --glob "!src/knowledge/**" --glob "!src/knowledge-base/**"
rg -n "canvas/features/image-refine/(domain|services)" src\components\canvas\image-edit src\components\GenerationStudio.tsx src\components\WorkflowCanvas.tsx
rg -n "from '../../knowledge/(storage|retrieval|context)|from '../../knowledge-base|from '../knowledge-base|knowledge-base/" src\canvas
```

Manual smoke remains mandatory before release for drag/resize/lasso, connection creation, paste/import, provider-backed generation, real image download, Agent knowledge runs, and image-refine mask/revision flows.

## Round 32 Verification Log

Date: 2026-06-04

- TypeScript passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- Local app health check returned HTTP 200 at `http://127.0.0.1:5175`.
- Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- Canvas knowledge dependency scan confirmed `src/canvas/runtime/knowledgeContext.ts` is the only `src/canvas` file importing knowledge context/storage/retrieval facades.
- In-app browser smoke passed after reload: page title loaded as `牛肉丸AI画布`, console error count was 0, 5 canvas nodes were visible, run/stop controls were visible, and the image-preview toolbar exposed 4 buttons.

## Round 33 Implementation Notes

Date: 2026-06-04

Round 33 completed the first low-risk `WorkflowCanvas.tsx` interaction-session extraction. This round moved interaction state types and pure pan/resize/lasso calculations out of the canvas shell while keeping DOM event wiring, store writes, preview DOM updates, connection completion, node drag controller ownership, and persisted graph data unchanged.

### Changes

- Added `src/canvas/features/interaction/canvasInteractionSession.ts`.
- Moved the canvas interaction drag-state contract out of `WorkflowCanvas.tsx`.
- Moved shared `ResizeHandle` typing for canvas interaction sessions into the interaction boundary.
- Moved pan drag-state creation and pan viewport calculation into the interaction boundary.
- Moved text/image node resize size calculation into the interaction boundary.
- Moved lasso selection box creation, update, click-threshold check, world-rect calculation, and selected-node id extraction into the interaction boundary.
- Updated `WorkflowCanvas.tsx` to consume these helpers for pan, resize, and lasso selection.

### Size Checkpoint

- `src/components/WorkflowCanvas.tsx`: 4964 lines -> 4884 lines.
- `src/canvas/features/interaction/canvasInteractionSession.ts`: 190 lines.

### Remaining Manual Smoke

- Pan the canvas with middle mouse and space-left mode.
- Drag one selected node and multiple selected nodes.
- Resize text nodes with right/bottom/corner handles.
- Resize image nodes with the corner handle and confirm proportional sizing.
- Lasso-select nodes with and without additive modifiers.
- Cancel an active pan/drag/resize/lasso interaction with Escape or pointer cancel and confirm previews clean up.

### Verification

- TypeScript passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- Local app health check returned HTTP 200 at `http://127.0.0.1:5175`.
- Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- Canvas knowledge dependency scan confirmed `src/canvas/runtime/knowledgeContext.ts` is the only `src/canvas` file importing knowledge context/storage/retrieval facades.
- In-app browser smoke passed after reload: page title loaded as `牛肉丸AI画布`, console error count was 0, 5 canvas nodes were visible, run/stop controls were visible, and the image-preview toolbar exposed 4 buttons.

## Round 34 Implementation Notes

Date: 2026-06-04

Round 34 continued the low-risk `WorkflowCanvas.tsx` shell split. This round moved pure image-preview gallery construction, canvas JSON import parsing, and connection target DOM parsing into focused feature modules while keeping paste/import handlers, preview modal state, store writes, graph data, and persisted project formats unchanged.

### Changes

- Added `src/canvas/features/image-preview/imagePreviewGallery.ts`.
- Added `src/canvas/features/import-export/canvasProjectImport.ts`.
- Extended `src/canvas/features/connection/connectionTargets.ts` with connection preview and completion target helpers.
- Updated `WorkflowCanvas.tsx` to consume `previewSelectionForAsset`, `parseCanvasProjectImportFile`, `connectionPreviewTargetFromClientPoint`, and `connectionCompletionTargetFromClientPoint`.
- Kept image asset persistence, canvas JSON shape, node and edge types, provider ownership, and image-preview modal contracts unchanged.

### Size Checkpoint

- `src/components/WorkflowCanvas.tsx`: current active-worktree checkpoint is 5213 lines.
- `src/canvas/features/image-preview/imagePreviewGallery.ts`: 88 lines.
- `src/canvas/features/import-export/canvasProjectImport.ts`: 25 lines.
- `src/canvas/features/connection/connectionTargets.ts`: 59 lines.

### Remaining Manual Smoke

- Open image preview from asset, history, output, and meta-instruction branch images.
- Navigate the image preview gallery and confirm duplicate assets are not repeated.
- Import a canvas JSON file with `nodes`, `edges`, and `viewport`.
- Drag connections to a compatible target, incompatible target, self target, and empty-canvas action menu.
- Paste/import image files and confirm project-scoped image assets still persist.

### Verification

- TypeScript passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- Local app health check returned HTTP 200 at `http://127.0.0.1:5175`.
- Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- Canvas knowledge dependency scan confirmed `src/canvas/runtime/knowledgeContext.ts` is the only `src/canvas` file importing knowledge context/storage/retrieval facades.
- In-app browser smoke passed after reload: page title loaded as `牛肉丸AI画布`, console error count was 0, 5 canvas nodes were visible, run/stop controls were visible, and the image-preview toolbar exposed 4 buttons.

## Round 35 Implementation Notes

Date: 2026-06-04

Round 35 started node UI pluginization with the low-risk prompt/text family. This round introduced a node-view registry for React node views and moved prompt/text title actions, text preview editing, prompt editor controls, and inline text-generation toolbar rendering behind that registry while preserving the existing `CanvasNodeCard.tsx` fallback for all other node types.

### Changes

- Added `src/components/canvas/nodes/views/types.ts`.
- Added `src/components/canvas/nodes/views/registry.ts`.
- Added `src/components/canvas/nodes/views/text/TextNodeView.tsx`.
- Registered `prompt` and `text` node views through `src/components/canvas/nodes/views/index.ts`.
- Updated `CanvasNodeCard.tsx` to resolve node views through `getCanvasNodeView(node.type)`.
- Routed prompt/text title actions through the registered view.
- Routed text-node canvas preview rendering through the registered view.
- Routed prompt/text selected controls through the registered view.
- Kept generator, image, result, Agent, meta-instruction, API, ports, graph data, provider behavior, and persistence unchanged.

### Size Checkpoint

- `src/components/canvas/CanvasNodeCard.tsx`: current active-worktree checkpoint is 5572 lines.
- `src/components/canvas/nodes/views/text/TextNodeView.tsx`: 124 lines.
- `src/components/canvas/nodes/views/types.ts`: 47 lines.
- `src/components/canvas/nodes/views/registry.ts`: 16 lines.
- `src/components/canvas/nodes/views/index.ts`: 9 lines.

### Remaining Manual Smoke

- Select a prompt node and confirm prompt editing, copy, edit-focus, download, and inline generation controls still work.
- Select a text node and confirm text preview editing, prompt editing, copy, edit-focus, download, and inline generation controls still work.
- Run inline text generation with a configured text provider.
- Confirm unregistered node types still use the existing fallback UI.

### Verification

- TypeScript passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- Local app health check returned HTTP 200 at `http://127.0.0.1:5175`.
- Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- Canvas knowledge dependency scan confirmed `src/canvas/runtime/knowledgeContext.ts` is the only `src/canvas` file importing knowledge context/storage/retrieval facades.
- In-app browser smoke passed after reload: page title loaded as `牛肉丸AI画布`, console error count was 0, 5 canvas nodes were visible, run/stop controls were visible, prompt title action buttons were rendered through the DOM, and the image-preview toolbar exposed 4 buttons.

## Round 36 Implementation Notes

Date: 2026-06-04

Round 36 expanded node UI pluginization to image/result/generator/model-call/agent routing. This round keeps the heavy preview widgets, generator parameter panel, image download/refine actions, and Agent panel implementation intact, but moves the ownership decision for complex node previews, image preview floating toolbar, and Agent selected controls behind the node-view registry.

### Changes

- Added `src/components/canvas/nodes/views/image/ImageNodeViews.tsx`.
- Added `src/components/canvas/nodes/views/agent/AgentNodeView.tsx`.
- Extended `src/components/canvas/nodes/views/types.ts` with preview slots, floating toolbar slots, and Agent selected-control slots.
- Registered `image`, `result`, `generator`, `model-call`, and `agent` node views in `src/components/canvas/nodes/views/registry.ts`.
- Updated `NodePreviewStage` inside `CanvasNodeCard.tsx` to resolve image/result/generator/model-call/agent preview routing through `getCanvasNodeView(node.type)`.
- Routed the image preview floating toolbar through the registered image node view.
- Routed the Agent selected panel through the registered Agent node view while preserving the existing `AgentNodePanel` props and readiness/status behavior.
- Kept generator/result selected parameter panels in `CanvasNodeCard.tsx` as fallback slots for a later extraction pass.

### Size Checkpoint

- `src/components/canvas/CanvasNodeCard.tsx`: current active-worktree checkpoint is 5609 lines.
- `src/components/canvas/nodes/views/types.ts`: 76 lines.
- `src/components/canvas/nodes/views/registry.ts`: 28 lines.
- `src/components/canvas/nodes/views/image/ImageNodeViews.tsx`: 24 lines.
- `src/components/canvas/nodes/views/agent/AgentNodeView.tsx`: 7 lines.
- `src/components/canvas/nodes/views/text/TextNodeView.tsx`: 124 lines.

### Remaining Manual Smoke

- Select image preview nodes and confirm refine/download/future toolbar actions still behave correctly.
- Select Agent nodes and confirm readiness, knowledge count, model picker, auth mode, and run button still render correctly.
- Run image generator nodes with generated outputs and confirm collapsed/hidden/visible previews still render.
- Select result nodes and confirm result prompt editing and image download still work.

### Verification

- TypeScript passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- Local app health check returned HTTP 200 at `http://127.0.0.1:5175`.
- Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- Canvas knowledge dependency scan confirmed `src/canvas/runtime/knowledgeContext.ts` is the only `src/canvas` file importing knowledge context/storage/retrieval facades.
- In-app browser smoke passed after reload: page title loaded as `牛肉丸AI画布`, console error count was 0, 5 canvas nodes were visible, run/stop controls were visible, the image-preview stage and toolbar rendered, and prompt title action buttons were still present.

## Round 37 Implementation Notes

Date: 2026-06-04

Round 37 introduced a runtime input resolver for generator execution. This round centralizes upstream prompt text collection, connected reference image discovery, manual reference selection, reference image dimension loading, reference image ordering, and prompt-required checks for Codex image generation, normal image generation, and text generation.

### Changes

- Added `src/canvas/runtime/inputResolver.ts`.
- Exported `resolveCanvasGeneratorInputs`, `canvasGeneratorPromptMissing`, and `canvasGeneratorPromptError` from `src/canvas/runtime/index.ts`.
- Moved generator prompt-part assembly out of `src/canvas/nodeRegistry.ts`.
- Moved generator reference image resolution out of `src/canvas/nodeRegistry.ts`.
- Preserved reference-slot ordering through `compareReferenceInputEdges`.
- Preserved selected reference filtering through `node.referencedAssetIds`.
- Preserved `generationConfig.referenceAssetOrder` sorting.
- Updated Codex image generation, normal image generation, and text generation to consume the runtime resolver.
- Kept provider selection, generated history, output node creation, graph data, node types, ports, and persistence unchanged.

### Size Checkpoint

- `src/canvas/runtime/inputResolver.ts`: 109 lines.
- `src/canvas/nodeRegistry.ts`: current active-worktree checkpoint is 854 lines.
- `src/canvas/runtime/index.ts`: 61 lines.

### Remaining Manual Smoke

- Run an image generator with direct prompt text.
- Run an image generator with connected prompt/text upstream nodes.
- Run an image generator with connected reference images and selected reference subsets.
- Run a text generator with connected text inputs.
- Confirm missing-prompt errors still appear for image and text generation.
- Run a Codex image node with reference images and confirm dimensions/order are preserved.

### Verification

- TypeScript passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- Local app health check returned HTTP 200 at `http://127.0.0.1:5175`.
- Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- Canvas knowledge dependency scan confirmed `src/canvas/runtime/knowledgeContext.ts` is the only `src/canvas` file importing knowledge context/storage/retrieval facades.
- In-app browser smoke passed after reload: page title loaded as `牛肉丸AI画布`, console error count was 0, 5 canvas nodes were visible, run/stop controls were visible, the image-preview stage and toolbar rendered, and prompt title action buttons were still present.

## Round 38 Implementation Notes

Date: 2026-06-04

Round 38 introduced a cancelable run controller for canvas execution. This round turns manual stop from a UI-only state patch into a runtime cancellation contract: every `runCanvasNode` call now owns an `AbortSignal`, the stop button aborts active runtime records before applying the preserved manual-stop patch, and executor/provider paths can opt into real abort behavior without changing persisted canvas data.

### Changes

- Added `src/canvas/runtime/runCancellation.ts`.
- Exported `CanvasRunAbortError`, run cancellation start/finish/attach helpers, node-run abort helpers, abort-message normalization, and abort detection from `src/canvas/runtime/index.ts`.
- Extended `CanvasRunContext` with optional `runId`, `signal`, `isCancelled`, and `throwIfCancelled`.
- Updated `canvasRunner.ts` so each canvas run creates one cancellation record, registers the target and currently executing node ids, skips success/failure write-back after cancellation, and cleans runtime records in `finally`.
- Updated `WorkflowCanvas.tsx` so `停止` aborts active runtime records before applying the existing manual stop patches.
- Updated automatic image-preview finalization so cancelled runs do not overwrite stopped preview/source nodes after a late async result.
- Passed `context.signal` into text LLM generation, image generation, Codex image generation, Agent model calls, Codex Agent turns, and meta-instruction planning/image branches.
- Added optional image request `signal` support through `GenerateImageInput`, `generateImagesByCount`, OpenAI-compatible image requests, Gemini image requests, and Codex sidecar wait/asset fetch helpers.
- Kept node ids, port ids, graph data, generated history shape, local image storage, provider ownership, and localStorage/IndexedDB formats unchanged.

### Size Checkpoint

- `src/canvas/runtime/runCancellation.ts`: 172 lines.
- `src/canvas/execution/canvasRunner.ts`: 152 lines.
- `src/canvas/runtime/index.ts`: 77 lines.
- `src/canvas/nodeRegistry.ts`: current active-worktree checkpoint is 806 lines.
- `src/components/WorkflowCanvas.tsx`: current active-worktree checkpoint is 4816 lines.

### Remaining Manual Smoke

- Start a real text-generation node and press `停止` while the provider request is pending.
- Start a real image-generation node with OpenAI-compatible and Gemini-style providers and press `停止` while the provider request is pending.
- Start a Codex sidecar image/Agent run and press `停止` while the sidecar request is pending.
- Stop a meta-instruction multi-branch image run and confirm running/queued branches stay in manual-stop state.
- Confirm late provider returns do not rewrite stopped source or preview nodes to success.

### Verification

- TypeScript passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- Local app health check returned HTTP 200 at `http://127.0.0.1:5175`.
- Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- Canvas knowledge dependency scan confirmed `src/canvas/runtime/knowledgeContext.ts` is the only `src/canvas` file importing knowledge context/storage/retrieval facades.
- In-app browser smoke passed after reload: page title loaded as `牛肉丸AI画布`, 5 canvas nodes were visible, run/stop controls were visible, the image-preview stage rendered, the image-preview toolbar exposed 4 buttons, Prompt node copy/edit/download buttons were present, and no Vite error overlay was shown.
- `git diff --check` reported only the known LF/CRLF working-copy warnings and no whitespace errors.

## Round 39 Implementation Notes

Date: 2026-06-04

Round 39 split Knowledge Base panel workflow logic out of `KnowledgeBasePanel.tsx`. The panel keeps the existing visible layout and interaction entry points, while domain/filter model helpers, ingestion summaries, AI classification batching, duplicate workflows, vector refresh, import/export, library snapshot, and canvas sync now live in focused `src/knowledge/panel/*` modules.

### Changes

- Added `src/knowledge/panel/knowledgePanelModel.ts`.
- Added `src/knowledge/panel/knowledgePanelIngestion.ts`.
- Added `src/knowledge/panel/knowledgePanelClassificationWorkflow.ts`.
- Added `src/knowledge/panel/knowledgePanelWorkflows.ts`.
- Moved knowledge type/domain/category options, tag parsing, business metadata helpers, record labels, preview text, empty draft creation, duplicate record helpers, and visible-record selection into the panel model module.
- Moved ingestion decision labels, auto-apply checks, upload duplicate notices, ingestion result summaries, and feed item creation into the ingestion module.
- Moved AI classification provider validation, batch progress shape, timeout constant, batch loop, high-confidence auto-apply, pending suggestion collection, and failure reporting into the classification workflow module.
- Moved library status text, library status reads, snapshot saves, JSON import/export wrappers, vector index refresh/toast helpers, duplicate audit/merge/keep flows, and canvas node/graph sync wrappers into the workflow module.
- Updated `KnowledgeBasePanel.tsx` to consume the extracted modules without changing the panel JSX structure in this round.
- Kept knowledge storage keys, `src/knowledge-base` compatibility implementation, import/export formats, vector index behavior, canvas sync behavior, AI classification thresholds, duplicate merge/keep semantics, and panel sections unchanged.

### Size Checkpoint

- `src/components/KnowledgeBasePanel.tsx`: current active-worktree checkpoint is 1580 lines.
- `src/knowledge/panel/knowledgePanelModel.ts`: 246 lines.
- `src/knowledge/panel/knowledgePanelClassificationWorkflow.ts`: 170 lines.
- `src/knowledge/panel/knowledgePanelIngestion.ts`: 80 lines.
- `src/knowledge/panel/knowledgePanelWorkflows.ts`: 127 lines.

### Remaining Manual Smoke

- Search knowledge records by keyword and tags, then switch domain/category filters.
- Upload/feed duplicate knowledge text and confirm auto-applied, pending, skipped, and duplicate notices still match the old behavior.
- Run AI classification with a configured text provider and stop it mid-batch.
- Rebuild vector index and confirm Agent knowledge retrieval status updates.
- Export/import a knowledge JSON file and confirm old file formats still load.
- Sync selected canvas node and full canvas graph into knowledge.
- Merge and keep duplicate record groups from the duplicate audit UI.

### Verification

- TypeScript passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- Local app health check returned HTTP 200 at `http://127.0.0.1:5175`.
- Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`.
- Canvas knowledge dependency scan confirmed `src/canvas/runtime/knowledgeContext.ts` is the only `src/canvas` file importing knowledge context/storage/retrieval facades.
- In-app browser smoke passed: 5 canvas nodes were visible, run/stop controls were visible, the Knowledge Base panel opened from the More menu, `.knowledge-panel` rendered, and the panel showed Agent library, project library, vector index, list, upload/feed, and keyword search UI without a Vite error overlay.
- `git diff --check` reported only the known LF/CRLF working-copy warnings and no whitespace errors.

## Round 40 Implementation Notes

Date: 2026-06-04

Round 40 completed the fourth-stage image-refine coordinator split. This round moved stage viewport sizing, layer/stage transform control, mask draft/snapshot workflows, revision compare/rollback/use flows, composition/workflow export actions, asset resolution, and keyboard shortcuts out of `ImageEditWorkspace.tsx` while preserving the existing image refine UI, provider request flow, mask canvas behavior, revision data, asset persistence, and node patch shape.

### Changes

- Added `src/components/canvas/image-edit/useImageEditStageViewportSize.ts`.
- Added `src/components/canvas/image-edit/useImageEditLayerController.ts`.
- Added `src/components/canvas/image-edit/useImageEditMaskController.ts`.
- Added `src/components/canvas/image-edit/useImageEditRevisionController.ts`.
- Added `src/components/canvas/image-edit/useImageEditExportController.ts`.
- Added `src/components/canvas/image-edit/useImageEditKeyboardShortcuts.ts`.
- Added `src/components/canvas/image-edit/useImageEditAssetResolver.ts`.
- Moved `ResizeObserver` viewport sizing out of `ImageEditWorkspace.tsx`.
- Moved layer selection, visibility, lock, opacity, blend mode, rename, duplicate, ordering, active transform, stage pointer drag, and continuous slider history handling into the layer controller.
- Moved mask paint draft persistence, clear, snapshot save, snapshot restore, snapshot delete, inversion, reset state, and run-time mask snapshot creation into the mask controller.
- Moved revision asset resolution, compare, rollback, and use-result node patching into the revision controller.
- Moved visible composition download, flatten-to-layer, workflow JSON export, missing-asset checks, and composition asset persistence into the export controller.
- Moved edit workspace keyboard shortcuts into a focused keyboard hook.
- Kept the main generation run, provider selection, uploaded-layer import, node ids, node patch shape, `imageEditState` structure, image asset storage, workflow JSON format, and UI layout unchanged.

### Size Checkpoint

- `src/components/canvas/image-edit/ImageEditWorkspace.tsx`: current active-worktree checkpoint is 894 lines.
- `src/components/canvas/image-edit/useImageEditLayerController.ts`: 256 lines.
- `src/components/canvas/image-edit/useImageEditMaskController.ts`: 199 lines.
- `src/components/canvas/image-edit/useImageEditExportController.ts`: 166 lines.
- `src/components/canvas/image-edit/useImageEditRevisionController.ts`: 160 lines.
- `src/components/canvas/image-edit/useImageEditKeyboardShortcuts.ts`: 115 lines.
- `src/components/canvas/image-edit/useImageEditStageViewportSize.ts`: 37 lines.
- `src/components/canvas/image-edit/useImageEditAssetResolver.ts`: 20 lines.

### Remaining Manual Smoke

- Open image refine from an image node and confirm the workspace loads the current image layers.
- Drag an unlocked layer on the stage, adjust transform sliders, and use keyboard arrow nudging.
- Switch to brush/eraser mask modes, paint a mask, clear it, save a snapshot, restore it, delete it, and invert it.
- Run a real image refine request with whole-image and mask modes.
- Compare, rollback, and use a saved revision result.
- Download the visible composition, flatten visible layers to a new layer, and export workflow JSON.
- Upload a new layer and confirm it persists in local image assets.

### Verification

- TypeScript passed with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- Production build passed with `npm run build`; only the known Vite chunk-size warning was reported.
- Local app health check returned HTTP 200 at `http://127.0.0.1:5175`.
- Knowledge boundary scan still found no external `knowledge-base/` implementation imports outside `src/knowledge/*`.
- Image refine boundary scan still found no direct component imports of `canvas/features/image-refine/domain/*` or `services/*`; image-edit components use the image-refine facade.
- Canvas knowledge dependency scan confirmed `src/canvas/runtime/knowledgeContext.ts` remains the only `src/canvas` file importing knowledge context/storage/retrieval facades.
- Workspace function scan confirmed `ImageEditWorkspace.tsx` no longer declares local mask/revision/export/stage-pointer coordinator functions.
- `git diff --check` reported only the known LF/CRLF working-copy warnings and no whitespace errors.
