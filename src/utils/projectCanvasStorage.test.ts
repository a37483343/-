import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { installMemoryBrowserStorage } from '../test/memoryStorage';
import {
  PRIMARY_PROJECT_CANVAS_ID,
  createProjectCanvas,
  ensureProjectCanvases,
  projectCanvasWorkflowStorageKey,
  readActiveProjectCanvasId,
  readProjectCanvasWorkflowState,
  removeProjectCanvas,
  updateProjectCanvas,
  writeActiveProjectCanvasId,
  writeProjectCanvasWorkflowState,
} from './projectCanvasStorage';

const memory = installMemoryBrowserStorage();

beforeEach(() => {
  memory.localStorage.clear();
  memory.sessionStorage.clear();
});

afterAll(() => {
  memory.restore();
});

describe('project canvas storage', () => {
  it('keeps the primary canvas on the existing project workflow key', () => {
    const [primary] = ensureProjectCanvases('project-a');

    expect(primary.id).toBe(PRIMARY_PROJECT_CANVAS_ID);
    expect(projectCanvasWorkflowStorageKey('project-a', primary.id)).toBe(
      'dark-ai-director-workflow-v2:project-a',
    );
  });

  it('stores additional canvases independently and remembers the active canvas', () => {
    ensureProjectCanvases('project-a');
    const canvas = createProjectCanvas('project-a', '角色设定');
    const state = { canvasNodes: [{ id: 'node-a' }], canvasEdges: [] };

    expect(writeProjectCanvasWorkflowState('project-a', canvas.id, state)).toBe(true);
    updateProjectCanvas('project-a', canvas.id, { boardX: 420, boardY: 260 });

    expect(readActiveProjectCanvasId('project-a')).toBe(canvas.id);
    expect(readProjectCanvasWorkflowState('project-a', canvas.id, {})).toEqual(state);
    expect(projectCanvasWorkflowStorageKey('project-a', canvas.id)).toContain(`:canvas:${canvas.id}`);
  });

  it('keeps the active canvas pinned to the current tab across reloads', () => {
    ensureProjectCanvases('project-a');
    const currentCanvas = createProjectCanvas('project-a', '当前标签页画布');
    const otherCanvas = createProjectCanvas('project-a', '其他标签页画布');
    writeActiveProjectCanvasId('project-a', currentCanvas.id);

    memory.localStorage.setItem(
      'dark-ai-active-project-canvas-v1:project-a',
      JSON.stringify(otherCanvas.id),
    );

    expect(readActiveProjectCanvasId('project-a')).toBe(currentCanvas.id);
  });

  it('protects the primary canvas and removes an additional canvas safely', () => {
    ensureProjectCanvases('project-a');
    const extra = createProjectCanvas('project-a', '场景氛围');

    expect(removeProjectCanvas('project-a', PRIMARY_PROJECT_CANVAS_ID)).toBeUndefined();
    expect(removeProjectCanvas('project-a', extra.id)).toHaveLength(1);
    expect(readActiveProjectCanvasId('project-a')).toBe(PRIMARY_PROJECT_CANVAS_ID);
  });
});
