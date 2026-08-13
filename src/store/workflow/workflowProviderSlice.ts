import type { ImageProviderConfig, VideoProviderConfig } from '../../types';
import {
  getRunningHubKey,
  setProviderSecret,
  setRunningHubKey,
  setVideoProviderSecondarySecret,
  setVideoProviderUploadSecrets,
} from '../../utils/localProviderSecrets';
import { createWorkflowId } from './workflowIds';
import { persistWorkflowState } from './workflowPersistence';
import {
  updateImageProviderConfig,
  updateVideoProviderConfig,
} from './workflowProviderUpdates';
import type { WorkflowStoreSlice } from './workflowSliceTypes';
import {
  defaultImageProviders,
} from './workflowImageProviders';
import {
  defaultVideoBaseUrlForProtocol,
  defaultVideoProviderForProtocol,
  defaultVideoProviders,
  normalizeVideoProviderProtocol,
  videoAuthModeForProtocol,
  videoModelFamilyForProtocol,
} from './workflowVideoProviders';

type WorkflowProviderAction =
  | 'updateImageProvider'
  | 'setActiveImageProvider'
  | 'addImageProvider'
  | 'deleteImageProvider'
  | 'updateVideoProvider'
  | 'setActiveVideoProvider'
  | 'addVideoProvider'
  | 'deleteVideoProvider';

export const createWorkflowProviderSlice: WorkflowStoreSlice<WorkflowProviderAction> = (set) => ({
  updateImageProvider: (id, patch) => {
    if ('apiKey' in patch) {
      setProviderSecret('image', id, patch.apiKey);
    }
    set((state) => {
      const imageProviders = state.imageProviders.map((provider) => (
        provider.id === id
          ? updateImageProviderConfig(provider, patch)
          : provider
      ));
      const next = { ...state, imageProviders };
      persistWorkflowState(next);
      return next;
    });
  },
  setActiveImageProvider: (id) => {
    set((state) => {
      const next = { ...state, activeImageProviderId: id };
      persistWorkflowState(next);
      return next;
    });
  },
  addImageProvider: (type = 'openai') => {
    const fallback = defaultImageProviders.find((provider) => provider.type === type) ?? defaultImageProviders[0];
    const id = createWorkflowId('image-provider');
    set((state) => {
      const provider: ImageProviderConfig = {
        ...fallback,
        id,
        label: `${fallback.label} ${state.imageProviders.filter((item) => item.type === type).length + 1}`,
        apiKey: '',
        status: 'idle',
        error: undefined,
        lastCheckedAt: undefined,
      };
      const next = {
        ...state,
        imageProviders: [...state.imageProviders, provider],
        activeImageProviderId: id,
      };
      persistWorkflowState(next);
      return next;
    });
    return id;
  },
  deleteImageProvider: (id) => {
    let deleted = false;
    set((state) => {
      if (state.imageProviders.length <= 1) {
        return state;
      }
      const imageProviders = state.imageProviders.filter((provider) => provider.id !== id);
      if (imageProviders.length === state.imageProviders.length) {
        return state;
      }
      setProviderSecret('image', id, '');
      const next = {
        ...state,
        imageProviders,
        activeImageProviderId: state.activeImageProviderId === id
          ? imageProviders[0].id
          : state.activeImageProviderId,
      };
      persistWorkflowState(next);
      deleted = true;
      return next;
    });
    return deleted;
  },
  updateVideoProvider: (id, patch) => {
    if ('secretKey' in patch) {
      setVideoProviderSecondarySecret(id, patch.secretKey);
    }
    if ('mediaUpload' in patch) {
      setVideoProviderUploadSecrets(id, patch.mediaUpload);
    }
    set((state) => {
      const currentProvider = state.videoProviders.find((provider) => provider.id === id);
      const isRunningHub = patch.protocol === 'runninghub-ai-app'
        || currentProvider?.protocol === 'runninghub-ai-app';
      const runningHubSite = patch.runningHubSite ?? currentProvider?.runningHubSite ?? 'cn';
      const nextPatch = isRunningHub && patch.runningHubSite && !('apiKey' in patch)
        ? { ...patch, apiKey: getRunningHubKey(runningHubSite, id) }
        : patch;
      if ('apiKey' in nextPatch) {
        if (isRunningHub) {
          setRunningHubKey(runningHubSite, id, nextPatch.apiKey);
        } else {
          setProviderSecret('video', id, nextPatch.apiKey);
        }
      }
      const videoProviders = state.videoProviders.map((provider) => (
        provider.id === id
          ? updateVideoProviderConfig(provider, nextPatch)
          : provider
      ));
      const next = { ...state, videoProviders };
      persistWorkflowState(next);
      return next;
    });
  },
  setActiveVideoProvider: (id) => {
    set((state) => {
      const next = { ...state, activeVideoProviderId: id };
      persistWorkflowState(next);
      return next;
    });
  },
  addVideoProvider: (protocol = 'seedance-relay') => {
    const normalizedProtocol = normalizeVideoProviderProtocol(protocol);
    const fallback = defaultVideoProviderForProtocol(normalizedProtocol);
    const id = createWorkflowId('video-provider');
    set((state) => {
      const provider: VideoProviderConfig = {
        ...fallback,
        id,
        protocol: normalizedProtocol,
        family: videoModelFamilyForProtocol(normalizedProtocol) ?? fallback.family,
        authMode: videoAuthModeForProtocol(normalizedProtocol),
        label: `${fallback.label} ${state.videoProviders.filter((item) => item.protocol === normalizedProtocol).length + 1}`,
        baseUrl: defaultVideoBaseUrlForProtocol(normalizedProtocol, fallback.baseUrl),
        apiKey: '',
        status: 'idle',
        error: undefined,
        lastCheckedAt: undefined,
      };
      const next = {
        ...state,
        videoProviders: [...state.videoProviders, provider],
        activeVideoProviderId: id,
      };
      persistWorkflowState(next);
      return next;
    });
    return id;
  },
  deleteVideoProvider: (id) => {
    let deleted = false;
    set((state) => {
      if (state.videoProviders.length <= 1) {
        return state;
      }
      const videoProviders = state.videoProviders.filter((provider) => provider.id !== id);
      if (videoProviders.length === state.videoProviders.length) {
        return state;
      }
      setProviderSecret('video', id, '');
      setRunningHubKey('cn', id, '');
      setRunningHubKey('ai', id, '');
      setVideoProviderSecondarySecret(id, '');
      setVideoProviderUploadSecrets(id, undefined);
      const next = {
        ...state,
        videoProviders,
        activeVideoProviderId: state.activeVideoProviderId === id
          ? videoProviders[0].id
          : state.activeVideoProviderId,
      };
      persistWorkflowState(next);
      deleted = true;
      return next;
    });
    return deleted;
  },
});
