# AGENTS.md

This file tells Codex how to understand and modify this project.

## Project Identity

This is a local React + TypeScript + Vite application for an AI node canvas. The current product direction is a free-form visual canvas where users create local projects, add nodes, connect prompts/images/model calls/results, configure text and image providers, run nodes, and manage supporting knowledge and assistant context.

The latest product direction is the free canvas implemented by `src/components/WorkflowCanvas.tsx`. Older director/storyboard workflow code still exists, but it is not the current rendered product path.

## Current Main Path

- App entry: `src/main.tsx`
- Project shell and project switching: `src/App.tsx`
- Current main page: `src/components/WorkflowCanvas.tsx`
- Canvas state: `src/store/workflowStore.ts`
- Text provider state: `src/store/apiStore.ts`
- Toast state: `src/store/toastStore.ts`
- Node execution: `src/canvas/execution/canvasRunner.ts`
- Graph validation/planning: `src/canvas/execution/graphCompiler.ts`
- Node runtime definitions: `src/canvas/nodeRegistry.ts`
- Text LLM API gateway: `src/services/llm/index.ts`
- Image API gateway: `src/services/imageGeneration.ts`
- Local project persistence: `src/utils/projectStorage.ts`
- Local image persistence: `src/utils/imageAssets.ts`

## Rules For Future Codex Work

1. Do not treat the old director/storyboard workflow as the product source of truth unless the user explicitly asks to restore it.
2. Do not delete old workflow files in the same change as feature work. Cleanups should be separate, easy to review, and backed by typecheck.
3. Do not edit business code when the user asks only for analysis or documentation.
4. Preserve localStorage and IndexedDB compatibility unless the task explicitly includes data migration.
5. Before removing a component, check real import usage and runtime references. TypeScript currently does not enforce unused-file checks.
6. Keep new behavior aligned with the free canvas data model: `canvasNodes`, `canvasEdges`, node ports, `generationConfig`, and project-scoped persistence.
7. Avoid adding more logic to `WorkflowCanvas.tsx` when a focused module or hook is reasonable. This file is already too large and should be split over time.
8. Keep provider concerns clear:
   - Text model providers live in `apiStore`.
   - Image providers currently live in `workflowStore.imageProviders`.
   - Any consolidation should be planned as an architecture change.
9. Use `.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit` for a read-only TypeScript check on Windows if `npx` is blocked by PowerShell execution policy.
10. Do not rely on terminal-rendered Chinese text if it appears garbled in PowerShell. The source files can still compile correctly; verify with TypeScript and UTF-8-aware editors/tools.

## Command Output

Protect context usage. Any command with unknown output must be byte-capped. 

Default pattern:

 COMMAND 2>&1 | head -c 4000
 
## Known Non-Source Noise

These paths are ignored and should not be treated as application source:

- `dist/`
- `node_modules/`
- `.npm-cache/`
- `_codex_git_repo/`
- `-/`
- root `*.log`, `*.pid`, `*.err.log`

## Cleanup Safety Notes

High-confidence cleanup candidates include ignored runtime/build/history directories and currently unreferenced old workflow UI components. Still, remove them in a dedicated cleanup pass, not opportunistically during feature work.

Medium-confidence cleanup candidates include old director/storyboard state and services. These touch persisted data and should be handled with a migration or compatibility strategy.

Low-confidence cleanup candidates include future-looking extension points such as vector search adapters and some system-announcement writer APIs. Do not remove these without confirming product intent.
