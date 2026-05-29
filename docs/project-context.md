# Project Context

Snapshot checked manually on 2026-05-28.

## What This Project Is

This is a local React + TypeScript + Vite application for AI-assisted creation. It uses Zustand and browser storage, and the normal development server is `http://127.0.0.1:5175/`.

The current product has a mode landing page, standalone image/video/agent studio surfaces, a local project workspace, and a free-form AI node canvas. For canvas feature work, the free canvas remains the source of truth.

## Current Rendered App Flow

- App entry: `src/main.tsx`.
- App shell, mode routing, project switching, and delete/rename flows: `src/App.tsx`.
- First screen when no specific canvas is open: `src/components/ModeLanding.tsx`.
- Standalone image/video/agent studio modes: `src/components/GenerationStudio.tsx`.
- Local project workspace: `ProjectWorkspace` inside `src/App.tsx`.
- Canvas page wrapper: `CanvasPage` inside `src/App.tsx`.
- Free canvas product path: `src/components/WorkflowCanvas.tsx`.

The canvas is reached by opening the Canvas mode, choosing or creating a project, and then rendering `WorkflowCanvas` inside `CanvasPage`.

## Canvas Product Direction

The main canvas direction is an infinite/free AI node canvas:

- Each project has its own persisted canvas graph and local assets.
- Users can create prompt, text, image preview, model-call, prompt optimizer, meta-instruction, ecommerce poster, API, result, audio/video placeholder, and agent nodes.
- Nodes connect through typed ports defined in `src/canvas/nodeRegistry.ts`.
- Executable nodes run through the canvas execution engine, not through the old director/storyboard runner.
- Knowledge base and AI assistant features are integrated into the canvas workspace.

The older fixed director/storyboard workflow is historical code. Do not use it as the current product architecture unless the user explicitly asks for it.

## State Ownership

- `src/store/workflowStore.ts`
  - Owns persisted project canvas payloads, `currentProjectId`, viewport, graph arrays, canvas prefs, logs, image providers, undo history, and legacy director/storyboard fields.
  - Persists per-project workflow state through `src/utils/projectRepository.ts`.
- `src/stores/canvasDataStore.ts`
  - Mirrors `workflowStore.canvasNodes` and `workflowStore.canvasEdges` into normalized maps/order arrays for render selectors.
  - It is not yet the sole graph source of truth.
- `src/stores/canvasInteractionStore.ts`
  - Owns low-frequency transient interaction state such as selected nodes, selected edge, hover, and connection draft state.
- `src/stores/canvasInteractionModeStore.ts`
  - Owns global interaction mode flags used outside the React tree.
- `src/store/apiStore.ts`
  - Owns text model providers and profiles.
- `src/store/workflowStore.ts`
  - Also owns image model providers through `imageProviders` and `activeImageProviderId`.
- `src/store/toastStore.ts`
  - Owns transient toast notifications.
- `src/store/generatedHistoryStore.ts`
  - Owns the generated-history panel state.

Keep provider concerns separated: text providers live in `apiStore`; image providers currently live in `workflowStore`.

## Canvas Rendering And Interaction

- `src/components/WorkflowCanvas.tsx` is still the main orchestrator and is very large. It handles many event handlers, culling decisions, menus, panels, assistant wiring, and high-level canvas actions.
- Render layers now live under `src/canvas/layers/`:
  - `CanvasViewport.tsx`
  - `NodeLayer.tsx`
  - `EdgeLayer.tsx`
  - `InteractionLayer.tsx`
  - `SelectionLayer.tsx`
- Reusable canvas UI panels live under `src/components/canvas/`, including `CanvasNodeCard`, `CanvasTopbar`, `CanvasHud`, `CanvasInspector`, `CanvasLogDrawer`, and `GeneratedHistoryPanel`.
- Graph mutations should generally go through `src/canvas/core/CanvasCommandBus.ts` via `src/canvas/hooks/useCanvasCommands.ts`.
- Drag/resize transactions suspend persistence while active and commit once at the end.
- Drag-time edge DOM updates are handled by `src/canvas/core/EdgeRenderController.ts`.
- Node drag behavior is handled by `src/canvas/hooks/useNodeDragController.ts`; older similarly named hook files may still exist for compatibility.

## Canvas Execution

- Node definitions, ports, and executors: `src/canvas/nodeRegistry.ts`.
- Execution plan validation: `src/canvas/execution/graphCompiler.ts`.
- Runtime orchestration: `src/canvas/execution/canvasRunner.ts`.
- Current executable node paths include model-call/generator, prompt optimizer, meta-instruction/ecommerce poster, and agent.
- Text calls route through `src/services/llm/index.ts`.
- Image calls route through `src/services/imageGeneration.ts`.

`graphCompiler` validates node existence, port existence, port compatibility, cycles, and required inputs. Some runtime input edges are treated as passive inputs and do not force upstream execution.

## Persistence And Assets

- Project metadata and current project/view keys are in `src/utils/projectStorage.ts`.
- `src/utils/projectRepository.ts` wraps project storage behind a repository-style API.
- Per-project workflow state uses `projectWorkflowStorageKey(projectId)`.
- Local image assets live in IndexedDB through `src/utils/imageAssets.ts`.
- `src/utils/assetRepository.ts` wraps image asset operations.
- Project preview cache/update logic lives in `src/utils/projectPreview.ts`.
- Deleting a project should remove the project metadata, per-project workflow payload, and referenced local image assets.

Preserve localStorage and IndexedDB compatibility unless a task explicitly includes migration work.

## Knowledge And Assistant Context

- Knowledge base UI: `src/components/KnowledgeBasePanel.tsx`.
- Knowledge modules: `src/knowledge-base/*`.
- Assistant sidebar: `src/components/AIAssistantSidebar.tsx`.
- Assistant UI pieces: `src/components/ai-assistant/*`.
- Assistant prompt/context helpers: `src/assistant/*`.
- Canvas assistant actions can use selected nodes, selected node text/images, image providers, and meta-instruction write helpers.

## Historical Context And Cleanup Boundaries

The codebase still contains old director/storyboard concepts:

- Types: `WorkflowNodeType`, `WorkflowNodeData`, `WorkflowEdge`, `DirectorConfig`, `ShotRecord`.
- Store fields: `nodes`, `edges`, `selectedNodeId`, `director`, `modelCall`, `shots`, `selectedShotIds`.
- Older workflow UI/services may still exist in source.

These are cleanup candidates, but cleanup should be a dedicated change. Do not delete old workflow files while doing normal feature work, and do not remove persisted fields without a compatibility or migration strategy.

## Technical Health And Risk Notes

- Large files remain a major maintenance risk:
  - `src/components/WorkflowCanvas.tsx`
  - `src/components/GenerationStudio.tsx`
  - `src/store/workflowStore.ts`
  - `src/styles/theme.css`
- `WorkflowCanvas.tsx` has started to split rendering and commands into focused modules, but it still owns too many behaviors.
- `workflowStore.ts` still mixes current free-canvas state with legacy director/storyboard state.
- Terminal-rendered Chinese can appear garbled in PowerShell. Do not assume source text is corrupt just because shell output is garbled.
- TypeScript check command on Windows:
  - `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`
- Ignored/generated/runtime directories such as `dist/`, `node_modules/`, `release/`, log files, and PID files should not be treated as source.
