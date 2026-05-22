# Project Context

## What This Project Is

This project is a local AI workflow canvas built with React, TypeScript, Vite, Zustand, and browser storage. It runs at `http://127.0.0.1:5175/` in normal development.

The app lets users create local projects, enter a canvas, place AI workflow nodes, connect them, configure model providers, run nodes, generate text/images, keep local knowledge, and use an AI assistant sidebar.

## Current Product Direction

The current product direction is an infinite/free AI node canvas:

- Users manage local projects from `src/App.tsx`.
- Each project has its own persisted canvas state.
- The canvas is the main workspace, implemented in `src/components/WorkflowCanvas.tsx`.
- Users can create nodes such as API settings, Prompt, model call, image preview, result, text, audio/video placeholders, and Agent.
- Nodes can be connected through typed ports.
- Model-call nodes can run through the canvas execution engine.
- Knowledge base and AI assistant features are integrated into the canvas rather than separate pages.

This direction supersedes the older fixed director/storyboard workflow. The older workflow is still present in source code, but it is not the current rendered product path.

## Core User-Facing Features

- Local project workspace:
  - Project list, create project, enter project, delete project.
  - Implemented in `src/App.tsx`.
  - Backed by `src/utils/projectStorage.ts`.

- Free-form canvas:
  - Pan, zoom, selection, drag, resize, minimap, context menu, import/export, node deletion.
  - Implemented mainly in `src/components/WorkflowCanvas.tsx`.
  - DOM interaction helpers are in `src/hooks/useCanvasInteractionLayer.ts`.

- Node graph:
  - Node data lives in `workflowStore.canvasNodes`.
  - Edge data lives in `workflowStore.canvasEdges`.
  - Port and runtime definitions live in `src/canvas/nodeRegistry.ts`.
  - Execution plan validation lives in `src/canvas/execution/graphCompiler.ts`.
  - Runtime execution lives in `src/canvas/execution/canvasRunner.ts`.

- Model/API configuration:
  - Text providers are stored in `src/store/apiStore.ts`.
  - Image providers are stored in `src/store/workflowStore.ts`.
  - Text calls go through `src/services/llm/index.ts`.
  - Image generation goes through `src/services/imageGeneration.ts`.

- Knowledge base:
  - UI: `src/components/KnowledgeBasePanel.tsx`.
  - Storage/search/sync modules: `src/knowledge-base/*`.
  - Used by Agent context and canvas knowledge sync.

- AI assistant:
  - Sidebar: `src/components/AIAssistantSidebar.tsx`.
  - Smaller UI pieces: `src/components/ai-assistant/*`.
  - Prompt/context helpers: `src/assistant/*`.

- System announcements:
  - Data and subscription helpers: `src/system-announcements/announcements.ts`.
  - Modal UI: `src/components/SystemAnnouncementModal.tsx`.

## Important Historical Context

The codebase contains an older director/storyboard workflow:

- Types: `WorkflowNodeType`, `WorkflowNodeData`, `WorkflowEdge`, `DirectorConfig`, `ShotRecord`.
- Store fields: `nodes`, `edges`, `selectedNodeId`, `director`, `modelCall`, `shots`, `selectedShotIds`.
- UI components: `NodeLibrary`, `NodeConfigPanel`, `TaskQueuePanel`, `OutputPanel`, `RunLogPanel`, `TopToolbar`, `WorkflowNode`.
- Services/hook: `workflowRunner.ts`, `useTaskQueue.ts`.

These are currently cleanup candidates. They should not be treated as the latest product architecture unless the user explicitly redirects the project back to that workflow.

## Current Technical Health Summary

- TypeScript compile check currently passes with `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit`.
- `WorkflowCanvas.tsx` is too large and has too many responsibilities.
- `workflowStore.ts` mixes current canvas state with legacy director/storyboard state.
- `theme.css` contains both current and legacy styling and many layered overrides.
- Several generated/runtime/history directories are present in the workspace but ignored by `.gitignore`.
