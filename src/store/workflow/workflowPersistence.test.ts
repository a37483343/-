import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { installMemoryLocalStorage } from '../../test/memoryStorage';
import { projectCanvasWorkflowStorageKey } from '../../utils/projectCanvasStorage';
import { createDefaultWorkflowState } from './workflowInitialState';
import {
  getWorkflowPersistenceStatus,
  persistWorkflowState,
} from './workflowPersistence';

const memory = installMemoryLocalStorage();

beforeEach(() => {
  memory.localStorage.clear();
});

afterAll(() => {
  memory.restore();
});

describe('workflow persistence failures', () => {
  it('reports an error instead of claiming success when browser storage rejects the project write', () => {
    const projectId = 'project-storage-full';
    const workflowKey = projectCanvasWorkflowStorageKey(projectId);
    const originalSetItem = memory.localStorage.setItem.bind(memory.localStorage);
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    memory.localStorage.setItem = (key, value) => {
      if (key === workflowKey) {
        throw new DOMException('Storage quota exceeded', 'QuotaExceededError');
      }
      originalSetItem(key, value);
    };

    try {
      persistWorkflowState({
        ...createDefaultWorkflowState(projectId),
        currentProjectId: projectId,
      }, { immediate: true });

      expect(getWorkflowPersistenceStatus()).toMatchObject({
        phase: 'error',
        projectId,
        pending: false,
      });
      expect(memory.localStorage.getItem(workflowKey)).toBeNull();
    } finally {
      memory.localStorage.setItem = originalSetItem;
      consoleError.mockRestore();
    }
  });
});
