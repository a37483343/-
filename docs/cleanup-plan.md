# Cleanup Plan

## Cleanup Principles

- Do not mix cleanup with feature work.
- Do not remove persisted data fields without a migration or compatibility decision.
- Use import/reference checks plus TypeScript checks before and after cleanup.
- Prefer small cleanup PRs with one category per change.
- The current product source of truth is the free canvas, not the old director/storyboard workflow.

Recommended verification command:

```powershell
.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit
```

## High-Confidence Cleanup Candidates

These are likely safe to remove or archive because they are ignored/generated/runtime/history artifacts and are not application source:

- `dist/`
- `-/`
- `_codex_git_repo/`
- `.api-server.pid`
- `.dev-server.pid`
- `api-server.log`
- `api-server.err.log`
- `bg5175.log`
- `bg5175.err.log`
- `debug.log`
- `dev-server.log`
- `dev-server.err.log`

These old UI files currently have no inbound import from the active app path:

- `src/components/NodeLibrary.tsx`
- `src/components/NodeConfigPanel.tsx`
- `src/components/OutputPanel.tsx`
- `src/components/RunLogPanel.tsx`
- `src/components/TaskQueuePanel.tsx`
- `src/components/TopToolbar.tsx`
- `src/components/WorkflowNode.tsx`

Notes:

- Remove source files only in a dedicated cleanup pass.
- After removing them, also remove their CSS selectors from `src/styles/theme.css`.
- Because TypeScript does not currently enforce unused files, rely on explicit import graph checks and full typecheck.

## Medium-Confidence Cleanup Candidates

These appear tied to the old director/storyboard workflow. They should be cleaned only after confirming that the old workflow will not return.

Files:

- `src/hooks/useTaskQueue.ts`
- `src/services/workflowRunner.ts`
- `src/components/ModelSelector.tsx`
- `src/components/StatusLight.tsx`

Store/types/state:

- `WorkflowNodeType`
- `WorkflowNodeData`
- `WorkflowEdge`
- `DirectorConfig`
- `ShotRecord`
- `QueueMode`
- `RunLog.nodeId` typed to old workflow node ids
- `workflowStore.nodes`
- `workflowStore.edges`
- `workflowStore.selectedNodeId`
- `workflowStore.director`
- `workflowStore.modelCall`
- `workflowStore.shots`
- `workflowStore.selectedShotIds`
- actions such as `selectNode`, `moveNode`, `setNodeStatus`, `setShots`, `updateShot`, `toggleShotSelection`, `selectAllShots`, `clearShotSelection`, `clearResults`, `resetNodeLayout`

Why medium confidence:

- Current rendered UI does not use the old workflow components.
- Some old state is still persisted by `workflowStore.persist()`.
- Removing fields without migration may affect users with old localStorage data.

Cleanup approach:

1. Remove old UI components first.
2. Remove `useTaskQueue` and `workflowRunner`.
3. Stop persisting old workflow fields for new project data.
4. Keep a one-time migration/normalization path if old localStorage data needs to be read.
5. Remove old types after all references are gone.

## Low-Confidence Cleanup Candidates

Do not remove these without product confirmation:

- `src/knowledge-base/vectorSearchAdapter.ts`
  - Currently unused, but it is a clear future extension point.

- `src/knowledge-base/knowledgeStore.ts` exports such as `setKnowledgeStoreAdapter`, `getKnowledge`, `importKnowledge`
  - Some are unused today but useful for testing, importing, or future adapters.

- `src/system-announcements/announcements.ts` functions such as `recordSystemAnnouncementUpdate`
  - Current UI mainly reads/subscribes, but write helpers may support future runtime updates.

- `src/canvas/canvasCommands.ts` function `createTextNodeFromAssistantOutput`
  - Currently unused, but likely intended for assistant-to-canvas insertion.

- `generator` node type
  - It is normalized to `model-call`, but historical project data may still contain it.

## Architecture Cleanup Priorities

### 1. Workspace Noise

Remove ignored runtime/build/history artifacts from the working directory. This reduces confusion before source cleanup.

Do not commit generated logs or build output.

### 2. Old Director Workflow

Remove the old unrendered fixed workflow components and their CSS. This should be the first source cleanup because it reduces the most obvious dead surface area.

### 3. Store Split

Refactor `workflowStore.ts` after old workflow removal. Target shape:

- project/session loading and persistence
- canvas graph state
- image provider state
- logs

Avoid adding new feature state to the already-large store before this split.

### 4. `WorkflowCanvas.tsx` Split

Extract stable pieces in this order:

1. Canvas topbar and toolbar actions.
2. Canvas edge layer.
3. Canvas node renderer.
4. Context menus.
5. Logs drawer.
6. Import/export helpers.
7. API node UI.
8. Model-call node UI.

Keep behavior unchanged during extraction.

### 5. Provider Model Consolidation

The app currently has separate text and image provider models:

- text: `apiStore.providers`
- image: `workflowStore.imageProviders`

This is understandable historically but confusing in UI and runtime code. Consolidation should be planned separately because it affects saved project data and API node behavior.

### 6. CSS Cleanup

After old components are removed, prune old selectors from `src/styles/theme.css`.

Likely old selector families:

- `.workflow-node`
- `.node-library`
- `.top-toolbar`
- `.director-grid`
- `.task-item`
- old `.panel-heading` usage tied only to the old fixed workflow

Then consider splitting current styles by feature:

- project workspace
- canvas shell
- canvas nodes
- canvas edges/interactions
- assistant
- knowledge panel
- modals/toasts
- theme overrides

## Things Not To Touch During Cleanup

Do not change these while doing dead-code cleanup unless the task specifically targets them:

- `src/services/llm/*` API behavior.
- `src/services/imageGeneration.ts` image sizing and Gemini fallback logic.
- `src/utils/projectStorage.ts` migration behavior.
- `src/utils/imageAssets.ts` IndexedDB behavior.
- `src/canvas/execution/*` execution and graph validation.
- Current canvas node/edge persisted shape.
- Knowledge base storage keys.

## Suggested Cleanup Sequence

1. Commit or stash unrelated existing work before cleanup.
2. Remove ignored workspace artifacts.
3. Remove old unreferenced UI components.
4. Remove old workflow hook/service if no references remain.
5. Remove old CSS blocks.
6. Run TypeScript check.
7. Start a separate migration-focused pass for old store fields.
8. Split `WorkflowCanvas.tsx` only after dead code is gone.
