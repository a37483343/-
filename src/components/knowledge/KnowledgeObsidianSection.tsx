import { BookOpen, FolderOpen, Link, RefreshCw, Search } from 'lucide-react';
import type {
  ObsidianVaultBindingStatus,
  ObsidianVaultSyncOptions,
  ObsidianVaultSyncResult,
} from '../../knowledge/panel/knowledgePanelServices';
import { GlassButton } from '../ui/GlassButton';
import {
  OBSIDIAN_AUTO_SYNC_INTERVAL_OPTIONS,
  OBSIDIAN_SYNC_HISTORY_LIMIT,
  listInputValue,
  parseCsvList,
  type ObsidianAutoSyncSettings,
  type ObsidianSyncHistoryEntry,
} from './knowledgePanelObsidianState';

interface KnowledgeObsidianSectionProps {
  obsidianStatus?: ObsidianVaultBindingStatus;
  obsidianBusy: boolean;
  obsidianRecordCount: number;
  deletedObsidianRecordCount: number;
  obsidianAutoSync: ObsidianAutoSyncSettings;
  obsidianOptions: ObsidianVaultSyncOptions;
  obsidianPreviewResult?: ObsidianVaultSyncResult;
  obsidianSyncResult?: ObsidianVaultSyncResult;
  obsidianSyncHistory: ObsidianSyncHistoryEntry[];
  onBindVault: () => void | Promise<void>;
  onUpdateAutoSync: (patch: Partial<ObsidianAutoSyncSettings>) => void;
  onUpdateOptions: (patch: Partial<ObsidianVaultSyncOptions>) => void;
  onPreviewSync: () => void | Promise<void>;
  onSyncVault: () => void | Promise<void>;
  onOpenList: () => void;
  onClearHistory: () => void;
}

export function KnowledgeObsidianSection({
  obsidianStatus,
  obsidianBusy,
  obsidianRecordCount,
  deletedObsidianRecordCount,
  obsidianAutoSync,
  obsidianOptions,
  obsidianPreviewResult,
  obsidianSyncResult,
  obsidianSyncHistory,
  onBindVault,
  onUpdateAutoSync,
  onUpdateOptions,
  onPreviewSync,
  onSyncVault,
  onOpenList,
  onClearHistory,
}: KnowledgeObsidianSectionProps) {
  return (
            <div className="knowledge-module-scroll knowledge-ingestion-box">
              <div className={`knowledge-file-upload ${obsidianStatus?.bound ? 'is-dragging' : ''}`}>
                <div>
                  <Link size={15} />
                  <span>
                    <strong>{obsidianStatus?.bound ? obsidianStatus.vaultName ?? obsidianStatus.directoryName ?? 'Obsidian vault' : '绑定 Obsidian vault'}</strong>
                    <small>
                      {obsidianStatus?.bound
                        ? `权限：${obsidianStatus.permission ?? 'unknown'} / 有效 ${obsidianRecordCount} 个知识块${deletedObsidianRecordCount ? ` / 已从 vault 删除 ${deletedObsidianRecordCount}` : ''}`
                        : obsidianStatus?.error ?? '选择一个 Obsidian vault 文件夹，将 Markdown 笔记同步进当前项目知识库。'}
                    </small>
                  </span>
                </div>
                <GlassButton className="compact-button" onClick={() => void onBindVault()} disabled={obsidianBusy}>
                  <FolderOpen size={14} /> {obsidianStatus?.bound ? '重新绑定' : '绑定 vault'}
                </GlassButton>
              </div>

              <div className="knowledge-obsidian-automation">
                <label className={`knowledge-obsidian-toggle ${obsidianAutoSync.enabled ? 'is-enabled' : ''}`}>
                  <input
                    type="checkbox"
                    checked={obsidianAutoSync.enabled}
                    disabled={!obsidianStatus?.bound || obsidianBusy}
                    onChange={(event) => onUpdateAutoSync({ enabled: event.target.checked })}
                  />
                  <span>
                    <strong>自动同步</strong>
                    <small>保持 vault 与项目知识库同步</small>
                  </span>
                </label>
                <label className="knowledge-obsidian-interval">
                  <span>间隔</span>
                  <select
                    value={obsidianAutoSync.intervalMinutes}
                    disabled={!obsidianAutoSync.enabled || obsidianBusy}
                    onChange={(event) => onUpdateAutoSync({ intervalMinutes: Number(event.target.value) })}
                  >
                    {OBSIDIAN_AUTO_SYNC_INTERVAL_OPTIONS.map((minutes) => (
                      <option key={minutes} value={minutes}>{minutes} 分钟</option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="knowledge-editor-row">
                <input
                  value={listInputValue(obsidianOptions.includeFolders)}
                  placeholder="包含文件夹，留空表示全库，例如 Projects, Notes"
                  onChange={(event) => onUpdateOptions({ includeFolders: parseCsvList(event.target.value) })}
                />
                <input
                  value={listInputValue(obsidianOptions.excludeFolders)}
                  placeholder="排除文件夹，例如 .obsidian, Templates, Archive"
                  onChange={(event) => onUpdateOptions({ excludeFolders: parseCsvList(event.target.value) })}
                />
              </div>
              <div className="knowledge-editor-row">
                <input
                  value={listInputValue(obsidianOptions.requiredTags)}
                  placeholder="只同步这些标签，留空表示不限，例如 canvas, 项目知识"
                  onChange={(event) => onUpdateOptions({ requiredTags: parseCsvList(event.target.value) })}
                />
                <input
                  value={listInputValue(obsidianOptions.excludedTags)}
                  placeholder="排除标签，例如 daily, private"
                  onChange={(event) => onUpdateOptions({ excludedTags: parseCsvList(event.target.value) })}
                />
              </div>

              <div className="knowledge-feed-actions">
                <GlassButton className="compact-button" onClick={() => void onPreviewSync()} disabled={obsidianBusy || !obsidianStatus?.bound}>
                  <Search size={14} /> {obsidianBusy ? '预检中' : '预检'}
                </GlassButton>
                <GlassButton className="compact-button" variant="primary" onClick={() => void onSyncVault()} disabled={obsidianBusy || !obsidianStatus?.bound}>
                  <RefreshCw size={14} /> {obsidianBusy ? '同步中' : '同步到项目知识库'}
                </GlassButton>
                <GlassButton className="compact-button" onClick={onOpenList}>
                  <BookOpen size={14} /> 查看知识列表
                </GlassButton>
              </div>

              {obsidianPreviewResult ? (
                <div className={`knowledge-classification-panel ${obsidianPreviewResult.error ? 'is-error' : 'is-ready'}`}>
                  <div className="knowledge-classification-header">
                    <div>
                      <strong>预检结果</strong>
                      <span>
                        {obsidianPreviewResult.dryRun ? '仅扫描，不写入知识库。' : '已计算变更。'}
                        {' '}
                        扫描 {obsidianPreviewResult.scannedFiles} 个文件 / 入库 {obsidianPreviewResult.importedBlocks} 个知识块 / 跳过 {obsidianPreviewResult.skippedFiles} 项
                      </span>
                    </div>
                    <Search size={14} />
                  </div>
                  <p>
                    预计新增 {obsidianPreviewResult.createdRecords}，更新 {obsidianPreviewResult.updatedRecords}，
                    删除 {obsidianPreviewResult.deletedRecords}，未变化 {obsidianPreviewResult.unchangedRecords}。
                  </p>
                  {obsidianPreviewResult.error ? <p>{obsidianPreviewResult.error}</p> : null}
                </div>
              ) : null}

              {obsidianSyncResult ? (
                <div className="knowledge-classification-panel">
                  <div className="knowledge-classification-header">
                    <div>
                      <strong>最近同步</strong>
                      <span>
                        扫描 {obsidianSyncResult.scannedFiles} 个文件 / 入库 {obsidianSyncResult.importedBlocks} 个知识块 / 跳过 {obsidianSyncResult.skippedFiles} 项
                      </span>
                    </div>
                    {obsidianBusy ? <RefreshCw className="is-spinning" size={14} /> : null}
                  </div>
                  <p>
                    新增 {obsidianSyncResult.createdRecords}，更新 {obsidianSyncResult.updatedRecords}，
                    删除 {obsidianSyncResult.deletedRecords}，未变化 {obsidianSyncResult.unchangedRecords}。
                  </p>
                  {obsidianSyncResult.error ? <p>{obsidianSyncResult.error}</p> : null}
                </div>
              ) : null}

              {obsidianSyncHistory.length ? (
                <div className="knowledge-sync-history">
                  <div className="knowledge-duplicate-header">
                    <div>
                      <strong>同步历史</strong>
                      <span>保留最近 {OBSIDIAN_SYNC_HISTORY_LIMIT} 次结果</span>
                    </div>
                    <button
                      type="button"
                      onClick={onClearHistory}
                    >
                      清空历史
                    </button>
                  </div>
                  <div className="knowledge-sync-history-list">
                    {obsidianSyncHistory.map((entry) => (
                      <article className={`knowledge-sync-history-item ${entry.error ? 'is-error' : ''}`} key={entry.id}>
                        <div>
                          <strong>{entry.mode === 'auto' ? '自动同步' : '手动同步'}</strong>
                          <small>{new Date(entry.syncedAt).toLocaleString()}</small>
                        </div>
                        <p>
                          {entry.vaultName ?? 'Obsidian vault'} / 扫描 {entry.scannedFiles} / 变更 {entry.createdRecords + entry.updatedRecords + entry.deletedRecords} /
                          预估 {entry.importedBlocks} 块
                        </p>
                        <small>
                          新增 {entry.createdRecords}，更新 {entry.updatedRecords}，删除 {entry.deletedRecords}，未变化 {entry.unchangedRecords}。
                        </small>
                        {entry.error ? <em>{entry.error}</em> : null}
                      </article>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
  );
}
