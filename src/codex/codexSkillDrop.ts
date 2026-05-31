import type { CodexSkillImportArchive, CodexSkillImportFile } from '../services/codexSidecar';

export const CODEX_SKILL_DROP_EVENT = 'canvas-codex-skill-drop';

export interface CodexSkillDropDetail {
  files: CodexSkillImportFile[];
  archive?: CodexSkillImportArchive;
  error?: string;
  source: 'canvas' | 'panel';
}

interface FileSystemEntryLike {
  name: string;
  fullPath?: string;
  isFile: boolean;
  isDirectory: boolean;
}

interface FileSystemFileEntryLike extends FileSystemEntryLike {
  file: (success: (file: File) => void, error?: (error: unknown) => void) => void;
}

interface FileSystemDirectoryEntryLike extends FileSystemEntryLike {
  createReader: () => {
    readEntries: (success: (entries: FileSystemEntryLike[]) => void, error?: (error: unknown) => void) => void;
  };
}

interface DataTransferItemWithEntry extends Omit<DataTransferItem, 'webkitGetAsEntry'> {
  webkitGetAsEntry?: () => FileSystemEntryLike | null;
}

interface DroppedFile {
  file: File;
  relativePath: string;
}

const TEXT_EXTENSIONS = new Set([
  '',
  '.md',
  '.txt',
  '.json',
  '.toml',
  '.yaml',
  '.yml',
  '.js',
  '.jsx',
  '.ts',
  '.tsx',
  '.mjs',
  '.cjs',
  '.py',
  '.ps1',
  '.sh',
  '.bat',
  '.cmd',
  '.html',
  '.css',
]);

function extensionForPath(filePath: string) {
  const match = filePath.toLowerCase().match(/\.[^.\\/]+$/);
  return match?.[0] ?? '';
}

function normalizeRelativePath(path: string) {
  return path
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .split('/')
    .filter(Boolean)
    .join('/');
}

function fileFromEntry(entry: FileSystemFileEntryLike) {
  return new Promise<File>((resolve, reject) => {
    entry.file(resolve, reject);
  });
}

function readDirectoryEntries(entry: FileSystemDirectoryEntryLike) {
  const reader = entry.createReader();
  const entries: FileSystemEntryLike[] = [];
  return new Promise<FileSystemEntryLike[]>((resolve, reject) => {
    function readNext() {
      reader.readEntries((batch) => {
        if (!batch.length) {
          resolve(entries);
          return;
        }
        entries.push(...batch);
        readNext();
      }, reject);
    }
    readNext();
  });
}

async function collectEntryFiles(entry: FileSystemEntryLike, rootPath = ''): Promise<DroppedFile[]> {
  const entryPath = normalizeRelativePath(`${rootPath}/${entry.name}`);
  if (entry.isFile) {
    const file = await fileFromEntry(entry as FileSystemFileEntryLike);
    return [{ file, relativePath: entryPath }];
  }
  if (!entry.isDirectory) {
    return [];
  }
  const children = await readDirectoryEntries(entry as FileSystemDirectoryEntryLike);
  const nested = await Promise.all(children.map((child) => collectEntryFiles(child, entryPath)));
  return nested.flat();
}

function hasSkillFile(files: DroppedFile[]) {
  return files.some((file) => normalizeRelativePath(file.relativePath).split('/').at(-1) === 'SKILL.md');
}

function hasZip(files: DroppedFile[]) {
  return files.some((file) => /\.zip$/i.test(file.file.name) || /\.zip$/i.test(file.relativePath));
}

function fileToBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const value = String(reader.result || '');
      resolve(value.includes(',') ? value.split(',').pop() || '' : value);
    };
    reader.onerror = () => reject(reader.error ?? new Error('Cannot read zip file.'));
    reader.readAsDataURL(file);
  });
}

export async function collectCodexSkillImportFiles(dataTransfer: DataTransfer) {
  const droppedFiles: DroppedFile[] = [];
  const items = Array.from(dataTransfer.items ?? []) as DataTransferItemWithEntry[];

  for (const item of items) {
    const entry = item.webkitGetAsEntry?.();
    if (entry) {
      droppedFiles.push(...await collectEntryFiles(entry));
    }
  }

  if (!droppedFiles.length) {
    droppedFiles.push(...Array.from(dataTransfer.files ?? []).map((file) => ({
      file,
      relativePath: normalizeRelativePath(file.webkitRelativePath || file.name),
    })));
  }

  if (!droppedFiles.length) {
    return { files: [] as CodexSkillImportFile[] };
  }
  if (hasZip(droppedFiles)) {
    const zip = droppedFiles.find((file) => /\.zip$/i.test(file.file.name) || /\.zip$/i.test(file.relativePath));
    if (zip) {
      return {
        files: [] as CodexSkillImportFile[],
        archive: {
          name: zip.file.name || zip.relativePath || 'skill.zip',
          dataBase64: await fileToBase64(zip.file),
        },
      };
    }
    return {
      files: [] as CodexSkillImportFile[],
      error: '无法读取 zip 文件。',
    };
  }
  if (!hasSkillFile(droppedFiles)) {
    return { files: [] as CodexSkillImportFile[] };
  }

  const files: CodexSkillImportFile[] = [];
  for (const dropped of droppedFiles.slice(0, 160)) {
    const relativePath = normalizeRelativePath(dropped.relativePath);
    const ext = extensionForPath(relativePath);
    if (!TEXT_EXTENSIONS.has(ext)) {
      continue;
    }
    files.push({
      relativePath,
      content: await dropped.file.text(),
    });
  }
  return { files };
}

export function dispatchCodexSkillDrop(detail: CodexSkillDropDetail) {
  window.dispatchEvent(new CustomEvent<CodexSkillDropDetail>(CODEX_SKILL_DROP_EVENT, { detail }));
}
