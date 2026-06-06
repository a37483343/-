import { Clipboard, Image as ImageIcon, Loader2, RefreshCcw } from 'lucide-react';
import type { CSSProperties, MouseEvent, PointerEvent, ReactNode } from 'react';
import { uniqueAssetIds } from '../../../../canvas/features/assets/nodeAssetIds';
import { isNodeRunning } from '../../../../canvas/features/execution/nodeRunState';
import type {
  CanvasMetaInstructionBranch,
  CanvasMetaInstructionState,
  CanvasNodeData,
} from '../../../../types';

export type RenderMetaInstructionAsset = (assetId: string, alt: string) => ReactNode;

function stopMetaInstructionInput(event: PointerEvent<HTMLElement>) {
  event.stopPropagation();
}

function stopMetaInstructionDoubleClick(event: MouseEvent<HTMLElement>) {
  event.preventDefault();
  event.stopPropagation();
}

function metaInstructionBranchCopyText(branch: CanvasMetaInstructionBranch) {
  return [branch.title.trim(), branch.prompt.trim()].filter(Boolean).join('\n\n');
}

function hasMetaInstructionBranchCopy(branch: CanvasMetaInstructionBranch) {
  return Boolean(metaInstructionBranchCopyText(branch).trim());
}

export function metaBranchStatusLabel(status: CanvasMetaInstructionBranch['status']) {
  if (status === 'queued') {
    return '排队';
  }
  if (status === 'running') {
    return '生成中';
  }
  if (status === 'success') {
    return '完成';
  }
  if (status === 'error') {
    return '失败';
  }
  return '待生成';
}

export function metaInstructionStatusLabel(status?: CanvasMetaInstructionState['status'], nodeStatus?: CanvasNodeData['status']) {
  if (isNodeRunning(nodeStatus ?? 'idle') && (!status || status === 'idle')) {
    return '生成中';
  }
  if (status === 'planning') {
    return '规划中';
  }
  if (status === 'generating') {
    return '生成中';
  }
  if (status === 'success') {
    return '完成';
  }
  if (status === 'error') {
    return '异常';
  }
  if (status === 'needs_clarification') {
    return '需要补充';
  }
  return '待运行';
}

export function MetaInstructionOutputStage({
  imageConcurrency,
  node,
}: {
  imageConcurrency: number;
  node: CanvasNodeData;
}) {
  const state = node.metaInstructionState;
  const branches = state?.branches ?? [];
  const totalCount = Math.max(1, branches.length, state?.branchCount ?? node.generationConfig?.count ?? 5);
  const generatedCount = uniqueAssetIds([
    ...(node.outputAssetIds ?? []),
    ...branches.flatMap((branch) => branch.assetIds),
  ]).length;
  const runningCount = branches.filter((branch) => branch.status === 'running').length;
  const queuedCount = branches.filter((branch) => branch.status === 'queued').length;
  const isNodeGenerating = isNodeRunning(node.status);
  const status = state?.status === 'idle' && isNodeGenerating
    ? 'generating'
    : state?.status ?? (isNodeGenerating ? 'generating' : 'idle');
  const visibleDots = Array.from({ length: Math.min(12, totalCount) }, (_, index) => {
    const branchStatus = branches[index]?.status;
    return branchStatus ?? (isNodeGenerating ? 'running' : 'queued');
  });
  const activeConcurrency = runningCount || (isNodeGenerating ? Math.min(imageConcurrency, totalCount) : 0);

  return (
    <div className={`node-preview-stage meta-instruction-output-stage is-${status}`} onDoubleClick={stopMetaInstructionDoubleClick}>
      <div className="meta-instruction-output-stage__summary">
        <span className={`meta-instruction-output-stage__dot is-${status}`} />
        <strong>{metaInstructionStatusLabel(status, node.status)}</strong>
        <small>{generatedCount}/{totalCount} 张</small>
      </div>
      <div className="meta-instruction-output-stage__hint">
        <ImageIcon size={15} />
        <span>右侧接口输出到图片预览节点</span>
      </div>
      <div className="meta-instruction-output-stage__queue" aria-label="生成队列状态">
        {visibleDots.map((dotStatus, index) => (
          <span className={`is-${dotStatus}`} key={`${dotStatus}-${index}`} />
        ))}
      </div>
      {activeConcurrency || queuedCount ? (
        <span className="meta-instruction-output-stage__activity">
          {Math.min(imageConcurrency, Math.max(1, activeConcurrency || queuedCount))} 并发
        </span>
      ) : null}
    </div>
  );
}

export function MetaInstructionBranchList({
  branches,
  lightweight,
  renderAssetPreview,
  onRerunBranch,
  onCopyBranch,
  rerunDisabled = false,
  previewAspectRatio,
  targetDimensionsLabel,
}: {
  branches: CanvasMetaInstructionBranch[];
  lightweight: boolean;
  renderAssetPreview: RenderMetaInstructionAsset;
  onRerunBranch?: (branchId: string) => void;
  onCopyBranch?: (branch: CanvasMetaInstructionBranch) => void;
  rerunDisabled?: boolean;
  previewAspectRatio?: string;
  targetDimensionsLabel: string;
}) {
  if (lightweight || !branches.length) {
    return null;
  }

  return (
    <div className="meta-instruction-branch-list">
      {branches.map((branch, index) => {
        const assetId = branch.assetIds[0];
        const resultStyle = previewAspectRatio
          ? ({ '--meta-branch-preview-ratio': previewAspectRatio } as CSSProperties)
          : undefined;
        return (
          <article
            className={`meta-instruction-branch-row is-${branch.status}`}
            key={branch.id}
            onDoubleClick={stopMetaInstructionDoubleClick}
          >
            <div className="meta-instruction-branch-index">{index + 1}</div>
            <div className="meta-instruction-branch-copy">
              <div className="meta-instruction-branch-heading">
                <span className={`meta-instruction-branch-status-dot is-${branch.status}`} />
                <strong>{metaBranchStatusLabel(branch.status)}</strong>
                <span title={branch.title}>{branch.title}</span>
              </div>
              <small>{targetDimensionsLabel}</small>
              {branch.error ? <small title={branch.error}>{branch.error}</small> : null}
              {branch.status === 'running' ? (
                <div className="meta-instruction-branch-progress" aria-label="生成中">
                  <span />
                </div>
              ) : null}
            </div>
            {onCopyBranch ? (
              <button
                className="meta-instruction-branch-copy-button"
                type="button"
                disabled={!hasMetaInstructionBranchCopy(branch)}
                title="复制这条提示词"
                aria-label={`复制第 ${index + 1} 条提示词`}
                onPointerDown={stopMetaInstructionInput}
                onClick={(event) => {
                  event.stopPropagation();
                  onCopyBranch(branch);
                }}
              >
                <Clipboard size={13} />
              </button>
            ) : null}
            <div className="meta-instruction-branch-result" style={resultStyle}>
              {assetId ? (
                renderAssetPreview(assetId, branch.title)
              ) : branch.status === 'running' ? (
                <Loader2 className="is-spinning" size={18} />
              ) : (
                <span className={`meta-instruction-branch-result-dot is-${branch.status}`} />
              )}
            </div>
            {onRerunBranch ? (
              <button
                className="meta-instruction-branch-retry"
                type="button"
                disabled={rerunDisabled || branch.status === 'running' || branch.status === 'queued'}
                title={branch.status === 'error' ? '重新生成这个失败分支' : '重新生成这个分支图片'}
                onPointerDown={stopMetaInstructionInput}
                onClick={(event) => {
                  event.stopPropagation();
                  onRerunBranch(branch.id);
                }}
              >
                {branch.status === 'running' || branch.status === 'queued'
                  ? <Loader2 className="is-spinning" size={13} />
                  : <RefreshCcw size={13} />}
                <span>{branch.status === 'error' ? '重试' : '重生'}</span>
              </button>
            ) : null}
          </article>
        );
      })}
    </div>
  );
}
