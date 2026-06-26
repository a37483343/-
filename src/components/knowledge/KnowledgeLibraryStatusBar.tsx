import { Download, FolderOpen, Save, Upload } from 'lucide-react';
import type {
  KnowledgeLibraryBindingStatus,
  KnowledgeLibrarySaveResult,
} from '../../knowledge/panel/knowledgePanelServices';
import { buildKnowledgeLibraryStatusText } from '../../knowledge/panel/knowledgePanelWorkflows';
import { GlassButton } from '../ui/GlassButton';

interface KnowledgeLibraryStatusBarProps {
  libraryStatus?: KnowledgeLibraryBindingStatus;
  librarySaveResult?: KnowledgeLibrarySaveResult;
  libraryBusy: boolean;
  onBindFolder: () => void;
  onExportJson: () => void;
  onImportJson: () => void;
  onSaveSnapshot: () => void;
}

export function KnowledgeLibraryStatusBar({
  libraryStatus,
  librarySaveResult,
  libraryBusy,
  onBindFolder,
  onExportJson,
  onImportJson,
  onSaveSnapshot,
}: KnowledgeLibraryStatusBarProps) {
  return (
    <div className={`knowledge-library-status ${libraryStatus?.bound ? 'is-ready' : ''} ${libraryStatus?.error || librarySaveResult?.status === 'error' ? 'is-error' : ''}`}>
      <div>
        <strong>项目资料库</strong>
        <span>{buildKnowledgeLibraryStatusText(libraryStatus, librarySaveResult)}</span>
      </div>
      <div className="knowledge-library-actions">
        <GlassButton
          className="compact-button"
          data-testid="knowledge-panel-bind-folder"
          onClick={onBindFolder}
          disabled={libraryBusy || libraryStatus?.supported === false}
        >
          <FolderOpen size={14} /> {libraryStatus?.bound ? '重新绑定' : '绑定文件夹'}
        </GlassButton>
        <GlassButton className="compact-button" data-testid="knowledge-panel-export-json" onClick={onExportJson} disabled={libraryBusy}>
          <Download size={14} /> 导出 JSON
        </GlassButton>
        <GlassButton className="compact-button" data-testid="knowledge-panel-import-json" onClick={onImportJson} disabled={libraryBusy}>
          <Upload size={14} /> 导入 JSON
        </GlassButton>
        {libraryStatus?.bound ? (
          <GlassButton
            className="compact-button"
            onClick={onSaveSnapshot}
            disabled={libraryBusy || libraryStatus.permission !== 'granted'}
          >
            <Save size={14} /> 立即保存
          </GlassButton>
        ) : null}
      </div>
    </div>
  );
}
