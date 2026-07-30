import { useState } from 'react';
import { testVideoProvider, videoProviderConfigurationIssue } from '../../../../services/videoGeneration';
import { createWorkflowId } from '../../../../store/workflowStore';
import type { RunLog, VideoProviderConfig } from '../../../../types';
import type { ApiSettingsPanelToast } from './apiSettingsPanelTestTypes';

interface UseVideoProviderTestsOptions {
  activeVideoProvider: VideoProviderConfig;
  videoProviders: VideoProviderConfig[];
  updateVideoProvider: (id: string, patch: Partial<VideoProviderConfig>) => void;
  addLog: (log: RunLog) => void;
  pushToast: (toast: ApiSettingsPanelToast) => void;
}

function isVideoProviderTestable(provider?: VideoProviderConfig) {
  return !videoProviderConfigurationIssue(provider);
}

function videoProviderTestError(error: unknown) {
  return error instanceof Error ? error.message : 'Video API test failed before a response was returned.';
}

export function useVideoProviderTests({
  activeVideoProvider,
  videoProviders,
  updateVideoProvider,
  addLog,
  pushToast,
}: UseVideoProviderTestsOptions) {
  const [videoTestInFlightIds, setVideoTestInFlightIds] = useState<Set<string>>(() => new Set());
  const videoProviderStatus = activeVideoProvider.status ?? 'idle';
  const activeVideoProviderTesting = videoTestInFlightIds.has(activeVideoProvider.id) || videoProviderStatus === 'loading';
  const canTestVideoProvider = Boolean(isVideoProviderTestable(activeVideoProvider) && !activeVideoProviderTesting);
  const canTestAllVideoProviders = videoProviders.some(isVideoProviderTestable) &&
    videoTestInFlightIds.size === 0 &&
    !videoProviders.some((provider) => provider.status === 'loading');

  function setVideoTestInFlight(providerId: string, inFlight: boolean) {
    setVideoTestInFlightIds((current) => {
      const next = new Set(current);
      if (inFlight) {
        next.add(providerId);
      } else {
        next.delete(providerId);
      }
      return next;
    });
  }

  async function testOneVideoProvider(provider: VideoProviderConfig) {
    const startedAt = new Date().toISOString();
    if (!isVideoProviderTestable(provider)) {
      const error = videoProviderConfigurationIssue(provider) ?? '请先完成视频 API 配置。';
      updateVideoProvider(provider.id, { status: 'error', error, lastCheckedAt: startedAt });
      return {
        provider,
        result: { ok: false, status: 'error' as const, message: error },
      };
    }

    setVideoTestInFlight(provider.id, true);
    updateVideoProvider(provider.id, { status: 'loading', error: undefined });
    addLog({
      id: createWorkflowId('log'),
      nodeId: 'api',
      providerName: provider.label,
      model: provider.model,
      status: 'started',
      message: '开始测试视频 API 连接，不会提交真实生成任务。',
      startedAt,
    });
    try {
      let result: Awaited<ReturnType<typeof testVideoProvider>>;
      try {
        result = await testVideoProvider(provider);
      } catch (error) {
        result = { ok: false, status: 'error', message: videoProviderTestError(error) };
      }
      const endedAt = new Date().toISOString();
      updateVideoProvider(provider.id, {
        status: result.ok ? 'success' : 'error',
        error: result.ok ? undefined : result.message,
        lastCheckedAt: endedAt,
      });
      addLog({
        id: createWorkflowId('log'),
        nodeId: 'api',
        providerName: provider.label,
        model: provider.model,
        status: result.ok ? 'success' : 'failed',
        message: result.ok ? '视频 API 连接测试成功。' : '视频 API 连接测试失败。',
        startedAt,
        endedAt,
        durationMs: Date.parse(endedAt) - Date.parse(startedAt),
        error: result.ok ? undefined : result.message,
      });
      return { provider, result };
    } finally {
      setVideoTestInFlight(provider.id, false);
    }
  }

  async function testVideoConnection() {
    if (videoTestInFlightIds.has(activeVideoProvider.id) || activeVideoProvider.status === 'loading') {
      pushToast({
        tone: 'info',
        title: '视频 API 测试仍在进行',
        detail: '请等待当前视频 API 测试完成后再重试。',
      });
      return;
    }

    const { result } = await testOneVideoProvider(activeVideoProvider);
    pushToast({
      tone: result.ok ? 'success' : 'error',
      title: result.ok ? '视频 API 可达' : '视频 API 连接失败',
      detail: result.message,
    });
  }

  async function testAllVideoConnections() {
    const testableProviders = videoProviders.filter(isVideoProviderTestable);
    if (!canTestAllVideoProviders) {
      pushToast({
        tone: 'info',
        title: '视频 API 测试暂不可用',
        detail: videoTestInFlightIds.size > 0 ? '请等待当前测试完成。' : '请先完成至少一个视频 API 的凭据配置。',
      });
      return;
    }

    const results = await Promise.all(testableProviders.map(testOneVideoProvider));
    const successCount = results.filter((item) => item.result.ok).length;
    const failures = results.filter((item) => !item.result.ok);
    pushToast({
      tone: failures.length ? 'error' : 'success',
      title: `视频 API 测试完成：${successCount}/${results.length}`,
      detail: failures.length
        ? failures.map((item) => `${item.provider.label}: ${item.result.message}`).join('；')
        : '所有已配置的视频 API 均已完成非生成连接测试。',
    });
  }

  return {
    canTestVideoProvider,
    canTestAllVideoProviders,
    videoProviderStatus,
    testVideoConnection,
    testAllVideoConnections,
  };
}
