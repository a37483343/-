import { afterEach, describe, expect, it } from 'vitest';
import { createCanvasNode, useWorkflowStore } from '../store/workflowStore';
import { useCanvasDataStore } from './canvasDataStore';
import { useCanvasInteractionStore } from './canvasInteractionStore';
import './canvasStoreProjection';

function resetCanvasStores() {
  useWorkflowStore.setState({
    currentProjectId: undefined,
    canvasNodes: [],
    canvasEdges: [],
    selectedCanvasNodeId: undefined,
    selectedCanvasNodeIds: [],
    selectedCanvasEdgeId: undefined,
    canvasUndoStack: [],
  });
  useCanvasInteractionStore.setState({
    hoveredNodeId: undefined,
    hoveredEdgeId: undefined,
    selectionBox: undefined,
    connectionDraft: undefined,
  });
}

afterEach(resetCanvasStores);

describe('canvas store projections', () => {
  it('projects graph mutations from the workflow store by node id', () => {
    const node = createCanvasNode('prompt', { x: 10, y: 20 }, { id: 'prompt' });
    useWorkflowStore.getState().setCanvasGraph([node], [], { persist: false, undo: false });

    const authoritativeNode = useWorkflowStore.getState().canvasNodes.find((item) => item.id === node.id);
    expect(useCanvasDataStore.getState().nodesById[node.id]).toBe(authoritativeNode);
    expect(authoritativeNode).toMatchObject({ id: node.id, position: { x: 10, y: 20 } });

    useWorkflowStore.getState().updateCanvasNode(node.id, { title: 'Updated' }, { persist: false, undo: false });
    expect(useCanvasDataStore.getState().nodesById[node.id].title).toBe('Updated');

    useWorkflowStore.getState().deleteCanvasNode(node.id, { persist: false, undo: false });
    expect(useCanvasDataStore.getState().nodesById[node.id]).toBeUndefined();
  });

  it('keeps optimistic drag positions local until they are committed', () => {
    const node = createCanvasNode('prompt', { x: 10, y: 20 }, { id: 'prompt' });
    useWorkflowStore.getState().setCanvasGraph([node], [], { persist: false, undo: false });

    useCanvasDataStore.getState().applyNodePositions([{ id: node.id, position: { x: 80, y: 120 } }]);
    expect(useCanvasDataStore.getState().nodesById[node.id].position).toEqual({ x: 80, y: 120 });
    expect(useWorkflowStore.getState().canvasNodes.find((item) => item.id === node.id)?.position).toEqual({ x: 10, y: 20 });

    useCanvasDataStore.getState().commitNodePositions(
      [{ id: node.id, position: { x: 80, y: 120 } }],
      { persist: false, undo: false },
    );
    expect(useWorkflowStore.getState().canvasNodes.find((item) => item.id === node.id)?.position).toEqual({ x: 80, y: 120 });
    expect(useCanvasDataStore.getState().nodesById[node.id].position).toEqual({ x: 80, y: 120 });
  });

  it('routes selection writes through the workflow authority and mirrors them back', () => {
    const first = createCanvasNode('prompt', { x: 0, y: 0 }, { id: 'first' });
    const second = createCanvasNode('prompt', { x: 20, y: 20 }, { id: 'second' });
    useWorkflowStore.getState().setCanvasGraph([first, second], [], { persist: false, undo: false });

    useCanvasInteractionStore.getState().selectNodes([first.id, second.id]);

    expect(useWorkflowStore.getState().selectedCanvasNodeIds).toEqual([first.id, second.id]);
    expect(useCanvasInteractionStore.getState().selectedNodeIds).toEqual([first.id, second.id]);
    expect(useCanvasInteractionStore.getState().selectedNodeIdSet).toEqual(new Set([first.id, second.id]));
  });
});
