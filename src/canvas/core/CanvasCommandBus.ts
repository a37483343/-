import { suspendWorkflowPersistence, resumeWorkflowPersistence, useWorkflowStore } from '../../store/workflowStore';

export interface CanvasMutationOptions {
  persist?: boolean;
  undo?: boolean;
}

export type CanvasWorkflowState = ReturnType<typeof useWorkflowStore.getState>;

export interface CanvasCommandContext {
  workflow: CanvasWorkflowState;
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
