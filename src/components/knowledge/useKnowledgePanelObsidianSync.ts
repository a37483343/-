import { useEffect, useRef, useState } from 'react';
import type { ProviderConfig } from '../../services/llm';
import type { ToastMessage } from '../../store/toastStore';
import {
  bindObsidianVaultFolder,
  readObsidianVaultBindingStatus,
  syncObsidianVaultToKnowledge,
  type KnowledgeVectorIndexStatus,
  type ObsidianVaultSyncOptions,
  type ObsidianVaultSyncResult,
} from '../../knowledge/panel/knowledgePanelServices';
import { readStorage, writeStorage } from '../../utils/storage';
import {
  OBSIDIAN_AUTO_SYNC_INTERVAL_OPTIONS,
  OBSIDIAN_SYNC_HISTORY_LIMIT,
  obsidianAutoSyncKey,
  obsidianSyncChangeCount,
  obsidianSyncHistoryEntry,
  obsidianSyncHistoryKey,
  obsidianSyncOptionsKey,
  readObsidianAutoSync,
  type ObsidianAutoSyncSettings,
  type ObsidianSyncHistoryEntry,
} from './knowledgePanelObsidianState';

type PushToast = (toast: Omit<ToastMessage, 'id'>) => void;

interface UseKnowledgePanelObsidianSyncOptions {
  projectId?: string;
  activeProvider?: ProviderConfig;
  pushToast: PushToast;
  onOpenObsidianSection: () => void;
  onKnowledgeChanged: () => void;
  refreshVectorIndex: () => Promise<KnowledgeVectorIndexStatus | undefined>;
}

export function useKnowledgePanelObsidianSync({
  projectId,
  activeProvider,
  pushToast,
  onOpenObsidianSection,
  onKnowledgeChanged,
  refreshVectorIndex,
}: UseKnowledgePanelObsidianSyncOptions) {
  const [obsidianStatus, setObsidianStatus] = useState<ReturnType<typeof readObsidianVaultBindingStatus> extends Promise<infer Status> ? Status : never>();
  const [obsidianSyncResult, setObsidianSyncResult] = useState<ObsidianVaultSyncResult>();
  const [obsidianPreviewResult, setObsidianPreviewResult] = useState<ObsidianVaultSyncResult>();
  const [obsidianSyncHistory, setObsidianSyncHistory] = useState<ObsidianSyncHistoryEntry[]>(() => readStorage(obsidianSyncHistoryKey(projectId), []));
  const [obsidianAutoSync, setObsidianAutoSync] = useState<ObsidianAutoSyncSettings>(() => readObsidianAutoSync(projectId));
  const [obsidianBusy, setObsidianBusy] = useState(false);
  const [obsidianOptions, setObsidianOptions] = useState<ObsidianVaultSyncOptions>(() => readStorage(obsidianSyncOptionsKey(projectId), {
    includeFolders: [],
    excludeFolders: ['.obsidian', 'Templates', 'Archive', 'attachments', 'assets'],
    requiredTags: [],
    excludedTags: [],
  }));
  const obsidianSyncRunningRef = useRef(false);

  useEffect(() => {
    let active = true;
    setObsidianSyncResult(undefined);
    setObsidianPreviewResult(undefined);
    setObsidianSyncHistory(readStorage(obsidianSyncHistoryKey(projectId), []));
    setObsidianAutoSync(readObsidianAutoSync(projectId));
    setObsidianOptions(readStorage(obsidianSyncOptionsKey(projectId), {
      includeFolders: [],
      excludeFolders: ['.obsidian', 'Templates', 'Archive', 'attachments', 'assets'],
      requiredTags: [],
      excludedTags: [],
    }));
    void readObsidianVaultBindingStatus(projectId)
      .then((status) => {
        if (active) {
          setObsidianStatus(status);
        }
      })
      .catch((error) => {
        if (active) {
          setObsidianStatus({
            supported: true,
            bound: false,
            error: error instanceof Error ? error.message : 'Unable to read Obsidian vault binding.',
          });
        }
      });
    return () => {
      active = false;
    };
  }, [projectId]);

  function updateObsidianOptions(patch: Partial<ObsidianVaultSyncOptions>) {
    setObsidianOptions((current) => {
      const next = { ...current, ...patch };
      writeStorage(obsidianSyncOptionsKey(projectId), next);
      return next;
    });
    setObsidianPreviewResult(undefined);
  }

  function updateObsidianAutoSync(patch: Partial<ObsidianAutoSyncSettings>) {
    setObsidianAutoSync((current) => {
      const intervalMinutes = patch.intervalMinutes ?? current.intervalMinutes;
      const next = {
        enabled: patch.enabled ?? current.enabled,
        intervalMinutes: OBSIDIAN_AUTO_SYNC_INTERVAL_OPTIONS.includes(intervalMinutes as typeof OBSIDIAN_AUTO_SYNC_INTERVAL_OPTIONS[number])
          ? intervalMinutes
          : current.intervalMinutes,
      };
      writeStorage(obsidianAutoSyncKey(projectId), next);
      return next;
    });
  }

  function recordObsidianSyncHistory(result: ObsidianVaultSyncResult, mode: 'manual' | 'auto') {
    setObsidianSyncHistory((current) => {
      const next = [
        obsidianSyncHistoryEntry(result, mode),
        ...current,
      ].slice(0, OBSIDIAN_SYNC_HISTORY_LIMIT);
      writeStorage(obsidianSyncHistoryKey(projectId), next);
      return next;
    });
  }

  async function bindObsidianVault() {
    setObsidianBusy(true);
    try {
      const status = await bindObsidianVaultFolder(projectId);
      setObsidianStatus(status);
      onOpenObsidianSection();
      pushToast({
        tone: 'success',
        title: 'Obsidian vault 已绑定',
        detail: `已绑定 ${status.vaultName ?? status.directoryName ?? 'vault'}，可以开始同步 Markdown 笔记。`,
      });
    } catch (error) {
      const isAbort = error instanceof DOMException && error.name === 'AbortError';
      pushToast({
        tone: isAbort ? 'info' : 'error',
        title: isAbort ? '已取消绑定' : 'Obsidian vault 绑定失败',
        detail: isAbort ? '没有选择 vault 文件夹。' : error instanceof Error ? error.message : '无法绑定 Obsidian vault。',
      });
    } finally {
      setObsidianBusy(false);
    }
  }

  async function previewObsidianVaultSync() {
    if (obsidianSyncRunningRef.current) {
      return;
    }
    obsidianSyncRunningRef.current = true;
    setObsidianBusy(true);
    try {
      const result = await syncObsidianVaultToKnowledge(projectId, {
        ...obsidianOptions,
        dryRun: true,
      });
      setObsidianStatus(result.status);
      setObsidianPreviewResult(result);
      if (result.error) {
        pushToast({ tone: 'error', title: 'Obsidian 预检失败', detail: result.error });
        return;
      }
      pushToast({
        tone: 'info',
        title: 'Obsidian 预检完成',
        detail: `将扫描 ${result.scannedFiles} 个文件，预计新增 ${result.createdRecords}、更新 ${result.updatedRecords}、删除 ${result.deletedRecords}。`,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Obsidian vault 预检失败。';
      pushToast({ tone: 'error', title: 'Obsidian 预检失败', detail: message });
    } finally {
      obsidianSyncRunningRef.current = false;
      setObsidianBusy(false);
    }
  }

  async function syncObsidianVault(mode: 'manual' | 'auto' = 'manual') {
    if (obsidianSyncRunningRef.current) {
      return;
    }
    obsidianSyncRunningRef.current = true;
    setObsidianBusy(true);
    try {
      const result = await syncObsidianVaultToKnowledge(projectId, obsidianOptions);
      setObsidianStatus(result.status);
      setObsidianSyncResult(result);
      setObsidianPreviewResult(undefined);
      recordObsidianSyncHistory(result, mode);
      if (result.error) {
        pushToast({ tone: 'error', title: mode === 'auto' ? 'Obsidian 自动同步失败' : 'Obsidian 同步失败', detail: result.error });
        return;
      }
      onKnowledgeChanged();
      let vectorDetail = '未配置 Embedding 时会使用关键词检索。';
      if (activeProvider && (result.createdRecords || result.updatedRecords || result.deletedRecords)) {
        const status = await refreshVectorIndex();
        vectorDetail = status?.enabled
          ? `向量索引已更新：${status.indexedRecords} 条知识 / ${status.indexedChunks} 个分块。`
          : `向量索引未建立：${status?.error ?? '当前使用关键词检索。'}`;
      }
      pushToast({
        tone: mode === 'auto' && obsidianSyncChangeCount(result) === 0 ? 'info' : 'success',
        title: mode === 'auto' ? 'Obsidian 自动同步完成' : 'Obsidian 同步完成',
        detail: `扫描 ${result.scannedFiles} 个文件，入库 ${result.importedBlocks} 个知识块，新增 ${result.createdRecords}，更新 ${result.updatedRecords}，删除 ${result.deletedRecords}。${vectorDetail}`,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Obsidian vault 同步失败。';
      pushToast({ tone: 'error', title: mode === 'auto' ? 'Obsidian 自动同步失败' : 'Obsidian 同步失败', detail: message });
    } finally {
      obsidianSyncRunningRef.current = false;
      setObsidianBusy(false);
    }
  }

  useEffect(() => {
    if (!obsidianAutoSync.enabled || !obsidianStatus?.bound || obsidianStatus.permission !== 'granted') {
      return undefined;
    }
    const intervalMs = obsidianAutoSync.intervalMinutes * 60_000;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') {
        return;
      }
      void syncObsidianVault('auto');
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [
    activeProvider?.id,
    obsidianAutoSync.enabled,
    obsidianAutoSync.intervalMinutes,
    obsidianOptions,
    obsidianStatus?.bound,
    obsidianStatus?.permission,
    projectId,
  ]);

  function clearObsidianSyncHistory() {
    setObsidianSyncHistory([]);
    writeStorage(obsidianSyncHistoryKey(projectId), []);
  }

  return {
    obsidianStatus,
    obsidianSyncResult,
    obsidianPreviewResult,
    obsidianSyncHistory,
    obsidianAutoSync,
    obsidianBusy,
    obsidianOptions,
    updateObsidianOptions,
    updateObsidianAutoSync,
    bindObsidianVault,
    previewObsidianVaultSync,
    syncObsidianVault,
    clearObsidianSyncHistory,
  };
}
