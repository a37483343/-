import { useRef, useState, type ChangeEvent, type Dispatch, type DragEvent, type SetStateAction } from 'react';
import type { ProviderConfig } from '../../services/llm';
import type { ToastMessage } from '../../store/toastStore';
import {
  createKnowledgeItemFromFile,
  ingestKnowledgeBatch,
  isSupportedKnowledgeFile,
  saveKnowledgeSourceFiles,
  type KnowledgeIngestionCandidate,
  type KnowledgeLibrarySaveResult,
  type KnowledgeRecord,
  type KnowledgeScope,
  type KnowledgeType,
  type KnowledgeVectorIndexStatus,
} from '../../knowledge/panel/knowledgePanelServices';
import {
  buildDuplicateUploadNotice,
  summarizeIngestionResult,
} from '../../knowledge/panel/knowledgePanelIngestion';
import type { KnowledgeClassificationProgress } from '../../knowledge/panel/knowledgePanelClassificationWorkflow';

type PushToast = (toast: Omit<ToastMessage, 'id'>) => void;

interface UseKnowledgeFileImportOptions {
  projectId?: string;
  activeProvider?: ProviderConfig;
  feedType: KnowledgeType;
  feedScope: KnowledgeScope;
  feedDefaultTags: () => string[];
  setIngestionCandidates: Dispatch<SetStateAction<KnowledgeIngestionCandidate[]>>;
  setClassificationSummary: Dispatch<SetStateAction<string>>;
  setClassificationProgress: Dispatch<SetStateAction<KnowledgeClassificationProgress | undefined>>;
  pushToast: PushToast;
  onOpenFeed: () => void;
  onKnowledgeChanged: () => void;
  onLibrarySaveResult: (result: KnowledgeLibrarySaveResult) => void;
  refreshVectorIndex: () => Promise<KnowledgeVectorIndexStatus | undefined>;
  runKnowledgeAutoClassificationAll: (recordsToClassify: KnowledgeRecord[], label: string) => Promise<string>;
}

export function useKnowledgeFileImport({
  projectId,
  activeProvider,
  feedType,
  feedScope,
  feedDefaultTags,
  setIngestionCandidates,
  setClassificationSummary,
  setClassificationProgress,
  pushToast,
  onOpenFeed,
  onKnowledgeChanged,
  onLibrarySaveResult,
  refreshVectorIndex,
  runKnowledgeAutoClassificationAll,
}: UseKnowledgeFileImportOptions) {
  const [fileImporting, setFileImporting] = useState(false);
  const [fileImportSummary, setFileImportSummary] = useState('');
  const [fileDragActive, setFileDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const fileDragDepthRef = useRef(0);

  async function importKnowledgeFileList(files: File[]) {
    if (!files.length) {
      return;
    }

    onOpenFeed();
    setFileImporting(true);
    setFileImportSummary(`正在读取 ${files.length} 个文件...`);

    try {
      const defaultType = feedType;
      const defaultTags = feedDefaultTags();
      const supportedFiles = files.filter((file) => isSupportedKnowledgeFile(file.name));
      const unsupportedFiles = files.filter((file) => !isSupportedKnowledgeFile(file.name));
      const parsed = await Promise.all(supportedFiles.map((file) => createKnowledgeItemFromFile(file, {
        defaultType,
        defaultScope: feedScope,
        defaultTags,
      })));
      const failed = [
        ...unsupportedFiles.map((file) => ({ fileName: file.name, error: '不支持的文件类型。' })),
        ...parsed.filter((result) => result.error),
      ];
      const importableFilePairs = parsed.flatMap((result, index) => {
        const file = supportedFiles[index];
        return result.item && file ? [{ file, item: result.item }] : [];
      });
      const items = importableFilePairs.map((entry) => entry.item);

      if (!items.length) {
        const detail = failed.map((item) => `${item.fileName}: ${item.error}`).join(' / ');
        setFileImportSummary(detail || '没有可导入的文本内容。');
        pushToast({ tone: 'error', title: '资料上传失败', detail: detail || '没有可导入的文本内容。' });
        return;
      }

      const result = ingestKnowledgeBatch(projectId, items, {
        defaultType,
        defaultScope: feedScope,
        defaultTags,
        source: 'ingestion',
        autoApply: true,
      });
      const pendingReview = result.candidates.filter((candidate) => (
        candidate.decision === 'needs-review' || candidate.confidence < 0.85
      ));
      setIngestionCandidates((current) => [...pendingReview, ...current]);
      const recognitionSummary = summarizeIngestionResult(result.candidates, pendingReview.length, failed.length);
      const duplicateNotice = buildDuplicateUploadNotice(result.candidates.map((candidate, index) => ({
        candidate,
        fileName: importableFilePairs[index]?.file.name ?? candidate.input.title ?? candidate.normalized.title,
      })));
      const autoClassifyRecords = result.appliedResults
        .filter(({ candidate }) => candidate.decision === 'create' || candidate.decision === 'merge')
        .map(({ record }) => record);
      const appliedCandidateIds = new Set(result.appliedResults.map(({ candidate }) => candidate.id));
      const sourceFilesToSave = importableFilePairs
        .filter((_, index) => {
          const candidate = result.candidates[index];
          return Boolean(candidate && appliedCandidateIds.has(candidate.id) && candidate.decision !== 'update' && candidate.decision !== 'skip');
        })
        .map((entry) => entry.file);

      let vectorDetail = '未配置 Embedding 时，Agent 会使用关键词检索。';
      let classificationDetail = '';
      if (result.applied.length) {
        onKnowledgeChanged();
        void saveKnowledgeSourceFiles(projectId, sourceFilesToSave).then((saveResult) => {
          if (saveResult.status === 'error') {
            onLibrarySaveResult(saveResult);
            pushToast({ tone: 'error', title: '源文件保存失败', detail: saveResult.message });
          }
        });
        setClassificationProgress(undefined);
        if (autoClassifyRecords.length) {
          setClassificationSummary(`已入库 ${result.applied.length} 条资料，正在自动分类 ${autoClassifyRecords.length} 条新增/合并资料...`);
          const autoClassificationSummary = await runKnowledgeAutoClassificationAll(autoClassifyRecords, '上传资料');
          classificationDetail = autoClassificationSummary ? `AI 分类：${autoClassificationSummary}` : '';
        } else {
          classificationDetail = 'AI 分类：本次没有新增资料需要分类。';
          setClassificationSummary(`已处理 ${result.applied.length} 条已存在资料，没有新增资料需要 AI 分类。`);
        }
        if (activeProvider) {
          const status = await refreshVectorIndex();
          vectorDetail = status?.enabled
            ? `向量索引已更新：${status.indexedRecords} 条知识 / ${status.indexedChunks} 个分块。`
            : `向量索引未建立：${status?.error ?? '当前使用关键词检索。'}`;
        }
      }

      const summary = [recognitionSummary, duplicateNotice, classificationDetail, vectorDetail].filter(Boolean).join(' ');
      setFileImportSummary(summary);
      pushToast({
        tone: result.applied.length ? 'success' : 'info',
        title: duplicateNotice
          ? pendingReview.length ? '已跳过重复资料，存在待确认项' : '已跳过重复资料'
          : pendingReview.length ? '资料已识别，存在待确认项' : result.applied.length ? '资料已入库' : '资料已解析',
        detail: summary,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : '读取文件失败。';
      setFileImportSummary(message);
      pushToast({ tone: 'error', title: '资料上传失败', detail: message });
    } finally {
      setFileImporting(false);
    }
  }

  async function importKnowledgeFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = '';
    await importKnowledgeFileList(files);
  }

  function dragEventHasFiles(event: DragEvent<HTMLElement>) {
    return Array.from(event.dataTransfer.types).includes('Files');
  }

  function startFileDrag(event: DragEvent<HTMLElement>) {
    if (!dragEventHasFiles(event)) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    fileDragDepthRef.current += 1;
    setFileDragActive(true);
    event.dataTransfer.dropEffect = fileImporting ? 'none' : 'copy';
  }

  function moveFileDrag(event: DragEvent<HTMLElement>) {
    if (!dragEventHasFiles(event)) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = fileImporting ? 'none' : 'copy';
    setFileDragActive(true);
  }

  function stopFileDrag(event: DragEvent<HTMLElement>) {
    if (!dragEventHasFiles(event)) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    fileDragDepthRef.current = Math.max(0, fileDragDepthRef.current - 1);
    if (!fileDragDepthRef.current) {
      setFileDragActive(false);
    }
  }

  function dropKnowledgeFiles(event: DragEvent<HTMLElement>) {
    if (!dragEventHasFiles(event)) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    fileDragDepthRef.current = 0;
    setFileDragActive(false);
    if (fileImporting) {
      return;
    }
    const files = Array.from(event.dataTransfer.files ?? []);
    void importKnowledgeFileList(files);
  }

  return {
    fileImporting,
    fileImportSummary,
    fileDragActive,
    fileInputRef,
    setFileImportSummary,
    importKnowledgeFiles,
    startFileDrag,
    moveFileDrag,
    stopFileDrag,
    dropKnowledgeFiles,
  };
}
