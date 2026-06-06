import type { CanvasRunContext } from '../../types';

export type CanvasExecutionContext = CanvasRunContext;

export type CanvasRuntimeGraphContext = Pick<
  CanvasExecutionContext,
  'projectId' | 'nodes' | 'edges' | 'textProviders' | 'imageProviders'
>;

export type CanvasRuntimeMutationContext = Pick<
  CanvasExecutionContext,
  'updateNode' | 'addNode' | 'addNodes' | 'addEdge' | 'addEdges'
>;

export type CanvasRuntimeFeedbackContext = Pick<
  CanvasExecutionContext,
  'addLog' | 'pushToast'
>;
