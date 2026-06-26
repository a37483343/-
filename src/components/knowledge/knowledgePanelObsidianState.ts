import type {
  KnowledgeRecord,
  ObsidianVaultSyncResult,
} from '../../knowledge/panel/knowledgePanelServices';
import { readStorage } from '../../utils/storage';

const OBSIDIAN_SYNC_OPTIONS_KEY = 'dark-ai-obsidian-sync-options-v1';
const OBSIDIAN_SYNC_HISTORY_KEY = 'dark-ai-obsidian-sync-history-v1';
const OBSIDIAN_AUTO_SYNC_KEY = 'dark-ai-obsidian-auto-sync-v1';

export const OBSIDIAN_SYNC_HISTORY_LIMIT = 8;
export const OBSIDIAN_AUTO_SYNC_INTERVAL_OPTIONS = [15, 30, 60] as const;

export interface ObsidianAutoSyncSettings {
  enabled: boolean;
  intervalMinutes: number;
}

export interface ObsidianSyncHistoryEntry {
  id: string;
  mode: 'manual' | 'auto';
  syncedAt: string;
  vaultName?: string;
  scannedFiles: number;
  skippedFiles: number;
  importedBlocks: number;
  createdRecords: number;
  updatedRecords: number;
  deletedRecords: number;
  unchangedRecords: number;
  error?: string;
}

export function obsidianSyncOptionsKey(projectId?: string) {
  return projectId ? `${OBSIDIAN_SYNC_OPTIONS_KEY}:${projectId}` : OBSIDIAN_SYNC_OPTIONS_KEY;
}

export function obsidianSyncHistoryKey(projectId?: string) {
  return projectId ? `${OBSIDIAN_SYNC_HISTORY_KEY}:${projectId}` : OBSIDIAN_SYNC_HISTORY_KEY;
}

export function obsidianAutoSyncKey(projectId?: string) {
  return projectId ? `${OBSIDIAN_AUTO_SYNC_KEY}:${projectId}` : OBSIDIAN_AUTO_SYNC_KEY;
}

export function readObsidianAutoSync(projectId?: string): ObsidianAutoSyncSettings {
  const stored = readStorage<Partial<ObsidianAutoSyncSettings>>(obsidianAutoSyncKey(projectId), {
    enabled: false,
    intervalMinutes: 30,
  });
  const intervalMinutes = Number(stored.intervalMinutes);
  return {
    enabled: stored.enabled === true,
    intervalMinutes: OBSIDIAN_AUTO_SYNC_INTERVAL_OPTIONS.includes(intervalMinutes as typeof OBSIDIAN_AUTO_SYNC_INTERVAL_OPTIONS[number])
      ? intervalMinutes
      : 30,
  };
}

export function obsidianSyncChangeCount(result: ObsidianVaultSyncResult) {
  return result.createdRecords + result.updatedRecords + result.deletedRecords;
}

export function obsidianSyncHistoryEntry(result: ObsidianVaultSyncResult, mode: 'manual' | 'auto'): ObsidianSyncHistoryEntry {
  return {
    id: `${mode}-${result.syncedAt}-${Math.random().toString(36).slice(2, 8)}`,
    mode,
    syncedAt: result.syncedAt,
    vaultName: result.vaultName ?? result.status.vaultName,
    scannedFiles: result.scannedFiles,
    skippedFiles: result.skippedFiles,
    importedBlocks: result.importedBlocks,
    createdRecords: result.createdRecords,
    updatedRecords: result.updatedRecords,
    deletedRecords: result.deletedRecords,
    unchangedRecords: result.unchangedRecords,
    error: result.error,
  };
}

export function parseCsvList(value: string) {
  return value
    .split(/[,，\n]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

export function listInputValue(value?: string[]) {
  return (value ?? []).join(', ');
}

export function obsidianSourceLabel(record: KnowledgeRecord) {
  if (record.metadata?.source !== 'obsidian') {
    return undefined;
  }
  return [
    record.metadata.vaultName ? `Obsidian:${record.metadata.vaultName}` : 'Obsidian',
    record.metadata.sourcePath,
    record.metadata.headingPath?.length ? `#${record.metadata.headingPath.join(' / ')}` : '',
  ].filter(Boolean).join(' ');
}
