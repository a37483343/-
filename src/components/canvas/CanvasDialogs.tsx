import { useEffect } from 'react';
import { resolveImageGenerationDimensions } from '../../services/imageDimensions';
import {
  IMAGE_ASPECT_RATIO_OPTIONS,
  imageTargetDimensionsLabel,
  isAutoImageAspectRatio,
} from '../../services/imageAspectRatios';
import type { ImageGenerationSize } from '../../services/llm';
import type { CanvasGenerationConfig } from '../../types';
import { CanvasButton } from './ui';

const CODEX_ASPECT_RATIO_OPTIONS = IMAGE_ASPECT_RATIO_OPTIONS;
const CODEX_ASPECT_RATIO_LABELS: Record<CanvasGenerationConfig['aspectRatio'], string> = {
  auto: '自动尺寸',
  '1:1': '方图',
  '2:3': '竖图',
  '3:2': '横图',
  '3:4': '竖图',
  '4:3': '横图',
  '4:5': '竖图',
  '5:4': '横图',
  '9:16': '手机竖屏',
  '16:9': '横屏',
  '21:9': '超宽屏',
  '2:1': '宽横图',
  '1:2': '长竖图',
  '3:1': '超宽图',
  '1:3': '超长图',
  '4:1': '超宽图',
  '8:1': '极超宽图',
  '1:4': '超长图',
  '1:8': '极超长图',
};

interface CanvasCleanupDialogProps {
  running: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export interface CodexAspectRatioDialogState {
  promptCount: number;
  missingCount: number;
  defaultRatio: CanvasGenerationConfig['aspectRatio'];
  imageSize: ImageGenerationSize;
}

interface CodexAspectRatioDialogProps {
  state: CodexAspectRatioDialogState;
  onCancel: () => void;
  onSelect: (aspectRatio: CanvasGenerationConfig['aspectRatio']) => void;
}

export function CanvasCleanupDialog({ running, onCancel, onConfirm }: CanvasCleanupDialogProps) {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !running) {
        onCancel();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onCancel, running]);

  return (
    <div
      className="canvas-cleanup-dialog-backdrop"
      role="presentation"
      onPointerDown={(event) => {
        event.stopPropagation();
        if (event.target === event.currentTarget && !running) {
          onCancel();
        }
      }}
      onWheel={(event) => event.stopPropagation()}
    >
      <section
        className="canvas-cleanup-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="canvas-cleanup-dialog-title"
        onPointerDown={(event) => event.stopPropagation()}
      >
        <h2 id="canvas-cleanup-dialog-title">一键清理</h2>
        <p>确定要执行一键清理吗？</p>
        <small>
          会释放运行日志、临时预览状态、失效图片引用、无效生成历史和未被任何项目引用的图片资产。
          不会删除当前画布节点、提示词、有效生成图片、项目文件和知识库内容。
        </small>
        <div className="canvas-cleanup-dialog-actions">
          <CanvasButton disabled={running} onClick={onCancel}>
            取消
          </CanvasButton>
          <CanvasButton variant="primary" disabled={running} onClick={onConfirm}>
            {running ? '清理中...' : '清理'}
          </CanvasButton>
        </div>
      </section>
    </div>
  );
}

export function CodexAspectRatioDialog({ state, onCancel, onSelect }: CodexAspectRatioDialogProps) {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onCancel();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onCancel]);

  return (
    <div
      className="canvas-cleanup-dialog-backdrop codex-aspect-dialog-backdrop"
      role="presentation"
      onPointerDown={(event) => {
        event.stopPropagation();
        if (event.target === event.currentTarget) {
          onCancel();
        }
      }}
      onWheel={(event) => event.stopPropagation()}
    >
      <section
        className="canvas-cleanup-dialog codex-aspect-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="codex-aspect-dialog-title"
        onPointerDown={(event) => event.stopPropagation()}
      >
        <h2 id="codex-aspect-dialog-title">选择图片比例</h2>
        <p>
          Codex 内容里有 {state.missingCount}/{state.promptCount} 条图片提示词没有明确比例。请选择这些图片生成节点要使用的比例。
        </p>
        <div className="codex-aspect-grid">
          {CODEX_ASPECT_RATIO_OPTIONS.map((ratio) => {
            const dimensions = isAutoImageAspectRatio(ratio)
              ? undefined
              : resolveImageGenerationDimensions(ratio, state.imageSize);
            const dimensionsLabel = isAutoImageAspectRatio(ratio)
              ? imageTargetDimensionsLabel()
              : dimensions ? `${dimensions.width} x ${dimensions.height}` : state.imageSize;
            return (
              <button
                key={ratio}
                className={ratio === state.defaultRatio ? 'is-default' : ''}
                type="button"
                onClick={() => onSelect(ratio)}
              >
                <strong>{ratio}</strong>
                <span>{CODEX_ASPECT_RATIO_LABELS[ratio]}</span>
                <small>{dimensionsLabel}</small>
              </button>
            );
          })}
        </div>
        <div className="canvas-cleanup-dialog-actions">
          <CanvasButton onClick={onCancel}>
            取消
          </CanvasButton>
        </div>
      </section>
    </div>
  );
}
