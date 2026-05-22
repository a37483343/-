import { cleanIngestionText } from './knowledgeIngestion';
import type { KnowledgeIngestionItem, KnowledgeScope, KnowledgeType } from './types';

const SUPPORTED_EXTENSIONS = new Set(['txt', 'md', 'markdown', 'json', 'csv']);
const MAX_FILE_BYTES = 2 * 1024 * 1024;

export interface KnowledgeFileImportOptions {
  defaultType: KnowledgeType;
  defaultScope: KnowledgeScope;
  defaultTags?: string[];
}

export interface KnowledgeFileImportResult {
  fileName: string;
  item?: KnowledgeIngestionItem;
  error?: string;
}

function fileExtension(fileName: string) {
  return fileName.split('.').pop()?.trim().toLowerCase() ?? '';
}

function baseFileName(fileName: string) {
  return fileName.replace(/\.[^.]+$/, '').trim() || fileName;
}

function normalizeJsonText(value: string) {
  try {
    return JSON.stringify(JSON.parse(value), null, 2);
  } catch {
    return value;
  }
}

function normalizeFileText(fileName: string, value: string) {
  const extension = fileExtension(fileName);
  const text = extension === 'json' ? normalizeJsonText(value) : value;
  return cleanIngestionText(text);
}

export function isSupportedKnowledgeFile(fileName: string) {
  return SUPPORTED_EXTENSIONS.has(fileExtension(fileName));
}

export async function createKnowledgeItemFromFile(
  file: File,
  options: KnowledgeFileImportOptions,
): Promise<KnowledgeFileImportResult> {
  const extension = fileExtension(file.name);
  if (!SUPPORTED_EXTENSIONS.has(extension)) {
    return {
      fileName: file.name,
      error: '当前仅支持 txt / md / markdown / json / csv 文件。',
    };
  }

  if (file.size > MAX_FILE_BYTES) {
    return {
      fileName: file.name,
      error: '文件超过 2MB，请先拆分后再上传。',
    };
  }

  const content = normalizeFileText(file.name, await file.text());
  if (!content) {
    return {
      fileName: file.name,
      error: '文件内容为空。',
    };
  }

  return {
    fileName: file.name,
    item: {
      title: baseFileName(file.name).slice(0, 80),
      content,
      type: options.defaultType,
      scope: options.defaultScope,
      source: 'ingestion',
      tags: Array.from(new Set([
        'upload',
        extension === 'markdown' ? 'md' : extension,
        ...(options.defaultTags ?? []),
      ].filter(Boolean))),
      summary: `Imported from ${file.name}`,
    },
  };
}
