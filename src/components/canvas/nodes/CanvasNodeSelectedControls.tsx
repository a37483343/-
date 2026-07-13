import { AlertCircle, CheckCircle2, CircleDashed } from 'lucide-react';
import type { MouseEvent, PointerEvent, ReactNode, RefObject } from 'react';
import type { CanvasNodeData } from '../../../types';
import { NodeModeChips } from './shared';

type WorkflowTemplateCheckTone = 'ready' | 'pending' | 'missing';

interface WorkflowTemplateCheck {
  label: string;
  value: string;
  tone: WorkflowTemplateCheckTone;
  targetStepIndex?: number;
  actionLabel?: string;
}

interface CanvasNodeSelectedControlsProps {
  node: CanvasNodeData;
  nodeViewSelectedControls?: ReactNode;
  generatorControls?: ReactNode;
  metaInstructionControls?: ReactNode;
  agentControls?: ReactNode;
  promptEditorRef: RefObject<HTMLTextAreaElement | null>;
  promptPlaceholder: string;
  isResult: boolean;
  isGenerator: boolean;
  isMetaInstruction: boolean;
  isAgent: boolean;
  isInlineTextNode: boolean;
  workflowInputSummary?: { images: number; texts: number };
  workflowReferenceAssetIds?: string[];
  fallbackNote: ReactNode;
  onPatch: (id: string, patch: Partial<CanvasNodeData>, options?: { persist?: boolean; undo?: boolean }) => void;
  onStopPointerDown: (event: PointerEvent<HTMLElement>) => void;
  onNextPhase: (label: string) => void;
  onSelectWorkflowStep?: (stepIndex: number) => void;
}

const videoReferenceStepDetails: Record<number, { title: string; detail: string; action: string; navLabel: string }> = {
  1: {
    title: '写清楚画面目标',
    detail: '描述主体、动作、镜头、光线和背景；需要固定参考时输入 @ 选择画布素材。',
    action: '先写提示词',
    navLabel: '写提示词',
  },
  2: {
    title: '把构图定下来',
    detail: '调整 3D 视角、比例和焦段，保存快照后会变成生成节点的参考图。',
    action: '保存 3D 快照',
    navLabel: '定构图',
  },
  3: {
    title: '检查输入后生成',
    detail: '确认左侧文本和下方参考槽都有内容，再运行图片生成。',
    action: '运行生成',
    navLabel: '生成图片',
  },
  4: {
    title: '复看结果并迭代',
    detail: '结果不满意时点重跑，或进入标注、移位、图片编辑继续微调。',
    action: '重跑或编辑',
    navLabel: '看结果',
  },
};

function normalizedPromptLength(value?: string) {
  return (value ?? '').replace(/\s+/g, '').trim().length;
}

function referencedAssetCount(node: CanvasNodeData) {
  return node.referencedAssetIds?.length ?? 0;
}

function outputAssetCount(node: CanvasNodeData) {
  return [node.assetId, ...(node.outputAssetIds ?? [])].filter(Boolean).length;
}

function workflowCheckIcon(tone: WorkflowTemplateCheckTone) {
  if (tone === 'ready') {
    return <CheckCircle2 size={13} />;
  }
  if (tone === 'missing') {
    return <AlertCircle size={13} />;
  }
  return <CircleDashed size={13} />;
}

function videoReferenceStepChecks(
  node: CanvasNodeData,
  inputSummary?: { images: number; texts: number },
  referenceAssetIds?: string[],
): WorkflowTemplateCheck[] {
  const stepIndex = node.workflowTemplate?.stepIndex;
  const promptLength = normalizedPromptLength(node.prompt ?? node.textOutput);
  const mentionCount = referencedAssetCount(node);

  if (stepIndex === 1) {
    return [
      {
        label: '画面目标',
        value: promptLength >= 40 ? `${promptLength} 字，信息较完整` : promptLength >= 16 ? `${promptLength} 字，可继续补细节` : '待补主体、动作、镜头',
        tone: promptLength >= 40 ? 'ready' : promptLength >= 16 ? 'pending' : 'missing',
      },
      {
        label: '素材引用',
        value: mentionCount ? `已引用 ${mentionCount} 个素材` : '可选：输入 @ 引用图片或 3D 快照',
        tone: mentionCount ? 'ready' : 'pending',
      },
    ];
  }

  if (stepIndex === 2) {
    const savedCount = outputAssetCount(node);
    const aspectRatio = node.scene3dState?.aspectRatio ?? node.displayAspectRatio ?? '16:9';
    const focalLength = node.scene3dState?.focalLengthMm;
    return [
      {
        label: '相机快照',
        value: savedCount ? `已保存 ${savedCount} 张参考图` : '待保存 3D 参考图',
        tone: savedCount ? 'ready' : 'missing',
      },
      {
        label: '构图参数',
        value: `${aspectRatio}${focalLength ? ` · ${focalLength}mm` : ''}`,
        tone: 'pending',
      },
    ];
  }

  if (stepIndex === 3) {
    const textCount = inputSummary?.texts ?? 0;
    const imageCount = Math.max(inputSummary?.images ?? 0, referenceAssetIds?.length ?? 0);
    return [
      {
        label: '文本输入',
        value: textCount ? `已接入 ${textCount} 段提示词` : '缺少第 1 步提示词输入',
        tone: textCount ? 'ready' : 'missing',
        targetStepIndex: textCount ? undefined : 1,
        actionLabel: textCount ? undefined : '去写提示词',
      },
      {
        label: '构图参考',
        value: imageCount ? `已接入 ${imageCount} 张参考图` : '缺少第 2 步 3D 快照',
        tone: imageCount ? 'ready' : 'missing',
        targetStepIndex: imageCount ? undefined : 2,
        actionLabel: imageCount ? undefined : '去定构图',
      },
    ];
  }

  return [];
}

function WorkflowTemplateGuide({
  node,
  inputSummary,
  referenceAssetIds,
  onStopPointerDown,
  onSelectWorkflowStep,
}: {
  node: CanvasNodeData;
  inputSummary?: { images: number; texts: number };
  referenceAssetIds?: string[];
  onStopPointerDown: (event: PointerEvent<HTMLElement>) => void;
  onSelectWorkflowStep?: (stepIndex: number) => void;
}) {
  const template = node.workflowTemplate;
  if (!template || template.kind !== 'video-reference') {
    return null;
  }

  const detail = videoReferenceStepDetails[template.stepIndex];
  const checks = videoReferenceStepChecks(node, inputSummary, referenceAssetIds);
  const nextStep = template.stepIndex < 4 ? template.stepIndex + 1 : undefined;
  const nextStepDetail = nextStep ? videoReferenceStepDetails[nextStep] : undefined;
  const handleNextStepClick = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (nextStep) {
      onSelectWorkflowStep?.(nextStep);
    }
  };

  return (
    <section
      className="workflow-template-guide workflow-template-guide--video-reference"
      aria-label={`${template.label} 第 ${template.stepIndex} 步`}
      onPointerDown={onStopPointerDown}
    >
      <div className="workflow-template-guide__step">
        <span>{template.stepIndex}</span>
        <strong>{template.stepLabel}</strong>
      </div>
      <div className="workflow-template-guide__copy">
        <strong>{detail?.title ?? template.label}</strong>
        <small>{detail?.detail ?? '按这条链路从左到右完成输入、参考、生成和预览。'}</small>
        {checks.length ? (
          <div className="workflow-template-guide__checks" aria-label="当前步骤状态">
            {checks.map((check) => (
              check.targetStepIndex && onSelectWorkflowStep ? (
                <button
                  className={`workflow-template-guide__check workflow-template-guide__check-button is-${check.tone}`}
                  key={check.label}
                  type="button"
                  title={`${check.label}：${check.value}`}
                  onPointerDown={onStopPointerDown}
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    onSelectWorkflowStep(check.targetStepIndex ?? template.stepIndex);
                  }}
                >
                  {workflowCheckIcon(check.tone)}
                  <strong>{check.label}</strong>
                  <em>{check.value}</em>
                  <span className="workflow-template-guide__check-action">{check.actionLabel ?? '去处理'}</span>
                </button>
              ) : (
                <span
                  className={`workflow-template-guide__check is-${check.tone}`}
                  key={check.label}
                  title={`${check.label}：${check.value}`}
                >
                  {workflowCheckIcon(check.tone)}
                  <strong>{check.label}</strong>
                  <em>{check.value}</em>
                </span>
              )
            ))}
          </div>
        ) : null}
      </div>
      {nextStep && onSelectWorkflowStep ? (
        <button
          className="workflow-template-guide__action workflow-template-guide__action-button"
          type="button"
          title={`跳到第 ${nextStep} 步`}
          onPointerDown={onStopPointerDown}
          onClick={handleNextStepClick}
        >
          下一步：{nextStepDetail?.navLabel ?? '继续'}
        </button>
      ) : (
        <span className="workflow-template-guide__action">{detail?.action ?? '继续'}</span>
      )}
    </section>
  );
}

export function CanvasNodeSelectedControls({
  node,
  nodeViewSelectedControls,
  generatorControls,
  metaInstructionControls,
  agentControls,
  promptEditorRef,
  promptPlaceholder,
  isResult,
  isGenerator,
  isMetaInstruction,
  isAgent,
  isInlineTextNode,
  workflowInputSummary,
  workflowReferenceAssetIds,
  fallbackNote,
  onPatch,
  onStopPointerDown,
  onNextPhase,
  onSelectWorkflowStep,
}: CanvasNodeSelectedControlsProps) {
  const showFallbackNote = !nodeViewSelectedControls &&
    node.type !== 'prompt' &&
    node.type !== 'text' &&
    !isMetaInstruction &&
    !isAgent;

  return (
    <>
      <WorkflowTemplateGuide
        node={node}
        inputSummary={workflowInputSummary}
        referenceAssetIds={workflowReferenceAssetIds}
        onStopPointerDown={onStopPointerDown}
        onSelectWorkflowStep={onSelectWorkflowStep}
      />

      {nodeViewSelectedControls}

      {!nodeViewSelectedControls && isGenerator ? generatorControls : null}

      {!isResult && !isGenerator ? (
        <>
          {!nodeViewSelectedControls ? (
            <>
              {isInlineTextNode || isMetaInstruction || isAgent ? null : (
                <NodeModeChips
                  mode={node.type === 'agent' ? 'agent' : undefined}
                  nodeType={node.type}
                  onNextPhase={onNextPhase}
                  onStopPointerDown={onStopPointerDown}
                />
              )}
              {isMetaInstruction || isAgent ? null : (
                <textarea
                  ref={promptEditorRef}
                  className="node-prompt-field"
                  value={node.prompt ?? ''}
                  placeholder={promptPlaceholder}
                  onPointerDown={onStopPointerDown}
                  onChange={(event) => onPatch(node.id, { prompt: event.target.value })}
                />
              )}
            </>
          ) : null}
          {metaInstructionControls}
          {isAgent && !nodeViewSelectedControls ? agentControls : null}
          {showFallbackNote ? fallbackNote : null}
        </>
      ) : null}
    </>
  );
}
