import type { ReactNode } from 'react';
import type {
  CanvasImageEditLayer,
  CanvasImageEditMaskSnapshot,
  CanvasImageEditRevision,
} from '../../../types';
import { ImageEditMaskManager } from './ImageEditMaskManager';
import { ImageEditRevisionManager } from './ImageEditRevisionManager';

interface ImageEditPropertyPanelProps {
  activeLayer?: CanvasImageEditLayer;
  currentModeLabel: string;
  maskStatusLabel: string;
  maskMode: boolean;
  maskVisible: boolean;
  maskHasPaint: boolean;
  hasDraftMask: boolean;
  maskSnapshots: CanvasImageEditMaskSnapshot[];
  activeMaskSnapshotId?: string;
  formatDate: (value?: string) => string;
  transformControls: ReactNode;
  providerNativeMask: boolean;
  providerLabel: string;
  providerDetail: string;
  undoCount: number;
  redoCount: number;
  revisions: CanvasImageEditRevision[];
  activeRevisionId?: string;
  formatEditMode: (editMode: CanvasImageEditRevision['editMode']) => string;
  layerDimensionLabel: string;
  opacityLabel: string;
  nodeOutputLabel: string;
  layerAssetLabel: string;
  onToggleMaskVisible: () => void;
  onSaveMaskSnapshot: () => void;
  onInvertMask: () => void;
  onClearMask: () => void;
  onRestoreMaskSnapshot: (snapshotId: string) => void;
  onDeleteMaskSnapshot: (snapshotId: string) => void;
  onCompareRevision: (revisionId: string) => void;
  onRollbackRevision: (revisionId: string) => void;
  onUseRevisionResult: (revisionId: string) => void;
}

export function ImageEditPropertyPanel({
  activeLayer,
  currentModeLabel,
  maskStatusLabel,
  maskMode,
  maskVisible,
  maskHasPaint,
  hasDraftMask,
  maskSnapshots,
  activeMaskSnapshotId,
  formatDate,
  transformControls,
  providerNativeMask,
  providerLabel,
  providerDetail,
  undoCount,
  redoCount,
  revisions,
  activeRevisionId,
  formatEditMode,
  layerDimensionLabel,
  opacityLabel,
  nodeOutputLabel,
  layerAssetLabel,
  onToggleMaskVisible,
  onSaveMaskSnapshot,
  onInvertMask,
  onClearMask,
  onRestoreMaskSnapshot,
  onDeleteMaskSnapshot,
  onCompareRevision,
  onRollbackRevision,
  onUseRevisionResult,
}: ImageEditPropertyPanelProps) {
  return (
    <aside className="image-edit-property-panel">
      <header>
        <span>属性</span>
        <strong>{activeLayer?.name ?? '未选中'}</strong>
      </header>
      <dl>
        <div>
          <dt>当前模式</dt>
          <dd>{currentModeLabel}</dd>
        </div>
        <div>
          <dt>局部蒙版</dt>
          <dd>{maskStatusLabel}</dd>
        </div>
        <ImageEditMaskManager
          maskMode={maskMode}
          maskVisible={maskVisible}
          maskHasPaint={maskHasPaint}
          hasDraftMask={hasDraftMask}
          snapshots={maskSnapshots}
          activeSnapshotId={activeMaskSnapshotId}
          formatDate={formatDate}
          onToggleVisible={onToggleMaskVisible}
          onSaveSnapshot={onSaveMaskSnapshot}
          onInvertMask={onInvertMask}
          onClearMask={onClearMask}
          onRestoreSnapshot={onRestoreMaskSnapshot}
          onDeleteSnapshot={onDeleteMaskSnapshot}
        />
        <div className="image-edit-transform-panel">
          <dt>图层变换</dt>
          <dd>{transformControls}</dd>
        </div>
        <div>
          <dt>Provider 能力</dt>
          <dd>
            <span className={`image-edit-capability ${providerNativeMask ? 'is-native' : 'is-fallback'}`}>
              {providerLabel}
            </span>
            {providerDetail}
          </dd>
        </div>
        <div>
          <dt>历史栈</dt>
          <dd>{undoCount} 撤销 / {redoCount} 重做</dd>
        </div>
        <ImageEditRevisionManager
          revisions={revisions}
          activeRevisionId={activeRevisionId}
          formatEditMode={formatEditMode}
          formatDate={formatDate}
          onCompareRevision={onCompareRevision}
          onRollbackRevision={onRollbackRevision}
          onUseRevisionResult={onUseRevisionResult}
        />
        <div>
          <dt>图层尺寸</dt>
          <dd>{layerDimensionLabel}</dd>
        </div>
        <div>
          <dt>透明度</dt>
          <dd>{opacityLabel}</dd>
        </div>
        <div>
          <dt>快捷键</dt>
          <dd>Ctrl+Z / Ctrl+Y，B/E 切换画笔，方向键移动图层。</dd>
        </div>
        <div>
          <dt>节点输出</dt>
          <dd>{nodeOutputLabel}</dd>
        </div>
        <div>
          <dt>图层资产</dt>
          <dd>{layerAssetLabel}</dd>
        </div>
      </dl>
    </aside>
  );
}
