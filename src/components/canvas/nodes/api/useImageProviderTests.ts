import { useState } from 'react';
import { testImageProvider } from '../../../../services/imageGeneration';
import { createWorkflowId } from '../../../../store/workflowStore';
import type { ImageProviderConfig, RunLog } from '../../../../types';
import {
  imageProviderTestError,
  isImageProviderReady,
} from './apiSettingsPanelUtils';
import type { ApiSettingsPanelToast } from './apiSettingsPanelTestTypes';

interface UseImageProviderTestsOptions {
  activeImageProvider: ImageProviderConfig;
  imageProviders: ImageProviderConfig[];
  updateImageProvider: (id: string, patch: Partial<ImageProviderConfig>) => void;
  addLog: (log: RunLog) => void;
  pushToast: (toast: ApiSettingsPanelToast) => void;
}

export function useImageProviderTests({
  activeImageProvider,
  imageProviders,
  updateImageProvider,
  addLog,
  pushToast,
}: UseImageProviderTestsOptions) {
  const [imageTestInFlightIds, setImageTestInFlightIds] = useState<Set<string>>(() => new Set());

  const imageProviderStatus = activeImageProvider.status ?? 'idle';
  const activeImageProviderTesting = imageTestInFlightIds.has(activeImageProvider.id) || imageProviderStatus === 'loading';
  const canTestImageProvider = Boolean(
    isImageProviderReady(activeImageProvider) &&
      !activeImageProviderTesting,
  );
  const canTestAllImageProviders = imageProviders.some(isImageProviderReady) &&
    imageTestInFlightIds.size === 0 &&
    !imageProviders.some((provider) => provider.status === 'loading');

  function setImageTestInFlight(providerId: string, inFlight: boolean) {
    setImageTestInFlightIds((current) => {
      const next = new Set(current);
      if (inFlight) {
        next.add(providerId);
      } else {
        next.delete(providerId);
      }
      return next;
    });
  }

  async function testImageConnection() {
    const startedAt = new Date().toISOString();
    if (imageTestInFlightIds.has(activeImageProvider.id) || activeImageProvider.status === 'loading') {
      pushToast({
        tone: 'info',
        title: '图片 API 测试仍在进行',
        detail: '请等待当前图片 API 测试完成后再重试。',
      });
      return;
    }

    if (!activeImageProvider.baseUrl.trim() || !activeImageProvider.apiKey.trim() || !activeImageProvider.model.trim()) {
      const error = '请先填写图片 API 的 Base URL、API Key 和 Model。';
      updateImageProvider(activeImageProvider.id, { status: 'error', error, lastCheckedAt: startedAt });
      pushToast({ tone: 'error', title: '图片 API 配置不完整', detail: error });
      return;
    }

    setImageTestInFlight(activeImageProvider.id, true);
    try {
      updateImageProvider(activeImageProvider.id, { status: 'loading', error: undefined });
      addLog({
        id: createWorkflowId('log'),
        nodeId: 'api',
        providerName: activeImageProvider.label,
        model: activeImageProvider.model,
        status: 'started',
        message: '开始测试图片 API 连接，会真实生成一张小图以校验订阅和额度',
        startedAt,
      });

      let result: Awaited<ReturnType<typeof testImageProvider>>;
      try {
        result = await testImageProvider(activeImageProvider);
      } catch (error) {
        result = { ok: false, model: activeImageProvider.model, error: imageProviderTestError(error) };
      }
      const endedAt = new Date().toISOString();
      updateImageProvider(activeImageProvider.id, {
        status: result.ok ? 'success' : 'error',
        error: result.ok ? undefined : result.error,
        lastCheckedAt: endedAt,
        model: result.model ?? activeImageProvider.model,
      });
      addLog({
        id: createWorkflowId('log'),
        nodeId: 'api',
        providerName: activeImageProvider.label,
        model: result.model ?? activeImageProvider.model,
        status: result.ok ? 'success' : 'failed',
        message: result.ok ? '图片 API 连接测试成功' : '图片 API 连接测试失败',
        startedAt,
        endedAt,
        durationMs: Date.parse(endedAt) - Date.parse(startedAt),
        error: result.error,
      });
      pushToast({
        tone: result.ok ? 'success' : 'error',
        title: result.ok ? '图片 API 连接成功' : '图片 API 连接失败',
        detail: result.ok ? '已真实生成一张测试图并丢弃，接口、密钥和额度可用。' : result.error,
      });
    } finally {
      setImageTestInFlight(activeImageProvider.id, false);
    }
  }

  async function testAllImageConnections() {
    const testableProviders = imageProviders.filter(isImageProviderReady);
    if (imageTestInFlightIds.size > 0 || imageProviders.some((provider) => provider.status === 'loading')) {
      pushToast({
        tone: 'info',
        title: '图片 API 测试仍在进行',
        detail: '请等待当前图片 API 测试完成后再重试。',
      });
      return;
    }

    if (!testableProviders.length) {
      pushToast({ tone: 'error', title: '没有可测试的图片 API', detail: '请先填写 Base URL、API Key 和 Model。' });
      return;
    }

    testableProviders.forEach((provider) => {
      setImageTestInFlight(provider.id, true);
      updateImageProvider(provider.id, { status: 'loading', error: undefined, model: provider.model });
    });
    const results = await Promise.all(testableProviders.map(async (provider) => {
      const startedAt = new Date().toISOString();
      try {
        addLog({
          id: createWorkflowId('log'),
          nodeId: 'api',
          providerName: provider.label,
          model: provider.model,
          status: 'started',
          message: 'Starting image API batch test.',
          startedAt,
        });
        let result: Awaited<ReturnType<typeof testImageProvider>>;
        try {
          result = await testImageProvider(provider);
        } catch (error) {
          result = { ok: false, model: provider.model, error: imageProviderTestError(error) };
        }
        const endedAt = new Date().toISOString();
        updateImageProvider(provider.id, {
          status: result.ok ? 'success' : 'error',
          error: result.ok ? undefined : result.error,
          lastCheckedAt: endedAt,
          model: result.model ?? provider.model,
        });
        addLog({
          id: createWorkflowId('log'),
          nodeId: 'api',
          providerName: provider.label,
          model: result.model ?? provider.model,
          status: result.ok ? 'success' : 'failed',
          message: result.ok ? 'Image API batch test succeeded.' : 'Image API batch test failed.',
          startedAt,
          endedAt,
          durationMs: Date.parse(endedAt) - Date.parse(startedAt),
          error: result.error,
        });
        return { provider, result };
      } finally {
        setImageTestInFlight(provider.id, false);
      }
    }));

    const successCount = results.filter((item) => item.result.ok).length;
    const failures = results.filter((item) => !item.result.ok);
    pushToast({
      tone: failures.length ? 'error' : 'success',
      title: `图片 API 测试完成：${successCount}/${results.length}`,
      detail: failures.length
        ? failures.map((item) => `${item.provider.label}: ${item.result.error ?? 'Unknown error'}`).join('；')
        : '所有已配置图片模型都已完成真实生成测试。',
    });
  }

  return {
    canTestImageProvider,
    canTestAllImageProviders,
    imageProviderStatus,
    testImageConnection,
    testAllImageConnections,
  };
}
