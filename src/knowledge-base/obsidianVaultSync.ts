import { listKnowledge, upsertKnowledge } from './knowledgeStore';
import type { KnowledgeRecord, KnowledgeType } from './types';

const OBSIDIAN_BINDING_DB_NAME = 'dark-ai-obsidian-vault-bindings';
const OBSIDIAN_BINDING_DB_VERSION = 1;
const OBSIDIAN_BINDING_STORE_NAME = 'bindings';
const GLOBAL_PROJECT_KEY = '__global__';
const DIRECTORY_PICKER_ID_PREFIX = 'obsidian-';
const DIRECTORY_PICKER_ID_MAX_LENGTH = 32;
const MAX_MARKDOWN_FILE_BYTES = 1024 * 1024;
const MIN_SECTION_CHARS = 200;
const MAX_SECTION_CHARS = 5000;

const DEFAULT_EXCLUDED_SEGMENTS = new Set([
  '.git',
  '.obsidian',
  '.trash',
  'archive',
  'archives',
  'attachment',
  'attachments',
  'asset',
  'assets',
  'template',
  'templates',
]);

type WritablePayload = string | Blob | BufferSource;

interface LocalWritableFileStream {
  write: (data: WritablePayload) => Promise<void>;
  close: () => Promise<void>;
}

interface LocalFileHandle {
  kind?: 'file';
  name: string;
  getFile: () => Promise<File>;
  createWritable?: () => Promise<LocalWritableFileStream>;
}

interface LocalDirectoryHandle {
  kind?: 'directory';
  name: string;
  entries?: () => AsyncIterableIterator<[string, LocalDirectoryHandle | LocalFileHandle]>;
  values?: () => AsyncIterableIterator<LocalDirectoryHandle | LocalFileHandle>;
  queryPermission?: (descriptor?: { mode?: 'read' | 'readwrite' }) => Promise<PermissionState>;
  requestPermission?: (descriptor?: { mode?: 'read' | 'readwrite' }) => Promise<PermissionState>;
}

interface LocalWindowWithFilePicker extends Window {
  showDirectoryPicker?: (options?: {
    id?: string;
    mode?: 'read' | 'readwrite';
    startIn?: string | LocalDirectoryHandle;
  }) => Promise<LocalDirectoryHandle>;
}

interface StoredObsidianVaultBinding {
  projectKey: string;
  handle: LocalDirectoryHandle;
  vaultId: string;
  vaultName: string;
  updatedAt: string;
}

interface ObsidianMarkdownFile {
  path: string;
  name: string;
  file: File;
  content: string;
}

interface ObsidianFrontmatter {
  tags: string[];
  aliases: string[];
  rest: Record<string, string | string[] | boolean | number>;
}

interface ObsidianSection {
  title: string;
  headingPath: string[];
  content: string;
  blockIndex: number;
}

export interface ObsidianVaultBindingStatus {
  supported: boolean;
  bound: boolean;
  vaultId?: string;
  vaultName?: string;
  directoryName?: string;
  permission?: PermissionState;
  updatedAt?: string;
  error?: string;
}

export interface ObsidianVaultSyncOptions {
  includeFolders?: string[];
  excludeFolders?: string[];
  requiredTags?: string[];
  excludedTags?: string[];
  maxFileBytes?: number;
  dryRun?: boolean;
}

export interface ObsidianVaultSyncResult {
  status: ObsidianVaultBindingStatus;
  scannedFiles: number;
  skippedFiles: number;
  importedBlocks: number;
  createdRecords: number;
  updatedRecords: number;
  deletedRecords: number;
  unchangedRecords: number;
  vaultName?: string;
  syncedAt: string;
  error?: string;
  dryRun?: boolean;
}

function projectKey(projectId?: string) {
  return projectId?.trim() || GLOBAL_PROJECT_KEY;
}

function shortHash(value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function directoryPickerId(projectId?: string) {
  return `${DIRECTORY_PICKER_ID_PREFIX}${shortHash(projectKey(projectId))}`.slice(0, DIRECTORY_PICKER_ID_MAX_LENGTH);
}

function windowWithFilePicker() {
  if (typeof window === 'undefined') {
    return undefined;
  }
  return window as LocalWindowWithFilePicker;
}

function isFileSystemAccessSupported() {
  return Boolean(windowWithFilePicker()?.showDirectoryPicker && typeof indexedDB !== 'undefined');
}

function requestToPromise<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed.'));
  });
}

function openBindingDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(OBSIDIAN_BINDING_DB_NAME, OBSIDIAN_BINDING_DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(OBSIDIAN_BINDING_STORE_NAME)) {
        db.createObjectStore(OBSIDIAN_BINDING_STORE_NAME, { keyPath: 'projectKey' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Unable to open Obsidian binding database.'));
  });
}

async function readStoredVault(projectId?: string) {
  if (!isFileSystemAccessSupported()) {
    return undefined;
  }

  const db = await openBindingDatabase();
  try {
    const transaction = db.transaction(OBSIDIAN_BINDING_STORE_NAME, 'readonly');
    const store = transaction.objectStore(OBSIDIAN_BINDING_STORE_NAME);
    return await requestToPromise<StoredObsidianVaultBinding | undefined>(store.get(projectKey(projectId)));
  } finally {
    db.close();
  }
}

async function writeStoredVault(projectId: string | undefined, handle: LocalDirectoryHandle) {
  const now = new Date().toISOString();
  const binding: StoredObsidianVaultBinding = {
    projectKey: projectKey(projectId),
    handle,
    vaultId: `vault-${shortHash(`${handle.name}:${projectKey(projectId)}`)}`,
    vaultName: handle.name,
    updatedAt: now,
  };
  const db = await openBindingDatabase();
  try {
    const transaction = db.transaction(OBSIDIAN_BINDING_STORE_NAME, 'readwrite');
    const store = transaction.objectStore(OBSIDIAN_BINDING_STORE_NAME);
    await requestToPromise(store.put(binding));
  } finally {
    db.close();
  }
  return binding;
}

async function queryDirectoryPermission(handle: LocalDirectoryHandle): Promise<PermissionState> {
  if (!handle.queryPermission) {
    return 'granted';
  }
  return handle.queryPermission({ mode: 'read' });
}

async function ensureDirectoryPermission(handle: LocalDirectoryHandle): Promise<PermissionState> {
  let permission = await queryDirectoryPermission(handle);
  if (permission !== 'granted' && handle.requestPermission) {
    permission = await handle.requestPermission({ mode: 'read' });
  }
  return permission;
}

function normalizePath(path: string) {
  return path.replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/{2,}/g, '/');
}

function pathSegments(path: string) {
  return normalizePath(path).split('/').filter(Boolean);
}

function normalizeFilterPath(value: string) {
  return normalizePath(value).toLowerCase().replace(/\/+$/, '');
}

function parseFilterList(value?: string[]) {
  return (value ?? [])
    .map(normalizeFilterPath)
    .filter(Boolean);
}

function shouldScanDirectory(path: string, options: ObsidianVaultSyncOptions) {
  const segments = pathSegments(path).map((segment) => segment.toLowerCase());
  if (segments.some((segment) => DEFAULT_EXCLUDED_SEGMENTS.has(segment))) {
    return false;
  }

  const excludeFolders = parseFilterList(options.excludeFolders);
  const normalizedPath = normalizeFilterPath(path);
  if (excludeFolders.some((folder) => normalizedPath === folder || normalizedPath.startsWith(`${folder}/`))) {
    return false;
  }
  return true;
}

function shouldIncludeMarkdownPath(path: string, options: ObsidianVaultSyncOptions) {
  const normalizedPath = normalizeFilterPath(path);
  if (!normalizedPath.endsWith('.md') && !normalizedPath.endsWith('.markdown')) {
    return false;
  }

  const includeFolders = parseFilterList(options.includeFolders);
  if (includeFolders.length && !includeFolders.some((folder) => normalizedPath === folder || normalizedPath.startsWith(`${folder}/`))) {
    return false;
  }
  return shouldScanDirectory(pathSegments(path).slice(0, -1).join('/'), options);
}

async function directoryEntries(directory: LocalDirectoryHandle) {
  if (directory.entries) {
    const entries: Array<[string, LocalDirectoryHandle | LocalFileHandle]> = [];
    for await (const entry of directory.entries()) {
      entries.push(entry);
    }
    return entries;
  }

  if (directory.values) {
    const entries: Array<[string, LocalDirectoryHandle | LocalFileHandle]> = [];
    for await (const handle of directory.values()) {
      entries.push([handle.name, handle]);
    }
    return entries;
  }

  throw new Error('Current browser cannot enumerate this folder.');
}

async function scanMarkdownFiles(
  directory: LocalDirectoryHandle,
  options: ObsidianVaultSyncOptions,
  parentPath = '',
): Promise<{ files: ObsidianMarkdownFile[]; skippedFiles: number }> {
  const entries = await directoryEntries(directory);
  const files: ObsidianMarkdownFile[] = [];
  let skippedFiles = 0;
  const maxFileBytes = options.maxFileBytes ?? MAX_MARKDOWN_FILE_BYTES;

  for (const [name, handle] of entries) {
    const childPath = normalizePath(parentPath ? `${parentPath}/${name}` : name);
    if (handle.kind === 'directory') {
      if (!shouldScanDirectory(childPath, options)) {
        continue;
      }
      const result = await scanMarkdownFiles(handle as LocalDirectoryHandle, options, childPath);
      files.push(...result.files);
      skippedFiles += result.skippedFiles;
      continue;
    }

    if (!shouldIncludeMarkdownPath(childPath, options)) {
      skippedFiles += 1;
      continue;
    }

    const file = await (handle as LocalFileHandle).getFile();
    if (file.size > maxFileBytes) {
      skippedFiles += 1;
      continue;
    }
    files.push({
      path: childPath,
      name: file.name || name,
      file,
      content: await file.text(),
    });
  }

  return { files, skippedFiles };
}

function normalizeText(value: string) {
  return value
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{4,}/g, '\n\n\n')
    .trim();
}

function normalizeComparable(value: string) {
  return normalizeText(value)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '');
}

function hashString(value: string) {
  let hash = 5381;
  for (let index = 0; index < value.length; index += 1) {
    hash = ((hash << 5) + hash) ^ value.charCodeAt(index);
  }
  return `h${(hash >>> 0).toString(16)}`;
}

function markdownBaseName(fileName: string) {
  return fileName.replace(/\.(?:md|markdown)$/i, '').trim() || fileName;
}

function parseScalar(value: string): string | boolean | number {
  const trimmed = value.trim();
  if (trimmed === 'true') {
    return true;
  }
  if (trimmed === 'false') {
    return false;
  }
  if (/^-?\d+(?:\.\d+)?$/.test(trimmed)) {
    return Number(trimmed);
  }
  return trimmed.replace(/^['"]|['"]$/g, '');
}

function parseArrayValue(value: string) {
  const trimmed = value.trim();
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    return trimmed
      .slice(1, -1)
      .split(',')
      .map((item) => String(parseScalar(item)).trim())
      .filter(Boolean);
  }
  return [String(parseScalar(trimmed)).trim()].filter(Boolean);
}

function parseFrontmatter(content: string): { frontmatter: ObsidianFrontmatter; body: string } {
  const match = content.match(/^---\n([\s\S]*?)\n---\n?/);
  if (!match) {
    return { frontmatter: { tags: [], aliases: [], rest: {} }, body: content };
  }

  const frontmatter: ObsidianFrontmatter = { tags: [], aliases: [], rest: {} };
  const lines = match[1].split('\n');
  let activeArrayKey: string | undefined;
  const arrayValues = new Map<string, string[]>();

  for (const line of lines) {
    const arrayItem = line.match(/^\s*-\s+(.+)$/);
    if (arrayItem && activeArrayKey) {
      arrayValues.set(activeArrayKey, [...(arrayValues.get(activeArrayKey) ?? []), String(parseScalar(arrayItem[1]))]);
      continue;
    }

    const pair = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (!pair) {
      activeArrayKey = undefined;
      continue;
    }

    const key = pair[1].trim();
    const value = pair[2].trim();
    activeArrayKey = value ? undefined : key;
    if (!value) {
      arrayValues.set(key, []);
      continue;
    }

    frontmatter.rest[key] = value.startsWith('[') ? parseArrayValue(value) : parseScalar(value);
  }

  arrayValues.forEach((value, key) => {
    frontmatter.rest[key] = value;
  });

  const tagsValue = frontmatter.rest.tags ?? frontmatter.rest.tag;
  const aliasesValue = frontmatter.rest.aliases ?? frontmatter.rest.alias;
  frontmatter.tags = normalizeTags(Array.isArray(tagsValue) ? tagsValue.map(String) : typeof tagsValue === 'string' ? parseArrayValue(tagsValue) : []);
  frontmatter.aliases = normalizeTags(Array.isArray(aliasesValue) ? aliasesValue.map(String) : typeof aliasesValue === 'string' ? parseArrayValue(aliasesValue) : []);

  return {
    frontmatter,
    body: content.slice(match[0].length),
  };
}

function normalizeTags(tags: string[]) {
  return Array.from(new Set(tags
    .flatMap((tag) => tag.split(/[,\s]+/))
    .map((tag) => tag.trim().replace(/^#/, ''))
    .filter(Boolean)));
}

function extractInlineTags(content: string) {
  const tags = new Set<string>();
  const matches = content.matchAll(/(^|[\s([{])#([\p{L}\p{N}/_-]{2,})/gu);
  for (const match of matches) {
    tags.add(match[2].trim());
  }
  return Array.from(tags);
}

function extractWikilinks(content: string) {
  const links = new Set<string>();
  const matches = content.matchAll(/\[\[([^\]\n]+)\]\]/g);
  for (const match of matches) {
    const target = match[1].split('|')[0].split('#')[0].trim();
    if (target) {
      links.add(target);
    }
  }
  return Array.from(links);
}

function splitLargeSection(section: ObsidianSection) {
  if (section.content.length <= MAX_SECTION_CHARS) {
    return [section];
  }

  const chunks: ObsidianSection[] = [];
  let current = '';
  let index = 0;
  const paragraphs = section.content.split(/\n{2,}/).map((item) => item.trim()).filter(Boolean);

  for (const paragraph of paragraphs) {
    const candidate = current ? `${current}\n\n${paragraph}` : paragraph;
    if (candidate.length <= MAX_SECTION_CHARS) {
      current = candidate;
      continue;
    }
    if (current) {
      chunks.push({
        ...section,
        title: chunks.length ? `${section.title} (${chunks.length + 1})` : section.title,
        content: current,
        blockIndex: section.blockIndex + index,
      });
      index += 1;
    }
    current = paragraph;
  }

  if (current) {
    chunks.push({
      ...section,
      title: chunks.length ? `${section.title} (${chunks.length + 1})` : section.title,
      content: current,
      blockIndex: section.blockIndex + index,
    });
  }

  return chunks.length ? chunks : [section];
}

function parseMarkdownSections(file: ObsidianMarkdownFile) {
  const { frontmatter, body } = parseFrontmatter(file.content);
  const normalizedBody = normalizeText(body);
  const lines = normalizedBody.split('\n');
  const sections: ObsidianSection[] = [];
  const headingStack: string[] = [];
  let currentTitle = markdownBaseName(file.name);
  let currentPath = [currentTitle];
  let currentContent: string[] = [];

  function flush() {
    const content = normalizeText(currentContent.join('\n'));
    if (!content) {
      return;
    }
    if (content.length < MIN_SECTION_CHARS && sections.length) {
      const previous = sections[sections.length - 1];
      sections[sections.length - 1] = {
        ...previous,
        content: normalizeText(`${previous.content}\n\n${content}`),
      };
      return;
    }
    sections.push({
      title: currentTitle,
      headingPath: currentPath,
      content,
      blockIndex: sections.length,
    });
  }

  for (const line of lines) {
    const heading = line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (heading) {
      flush();
      const level = heading[1].length;
      const title = heading[2].trim();
      headingStack.splice(level - 1);
      headingStack[level - 1] = title;
      currentTitle = title;
      currentPath = headingStack.filter(Boolean);
      currentContent = [];
      continue;
    }
    currentContent.push(line);
  }
  flush();

  if (!sections.length && normalizedBody) {
    sections.push({
      title: markdownBaseName(file.name),
      headingPath: [markdownBaseName(file.name)],
      content: normalizedBody,
      blockIndex: 0,
    });
  }

  const obsidianTags = normalizeTags([...frontmatter.tags, ...extractInlineTags(file.content)]);
  const wikilinks = extractWikilinks(file.content);
  return {
    frontmatter,
    obsidianTags,
    wikilinks,
    sections: sections.flatMap(splitLargeSection),
  };
}

function matchesTagFilters(tags: string[], options: ObsidianVaultSyncOptions) {
  const normalized = new Set(tags.map((tag) => tag.toLowerCase()));
  const requiredTags = normalizeTags(options.requiredTags ?? []).map((tag) => tag.toLowerCase());
  const excludedTags = normalizeTags(options.excludedTags ?? []).map((tag) => tag.toLowerCase());
  if (requiredTags.length && !requiredTags.some((tag) => normalized.has(tag))) {
    return false;
  }
  if (excludedTags.some((tag) => normalized.has(tag))) {
    return false;
  }
  return true;
}

function recordId(vaultId: string, filePath: string, headingPath: string[], blockIndex: number) {
  return `obsidian-${shortHash(`${vaultId}\n${filePath}\n${headingPath.join('/')}\n${blockIndex}`)}`;
}

function recordTitle(fileName: string, headingPath: string[]) {
  const baseName = markdownBaseName(fileName);
  const path = headingPath.length ? headingPath : [baseName];
  return path[0] === baseName && path.length === 1
    ? baseName
    : `${baseName} / ${path.join(' / ')}`;
}

function includesAnyNormalized(value: string, terms: string[]) {
  const normalized = value.toLowerCase();
  return terms.some((term) => normalized.includes(term));
}

function classifyObsidianRecord(input: {
  filePath: string;
  title: string;
  content: string;
  tags: string[];
}): { type: KnowledgeType; tags: string[] } {
  const haystack = [
    input.filePath,
    input.title,
    input.content.slice(0, 1200),
    input.tags.join(' '),
  ].join('\n').toLowerCase();
  const tags = new Set<string>();
  let type: KnowledgeType = 'project-context';

  if (includesAnyNormalized(haystack, ['prompt', '提示词', '模板', 'template', 'workflow', '流程', '元指令'])) {
    type = includesAnyNormalized(haystack, ['workflow', '流程']) ? 'workflow-template' : 'prompt-template';
    tags.add('category:prompt-workflow');
    tags.add('prompt');
  } else if (includesAnyNormalized(haystack, ['角色', '人物', 'character', '主角', '配角', '场景', 'scene'])) {
    type = 'role';
    tags.add('category:role-scene');
    tags.add('role');
  } else if (includesAnyNormalized(haystack, ['分镜', '镜头', 'storyboard', 'shot', '运镜', '景别', '导演'])) {
    type = 'storyboard-rule';
    tags.add('category:director-storyboard');
    tags.add('storyboard');
  } else if (includesAnyNormalized(haystack, ['素材', '图片', 'image', 'visual', '视觉', '参考图', '贴图', 'asset'])) {
    type = 'asset-info';
    tags.add('category:visual-asset');
    tags.add('asset');
  } else {
    tags.add('category:project');
  }

  if (includesAnyNormalized(haystack, ['电商', '商品', '产品图', '海报', '详情页', 'ecommerce', 'product'])) {
    tags.add('domain:ecommerce-image');
  }
  if (includesAnyNormalized(haystack, ['视频', 'aigc video', '短片', '动画', '镜头', 'video'])) {
    tags.add('domain:aigc-video');
  }

  if (includesAnyNormalized(haystack, ['禁忌', '避免', '不要', 'negative', 'avoid'])) {
    tags.add('avoid-rule');
  }
  if (includesAnyNormalized(haystack, ['案例', '优秀', 'accepted', 'best practice'])) {
    tags.add('accepted-case');
  }

  return { type, tags: Array.from(tags) };
}

function createRecord(input: {
  binding: StoredObsidianVaultBinding;
  file: ObsidianMarkdownFile;
  section: ObsidianSection;
  frontmatter: ObsidianFrontmatter;
  obsidianTags: string[];
  wikilinks: string[];
  syncedAt: string;
}): KnowledgeRecord {
  const title = recordTitle(input.file.name, input.section.headingPath);
  const sourceHash = hashString(normalizeComparable(`${input.file.path}\n${input.section.headingPath.join('/')}\n${input.section.content}`));
  const id = recordId(input.binding.vaultId, input.file.path, input.section.headingPath, input.section.blockIndex);
  const classification = classifyObsidianRecord({
    filePath: input.file.path,
    title,
    content: input.section.content,
    tags: input.obsidianTags,
  });
  const tags = Array.from(new Set([
    'obsidian',
    `vault:${input.binding.vaultName}`,
    ...classification.tags,
    ...input.obsidianTags,
    ...input.obsidianTags.map((tag) => `obsidian:${tag}`),
    ...pathSegments(input.file.path).slice(0, -1).map((segment) => `folder:${segment}`),
    ...input.wikilinks.slice(0, 12).map((link) => `link:${link}`),
  ]));
  const createdAt = new Date(input.file.file.lastModified || Date.now()).toISOString();
  return {
    id,
    type: classification.type,
    title,
    content: input.section.content,
    tags,
    summary: `${input.file.path}${input.section.headingPath.length ? `#${input.section.headingPath.join(' / ')}` : ''}`,
    relatedNodeIds: [],
    createdAt,
    updatedAt: input.syncedAt,
    metadata: {
      source: 'obsidian',
      scope: 'project',
      modality: 'text',
      vaultId: input.binding.vaultId,
      vaultName: input.binding.vaultName,
      sourcePath: input.file.path,
      fileName: input.file.name,
      fileMtime: input.file.file.lastModified,
      fileSize: input.file.file.size,
      headingPath: input.section.headingPath,
      blockIndex: input.section.blockIndex,
      obsidianTags: input.obsidianTags,
      wikilinks: input.wikilinks,
      aliases: input.frontmatter.aliases.length ? input.frontmatter.aliases : [title],
      usageContexts: [
        input.file.path,
        input.section.headingPath.join(' / '),
        ...input.wikilinks.slice(0, 8),
      ].filter(Boolean),
      sourceHash,
      fingerprint: hashString(normalizeComparable(`${title}\n${input.section.content}`)),
      lastIngestedAt: input.syncedAt,
    },
  };
}

export async function readObsidianVaultBindingStatus(projectId?: string): Promise<ObsidianVaultBindingStatus> {
  if (!isFileSystemAccessSupported()) {
    return {
      supported: false,
      bound: false,
      error: 'Current browser does not support Obsidian vault folder binding.',
    };
  }

  try {
    const binding = await readStoredVault(projectId);
    if (!binding) {
      return { supported: true, bound: false, permission: 'prompt' };
    }
    const permission = await queryDirectoryPermission(binding.handle);
    return {
      supported: true,
      bound: true,
      vaultId: binding.vaultId,
      vaultName: binding.vaultName,
      directoryName: binding.handle.name,
      permission,
      updatedAt: binding.updatedAt,
    };
  } catch (error) {
    return {
      supported: true,
      bound: false,
      error: error instanceof Error ? error.message : 'Unable to read Obsidian vault binding.',
    };
  }
}

export async function bindObsidianVaultFolder(projectId?: string): Promise<ObsidianVaultBindingStatus> {
  const picker = windowWithFilePicker()?.showDirectoryPicker;
  if (!picker) {
    throw new Error('Current browser does not support folder binding.');
  }

  const handle = await picker({
    id: directoryPickerId(projectId),
    mode: 'read',
  });
  const permission = await ensureDirectoryPermission(handle);
  if (permission !== 'granted') {
    throw new Error('Folder read permission was not granted.');
  }

  const binding = await writeStoredVault(projectId, handle);
  return {
    supported: true,
    bound: true,
    vaultId: binding.vaultId,
    vaultName: binding.vaultName,
    directoryName: handle.name,
    permission,
    updatedAt: binding.updatedAt,
  };
}

export async function syncObsidianVaultToKnowledge(
  projectId: string | undefined,
  options: ObsidianVaultSyncOptions = {},
): Promise<ObsidianVaultSyncResult> {
  const syncedAt = new Date().toISOString();
  const binding = await readStoredVault(projectId);
  if (!binding) {
    return {
      status: { supported: isFileSystemAccessSupported(), bound: false, permission: 'prompt' },
      scannedFiles: 0,
      skippedFiles: 0,
      importedBlocks: 0,
      createdRecords: 0,
      updatedRecords: 0,
      deletedRecords: 0,
      unchangedRecords: 0,
      syncedAt,
      error: 'No Obsidian vault folder is bound.',
      dryRun: Boolean(options.dryRun),
    };
  }

  const permission = await ensureDirectoryPermission(binding.handle);
  const status: ObsidianVaultBindingStatus = {
    supported: true,
    bound: true,
    vaultId: binding.vaultId,
    vaultName: binding.vaultName,
    directoryName: binding.handle.name,
    permission,
    updatedAt: binding.updatedAt,
  };
  if (permission !== 'granted') {
    return {
      status,
      scannedFiles: 0,
      skippedFiles: 0,
      importedBlocks: 0,
      createdRecords: 0,
      updatedRecords: 0,
      deletedRecords: 0,
      unchangedRecords: 0,
      vaultName: binding.vaultName,
      syncedAt,
      error: 'Obsidian vault permission is not granted.',
      dryRun: Boolean(options.dryRun),
    };
  }

  const existingRecords = listKnowledge(projectId);
  const existingById = new Map(existingRecords.map((record) => [record.id, record]));
  const existingObsidianIds = new Set(existingRecords
    .filter((record) => (
      record.metadata?.source === 'obsidian' &&
      record.metadata.vaultId === binding.vaultId
    ))
    .map((record) => record.id));

  const scan = await scanMarkdownFiles(binding.handle, options);
  let importedBlocks = 0;
  let createdRecords = 0;
  let updatedRecords = 0;
  let unchangedRecords = 0;
  const syncedIds = new Set<string>();

  for (const file of scan.files) {
    const parsed = parseMarkdownSections(file);
    if (!matchesTagFilters(parsed.obsidianTags, options)) {
      continue;
    }

    for (const section of parsed.sections) {
      const nextRecord = createRecord({
        binding,
        file,
        section,
        frontmatter: parsed.frontmatter,
        obsidianTags: parsed.obsidianTags,
        wikilinks: parsed.wikilinks,
        syncedAt,
      });
      importedBlocks += 1;
      syncedIds.add(nextRecord.id);
      const existing = existingById.get(nextRecord.id);
      if (!existing) {
        if (!options.dryRun) {
          upsertKnowledge(nextRecord, projectId);
        }
        createdRecords += 1;
        continue;
      }
      if (
        existing.metadata?.sourceHash === nextRecord.metadata?.sourceHash &&
        existing.metadata?.fileMtime === nextRecord.metadata?.fileMtime &&
        existing.metadata?.fileSize === nextRecord.metadata?.fileSize
      ) {
        unchangedRecords += 1;
        continue;
      }
      if (!options.dryRun) {
        upsertKnowledge({
          ...nextRecord,
          createdAt: existing.createdAt,
        }, projectId);
      }
      updatedRecords += 1;
    }
  }

  let deletedRecords = 0;
  existingObsidianIds.forEach((id) => {
    if (syncedIds.has(id)) {
      return;
    }
    const existing = existingById.get(id);
    if (!existing || existing.metadata?.obsidianDeleted) {
      return;
    }
    if (!options.dryRun) {
      upsertKnowledge({
        ...existing,
        tags: Array.from(new Set([...existing.tags, 'obsidian:deleted'])),
        metadata: {
          ...existing.metadata,
          obsidianDeleted: true,
          deletedAt: syncedAt,
          lastIngestedAt: syncedAt,
        },
      }, projectId);
    }
    deletedRecords += 1;
  });

  return {
    status,
    scannedFiles: scan.files.length,
    skippedFiles: scan.skippedFiles,
    importedBlocks,
    createdRecords,
    updatedRecords,
    deletedRecords,
    unchangedRecords,
    vaultName: binding.vaultName,
    syncedAt,
    dryRun: Boolean(options.dryRun),
  };
}
