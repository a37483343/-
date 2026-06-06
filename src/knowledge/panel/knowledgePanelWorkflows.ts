import type { ProviderConfig } from '../../services/llm';
import type { CanvasEdgeData, CanvasNodeData } from '../../types';
import {
  analyzeKnowledgeDuplicateGroups,
  autoSaveKnowledgeLibrary,
  exportKnowledgeBaseJson,
  importKnowledgeBaseJson,
  keepOnlyKnowledgeDuplicateRecord,
  mergeKnowledgeDuplicateGroup,
  prepareProjectKnowledgeVectorSearch,
  readKnowledgeLibraryBindingStatus,
  syncCanvasGraphToKnowledge,
  syncCanvasNodeToKnowledge,
  type KnowledgeDuplicateGroup,
  type KnowledgeLibraryBindingStatus,
  type KnowledgeLibrarySaveResult,
  type KnowledgeRecord,
  type KnowledgeVectorIndexStatus,
} from './knowledgePanelServices';

export function buildKnowledgeLibraryStatusText(
  libraryStatus: KnowledgeLibraryBindingStatus | undefined,
  librarySaveResult: KnowledgeLibrarySaveResult | undefined,
) {
  if (!libraryStatus) {
    return '正在读取项目资料库状态...';
  }
  if (!libraryStatus.supported) {
    return libraryStatus.error ?? '当前浏览器不支持绑定项目文件夹。';
  }
  if (!libraryStatus.bound) {
    return libraryStatus.error ?? '尚未绑定文件夹，可导出 JSON，也可绑定后自动保存。';
  }
  if (libraryStatus.permission !== 'granted') {
    return `已绑定 ${libraryStatus.directoryName ?? '项目文件夹'}，需要重新授权写入。`;
  }
  if (librarySaveResult?.status === 'saved') {
    return `已绑定 ${libraryStatus.directoryName ?? '项目文件夹'}，最近保存 ${librarySaveResult.recordCount ?? 0} 条资料。`;
  }
  if (librarySaveResult?.status === 'error') {
    return `已绑定 ${libraryStatus.directoryName ?? '项目文件夹'}，保存失败：${librarySaveResult.message}`;
  }
  return `已绑定 ${libraryStatus.directoryName ?? '项目文件夹'}，新资料会自动保存。`;
}

export async function readKnowledgePanelLibraryStatus(projectId?: string) {
  return readKnowledgeLibraryBindingStatus(projectId);
}

export async function saveKnowledgePanelLibrarySnapshot(projectId?: string) {
  const result = await autoSaveKnowledgeLibrary(projectId);
  const status = await readKnowledgeLibraryBindingStatus(projectId);
  return { result, status };
}

export function exportKnowledgePanelJson(projectId?: string) {
  return exportKnowledgeBaseJson(projectId);
}

export function importKnowledgePanelJson(file: File, projectId?: string) {
  return importKnowledgeBaseJson(file, projectId);
}

export async function refreshKnowledgePanelVectorIndex(projectId: string | undefined, provider: ProviderConfig) {
  const status = await prepareProjectKnowledgeVectorSearch(projectId, provider);
  window.dispatchEvent(new CustomEvent('knowledge-vector-index:changed', { detail: { projectId, status } }));
  return status;
}

export function vectorIndexToastTone(status: KnowledgeVectorIndexStatus): 'success' | 'error' | 'info' {
  return status.enabled ? 'success' : status.error ? 'error' : 'info';
}

export function vectorIndexToastTitle(status: KnowledgeVectorIndexStatus) {
  return status.enabled ? '向量索引已更新' : '当前使用关键词检索';
}

export function vectorIndexToastDetail(status: KnowledgeVectorIndexStatus) {
  return status.enabled
    ? `已索引 ${status.indexedRecords} 条知识 / ${status.indexedChunks} 个分块。`
    : status.error ?? '当前文本 Provider 未配置可用的 Embedding Model。';
}

export function runKnowledgeDuplicateAuditWorkflow(projectId?: string) {
  const groups = analyzeKnowledgeDuplicateGroups(projectId);
  return {
    groups,
    summary: groups.length
      ? `发现 ${groups.length} 组疑似重复资料，建议逐组确认后合并或只保留一条。`
      : '未发现需要处理的重复资料。',
    toastTone: groups.length ? 'info' as const : 'success' as const,
    toastTitle: groups.length ? '发现疑似重复资料' : '重复资料体检完成',
    toastDetail: groups.length ? `共 ${groups.length} 组，已放入投喂页待确认。` : '当前知识库没有明显重复项。',
  };
}

export function duplicateGroupsSummary(groups: KnowledgeDuplicateGroup[]) {
  return groups.length
    ? `还有 ${groups.length} 组疑似重复资料待处理。`
    : '重复资料已处理完成。';
}

export function mergeKnowledgeDuplicateWorkflow(projectId: string | undefined, group: KnowledgeDuplicateGroup, targetId?: string) {
  return mergeKnowledgeDuplicateGroup(projectId, group.records, targetId);
}

export function keepKnowledgeDuplicateWorkflow(
  projectId: string | undefined,
  group: KnowledgeDuplicateGroup,
  record: KnowledgeRecord,
) {
  keepOnlyKnowledgeDuplicateRecord(projectId, group.records, record.id);
  return Math.max(0, group.records.length - 1);
}

export function syncSelectedCanvasNodeToKnowledge(projectId: string | undefined, selectedNode: CanvasNodeData | undefined) {
  if (!selectedNode) {
    return false;
  }
  syncCanvasNodeToKnowledge(projectId, selectedNode);
  return true;
}

export function syncCanvasGraphKnowledge(projectId: string | undefined, nodes: CanvasNodeData[], edges: CanvasEdgeData[]) {
  syncCanvasGraphToKnowledge(projectId, nodes, edges);
  return nodes.length;
}
