import { Suspense, lazy, type RefObject } from 'react';
import type { getLatestSystemAnnouncement } from '../../system-announcements/announcements';
import type {
  CanvasGenerationConfig,
  CanvasNodeData,
  ImageProviderConfig,
} from '../../types';
import type { GeneratedHistoryItem } from '../../utils/generatedHistoryStorage';
import { GlassPanel } from '../ui/GlassPanel';
import {
  CanvasCleanupDialog,
  CodexAspectRatioDialog,
  type CodexAspectRatioDialogState,
} from './CanvasDialogs';
import type { ImagePreviewSelection } from './nodes/image-preview/ImagePreviewModal';

const LazySystemAnnouncementModal = lazy(() => (
  import('../SystemAnnouncementModal').then((module) => ({ default: module.SystemAnnouncementModal }))
));
const LazyCanvasLogDrawer = lazy(() => (
  import('./CanvasLogDrawer').then((module) => ({ default: module.CanvasLogDrawer }))
));
const LazyApiSettingsPanel = lazy(() => (
  import('./nodes/api/ApiSettingsPanel').then((module) => ({ default: module.ApiSettingsPanel }))
));
const LazyGeneratedHistoryPanel = lazy(() => (
  import('./GeneratedHistoryPanel').then((module) => ({ default: module.GeneratedHistoryPanel }))
));
const LazyImagePreviewModal = lazy(() => (
  import('./nodes/image-preview/ImagePreviewModal').then((module) => ({ default: module.ImagePreviewModal }))
));
const LazyImageEditWorkspace = lazy(() => (
  import('./image-edit/ImageEditWorkspace').then((module) => ({ default: module.ImageEditWorkspace }))
));
const LazyMultiAngleWorkspace = lazy(() => (
  import('./multi-angle/MultiAngleWorkspace').then((module) => ({ default: module.MultiAngleWorkspace }))
));
const LazySmartLayerWorkspace = lazy(() => (
  import('./smart-layer/SmartLayerWorkspace').then((module) => ({ default: module.SmartLayerWorkspace }))
));

type SystemAnnouncement = ReturnType<typeof getLatestSystemAnnouncement>;

interface WorkflowCanvasDialogLayerProps {
  apiSettingsOpen: boolean;
  apiSettingsRef: RefObject<HTMLDivElement | null>;
  onCloseApiSettings: () => void;
  onCreateGeneratedHistoryImageNode: (item: GeneratedHistoryItem) => Promise<void>;
  announcementOpen: boolean;
  systemAnnouncement: SystemAnnouncement;
  onDismissAnnouncement: () => void;
  cleanupDialogOpen: boolean;
  cleanupRunning: boolean;
  onCancelCleanup: () => void;
  onConfirmCleanup: () => void;
  codexAspectRatioDialog: CodexAspectRatioDialogState | null;
  onCancelCodexAspectRatio: () => void;
  onSelectCodexAspectRatio: (aspectRatio: CanvasGenerationConfig['aspectRatio']) => void;
  previewImage: ImagePreviewSelection | null;
  onCloseImagePreview: () => void;
  onDownloadImage: (assetId: string, title: string) => void;
  onNavigateImagePreview: (index: number) => void;
  editingImageNode: CanvasNodeData | undefined;
  multiAngleImageNode: CanvasNodeData | undefined;
  smartLayerNode: CanvasNodeData | undefined;
  imageProviders: ImageProviderConfig[];
  activeImageProviderId: string | undefined;
  onCloseImageEdit: () => void;
  onPatchImageEditNode: (
    id: string,
    patch: Partial<CanvasNodeData>,
    options?: { persist?: boolean; undo?: boolean },
  ) => void;
  onCloseMultiAngle: () => void;
  onCloseSmartLayer: () => void;
  onRunSmartLayer: (node: CanvasNodeData) => void;
  onGenerateMultiAngle: (
    node: CanvasNodeData,
    settings: NonNullable<CanvasNodeData['multiAngleState']>,
    signal?: AbortSignal,
    onProgress?: (completed: number, total: number) => void,
  ) => Promise<import('../../canvas/features/multi-angle').MultiAngleGenerationResult>;
  logsOpen: boolean;
  hasMinimap: boolean;
  onCloseLogs: () => void;
}

export function WorkflowCanvasDialogLayer({
  apiSettingsOpen,
  apiSettingsRef,
  onCloseApiSettings,
  onCreateGeneratedHistoryImageNode,
  announcementOpen,
  systemAnnouncement,
  onDismissAnnouncement,
  cleanupDialogOpen,
  cleanupRunning,
  onCancelCleanup,
  onConfirmCleanup,
  codexAspectRatioDialog,
  onCancelCodexAspectRatio,
  onSelectCodexAspectRatio,
  previewImage,
  onCloseImagePreview,
  onDownloadImage,
  onNavigateImagePreview,
  editingImageNode,
  multiAngleImageNode,
  smartLayerNode,
  imageProviders,
  activeImageProviderId,
  onCloseImageEdit,
  onPatchImageEditNode,
  onCloseMultiAngle,
  onCloseSmartLayer,
  onRunSmartLayer,
  onGenerateMultiAngle,
  logsOpen,
  hasMinimap,
  onCloseLogs,
}: WorkflowCanvasDialogLayerProps) {
  return (
    <>
      {apiSettingsOpen ? (
        <div
          className="canvas-api-settings-popover-shell"
          data-testid="canvas-api-settings-popover"
          data-canvas-surface="api-settings-popover"
          ref={apiSettingsRef}
          onPointerDown={(event) => event.stopPropagation()}
          onWheel={(event) => event.stopPropagation()}
        >
          <GlassPanel className="canvas-api-settings-popover api-node">
            <Suspense fallback={null}>
              <LazyApiSettingsPanel onClose={onCloseApiSettings} />
            </Suspense>
          </GlassPanel>
        </div>
      ) : null}

      <Suspense fallback={null}>
        <LazyGeneratedHistoryPanel onCreateImageNode={onCreateGeneratedHistoryImageNode} />
      </Suspense>

      {announcementOpen ? (
        <Suspense fallback={null}>
          <LazySystemAnnouncementModal announcement={systemAnnouncement} onDismiss={onDismissAnnouncement} />
        </Suspense>
      ) : null}

      {cleanupDialogOpen ? (
        <CanvasCleanupDialog
          running={cleanupRunning}
          onCancel={onCancelCleanup}
          onConfirm={onConfirmCleanup}
        />
      ) : null}

      {codexAspectRatioDialog ? (
        <CodexAspectRatioDialog
          state={codexAspectRatioDialog}
          onCancel={onCancelCodexAspectRatio}
          onSelect={onSelectCodexAspectRatio}
        />
      ) : null}

      {previewImage ? (
        <Suspense fallback={null}>
          <LazyImagePreviewModal
            image={previewImage}
            onClose={onCloseImagePreview}
            onDownload={onDownloadImage}
            onNavigate={onNavigateImagePreview}
          />
        </Suspense>
      ) : null}

      {editingImageNode ? (
        <Suspense fallback={null}>
          <LazyImageEditWorkspace
            node={editingImageNode}
            imageProviders={imageProviders}
            activeImageProviderId={activeImageProviderId}
            onClose={onCloseImageEdit}
            onPatchNode={onPatchImageEditNode}
          />
        </Suspense>
      ) : null}

      {multiAngleImageNode ? (
        <Suspense fallback={null}>
          <LazyMultiAngleWorkspace
            node={multiAngleImageNode}
            imageProviders={imageProviders}
            activeImageProviderId={activeImageProviderId}
            onClose={onCloseMultiAngle}
            onPatchNode={onPatchImageEditNode}
            onGenerate={onGenerateMultiAngle}
          />
        </Suspense>
      ) : null}

      {smartLayerNode ? (
        <Suspense fallback={null}>
          <LazySmartLayerWorkspace
            node={smartLayerNode}
            onClose={onCloseSmartLayer}
            onRunNode={onRunSmartLayer}
            onPatchNode={onPatchImageEditNode}
          />
        </Suspense>
      ) : null}

      {logsOpen ? (
        <Suspense fallback={null}>
          <LazyCanvasLogDrawer
            open={logsOpen}
            hasMinimap={hasMinimap}
            onClose={onCloseLogs}
          />
        </Suspense>
      ) : null}
    </>
  );
}
