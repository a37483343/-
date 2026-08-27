import { useShallow } from 'zustand/react/shallow';
import { useApiStore } from '../store/apiStore';
import { useWorkflowStore } from '../store/workflowStore';
import type { ProviderRuntimeSnapshot } from './providerCatalog';

function scopedActiveProviderId<T extends { id: string }>(providers: T[], activeId: string) {
  return providers.some((provider) => provider.id === activeId)
    ? activeId
    : providers[0]?.id ?? '';
}

const selectTextProviderRuntime = (state: ReturnType<typeof useApiStore.getState>) => {
  const textProviders = state.providers;
  return {
    textProviders,
    activeTextProviderId: scopedActiveProviderId(textProviders, state.activeProviderId),
  };
};

const selectTextProviderWorkspace = (state: ReturnType<typeof useApiStore.getState>) => ({
  ...selectTextProviderRuntime(state),
  setActiveTextProvider: state.setActiveProvider,
  addTextProvider: state.addProfile,
  deleteTextProvider: state.deleteProfile,
  updateTextProvider: state.updateProvider,
  setTextProviderStatus: state.setProviderStatus,
  addTextModel: state.addModelToProvider,
});

const selectMediaProviderRuntime = (state: ReturnType<typeof useWorkflowStore.getState>) => {
  const imageProviders = state.imageProviders;
  const videoProviders = state.videoProviders;
  return {
    imageProviders,
    activeImageProviderId: scopedActiveProviderId(imageProviders, state.activeImageProviderId),
    videoProviders,
    activeVideoProviderId: scopedActiveProviderId(videoProviders, state.activeVideoProviderId),
  };
};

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
  const textProviders = text.providers;
  const imageProviders = media.imageProviders;
  const videoProviders = media.videoProviders;
  return {
    textProviders,
    activeTextProviderId: scopedActiveProviderId(textProviders, text.activeProviderId),
    imageProviders,
    activeImageProviderId: scopedActiveProviderId(imageProviders, media.activeImageProviderId),
    videoProviders,
    activeVideoProviderId: scopedActiveProviderId(videoProviders, media.activeVideoProviderId),
  };
}
