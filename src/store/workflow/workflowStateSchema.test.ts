import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { installMemoryLocalStorage } from '../../test/memoryStorage';
import {
  readProjectWorkflowBackupRaw,
  readProjectWorkflowRaw,
  writeProjectWorkflowRaw,
  writeProjectWorkflowState,
} from '../../utils/projectStorage';
import { createDefaultWorkflowState, loadWorkflowState } from './workflowInitialState';
import { persistWorkflowState } from './workflowPersistence';
import { setProviderSecret } from '../../utils/localProviderSecrets';
import { buildCanvasEdge } from './workflowCanvasEdgeNormalization';
import {
  decodeWorkflowState,
  LEGACY_WORKFLOW_STATE_SCHEMA_VERSION,
  UnsupportedWorkflowStateVersionError,
  WORKFLOW_STATE_SCHEMA_VERSION,
} from './workflowStateSchema';

const memory = installMemoryLocalStorage();

beforeEach(() => {
  memory.localStorage.clear();
});

afterAll(() => {
  memory.restore();
});

describe('workflow state schema compatibility', () => {
  it('treats flat unversioned workflow data as legacy v0 and stamps the current version', () => {
    const canvasNodes: never[] = [];
    const decoded = decodeWorkflowState({
      canvasNodes,
      canvasEdges: [],
      nodes: [{ id: 'legacy-api' }],
      director: { projectId: 'legacy-project' },
      shots: [{ id: 'legacy-shot' }],
    });

    expect(decoded).toMatchObject({
      sourceVersion: LEGACY_WORKFLOW_STATE_SCHEMA_VERSION,
      migrated: true,
    });
    expect(decoded.state.schemaVersion).toBe(WORKFLOW_STATE_SCHEMA_VERSION);
    expect(decoded.state.canvasNodes).toBe(canvasNodes);
    expect(decoded.state).not.toHaveProperty('nodes');
    expect(decoded.state).not.toHaveProperty('director');
    expect(decoded.state).not.toHaveProperty('shots');
  });

  it('recognizes the current flat workflow format without a migration', () => {
    const decoded = decodeWorkflowState({
      schemaVersion: WORKFLOW_STATE_SCHEMA_VERSION,
      canvasNodes: [],
      canvasEdges: [],
    });

    expect(decoded.sourceVersion).toBe(WORKFLOW_STATE_SCHEMA_VERSION);
    expect(decoded.migrated).toBe(false);
  });

  it('loads an existing unversioned project through the normal workflow loader', () => {
    const legacyRaw = JSON.stringify({
      canvasNodes: [],
      canvasEdges: [],
      canvasPrefs: { compactTopbar: true },
      director: { projectId: 'legacy-project' },
    });
    writeProjectWorkflowRaw('legacy-project', legacyRaw);

    const loaded = loadWorkflowState('legacy-project');

    expect(loaded.schemaVersion).toBe(WORKFLOW_STATE_SCHEMA_VERSION);
    expect(loaded.canvasNodes).toEqual([]);
    expect(loaded.canvasEdges).toEqual([]);
    expect(loaded.canvasPrefs.compactTopbar).toBe(true);
    expect(readProjectWorkflowBackupRaw('legacy-project')).toBe(legacyRaw);
  });

  it('keeps the first legacy backup when the project is loaded again', () => {
    const legacyRaw = JSON.stringify({ canvasNodes: [], canvasEdges: [], shots: [{ id: 'legacy-shot' }] });
    writeProjectWorkflowRaw('legacy-project', legacyRaw);
    loadWorkflowState('legacy-project');

    writeProjectWorkflowState('legacy-project', {
      schemaVersion: WORKFLOW_STATE_SCHEMA_VERSION,
      canvasNodes: [],
      canvasEdges: [],
    });
    loadWorkflowState('legacy-project');

    expect(readProjectWorkflowBackupRaw('legacy-project')).toBe(legacyRaw);
  });

  it('persists only the v2 free-canvas state', () => {
    persistWorkflowState({
      ...createDefaultWorkflowState('project-v2'),
      currentProjectId: 'project-v2',
    }, { immediate: true });

    const persisted = JSON.parse(readProjectWorkflowRaw('project-v2') ?? '{}') as Record<string, unknown>;
    expect(persisted.schemaVersion).toBe(WORKFLOW_STATE_SCHEMA_VERSION);
    expect(persisted).toHaveProperty('canvasNodes');
    expect(persisted).not.toHaveProperty('nodes');
    expect(persisted).not.toHaveProperty('director');
    expect(persisted).not.toHaveProperty('shots');
  });

  it('round-trips free-canvas state without persisting provider secrets', () => {
    const projectId = 'round-trip-project';
    const state = createDefaultWorkflowState(projectId);
    const promptNode = state.canvasNodes.find((node) => node.type === 'prompt');
    const modelNode = state.canvasNodes.find((node) => node.type === 'model-call');
    expect(promptNode).toBeDefined();
    expect(modelNode).toBeDefined();

    const edge = buildCanvasEdge(
      { id: 'round-trip-edge', type: 'prompt' },
      promptNode!,
      modelNode!,
    );
    expect(edge).toBeDefined();

    persistWorkflowState({
      ...state,
      currentProjectId: projectId,
      viewport: { x: 180, y: -75, zoom: 1.25 },
      canvasEdges: [edge!],
      selectedCanvasNodeId: promptNode!.id,
      selectedCanvasNodeIds: [promptNode!.id],
      selectedCanvasEdgeId: edge!.id,
      canvasPrefs: {
        ...state.canvasPrefs,
        compactTopbar: true,
        showMinimap: false,
      },
      imageProviders: state.imageProviders.map((provider, index) => ({
        ...provider,
        apiKey: index === 0 ? 'image-secret' : provider.apiKey,
      })),
      activeImageProviderId: state.imageProviders[1].id,
      videoProviders: state.videoProviders.map((provider, index) => ({
        ...provider,
        apiKey: index === 0 ? 'video-secret' : provider.apiKey,
        secretKey: index === 0 ? 'video-secondary-secret' : provider.secretKey,
        mediaUpload: index === 0 ? {
          mode: 's3-compatible' as const,
          endpoint: 'https://storage.example.com',
          bucket: 'video-bucket',
          accessKey: 'upload-access-secret',
          secretKey: 'upload-secret-secret',
          sessionToken: 'upload-session-secret',
        } : provider.mediaUpload,
      })),
      activeVideoProviderId: state.videoProviders[1].id,
    }, { immediate: true });

    const persistedRaw = readProjectWorkflowRaw(projectId);
    expect(persistedRaw).not.toContain('image-secret');
    expect(persistedRaw).not.toContain('video-secret');
    expect(persistedRaw).not.toContain('video-secondary-secret');
    expect(persistedRaw).not.toContain('upload-access-secret');
    expect(persistedRaw).not.toContain('upload-secret-secret');
    expect(persistedRaw).not.toContain('upload-session-secret');
    expect(persistedRaw).toContain('video-bucket');

    const loaded = loadWorkflowState(projectId);
    expect(loaded.viewport).toEqual({ x: 180, y: -75, zoom: 1.25 });
    expect(loaded.canvasNodes.map((node) => node.id)).toEqual(state.canvasNodes.map((node) => node.id));
    expect(loaded.canvasEdges).toEqual([edge]);
    expect(loaded.selectedCanvasNodeIds).toEqual([promptNode!.id]);
    expect(loaded.selectedCanvasEdgeId).toBe(edge!.id);
    expect(loaded.canvasPrefs).toMatchObject({ compactTopbar: true, showMinimap: false });
    expect(loaded.activeImageProviderId).toBe(state.imageProviders[1].id);
    expect(loaded.activeVideoProviderId).toBe(state.videoProviders[1].id);
  });

  it('restores a custom image provider secret and validation state after project reload', () => {
    const projectId = 'custom-image-provider-round-trip';
    const state = createDefaultWorkflowState(projectId);
    const customProvider = {
      id: 'image-provider-custom',
      label: '号池免费GPT生图',
      type: 'openai' as const,
      baseUrl: 'http://127.0.0.1:8000/v1',
      apiKey: '',
      model: 'gpt-image-2',
      modelList: ['gpt-image-2'],
      status: 'success' as const,
      lastCheckedAt: '2026-07-30T06:57:54.000Z',
    };
    setProviderSecret('image', customProvider.id, 'custom-image-secret');
    writeProjectWorkflowState(projectId, {
      ...state,
      imageProviders: [...state.imageProviders, customProvider],
      activeImageProviderId: customProvider.id,
    });

    const loaded = loadWorkflowState(projectId);
    const restored = loaded.imageProviders.find((provider) => provider.id === customProvider.id);

    expect(restored).toMatchObject({
      apiKey: 'custom-image-secret',
      status: 'success',
      lastCheckedAt: customProvider.lastCheckedAt,
    });
    expect(loaded.activeImageProviderId).toBe(customProvider.id);
  });

  it('refuses to downgrade a future workflow schema', () => {
    expect(() => decodeWorkflowState({
      schemaVersion: WORKFLOW_STATE_SCHEMA_VERSION + 1,
      canvasNodes: [],
      canvasEdges: [],
    })).toThrow(UnsupportedWorkflowStateVersionError);
  });
});
