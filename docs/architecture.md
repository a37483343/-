# Architecture

## Runtime Stack

- React 19
- TypeScript
- Vite
- Zustand
- Browser localStorage
- Browser IndexedDB for image assets

## Top-Level Directories

- `src/assistant/`: AI assistant message/context/composer helpers.
- `src/app/`: application state, project controller, workspace routes, and canvas error boundary.
- `src/canvas/`: canvas command helpers, node registry, spatial/edge indexes, and execution engine.
- `src/components/`: React UI components. `WorkflowCanvas.tsx` is the current main page.
- `src/components/ai-assistant/`: smaller assistant sidebar components.
- `src/components/ui/`: shared glass UI primitives.
- `src/hooks/`: canvas interaction and queue hooks.
- `src/features/`: project-workspace and asset-library feature surfaces.
- `src/knowledge-base/`: local knowledge storage, search, ingestion, templates, sync, and Agent context.
- `src/services/`: model and workflow service calls.
- `src/services/llm/`: text/image provider API implementations.
- `src/providers/`: provider catalog and the public read/write facade across provider stores.
- `src/store/`: authoritative workflow, provider, and toast Zustand stores.
- `src/stores/`: canvas render/interaction projections derived from `workflowStore`.
- `src/styles/`: global tokens, glass styles, and main theme CSS.
- `src/system-announcements/`: announcement data and event helpers.
- `src/utils/`: localStorage, project storage, and IndexedDB image assets.

Ignored non-source paths include `dist/`, `node_modules/`, `.npm-cache/`, `_codex_git_repo/`, `-/`, and runtime logs/pid files.

## Entry Flow

1. `src/main.tsx` initializes the canvas-store projection and mounts `App`.
2. `src/app/useAppController.ts` owns project metadata, navigation, project package operations, and cross-window sync.
3. `src/App.tsx` selects the project workspace, generation studio, utility route, or canvas route.
4. `src/app/WorkspaceRoutes.tsx` loads the selected project and renders `WorkflowCanvas` or a utility page.
5. `WorkflowCanvas` composes six domain controllers and renders the canvas presentation tree.

## Current Canvas Data Model

The current product path uses these key types from `src/types.ts`:

- `CanvasNodeData`
- `CanvasEdgeData`
- `CanvasNodeType`
- `CanvasGenerationConfig`
- `CanvasRunContext`
- `CanvasRunResult`
- `CanvasNodeDefinition`

Important fields:

- `CanvasNodeData.type`: node type such as `api`, `prompt`, `model-call`, `result`, `text`, `image`, `video`, `audio`, `agent`, or legacy `generator`.
- `CanvasNodeData.generationConfig`: model mode, provider id, model, aspect ratio, image size, count, strength.
- `CanvasEdgeData.fromPortId` / `toPortId`: typed port connection.
- `CanvasEdgeData.type`: semantic edge type: `reference`, `prompt`, `result`, `text-result`.

`generator` is retained as a compatibility type but is normalized to `model-call` in `workflowStore`.

### Node plugin catalog

`src/canvas/nodes/nodePluginManifest.json` is the declaration source for node runtime modules, view modules, capabilities, and executor bindings. `npm run generate:node-plugins` produces the runtime and view registries; `verify:node-plugins` fails when generated files drift from the manifest. Runtime code and React views remain in separate generated registries so the canvas core does not depend on the component layer.

## State Management

### `workflowStore`

File: `src/store/workflowStore.ts`

Current responsibilities:

- Project-scoped workflow loading and reset.
- Canvas nodes and edges.
- Selected canvas node/edge ids.
- Viewport and canvas preferences.
- Image and video provider configuration.
- Run logs.

The root store is a composition shell. Implementations are split into project, graph, selection, viewport, logs, preferences, and provider slices under `src/store/workflow/`; the public `useWorkflowStore` API remains unchanged.

Current canvas fields:

- `currentProjectId`
- `canvasNodes`
- `canvasEdges`
- `selectedCanvasNodeId`
- `selectedCanvasNodeIds`
- `selectedCanvasEdgeId`
- `viewport`
- `canvasPrefs`
- `imageProviders`
- `activeImageProviderId`
- `videoProviders`
- `activeVideoProviderId`
- `logs`

Legacy director/storyboard fields are no longer part of the active store or new persistence writes. Schema v0/v1 payloads are still accepted by the migration boundary, which extracts the free-canvas fields and preserves the first raw legacy payload before writing v2.

### `apiStore`

File: `src/store/apiStore.ts`

Responsibilities:

- Text model provider profiles.
- Active text provider.
- Provider model list and status.
- Provider defaults for OpenAI-compatible, DeepSeek, GLM, Gemini, Qwen, Kimi, MiniMax, and custom providers.

Provider ownership is intentionally split. `apiStore` owns text providers; image and video providers live in `workflowStore`.

### Provider facade

Files: `src/providers/providerFacade.ts`, `src/providers/providerCatalog.ts`, and `src/providers/textProviderAccess.ts`

UI and runtime consumers use the facade for combined text/image/video provider snapshots, active-provider resolution, and provider mutations. Store ownership remains intentionally split: text providers stay in `apiStore`; image and video providers stay in `workflowStore`. The text-only accessor exists for low-level Codex/runtime code that must avoid importing the combined facade and creating a store cycle.

### `toastStore`

File: `src/store/toastStore.ts`

Small Zustand store for transient toast messages.

### Canvas projection stores

Files: `src/stores/canvasDataStore.ts`, `src/stores/canvasInteractionStore.ts`, and `src/stores/canvasStoreProjection.ts`

`workflowStore` remains authoritative. A single projection subscription mirrors graph and selection slices into render-focused stores. Optimistic drag positions can live briefly in `canvasDataStore`, then commit through `workflowStore`.

## Persistence

### Project metadata

File: `src/utils/projectStorage.ts`

Uses localStorage keys:

- `dark-ai-projects-v1`
- `dark-ai-current-project-id-v1`
- `dark-ai-current-view-v1`
- `dark-ai-director-workflow-v2` as a legacy workflow key
- `dark-ai-director-workflow-v2:{projectId}:pre-schema-v2-backup` for the first raw pre-v2 payload

Each project stores workflow state under `dark-ai-director-workflow-v2:{projectId}`. The legacy key is intentionally retained for compatibility.

### Workflow state

Persisted through `workflowPersistence`. New writes use the existing project-scoped key and a flat canvas-only payload with `schemaVersion: 2`. Unversioned and v1 data are migrated on load; the first raw legacy payload is backed up once for recovery. Future schema versions are rejected instead of being silently downgraded. Project deletion removes both the active payload and migration backup.

### Knowledge base

Project-scoped knowledge data is accessed through `src/knowledge/storage/knowledgeRepository.ts` and `knowledgeStorageKey(projectId)`.

### Images

The browser image repository is exposed by `src/utils/assetRepository.ts`; image helpers live in `src/utils/imageAssets.ts`. Project deletion scans workflow node asset ids and deletes related IndexedDB image assets.

## API Rules

### Text LLM calls

Use `callLLM` from `src/services/llm/index.ts`.

Routing:

- `provider === 'gemini'` -> `callGemini`
- `provider === 'minimax'` -> `callMiniMax`
- otherwise -> OpenAI-compatible chat completions

Text provider ownership remains in `apiStore`; consumers obtain runtime selections through `src/providers/`.

### Image generation

Use `generateImage` from `src/services/imageGeneration.ts`.

Routing:

- `provider.type === 'openai'` -> OpenAI image API implementation.
- otherwise -> Gemini image implementation with local Vite proxy support for Google Gemini endpoints.

Image provider ownership remains in `workflowStore`; consumers obtain runtime selections through `src/providers/`.

### Vite Gemini proxy

`vite.config.ts` proxies `/__gemini` to `https://generativelanguage.googleapis.com` for local browser use.

## Canvas Execution Flow

1. UI calls `runCanvasNode(targetNodeId)`.
2. `canvasRunner` reads current stores.
3. `graphCompiler` validates nodes, edges, ports, cycles, and required inputs.
4. `nodeRegistry` provides node definitions and executor functions.
5. Manifest-backed graph executors currently cover `model-call`, compatibility `generator`, `agent`, `ecommerce-poster`, `material`, and `video`.
6. Executors call text/image services and write outputs through `CanvasRunContext`.
7. `canvasRunner` updates node status, text output, image asset ids, generation history, logs, and toasts.

## UI Architecture Notes

`WorkflowCanvas.tsx` is a 105-line composition shell. Its behavior is split into workspace, model, viewport, interaction, execution, and presentation controllers under `src/canvas/workflow/`. New behavior belongs in the owning controller or a focused module; source budgets prevent the shell and major controllers from silently becoming monoliths again.

`App.tsx` follows the same rule: it is a route composition layer, while project and navigation behavior lives in `useAppController`.

## Canvas Interaction Performance

The canvas gesture path is frame-coalesced and keeps transient interaction state out of React:

- Node dragging, panning, selection, resize, connection previews, and wheel zoom schedule at most one DOM update per animation frame.
- Node drag positions and connected edge paths update imperatively during the gesture; graph state and persistence commit once at the interaction boundary.
- Multi-node movement uses one translated drag-proxy layer, so the selected node subtrees stay static during the gesture and repaint only at the final commit.
- Wheel input accumulates high-frequency trackpad deltas and writes one viewport transform per frame. Its idle commit waits 220ms so a slow frame cannot split one gesture into repeated React commits.
- Culling starts above 80 nodes or on image-heavy canvases. The spatial index returns the visible ids, which are restored to stable graph order without scanning the complete node array.
- Node-layer props that are semantically unchanged are stabilized. Render diagnostics record changed prop keys so broad invalidation is visible in the benchmark artifact.
- The minimap uses one DPR-aware Canvas drawing layer instead of one DOM element per graph node. The viewport rectangle remains a lightweight DOM overlay.
- At 16 image-like nodes, the raster image layer is enabled with WebGL and Canvas 2D fallback. Slot geometry is cached in world coordinates; pan and zoom use mathematical projection without per-frame layout reads.
- During viewport gestures, expensive unselected node bodies are temporarily contained, active canvas videos pause, and filters, animations, blur, shadows, edge hit paths, and nonessential controls are suppressed. Full quality returns after the gesture.

`npm run benchmark:canvas` builds a diagnostic production bundle, starts an isolated preview server, and records the 100/500/1000-node scenarios. The artifact includes idle cadence, frame P50/P95/P99, dropped-frame rate, Long Tasks, input-to-first-frame latency, DOM and heap samples, instrumented hot-path timings, and React render/commit counts. Active gesture frames and release/commit work are reported separately: an active gesture may contain at most two Long Tasks and no active task may exceed 75ms; the release boundary is allowed at most two batched Long Tasks. P95, dropped-frame, input-latency, hot-path, and React-commit limits remain independent gates.

## Styling

- `src/styles/index.css`: the only stylesheet imported by `main.tsx`; its import order is a compatibility contract.
- `src/styles/canvasMiro.css`: ordered compatibility entry for canvas-owned style slices in `src/styles/canvas/`.
- `src/styles/tokens.css`: root variables.
- `src/styles/glass.css`: shared glass panel/button effects.
- `src/styles/theme.css`: ordered compatibility entry for 13 dark/shared slices under `src/styles/theme/`.
- `src/styles/daylightBlue.css`: ordered compatibility entry for 8 light-theme slices under `src/styles/themes/daylight/`.

The CSS tree remains the largest architecture debt, but it is now bounded and regression-tested. The current baseline has 65 files, 47,941 lines, 22,951 declarations, 9,758 `!important` declarations, zero exact duplicate rules, and zero parse errors. This includes the material-node stylesheet added after the original cleanup. The historical monoliths are import-only compatibility entries; no theme slice may exceed 2,600 lines and no daylight slice may exceed 1,450 lines.

`css:inventory` records structural metrics. `verify:css-architecture` rejects growth in lines, bytes, rules, declarations, selectors, duplicates, `!important`, dead-class candidates, or parse errors. `smoke:css-visual` compares ten deterministic dark/light desktop, mobile, landscape, project, settings, canvas, and ecommerce screenshots; missing baselines fail unless explicitly created with `--update`.

## Quality Gates

- `npm run verify:core`: TypeScript, unit tests, node-plugin contracts, and run-engine contracts.
- `npm run verify:architecture`: source/CSS budgets and the recorded production 100/500/1000-node interaction performance budget.
- `npm run benchmark:canvas`: rebuilds and refreshes the production performance artifact before release or after interaction-layer changes.
- `npm run smoke:css-visual`: deterministic responsive visual regression with horizontal-overflow and runtime-error checks.
- `npm run build`: production build plus JavaScript chunk budgets.
- `npm run verify:ci`: the full CI-equivalent gate.
- `.github/workflows/quality-gate.yml`: runs the full gate on Windows for pushes and pull requests.
