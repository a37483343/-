import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import type { ToastMessage } from '../../store/toastStore';
import {
  bindKnowledgeLibraryFolder,
  type KnowledgeLibraryBindingStatus,
  type KnowledgeLibrarySaveResult,
} from '../../knowledge/panel/knowledgePanelServices';
import {
  exportKnowledgePanelJson,
  importKnowledgePanelJson,
  readKnowledgePanelLibraryStatus,
  saveKnowledgePanelLibrarySnapshot,
} from '../../knowledge/panel/knowledgePanelWorkflows';

type PushToast = (toast: Omit<ToastMessage, 'id'>) => void;

interface UseKnowledgePanelLibraryActionsOptions {
  projectId?: string;
  version: number;
  pushToast: PushToast;
  onKnowledgeChanged: () => void;
  refreshVectorIndexIfAvailable: () => void;
}

export function useKnowledgePanelLibraryActions({
  projectId,
  version,
  pushToast,
  onKnowledgeChanged,
  refreshVectorIndexIfAvailable,
}: UseKnowledgePanelLibraryActionsOptions) {
  const [libraryStatus, setLibraryStatus] = useState<KnowledgeLibraryBindingStatus>();
  const [librarySaveResult, setLibrarySaveResult] = useState<KnowledgeLibrarySaveResult>();
  const [libraryBusy, setLibraryBusy] = useState(false);
  const knowledgeImportInputRef = useRef<HTMLInputElement>(null);
  const autoSaveTimerRef = useRef<number | undefined>(undefined);
  const autoSaveReadyRef = useRef(false);

  async function refreshLibraryStatus() {
    const status = await readKnowledgePanelLibraryStatus(projectId);
    setLibraryStatus(status);
    return status;
  }

  useEffect(() => {
    let active = true;
    autoSaveReadyRef.current = false;
    setLibrarySaveResult(undefined);
    void readKnowledgePanelLibraryStatus(projectId)
      .then((status) => {
        if (active) {
          setLibraryStatus(status);
        }
      })
      .catch((error) => {
        if (active) {
          setLibraryStatus({
            supported: true,
            bound: false,
            error: error instanceof Error ? error.message : 'Unable to read project library binding.',
          });
        }
      });
    return () => {
      active = false;
      if (autoSaveTimerRef.current) {
        window.clearTimeout(autoSaveTimerRef.current);
      }
    };
  }, [projectId]);

  useEffect(() => {
    if (!libraryStatus?.bound || libraryStatus.permission !== 'granted') {
      return undefined;
    }
    if (!autoSaveReadyRef.current) {
      autoSaveReadyRef.current = true;
      return undefined;
    }
    if (autoSaveTimerRef.current) {
      window.clearTimeout(autoSaveTimerRef.current);
    }
    autoSaveTimerRef.current = window.setTimeout(() => {
      void saveKnowledgePanelLibrarySnapshot(projectId).then(({ result }) => {
        setLibrarySaveResult(result);
        if (result.status === 'error') {
          pushToast({ tone: 'error', title: '项目资料库保存失败', detail: result.message });
        }
      });
    }, 900);
    return () => {
      if (autoSaveTimerRef.current) {
        window.clearTimeout(autoSaveTimerRef.current);
      }
    };
  }, [libraryStatus?.bound, libraryStatus?.permission, projectId, pushToast, version]);

  async function saveLibrarySnapshot(mode: 'auto' | 'manual' = 'manual') {
    setLibraryBusy(true);
    try {
      const { result, status } = await saveKnowledgePanelLibrarySnapshot(projectId);
      setLibrarySaveResult(result);
      setLibraryStatus(status);
      if (mode === 'manual' || result.status === 'error') {
        pushToast({
          tone: result.status === 'saved' ? 'success' : result.status === 'error' ? 'error' : 'info',
          title: result.status === 'saved' ? '项目资料库已保存' : '项目资料库未保存',
          detail: result.status === 'skipped' && status.bound && status.permission !== 'granted'
            ? '请重新绑定文件夹并允许写入。'
            : result.message,
        });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : '项目资料库保存失败。';
      setLibrarySaveResult({ status: 'error', message });
      pushToast({ tone: 'error', title: '项目资料库保存失败', detail: message });
    } finally {
      setLibraryBusy(false);
    }
  }

  function exportKnowledgeJson() {
    try {
      const count = exportKnowledgePanelJson(projectId);
      pushToast({ tone: 'success', title: 'JSON 已导出', detail: `已导出 ${count} 条知识资料。` });
    } catch (error) {
      pushToast({
        tone: 'error',
        title: 'JSON 导出失败',
        detail: error instanceof Error ? error.message : '无法导出知识库 JSON。',
      });
    }
  }

  async function bindLibraryFolder() {
    setLibraryBusy(true);
    try {
      const result = await bindKnowledgeLibraryFolder(projectId);
      setLibraryStatus(result.status);
      setLibrarySaveResult(result.saveResult);
      autoSaveReadyRef.current = true;
      pushToast({
        tone: 'success',
        title: '项目资料库已绑定',
        detail: `已保存 ${result.saveResult.recordCount ?? 0} 条资料到 ${result.status.directoryName ?? '项目文件夹'}。`,
      });
    } catch (error) {
      const isAbort = error instanceof DOMException && error.name === 'AbortError';
      pushToast({
        tone: isAbort ? 'info' : 'error',
        title: isAbort ? '已取消绑定' : '项目资料库绑定失败',
        detail: isAbort ? '没有选择文件夹。' : error instanceof Error ? error.message : '无法绑定项目资料库文件夹。',
      });
    } finally {
      setLibraryBusy(false);
      void refreshLibraryStatus();
    }
  }

  async function importKnowledgeJson(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) {
      return;
    }

    setLibraryBusy(true);
    try {
      const count = await importKnowledgePanelJson(file, projectId);
      onKnowledgeChanged();
      refreshVectorIndexIfAvailable();
      pushToast({ tone: 'success', title: 'JSON 已导入', detail: `已合并 ${count} 条知识资料。` });
    } catch (error) {
      pushToast({
        tone: 'error',
        title: 'JSON 导入失败',
        detail: error instanceof Error ? error.message : '无法导入知识库 JSON。',
      });
    } finally {
      setLibraryBusy(false);
    }
  }

  return {
    libraryStatus,
    librarySaveResult,
    libraryBusy,
    knowledgeImportInputRef,
    setLibrarySaveResult,
    saveLibrarySnapshot,
    exportKnowledgeJson,
    bindLibraryFolder,
    importKnowledgeJson,
  };
}
