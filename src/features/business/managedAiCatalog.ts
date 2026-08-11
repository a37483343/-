import { useApiStore } from '../../store/apiStore';
import { useWorkflowStore } from '../../store/workflowStore';
import { businessRequest } from './businessApi';

interface ManagedAiCatalogModel {
  id: string;
  display_name: string;
  model_id: string;
  capability: 'text' | 'image' | 'video' | 'audio' | 'multimodal';
  billing_unit: 'request' | 'image' | 'second' | 'token' | 'character';
  retail_price_fen: number;
  points_cost: number;
  pricing_dimensions_json?: string;
}

interface ManagedAiCatalogResponse {
  settings?: {
    enabled?: number | boolean;
    text_enabled?: number | boolean;
    image_enabled?: number | boolean;
    video_enabled?: number | boolean;
    audio_enabled?: number | boolean;
  };
  models?: ManagedAiCatalogModel[];
}

let activeRefresh: Promise<ManagedAiCatalogResponse | undefined> | undefined;

function enabled(value: number | boolean | undefined) {
  return value === true || value === 1;
}

function uniqueModelIds(models: ManagedAiCatalogModel[], capability: ManagedAiCatalogModel['capability']) {
  return Array.from(new Set(
    models
      .filter((model) => model.capability === capability)
      .map((model) => model.model_id.trim())
      .filter(Boolean),
  ));
}

export function refreshManagedAiCatalog() {
  if (activeRefresh) return activeRefresh;
  activeRefresh = businessRequest<ManagedAiCatalogResponse>('/api/ai/catalog')
    .then((catalog) => {
      const models = Array.isArray(catalog.models) ? catalog.models : [];
      const platformEnabled = enabled(catalog.settings?.enabled);
      const textModels = uniqueModelIds(models, 'text');
      const imageModels = uniqueModelIds(models, 'image');
      const videoModels = uniqueModelIds(models, 'video');

      const apiState = useApiStore.getState();
      const textProvider = apiState.providers.find((provider) => provider.id === 'platform-managed-text');
      if (textProvider) {
        const available = platformEnabled && enabled(catalog.settings?.text_enabled) && textModels.length > 0;
        apiState.updateProvider(textProvider.id, {
          model: textModels.includes(textProvider.model) ? textProvider.model : textModels[0] ?? textProvider.model,
          modelList: textModels.length ? textModels : textProvider.modelList,
          status: available ? 'success' : 'error',
          error: available ? undefined : '平台语言模型暂未启用。',
          modelListUpdatedAt: new Date().toISOString(),
        });
      }

      const workflowState = useWorkflowStore.getState();
      const imageProvider = workflowState.imageProviders.find((provider) => provider.id === 'platform-managed-image');
      if (imageProvider) {
        const available = platformEnabled && enabled(catalog.settings?.image_enabled) && imageModels.length > 0;
        workflowState.updateImageProvider(imageProvider.id, {
          model: imageModels.includes(imageProvider.model) ? imageProvider.model : imageModels[0] ?? imageProvider.model,
          modelList: imageModels.length ? imageModels : imageProvider.modelList,
          status: available ? 'success' : 'error',
          error: available ? undefined : '平台图片模型暂未启用。',
          lastCheckedAt: new Date().toISOString(),
        });
      }

      const videoProvider = workflowState.videoProviders.find((provider) => provider.id === 'platform-managed-video');
      if (videoProvider) {
        const available = platformEnabled && enabled(catalog.settings?.video_enabled) && videoModels.length > 0;
        workflowState.updateVideoProvider(videoProvider.id, {
          model: videoModels.includes(videoProvider.model) ? videoProvider.model : videoModels[0] ?? videoProvider.model,
          modelList: videoModels.length ? videoModels : videoProvider.modelList,
          status: available ? 'success' : 'error',
          error: available ? undefined : '平台视频模型暂未启用。',
          lastCheckedAt: new Date().toISOString(),
        });
      }
      return catalog;
    })
    .catch(() => undefined)
    .finally(() => {
      activeRefresh = undefined;
    });
  return activeRefresh;
}
