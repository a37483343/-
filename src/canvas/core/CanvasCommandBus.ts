import { suspendWorkflowPersistence, resumeWorkflowPersistence, useWorkflowStore } from '../../store/workflowStore';
import type { CanvasEdgeData, CanvasNodeData, CanvasNodeType, CanvasPoint } from '../../types';

export interface CanvasMutationOptions {
  persist?: boolean;
  undo?: boolean;
}

type WorkflowState = ReturnType<typeof useWorkflowStore.getState>;
export type CanvasEdgeInput = Parameters<WorkflowState['addCanvasEdge']>[0];

export interface CanvasCommandContext {
  workflow: WorkflowState;
}

export interface CanvasCommand<T = void> {
  type: string;
  label: string;
  execute: (context: CanvasCommandContext) => T;
}

export interface CanvasTransaction {
  id: string;
  kind: string;
  startedAt: number;
  meta?: Record<string, unknown>;
}

function createTransactionId(kind: string) {
  return `canvas-tx-${kind}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

class CanvasCommandBus {
  private activeTransaction?: CanvasTransaction;

  dispatch<T>(command: CanvasCommand<T>) {
    return command.execute({ workflow: useWorkflowStore.getState() });
  }

  beginTransaction(kind: string, meta?: Record<string, unknown>) {
    if (!this.activeTransaction) {
      suspendWorkflowPersistence();
    }
    this.activeTransaction = {
      id: createTransactionId(kind),
      kind,
      startedAt: performance.now(),
      meta,
    };
    return this.activeTransaction;
  }

  commitTransaction<T>(command?: CanvasCommand<T>) {
    const result = command ? this.dispatch(command) : undefined;
    this.activeTransaction = undefined;
    resumeWorkflowPersistence();
    return result;
  }

  cancelTransaction() {
    this.activeTransaction = undefined;
    resumeWorkflowPersistence();
  }

  getActiveTransaction() {
    return this.activeTransaction;
  }
}

export const canvasCommandBus = new CanvasCommandBus();

export function addNodeCommand(
  type: CanvasNodeType,
  position: CanvasPoint,
  patch?: Partial<CanvasNodeData>,
  options?: CanvasMutationOptions,
): CanvasCommand<CanvasNodeData> {
  return {
    type: 'graph.addNode',
    label: 'Add canvas node',
    execute: ({ workflow }) => workflow.addCanvasNode(type, position, patch, options),
  };
}

export function patchNodeCommand(
  id: string,
  patch: Partial<CanvasNodeData>,
  options?: CanvasMutationOptions,
): CanvasCommand<void> {
  return {
    type: 'graph.patchNode',
    label: 'Patch canvas node',
    execute: ({ workflow }) => workflow.updateCanvasNode(id, patch, options),
  };
}

export function patchNodesCommand(
  patches: Array<{ id: string; patch: Partial<CanvasNodeData> }>,
  options?: CanvasMutationOptions,
): CanvasCommand<void> {
  return {
    type: 'graph.patchNodes',
    label: 'Patch canvas nodes',
    execute: ({ workflow }) => workflow.updateCanvasNodesBatch(patches, options),
  };
}

export function moveNodesCommand(
  positions: Array<{ id: string; position: CanvasPoint }>,
  options?: CanvasMutationOptions,
): CanvasCommand<void> {
  return {
    type: 'graph.moveNodes',
    label: 'Move canvas nodes',
    execute: ({ workflow }) => workflow.moveCanvasNodesBatch(positions, options),
  };
}

export function deleteNodesCommand(ids: string[], options?: CanvasMutationOptions): CanvasCommand<void> {
  return {
    type: 'graph.deleteNodes',
    label: 'Delete canvas nodes',
    execute: ({ workflow }) => workflow.deleteCanvasNodes(ids, options),
  };
}

export function addEdgeCommand(edge: CanvasEdgeInput, options?: CanvasMutationOptions): CanvasCommand<CanvasEdgeData | undefined> {
  return {
    type: 'graph.addEdge',
    label: 'Add canvas edge',
    execute: ({ workflow }) => workflow.addCanvasEdge(edge, options),
  };
}

export function deleteEdgeCommand(id: string, options?: CanvasMutationOptions): CanvasCommand<void> {
  return {
    type: 'graph.deleteEdge',
    label: 'Delete canvas edge',
    execute: ({ workflow }) => workflow.deleteCanvasEdge(id, options),
  };
}
