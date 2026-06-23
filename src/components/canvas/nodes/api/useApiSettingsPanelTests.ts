import type { ProviderConfig } from '../../../../services/llm';
import type { ImageProviderConfig, RunLog, VideoProviderConfig } from '../../../../types';
import type { ApiSettingsPanelToast } from './apiSettingsPanelTestTypes';
import { useImageProviderTests } from './useImageProviderTests';
import { useTextProviderTests } from './useTextProviderTests';
import { useVideoProviderTests } from './useVideoProviderTests';

interface UseApiSettingsPanelTestsOptions {
  activeProvider: ProviderConfig;
  activeImageProvider: ImageProviderConfig;
  activeVideoProvider: VideoProviderConfig;
  imageProviders: ImageProviderConfig[];
  videoProviders: VideoProviderConfig[];
  setProviderStatus: (id: string, status: ProviderConfig['status'], error?: string) => void;
  updateImageProvider: (id: string, patch: Partial<ImageProviderConfig>) => void;
  updateVideoProvider: (id: string, patch: Partial<VideoProviderConfig>) => void;
  addLog: (log: RunLog) => void;
  pushToast: (toast: ApiSettingsPanelToast) => void;
}

export function useApiSettingsPanelTests({
  activeProvider,
  activeImageProvider,
  activeVideoProvider,
  imageProviders,
  videoProviders,
  setProviderStatus,
  updateImageProvider,
  updateVideoProvider,
  addLog,
  pushToast,
}: UseApiSettingsPanelTestsOptions) {
  const textTests = useTextProviderTests({
    activeProvider,
    setProviderStatus,
    addLog,
    pushToast,
  });
  const imageTests = useImageProviderTests({
    activeImageProvider,
    imageProviders,
    updateImageProvider,
    addLog,
    pushToast,
  });
  const videoTests = useVideoProviderTests({
    activeVideoProvider,
    videoProviders,
    updateVideoProvider,
    addLog,
    pushToast,
  });

  return {
    ...textTests,
    ...imageTests,
    ...videoTests,
  };
}
