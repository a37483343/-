import { useShallow } from 'zustand/react/shallow';
import { useApiStore } from '../store/apiStore';
import { useWorkflowStore } from '../store/workflowStore';
import type { ProviderRuntimeSnapshot } from './providerCatalog';

const selectTextProviderRuntime = (state: ReturnType<typeof useApiStore.getState>) => ({
  textProviders: state.providers,
  activeTextProviderId: state.activeProviderId,
});

const selectTextProviderWorkspace = (state: ReturnType<typeof useApiStore.getState>) => ({
  ...selectTextProviderRuntime(state),
  setActiveTextProvider: state.setActiveProvider,
  addTextProvider: state.addProfile,
  deleteTextProvider: state.deleteProfile,
  updateTextProvider: state.updateProvider,
  setTextProviderStatus: state.setProviderStatus,
  addTextModel: state.addModelToProvider,
});

const selectMediaProviderRuntime = (state: ReturnType<typeof useWorkflowStore.getState>) => ({
  imageProviders: state.imageProviders,
  activeImageProviderId: state.activeImageProviderId,
  videoProviders: state.videoProviders,
  activeVideoProviderId: state.activeVideoProviderId,
});

const selectMediaProviderWorkspace = (state: ReturnType<typeof useWorkflowStore.getState>) => ({
  ...selectMediaProviderRuntime(state),
  setActiveImageProvider: state.setActiveImageProvider,
  updateImageProvider: state.updateImageProvider,
  addImageProvider: state.addImageProvider,
  deleteImageProvider: state.deleteImageProvider,
  setActiveVideoProvider: state.setActiveVideoProvider,
  updateVideoProvider: state.updateVideoProvider,
  addVideoProvider: state.addVideoProvider,
  deleteVideoProvider: state.deleteVideoProvider,
});

export function useTextProviderRuntime() {
  return useApiStore(useShallow(selectTextProviderRuntime));
}

export function useMediaProviderRuntime() {
  return useWorkflowStore(useShallow(selectMediaProviderRuntime));
}

export function useProviderRuntime(): ProviderRuntimeSnapshot {
  const text = useTextProviderRuntime();
  const media = useMediaProviderRuntime();
  return { ...text, ...media };
}

export function useProviderWorkspace() {
  const text = useApiStore(useShallow(selectTextProviderWorkspace));
  const media = useWorkflowStore(useShallow(selectMediaProviderWorkspace));
  return { ...text, ...media };
}

export function getProviderRuntimeSnapshot(): ProviderRuntimeSnapshot {
  const text = useApiStore.getState();
  const media = useWorkflowStore.getState();
  return {
    textProviders: text.providers,
    activeTextProviderId: text.activeProviderId,
    imageProviders: media.imageProviders,
    activeImageProviderId: media.activeImageProviderId,
    videoProviders: media.videoProviders,
    activeVideoProviderId: media.activeVideoProviderId,
  };
}
