import { useCallback, useEffect, useState } from 'react';
import { flushWorkflowPersistence, useWorkflowStore } from '../../store/workflowStore';
import type { PersistedWorkflowState } from '../../store/workflow/workflowStoreTypes';
import {
  createProjectCanvas,
  ensureProjectCanvases,
  readProjectCanvases,
  readProjectCanvasWorkflowRaw,
  removeProjectCanvas,
  updateProjectCanvas,
  writeProjectCanvasWorkflowRaw,
  type ProjectCanvasDocument,
} from '../../utils/projectCanvasStorage';
import { createProjectPreview, type ProjectPreviewResult } from '../../utils/projectPreview';

function parseCanvasState(raw: string | null) {
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as Pick<PersistedWorkflowState, 'canvasNodes' | 'canvasEdges'>;
  } catch {
    return undefined;
  }
}

function downloadJson(filename: string, value: unknown) {
  const blob = new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1200);
}

export function useProjectCanvasDocuments(projectId: string) {
  const activeCanvasId = useWorkflowStore((state) => state.currentCanvasId);
  const [documents, setDocuments] = useState<ProjectCanvasDocument[]>(() => ensureProjectCanvases(projectId));
  const [previews, setPreviews] = useState<Record<string, ProjectPreviewResult>>({});

  const reloadDocuments = useCallback(() => {
    const next = readProjectCanvases(projectId);
    setDocuments(next);
    return next;
  }, [projectId]);

  const refreshPreviews = useCallback(async () => {
    const workflow = useWorkflowStore.getState();
    const currentDocuments = readProjectCanvases(projectId);
    const entries = await Promise.all(currentDocuments.map(async (document) => {
      const state = workflow.currentProjectId === projectId && workflow.currentCanvasId === document.id
        ? { canvasNodes: workflow.canvasNodes, canvasEdges: workflow.canvasEdges }
        : parseCanvasState(readProjectCanvasWorkflowRaw(projectId, document.id));
      const preview = await createProjectPreview(`${projectId}:${document.id}`, state);
      updateProjectCanvas(projectId, document.id, {
        nodeCount: state?.canvasNodes?.length ?? 0,
        imageCount: preview.imageCount,
      });
      return [document.id, preview] as const;
    }));
    setDocuments(readProjectCanvases(projectId));
    setPreviews(Object.fromEntries(entries));
  }, [projectId]);

  useEffect(() => {
    setDocuments(ensureProjectCanvases(projectId));
    setPreviews({});
    void refreshPreviews();
  }, [projectId, refreshPreviews]);

  useEffect(() => {
    reloadDocuments();
  }, [activeCanvasId, reloadDocuments]);

  const enterCanvas = useCallback((canvasId: string) => {
    const workflow = useWorkflowStore.getState();
    if (workflow.currentProjectId === projectId && workflow.currentCanvasId === canvasId) return;
    workflow.persistCanvasState();
    workflow.loadCanvas(projectId, canvasId);
    reloadDocuments();
  }, [projectId, reloadDocuments]);

  const addCanvas = useCallback((input?: string | {
    title?: string;
    position?: { x: number; y: number };
    kind?: 'blank' | 'template';
  }) => {
    const options = typeof input === 'string' ? { title: input } : input;
    const workflow = useWorkflowStore.getState();
    workflow.persistCanvasState();
    const document = createProjectCanvas(
      projectId,
      options?.title,
      options?.position
        ? { boardX: options.position.x, boardY: options.position.y }
        : undefined,
    );
    workflow.resetForCanvas(projectId, document.id);
    if (options?.kind !== 'template') {
      workflow.clearCanvasGraph({ undo: false, persist: true });
    }
    reloadDocuments();
    void refreshPreviews();
    return document;
  }, [projectId, refreshPreviews, reloadDocuments]);

  const duplicateCanvas = useCallback((sourceCanvasId: string, position?: { x: number; y: number }) => {
    const workflow = useWorkflowStore.getState();
    workflow.persistCanvasState();
    flushWorkflowPersistence();
    const sourceDocument = readProjectCanvases(projectId).find((item) => item.id === sourceCanvasId);
    const sourceRaw = readProjectCanvasWorkflowRaw(projectId, sourceCanvasId);
    const document = createProjectCanvas(
      projectId,
      sourceDocument ? `${sourceDocument.title} 副本` : undefined,
      position ? { boardX: position.x, boardY: position.y } : undefined,
    );
    if (sourceRaw) {
      writeProjectCanvasWorkflowRaw(projectId, document.id, sourceRaw);
      const state = parseCanvasState(sourceRaw);
      updateProjectCanvas(projectId, document.id, {
        nodeCount: state?.canvasNodes?.length ?? 0,
        updatedAt: Date.now(),
      });
      workflow.loadCanvas(projectId, document.id);
    } else {
      workflow.resetForCanvas(projectId, document.id);
    }
    reloadDocuments();
    void refreshPreviews();
    return document;
  }, [projectId, refreshPreviews, reloadDocuments]);

  const renameCanvas = useCallback((canvasId: string, title: string) => {
    updateProjectCanvas(projectId, canvasId, { title, updatedAt: Date.now() });
    reloadDocuments();
  }, [projectId, reloadDocuments]);

  const moveCanvas = useCallback((canvasId: string, boardX: number, boardY: number) => {
    updateProjectCanvas(projectId, canvasId, {
      boardX: Math.round(boardX),
      boardY: Math.round(boardY),
    });
    reloadDocuments();
  }, [projectId, reloadDocuments]);

  const deleteCanvas = useCallback((canvasId: string) => {
    const workflow = useWorkflowStore.getState();
    workflow.persistCanvasState();
    const remaining = removeProjectCanvas(projectId, canvasId);
    if (!remaining) return false;
    if (workflow.currentCanvasId === canvasId) {
      workflow.loadCanvas(projectId, remaining[0].id);
    }
    reloadDocuments();
    void refreshPreviews();
    return true;
  }, [projectId, refreshPreviews, reloadDocuments]);

  const exportCanvas = useCallback((canvasId: string) => {
    const workflow = useWorkflowStore.getState();
    if (workflow.currentProjectId === projectId && workflow.currentCanvasId === canvasId) {
      workflow.persistCanvasState();
    }
    const document = readProjectCanvases(projectId).find((item) => item.id === canvasId);
    const raw = readProjectCanvasWorkflowRaw(projectId, canvasId);
    const state = parseCanvasState(raw);
    if (!document || !state) return false;
    const safeName = document.title.replace(/[\\/:*?"<>|]+/g, '_').trim() || '画布';
    downloadJson(`${safeName}.json`, {
      canvas: document,
      workflow: JSON.parse(raw!),
    });
    return true;
  }, [projectId]);

  return {
    activeCanvasId,
    documents,
    previews,
    addCanvas,
    deleteCanvas,
    duplicateCanvas,
    enterCanvas,
    exportCanvas,
    moveCanvas,
    refreshPreviews,
    reloadDocuments,
    renameCanvas,
  };
}

export type ProjectCanvasDocumentsController = ReturnType<typeof useProjectCanvasDocuments>;
