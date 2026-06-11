import type { ProviderConfig } from '../../../../services/llm';
import type { ImageProviderConfig, RunLog } from '../../../../types';
import type { ApiSettingsPanelToast } from './apiSettingsPanelTestTypes';
import { useImageProviderTests } from './useImageProviderTests';
import { useTextProviderTests } from './useTextProviderTests';

interface UseApiSettingsPanelTestsOptions {
  activeProvider: ProviderConfig;
  activeImageProvider: ImageProviderConfig;
  imageProviders: ImageProviderConfig[];
  setProviderStatus: (id: string, status: ProviderConfig['status'], error?: string) => void;
  updateImageProvider: (id: string, patch: Partial<ImageProviderConfig>) => void;
  addLog: (log: RunLog) => void;
  pushToast: (toast: ApiSettingsPanelToast) => void;
}

export function useApiSettingsPanelTests({
  activeProvider,
  activeImageProvider,
  imageProviders,
  setProviderStatus,
  updateImageProvider,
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

  return {
    ...textTests,
    ...imageTests,
  };
}
