import { Check, ChevronDown, CloudDownload, ListChecks, Loader2, Search, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  discoveredModelIdsForCapability,
  fetchProviderModels,
  isPrimaryImageGenerationModel,
  mergeModelLists,
  primaryImageModelIds,
  type DiscoveredModel,
  type ModelCapability,
  type ProviderType,
} from '../../services/llm';
import { useToastStore } from '../../store/toastStore';
import {
  canonicalImageModel,
  imageModelDisplayLabel,
  isNanoBananaGeminiImageModel,
} from './nodes/shared/providerModelOptions';

export interface ProviderModelDiscoveryTarget {
  id: string;
  label: string;
  providerType: ProviderType;
  baseUrl: string;
  apiKey: string;
  model: string;
  modelList: string[];
  discoveredModels?: DiscoveredModel[];
  modelListUpdatedAt?: string;
}

interface ProviderModelDiscoveryPatch {
  model?: string;
  modelList: string[];
  discoveredModels?: DiscoveredModel[];
  modelListUpdatedAt?: string;
}

interface ProviderModelDiscoveryProps {
  provider: ProviderModelDiscoveryTarget;
  preferredCapability: ModelCapability;
  title: string;
  description: string;
  emptyText: string;
  compact?: boolean;
  hideHeader?: boolean;
  pickerOpen?: boolean;
  onPickerOpenChange?: (open: boolean) => void;
  onPatch: (patch: ProviderModelDiscoveryPatch) => void;
}

const CAPABILITY_LABELS: Record<ModelCapability, string> = {
  image: '生图模型',
  vision: '视觉理解模型',
  chat: '文本模型',
  video: '视频模型',
  audio: '音频模型',
  embedding: '向量模型',
  unknown: '未识别模型',
};

const CAPABILITY_ORDER: ModelCapability[] = ['image', 'vision', 'chat', 'video', 'audio', 'embedding', 'unknown'];

function modelKey(model: string) {
  return model.trim().toLowerCase();
}

function modelInList(models: string[], model: string) {
  const key = modelKey(model);
  return models.some((item) => modelKey(item) === key);
}

function removeModel(models: string[], model: string) {
  const key = modelKey(model);
  return models.filter((item) => modelKey(item) !== key);
}

function fallbackModel(currentModel: string, modelList: string[]) {
  return modelInList(modelList, currentModel) ? currentModel : modelList[0] ?? '';
}

function defaultModelIdsForCapability(models: DiscoveredModel[], capability: ModelCapability) {
  const modelIds = discoveredModelIdsForCapability(models, capability);
  if (capability !== 'image') {
    return modelIds;
  }
  return primaryImageModelIds(models);
}

function modelListWithoutPreviousDiscovery(
  currentModelList: string[],
  previousDiscoveredModels: DiscoveredModel[],
  currentModel: string,
  capability: ModelCapability,
) {
  const previousKeys = new Set(
    discoveredModelIdsForCapability(previousDiscoveredModels, capability).map(modelKey),
  );
  if (!previousKeys.size) {
    return currentModelList;
  }

  const currentKey = modelKey(currentModel);
  const keepCurrentModel = currentKey && (
    capability !== 'image' || primaryImageModelIds(previousDiscoveredModels).some((model) => modelKey(model) === currentKey)
  );
  return currentModelList.filter((model) => (
    !previousKeys.has(modelKey(model)) ||
    (keepCurrentModel && modelKey(model) === currentKey)
  ));
}

function defaultVisibleModelList(modelList: string[], capability: ModelCapability) {
  if (capability !== 'image') {
    return modelList.slice(0, 6);
  }
  const primaryModels = modelList.filter(isPrimaryImageGenerationModel);
  return primaryModels.length ? primaryModels : modelList.slice(0, 5);
}

function formatModelTime(value?: string) {
  if (!value) {
    return '';
  }
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) {
    return '';
  }
  return new Date(timestamp).toLocaleString();
}

function modelMatchesQuery(model: DiscoveredModel, query: string) {
  const cleanQuery = query.trim().toLowerCase();
  if (!cleanQuery) {
    return true;
  }
  return model.id.toLowerCase().includes(cleanQuery) || (model.label ?? '').toLowerCase().includes(cleanQuery);
}

function groupedDiscoveredModels(models: DiscoveredModel[], query: string, preferredCapability: ModelCapability) {
  const orderedCapabilities = [
    preferredCapability,
    ...CAPABILITY_ORDER.filter((capability) => capability !== preferredCapability),
  ];
  const assigned = new Set<string>();
  return orderedCapabilities
    .map((capability) => {
      const items = models.filter((model) => {
        if (assigned.has(modelKey(model.id)) || !modelMatchesQuery(model, query)) {
          return false;
        }
        const matched = capability === 'unknown'
          ? model.capabilities.includes('unknown')
          : model.capabilities.includes(capability);
        if (matched) {
          assigned.add(modelKey(model.id));
        }
        return matched;
      });
      return { capability, items };
    })
    .filter((group) => group.items.length);
}

function modelCapabilitySummary(model: DiscoveredModel) {
  return model.capabilities.map((capability) => CAPABILITY_LABELS[capability]).join(' / ');
}

function modelDisplayLabel(model: string, capability: ModelCapability, fallbackLabel?: string) {
  if (capability === 'image') {
    return imageModelDisplayLabel(model);
  }
  const cleanFallback = fallbackLabel?.trim();
  return cleanFallback && modelKey(cleanFallback) !== modelKey(model) ? cleanFallback : model;
}

function scopedModelListForProvider(
  models: string[],
  providerType: ProviderType,
  preferredCapability: ModelCapability,
) {
  if (preferredCapability !== 'image' || providerType !== 'gemini') {
    return models;
  }
  return mergeModelLists([], models.map(canonicalImageModel).filter(isNanoBananaGeminiImageModel));
}

function scopedDiscoveredModelsForProvider(
  models: DiscoveredModel[],
  providerType: ProviderType,
  preferredCapability: ModelCapability,
) {
  if (preferredCapability !== 'image') {
    return models.filter((model) => model.capabilities.includes(preferredCapability));
  }
  if (providerType !== 'gemini') {
    return models.filter((model) => model.capabilities.includes('image'));
  }

  const byId = new Map<string, DiscoveredModel>();
  models.forEach((model) => {
    if (!model.capabilities.includes('image') || !isNanoBananaGeminiImageModel(model.id)) {
      return;
    }
    const id = canonicalImageModel(model.id);
    const normalized: DiscoveredModel = {
      ...model,
      id,
      label: imageModelDisplayLabel(id),
      capabilities: ['image'],
      raw: model.raw ?? model,
    };
    const existing = byId.get(id);
    if (!existing || (existing.confidence !== 'api' && normalized.confidence === 'api')) {
      byId.set(id, normalized);
    }
  });
  return [...byId.values()];
}

export function ProviderModelDiscovery({
  provider,
  preferredCapability,
  title,
  description,
  emptyText,
  compact = false,
  hideHeader = false,
  pickerOpen: controlledPickerOpen,
  onPickerOpenChange,
  onPatch,
}: ProviderModelDiscoveryProps) {
  const pushToast = useToastStore((state) => state.pushToast);
  const [loading, setLoading] = useState(false);
  const [internalPickerOpen, setInternalPickerOpen] = useState(false);
  const [listExpanded, setListExpanded] = useState(false);
  const [query, setQuery] = useState('');
  const [notice, setNotice] = useState<{ tone: 'info' | 'success' | 'error'; text: string }>();
  const discoveredModels = useMemo(
    () => scopedDiscoveredModelsForProvider(provider.discoveredModels ?? [], provider.providerType, preferredCapability),
    [preferredCapability, provider.discoveredModels, provider.providerType],
  );
  const modelList = useMemo(
    () => scopedModelListForProvider(provider.modelList ?? [], provider.providerType, preferredCapability),
    [preferredCapability, provider.modelList, provider.providerType],
  );
  const compactModelList = useMemo(
    () => defaultVisibleModelList(modelList, preferredCapability),
    [modelList, preferredCapability],
  );
  const visibleModelList = compact
    ? compactModelList.slice(0, 3)
    : listExpanded ? modelList : compactModelList;
  const hiddenModelCount = Math.max(0, modelList.length - compactModelList.length);
  const groupedModels = useMemo(
    () => groupedDiscoveredModels(discoveredModels, query, preferredCapability),
    [discoveredModels, preferredCapability, query],
  );
  const updatedAt = formatModelTime(provider.modelListUpdatedAt);
  const currentModelMissing = Boolean(provider.model && !modelInList(modelList, provider.model));
  const pickerOpen = controlledPickerOpen ?? internalPickerOpen;

  function setPickerOpen(open: boolean) {
    if (controlledPickerOpen === undefined) {
      setInternalPickerOpen(open);
    }
    onPickerOpenChange?.(open);
  }

  async function pullModels() {
    if (!provider.baseUrl.trim()) {
      pushToast({ tone: 'error', title: '无法拉取模型', detail: '请先填写 API 中转站地址或 Base URL。' });
      return;
    }

    const capabilityLabel = CAPABILITY_LABELS[preferredCapability];
    setLoading(true);
    setNotice({ tone: 'info', text: `正在拉取${capabilityLabel}...` });
    try {
      const result = await fetchProviderModels({
        providerType: provider.providerType,
        baseUrl: provider.baseUrl,
        apiKey: provider.apiKey,
      });
      if (!result.ok) {
        const detail = [result.error, result.attemptedUrls.length ? `尝试地址：${result.attemptedUrls.join('，')}` : undefined]
          .filter(Boolean)
          .join('\n');
        setNotice({ tone: 'error', text: detail || '模型拉取失败。' });
        pushToast({
          tone: 'error',
          title: '模型拉取失败',
          detail,
        });
        return;
      }

      const scopedModels = scopedDiscoveredModelsForProvider(result.models, provider.providerType, preferredCapability);
      const preferredModelIds = discoveredModelIdsForCapability(scopedModels, preferredCapability);
      const defaultModelIds = defaultModelIdsForCapability(scopedModels, preferredCapability);
      if (!preferredModelIds.length) {
        const message = `已读取 ${result.models.length} 个模型，但没有识别出${capabilityLabel}。`;
        setNotice({ tone: 'error', text: message });
        pushToast({ tone: 'error', title: `没有${capabilityLabel}`, detail: message });
        onPatch({
          model: provider.model,
          modelList,
          discoveredModels: [],
          modelListUpdatedAt: new Date().toISOString(),
        });
        return;
      }
      const retainedModelList = modelListWithoutPreviousDiscovery(
        modelList,
        discoveredModels,
        provider.model,
        preferredCapability,
      );
      const nextModelList = mergeModelLists(retainedModelList, defaultModelIds);
      const nextModel = fallbackModel(provider.model, nextModelList);
      onPatch({
        model: nextModel,
        modelList: nextModelList,
        discoveredModels: scopedModels,
        modelListUpdatedAt: new Date().toISOString(),
      });
      setNotice({
        tone: 'success',
        text: defaultModelIds.length === preferredModelIds.length
          ? `已拉取 ${preferredModelIds.length} 个${capabilityLabel}。`
          : `已拉取 ${preferredModelIds.length} 个${capabilityLabel}，${defaultModelIds.length} 个加入常用选择。`,
      });
      pushToast({
        tone: 'success',
        title: '模型已拉取',
        detail: defaultModelIds.length === preferredModelIds.length
          ? `${provider.label} 返回 ${result.models.length} 个模型，${preferredModelIds.length} 个已归入${CAPABILITY_LABELS[preferredCapability]}。`
          : `${provider.label} 返回 ${result.models.length} 个模型，${preferredModelIds.length} 个属于${CAPABILITY_LABELS[preferredCapability]}，${defaultModelIds.length} 个加入常用选择。`,
      });
      setPickerOpen(true);
      setListExpanded(false);
    } finally {
      setLoading(false);
    }
  }

  function applyModelList(nextModelList: string[], preferredModel?: string) {
    onPatch({
      model: preferredModel ?? fallbackModel(provider.model, nextModelList),
      modelList: nextModelList,
      discoveredModels,
      modelListUpdatedAt: provider.modelListUpdatedAt,
    });
  }

  function toggleModel(model: string) {
    const nextModelList = modelInList(modelList, model)
      ? removeModel(modelList, model)
      : mergeModelLists(modelList, [model]);
    applyModelList(nextModelList);
  }

  function useModel(model: string) {
    const nextModelList = mergeModelLists(modelList, [model]);
    applyModelList(nextModelList, model);
    setPickerOpen(false);
  }

  const pickerDialog = pickerOpen ? (
    <div
      className="provider-model-picker-backdrop"
      role="presentation"
      onPointerDown={(event) => {
        event.stopPropagation();
        if (event.target === event.currentTarget) {
          setPickerOpen(false);
        }
      }}
      onWheel={(event) => event.stopPropagation()}
    >
      <section
        className="provider-model-picker"
        role="dialog"
        aria-modal="true"
        aria-label="选择模型"
        onPointerDown={(event) => event.stopPropagation()}
      >
        <div className="provider-model-picker__header">
          <div>
            <strong>选择模型</strong>
            <small>{provider.label} · {discoveredModels.length} 个模型</small>
          </div>
          <button className="ghost-button compact-button" type="button" onClick={() => setPickerOpen(false)}>
            完成
          </button>
        </div>
        <label className="provider-model-picker__search">
          <Search size={15} />
          <input
            value={query}
            placeholder="搜索模型名称"
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <div className="provider-model-picker__groups">
          {groupedModels.length ? groupedModels.map((group) => (
            <section className="provider-model-picker__group" key={group.capability}>
              <h3>{CAPABILITY_LABELS[group.capability]}</h3>
              {group.items.map((model) => {
                const selected = modelInList(modelList, model.id);
                const active = modelKey(model.id) === modelKey(provider.model);
                const displayLabel = modelDisplayLabel(model.id, preferredCapability, model.label);
                return (
                  <article className={`provider-model-picker__model ${active ? 'is-active' : ''}`} key={model.id}>
                    <div>
                      <strong title={model.id}>{displayLabel}</strong>
                      <small title={model.id}>{model.id} · {modelCapabilitySummary(model)} · {model.confidence === 'api' ? 'API 元数据' : '规则识别'}</small>
                    </div>
                    <div className="provider-model-picker__model-actions">
                      <button
                        type="button"
                        className="ghost-button compact-button"
                        onClick={() => toggleModel(model.id)}
                      >
                        {selected ? <Check size={14} /> : <ListChecks size={14} />}
                        {selected ? '已加入' : '加入'}
                      </button>
                      <button
                        type="button"
                        className="primary-button compact-button"
                        onClick={() => useModel(model.id)}
                      >
                        使用
                      </button>
                    </div>
                  </article>
                );
              })}
            </section>
          )) : (
            <p className="provider-model-picker__empty">
              {discoveredModels.length ? '没有匹配的模型。' : '还没有拉取模型。'}
            </p>
          )}
        </div>
      </section>
    </div>
  ) : null;

  return (
    <section className={`provider-model-discovery ${compact ? 'is-compact' : ''}`} aria-label={title}>
      {!hideHeader ? (
        <div className="provider-model-discovery__header">
          <div>
            <strong>{title}</strong>
            <small>{description}</small>
          </div>
          <div className="provider-model-discovery__actions">
            <button
              type="button"
              className="ghost-button compact-button"
              disabled={loading}
              title="从 API 中转站真实拉取模型列表"
              onPointerDown={(event) => event.stopPropagation()}
              onClick={() => void pullModels()}
            >
              {loading ? <Loader2 className="is-spinning" size={14} /> : <CloudDownload size={14} />}
              同步模型
            </button>
            <button
              type="button"
              className="ghost-button compact-button"
              disabled={!discoveredModels.length}
              title={discoveredModels.length ? '搜索并选择已拉取的模型' : '请先同步模型'}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={() => setPickerOpen(true)}
            >
              <ListChecks size={14} />
              选择模型
            </button>
          </div>
        </div>
      ) : null}

      {notice ? (
        <p className={`provider-model-discovery__notice provider-model-discovery__notice--${notice.tone}`}>
          {notice.text}
        </p>
      ) : null}

      {modelList.length ? (
        <div className={`provider-model-discovery__list-summary ${compact ? 'is-compact' : ''}`}>
          {compact ? (
            <>
              <strong>常用模型</strong>
              <span>{modelList.length} 个</span>
            </>
          ) : (
            <span>
              已启用 {modelList.length} 个模型
              {hiddenModelCount ? `，默认显示 ${compactModelList.length} 个推荐` : ''}
            </span>
          )}
          {!compact && hiddenModelCount ? (
            <button
              type="button"
              className={`provider-model-discovery__list-toggle ${listExpanded ? 'is-expanded' : ''}`}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={() => setListExpanded((value) => !value)}
            >
              {listExpanded ? '收起完整列表' : `展开完整列表 +${hiddenModelCount}`}
              <ChevronDown size={14} />
            </button>
          ) : null}
        </div>
      ) : null}

      <div
        className={`provider-model-discovery__list ${listExpanded ? 'is-expanded' : ''}`}
        role="list"
        aria-label={CAPABILITY_LABELS[preferredCapability]}
      >
        {visibleModelList.length ? visibleModelList.map((model) => {
          const displayLabel = modelDisplayLabel(model, preferredCapability);
          return (
            <div
              className={`provider-model-discovery__row ${modelKey(model) === modelKey(provider.model) ? 'is-active' : ''}`}
              key={model}
              role="listitem"
            >
              <button
                type="button"
                className="provider-model-discovery__row-select"
                aria-pressed={modelKey(model) === modelKey(provider.model)}
                title={`使用 ${model}`}
                onPointerDown={(event) => event.stopPropagation()}
                onClick={() => useModel(model)}
              >
                <span className="provider-model-discovery__radio" aria-hidden="true">
                  {modelKey(model) === modelKey(provider.model) ? <Check size={9} /> : null}
                </span>
                <span className="provider-model-discovery__row-text">
                  <strong>{displayLabel}</strong>
                  <small>{model}</small>
                </span>
              </button>
              <button
                type="button"
                className="icon-button"
                title="从本地模型列表移除"
                onPointerDown={(event) => event.stopPropagation()}
                onClick={() => toggleModel(model)}
              >
                <Trash2 size={14} />
              </button>
            </div>
          );
        }) : modelList.length ? (
          <p className="provider-model-discovery__empty">当前列表没有推荐模型，可展开完整列表或重新拉取。</p>
        ) : (
          <p className="provider-model-discovery__empty">{emptyText}</p>
        )}
      </div>
      {currentModelMissing ? (
        <p className="provider-model-discovery__note">当前模型不在列表中，运行时仍会按输入值请求。</p>
      ) : updatedAt ? (
        <p className="provider-model-discovery__note">上次拉取：{updatedAt}</p>
      ) : null}

      {pickerDialog && typeof document !== 'undefined' ? createPortal(pickerDialog, document.body) : null}
    </section>
  );
}
