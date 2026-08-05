import type { PointerEvent } from 'react';
import type { CanvasNodeType } from '../../../../types';

interface NodeModeChip {
  key: string;
  label: string;
  active?: boolean;
  disabled?: boolean;
  nextPhase?: boolean;
  onClick?: () => void;
}

export function NodeModeChips({
  mode,
  nodeType,
  hasReferenceInput = false,
  imageInputMode,
  referenceCount,
  maxReferenceCount = 4,
  onTextToImage,
  onReferenceMode,
  onNextPhase,
  onStopPointerDown,
}: {
  mode?: string;
  nodeType: CanvasNodeType;
  hasReferenceInput?: boolean;
  imageInputMode?: 'text' | 'reference';
  referenceCount?: number;
  maxReferenceCount?: number;
  onTextToImage?: () => void;
  onReferenceMode?: () => void;
  onNextPhase?: (label: string) => void;
  onStopPointerDown: (event: PointerEvent<HTMLElement>) => void;
}) {
  const chips: NodeModeChip[] = mode === 'video'
    ? [
        { key: 'video-text', label: '文生视频', active: true, nextPhase: true },
        { key: 'video-reference', label: '参考图', nextPhase: true },
        { key: 'video-panorama', label: '全景图', nextPhase: true },
        { key: 'video-control', label: '高级控制', nextPhase: true },
      ]
      : mode === 'audio'
        ? [
            { key: 'audio-generate', label: '音频生成', active: true, nextPhase: true },
            { key: 'voiceover', label: '配音', nextPhase: true },
            { key: 'music', label: '音乐', nextPhase: true },
            { key: 'denoise', label: '降噪', nextPhase: true },
          ]
      : mode === 'text'
        ? [
            { key: 'text-generate', label: '文本生成', active: true },
            { key: 'optimize', label: '优化', nextPhase: true },
            { key: 'expand', label: '扩写', nextPhase: true },
            { key: 'extract', label: '提炼', nextPhase: true },
          ]
        : mode === 'agent' || nodeType === 'agent'
          ? [
              { key: 'agent', label: 'Agent模式', active: true, nextPhase: true },
              { key: 'knowledge', label: '知识', nextPhase: true },
              { key: 'web', label: '联网搜索', nextPhase: true },
              { key: 'tools', label: '工具调用', nextPhase: true },
            ]
          : [
              {
                key: 'text-image',
                label: '文生图',
                active: imageInputMode ? imageInputMode === 'text' : !hasReferenceInput,
                onClick: onTextToImage,
              },
              {
                key: 'reference-image',
                label: referenceCount === undefined ? '参考图' : `参考图 ${referenceCount}/${maxReferenceCount}`,
                active: imageInputMode ? imageInputMode === 'reference' : hasReferenceInput,
                onClick: onReferenceMode,
              },
            ];

  return (
    <div className="node-mode-chips" aria-label="节点快捷模式">
      {chips.map((chip) => (
        <button
          key={chip.key}
          type="button"
          className={[
            `node-mode-chip--${chip.key}`,
            chip.active ? 'is-active' : '',
            chip.nextPhase ? 'is-next-phase' : '',
          ].filter(Boolean).join(' ')}
          disabled={chip.disabled}
          onPointerDown={onStopPointerDown}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            if (chip.nextPhase) {
              onNextPhase?.(chip.label);
              return;
            }
            chip.onClick?.();
          }}
        >
          {chip.label}
        </button>
      ))}
    </div>
  );
}

