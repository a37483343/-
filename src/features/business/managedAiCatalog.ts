import { useApiStore } from '../../store/apiStore';
import { useWorkflowStore } from '../../store/workflowStore';
import { businessRequest } from './businessApi';
import { replaceManagedAiPricingCatalog } from '../../services/managedAiPricing';
import type { ImageRequestProtocol } from '../../types';

interface ManagedAiCatalogModel {
  id: string;
  display_name: string;
  model_id: string;
  capability: 'text' | 'image' | 'video' | 'audio' | 'multimodal';
  billing_unit: 'request' | 'image' | 'second' | 'token' | 'character';
  retail_price_fen: number;
  points_cost: number;
  pricing_dimensions_json?: string;
  enabled?: number | boolean;
}

export interface ManagedAiRuntimeSummary {
  ready?: boolean;
  source?: 'admin-personal' | 'platform-shared' | 'unavailable';
  provider_name?: string;
  catalog_model_id?: string;
  catalog_model_key?: string;
  model_id?: string;
  upstream_model_id?: string;
  request_protocol?: ImageRequestProtocol;
  route_source?: 'binding' | 'capability';
  backup_provider_name?: string;
  backup_model_id?: string;
  backup_upstream_model_id?: string;
  failover_ready?: boolean;
}

export interface ManagedAiRuntimeModelRoute {
  catalog_model_id?: string;
  model_id?: string;
  capability?: 'text' | 'image' | 'video' | 'audio';
  ready?: boolean;
  source?: 'admin-personal' | 'platform-shared' | 'unavailable';
  provider_name?: string;
  upstream_model_id?: string;
  request_protocol?: ImageRequestProtocol;
  route_source?: 'binding' | 'capability';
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
  runtime?: Partial<Record<'text' | 'image' | 'video' | 'audio', ManagedAiRuntimeSummary>> & {
    models?: ManagedAiRuntimeModelRoute[];
  };
}

let activeRefresh: Promise<ManagedAiCatalogResponse | undefined> | undefined;

function enabled(value: number | boolean | undefined) {
  return value === true || value === 1;
}

function uniqueModelIds(models: ManagedAiCatalogModel[], capabilities: ManagedAiCatalogModel['capability'] | ManagedAiCatalogModel['capability'][]) {
  const accepted = new Set(Array.isArray(capabilities) ? capabilities : [capabilities]);
  return Array.from(new Set(
    models
      .filter((model) => accepted.has(model.capability))
      .map((model) => model.model_id.trim())
      .filter(Boolean),
  ));
}

export function resolveManagedTextModelIds(input: {
  runtimeText?: ManagedAiRuntimeSummary;
  runtimeModels?: ManagedAiRuntimeModelRoute[];
  availableCatalogModelKeys: string[];
  currentCatalogModelKey?: string;
  currentUpstreamModelId?: string;
}) {
  const runtimeModels = input.runtimeModels ?? [];
  const textRuntimeRoute = runtimeModels.find((route) => (
    route.capability === 'text'
    && route.catalog_model_id
    && route.catalog_model_id === input.runtimeText?.catalog_model_id
  )) ?? runtimeModels.find((route) => (
    route.capability === 'text'
    && route.model_id
    && route.model_id === input.runtimeText?.catalog_model_key
  )) ?? runtimeModels.find((route) => (
    route.capability === 'text'
    && route.upstream_model_id
    && route.upstream_model_id === (input.runtimeText?.upstream_model_id ?? input.runtimeText?.model_id)
  ));
  const catalogModelKey = input.runtimeText?.catalog_model_key
    ?? textRuntimeRoute?.model_id
    ?? (input.currentCatalogModelKey && input.availableCatalogModelKeys.includes(input.currentCatalogModelKey)
      ? input.currentCatalogModelKey
      : input.availableCatalogModelKeys[0]);
  const upstreamModelId = input.runtimeText?.upstream_model_id
    ?? input.runtimeText?.model_id
    ?? textRuntimeRoute?.upstream_model_id
    ?? catalogModelKey
    ?? input.currentUpstreamModelId
    ?? input.currentCatalogModelKey;
  return { catalogModelKey, upstreamModelId };
}

export function resolveManagedImageModelKey(input: {
  runtimeImage?: ManagedAiRuntimeSummary;
  runtimeModels?: ManagedAiRuntimeModelRoute[];
  availableCatalogModelKeys: string[];
  currentCatalogModelKey?: string;
}) {
  const runtimeImage = input.runtimeImage;
  const routeModelKey = (input.runtimeModels ?? []).find((route) => (
    route.capability === 'image'
    && route.catalog_model_id
    && route.catalog_model_id === runtimeImage?.catalog_model_id
    && route.model_id
  ))?.model_id;
  const runtimeModelKey = runtimeImage?.catalog_model_key ?? routeModelKey;
  return runtimeModelKey && input.availableCatalogModelKeys.includes(runtimeModelKey)
    ? runtimeModelKey
    : (input.currentCatalogModelKey && input.availableCatalogModelKeys.includes(input.currentCatalogModelKey)
      ? input.currentCatalogModelKey
      : input.availableCatalogModelKeys[0]);
}

export function refreshManagedAiCatalog() {
  if (activeRefresh) return activeRefresh;
  activeRefresh = businessRequest<ManagedAiCatalogResponse>('/api/ai/catalog')
    .then((catalog) => {
      const models = Array.isArray(catalog.models) ? catalog.models : [];
      replaceManagedAiPricingCatalog(models);
      const platformEnabled = enabled(catalog.settings?.enabled);
      const textCatalogModels = models.filter((model) => model.capability === 'text' || model.capability === 'multimodal');
      const textModels = uniqueModelIds(models, ['text', 'multimodal']);
      const imageModels = uniqueModelIds(models, 'image');
      const videoModels = uniqueModelIds(models, 'video');
      const runtime = catalog.runtime;

      const apiState = useApiStore.getState();
      const textProvider = apiState.providers.find((provider) => provider.id === 'platform-managed-text');
      if (textProvider) {
        const runtimeText = runtime?.text;
        const { catalogModelKey: textCatalogModelKey, upstreamModelId: textUpstreamModel } = resolveManagedTextModelIds({
          runtimeText,
          runtimeModels: runtime?.models,
          availableCatalogModelKeys: textModels,
          currentCatalogModelKey: textProvider.model,
          currentUpstreamModelId: textProvider.runtimeModel,
        });
        const available = runtimeText
          ? Boolean(runtimeText.ready && textCatalogModelKey)
          : platformEnabled && enabled(catalog.settings?.text_enabled) && Boolean(textCatalogModelKey);
        apiState.updateProvider(textProvider.id, {
          profileName: runtimeText?.source === 'admin-personal'
            ? `管理员专属中转 · ${runtimeText.provider_name || '当前服务'}${runtimeText.failover_ready ? ' · 主备已启用' : ''}`
            : runtimeText?.source === 'platform-shared'
              ? '平台共享中转'
              : '平台托管语言模型',
          model: textCatalogModelKey ?? textProvider.model,
          runtimeModel: textUpstreamModel,
          modelList: textModels.length ? textModels : textProvider.modelList,
          discoveredModels: textCatalogModels.map((model) => ({
            id: model.model_id,
            label: model.display_name || model.model_id,
            capabilities: model.capability === 'multimodal' ? ['chat', 'vision'] : ['chat'],
            confidence: 'api',
            raw: {
              capability: model.capability,
              input_modalities: model.capability === 'multimodal' ? ['text', 'image'] : ['text'],
            },
          })),
          status: available ? 'success' : 'error',
          error: available
            ? undefined
            : runtimeText?.source === 'admin-personal'
              ? textCatalogModelKey
                ? '管理员专属文字模型对应的计费目录尚未启用。'
                : '管理员专属文字模型尚未绑定计费目录。'
              : '平台语言模型暂未启用。',
          modelListUpdatedAt: new Date().toISOString(),
        });
      }

      const workflowState = useWorkflowStore.getState();
      const imageProvider = workflowState.imageProviders.find((provider) => provider.id === 'platform-managed-image');
      if (imageProvider) {
        const runtimeImage = runtime?.image;
        const readyImageModels = imageModels.filter((modelId) => {
          const route = runtime?.models?.find((candidate) => (
            candidate.capability === 'image' && candidate.model_id === modelId
          ));
          return route ? route.ready === true : true;
        });
        const imageCatalogModelKey = resolveManagedImageModelKey({
          runtimeImage,
          runtimeModels: runtime?.models,
          availableCatalogModelKeys: readyImageModels.length ? readyImageModels : imageModels,
          currentCatalogModelKey: imageProvider.model,
        });
        const imageModelRoutes = (runtime?.models ?? [])
          .filter((route) => route.capability === 'image' && route.model_id)
          .reduce<Record<string, {
            providerName?: string;
            upstreamModelId?: string;
            requestProtocol?: ImageRequestProtocol;
            ready?: boolean;
            source?: 'admin-personal' | 'platform-shared' | 'unavailable';
            routeSource?: 'binding' | 'capability';
          }>>((routes, route) => {
            routes[route.model_id as string] = {
              providerName: route.provider_name,
              upstreamModelId: route.upstream_model_id,
              requestProtocol: route.request_protocol,
              ready: route.ready,
              source: route.source,
              routeSource: route.route_source,
            };
            return routes;
          }, {});
        const available = runtimeImage
          ? Boolean(runtimeImage.ready)
          : platformEnabled && enabled(catalog.settings?.image_enabled) && imageModels.length > 0;
        workflowState.updateImageProvider(imageProvider.id, {
          label: runtimeImage?.source === 'admin-personal'
            ? `管理员专属中转 · ${runtimeImage.provider_name || '图片服务'}${runtimeImage.failover_ready ? ' · 主备已启用' : ''}`
            : runtimeImage?.source === 'platform-shared' ? '平台共享图片模型' : '平台托管图片模型',
          model: imageCatalogModelKey ?? imageProvider.model,
          modelList: imageModels,
          modelRoutes: Object.keys(imageModelRoutes).length ? imageModelRoutes : undefined,
          status: available ? 'success' : 'error',
          error: available ? undefined : runtimeImage?.source === 'admin-personal' ? '管理员专属图片模型尚未完成配置。' : '平台图片模型暂未启用。',
          lastCheckedAt: new Date().toISOString(),
        });
      }

      const videoProvider = workflowState.videoProviders.find((provider) => provider.id === 'platform-managed-video');
      if (videoProvider) {
        const runtimeVideo = runtime?.video;
        const available = runtimeVideo
          ? Boolean(runtimeVideo.ready)
          : platformEnabled && enabled(catalog.settings?.video_enabled) && videoModels.length > 0;
        workflowState.updateVideoProvider(videoProvider.id, {
          label: runtimeVideo?.source === 'admin-personal'
            ? `管理员专属中转 · ${runtimeVideo.provider_name || '视频服务'}${runtimeVideo.failover_ready ? ' · 主备已启用' : ''}`
            : runtimeVideo?.source === 'platform-shared' ? '平台共享视频模型' : '平台托管视频模型',
          model: runtimeVideo?.model_id || (videoModels.includes(videoProvider.model) ? videoProvider.model : videoModels[0] ?? videoProvider.model),
          modelList: videoModels.length ? videoModels : videoProvider.modelList,
          status: available ? 'success' : 'error',
          error: available ? undefined : runtimeVideo?.source === 'admin-personal' ? '管理员专属视频模型尚未完成配置。' : '平台视频模型暂未启用。',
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
