import type { ImageProviderConfig } from '../../types';

export interface ImageEditProviderCapabilities {
  nativeMask: boolean;
  referenceFallback: boolean;
  label: string;
  detail: string;
}

export function getImageEditProviderCapabilities(
  provider?: ImageProviderConfig,
  model?: string,
): ImageEditProviderCapabilities {
  if (!provider) {
    return {
      nativeMask: false,
      referenceFallback: false,
      label: '未选择 Provider',
      detail: '请选择图片 Provider 后再生成。',
    };
  }

  const cleanModel = (model || provider.model || '').toLowerCase();
  const cleanBaseUrl = provider.baseUrl.toLowerCase();
  const nativeMask = provider.type === 'openai' && (
    cleanModel.includes('gpt-image') ||
    cleanModel === 'dall-e-2' ||
    cleanBaseUrl.includes('/images/edits')
  );

  if (nativeMask) {
    return {
      nativeMask: true,
      referenceFallback: false,
      label: '原生 mask',
      detail: '局部/画笔蒙版会随编辑请求发送，未涂区域保持能力更强。',
    };
  }

  return {
    nativeMask: false,
    referenceFallback: true,
    label: '参考图降级',
    detail: provider.type === 'gemini'
      ? '当前通道会把蒙版作为参考图发送，适合轻量局部引导。'
      : '当前通道缺少明确的原生 mask 能力，会使用参考图方式兜底。',
  };
}

export function imageProviderSupportsRegionEditing(
  provider?: ImageProviderConfig,
  model?: string,
) {
  if (!provider) return false;
  const capabilities = getImageEditProviderCapabilities(provider, model);
  return capabilities.nativeMask || provider.capabilities?.imageEditing === true;
}
