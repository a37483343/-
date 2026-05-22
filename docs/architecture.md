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
- `src/canvas/`: canvas command helpers, node registry, spatial/edge indexes, and execution engine.
- `src/components/`: React UI components. `WorkflowCanvas.tsx` is the current main page.
- `src/components/ai-assistant/`: smaller assistant sidebar components.
- `src/components/ui/`: shared glass UI primitives.
- `src/hooks/`: canvas interaction and queue hooks.
- `src/knowledge-base/`: local knowledge storage, search, ingestion, templates, sync, and Agent context.
- `src/services/`: model and workflow service calls.
- `src/services/llm/`: text/image provider API implementations.
- `src/store/`: Zustand stores.
- `src/styles/`: global tokens, glass styles, and main theme CSS.
- `src/system-announcements/`: announcement data and event helpers.
- `src/utils/`: localStorage, project storage, and IndexedDB image assets.

Ignored non-source paths include `dist/`, `node_modules/`, `.npm-cache/`, `_codex_git_repo/`, `-/`, and runtime logs/pid files.

## Entry Flow

1. `src/main.tsx` mounts `App`.
2. `src/App.tsx` reads project metadata through `projectStorage`.
3. If no current project is selected, `ProjectWorkspace` is shown.
4. If a project is selected, `CanvasPage` loads the project into `workflowStore` and renders `WorkflowCanvas`.
5. `WorkflowCanvas` renders the canvas, nodes, edges, top toolbar, minimap, logs, knowledge panel, assistant sidebar, and modals.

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

## State Management

### `workflowStore`

File: `src/store/workflowStore.ts`

Current responsibilities:

- Project-scoped workflow loading and reset.
- Canvas nodes and edges.
- Selected canvas node/edge ids.
- Viewport and canvas preferences.
- Image provider configuration.
- Run logs.
- Legacy director/storyboard state.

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
- `logs`

Legacy fields still present:

- `nodes`
- `edges`
- `selectedNodeId`
- `director`
- `modelCall`
- `shots`
- `selectedShotIds`

Do not remove legacy fields without a persistence/migration plan.

### `apiStore`

File: `src/store/apiStore.ts`

Responsibilities:

- Text model provider profiles.
- Active text provider.
- Provider model list and status.
- Provider defaults for OpenAI-compatible, DeepSeek, GLM, Gemini, Qwen, Kimi, MiniMax, and custom providers.

Text providers and image providers are currently separate. `apiStore` is for text providers; image providers live in `workflowStore`.

### `toastStore`

File: `src/store/toastStore.ts`

Small Zustand store for transient toast messages.

## Persistence

### Project metadata

File: `src/utils/projectStorage.ts`

Uses localStorage keys:

- `dark-ai-projects-v1`
- `dark-ai-current-project-id-v1`
- `dark-ai-current-view-v1`
- `dark-ai-director-workflow-v2` as a legacy workflow key

Each project stores workflow state under `dark-ai-project-workflow-v1:{projectId}`.

### Workflow state

Persisted through `workflowStore.persist()`. Current persisted state includes both current canvas fields and legacy director/storyboard fields.

### Knowledge base

File: `src/knowledge-base/knowledgeStore.ts`

Uses project-scoped knowledge storage through `knowledgeStorageKey(projectId)`.

### Images

File: `src/utils/imageAssets.ts`

Uses IndexedDB for image asset records. Project deletion scans workflow node asset ids and deletes related image assets.

## API Rules

### Text LLM calls

Use `callLLM` from `src/services/llm/index.ts`.

Routing:

- `provider === 'gemini'` -> `callGemini`
- `provider === 'minimax'` -> `callMiniMax`
- otherwise -> OpenAI-compatible chat completions

Provider configs come from `apiStore.providers`.

### Image generation

Use `generateImage` from `src/services/imageGeneration.ts`.

Routing:

- `provider.type === 'openai'` -> OpenAI image API implementation.
- otherwise -> Gemini image implementation with local Vite proxy support for Google Gemini endpoints.

Provider configs come from `workflowStore.imageProviders`.

### Vite Gemini proxy

`vite.config.ts` proxies `/__gemini` to `https://generativelanguage.googleapis.com` for local browser use.

## Canvas Execution Flow

1. UI calls `runCanvasNode(targetNodeId)`.
2. `canvasRunner` reads current stores.
3. `graphCompiler` validates nodes, edges, ports, cycles, and required inputs.
4. `nodeRegistry` provides node definitions and executor functions.
5. Executable nodes currently include `model-call`, legacy `generator`, and `agent`.
6. Executors call text/image services and write outputs through `CanvasRunContext`.
7. `canvasRunner` updates node status, text output, image asset ids, generation history, logs, and toasts.

## UI Architecture Notes

`WorkflowCanvas.tsx` currently owns too many responsibilities:

- Canvas viewport and DOM refs.
- Node rendering.
- Edge rendering and path hit areas.
- Selection, dragging, resizing, snapping, panning, zooming.
- Context menus.
- Import/export.
- API node UI.
- Model call node UI.
- Logs drawer.
- Knowledge panel wiring.
- AI assistant wiring.
- System announcement modal.

Future changes should avoid increasing this file unless the change is very small. Prefer extracting focused modules and hooks.

## Styling

- `src/styles/tokens.css`: root variables.
- `src/styles/glass.css`: shared glass panel/button effects.
- `src/styles/theme.css`: main application styling.

`theme.css` contains current canvas styles, old workflow styles, project workspace styles, assistant styles, knowledge panel styles, and theme overrides. It should be split or cleaned after old workflow removal.
