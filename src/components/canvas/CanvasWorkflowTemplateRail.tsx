import { AlertCircle, CheckCircle2, CircleDashed, Loader2, Sparkles } from 'lucide-react';
import { memo, useMemo } from 'react';
import { isNodeError, isNodeRunning } from '../../canvas/features/execution/nodeRunState';
import type { CanvasImagePreviewSourceState, CanvasNodeData } from '../../types';
import { CanvasPanel } from './ui';

type WorkflowStepState = 'complete' | 'ready' | 'missing' | 'running' | 'error';

interface WorkflowStepView {
  node: CanvasNodeData;
  stepIndex: number;
  label: string;
  state: WorkflowStepState;
  stateLabel: string;
}

interface WorkflowTemplateGroup {
  id: string;
  label: string;
  steps: WorkflowStepView[];
}

export interface CanvasWorkflowTemplateRailProps {
  nodes: CanvasNodeData[];
  selectedNodeIds: string[];
  inputSummaryByNodeId: Map<string, { images: number; texts: number }>;
  inputReferenceAssetIdsByNodeId: Map<string, string[]>;
  inputPreviewAssetIdsByNodeId: Map<string, string[]>;
  inputPreviewSourceStateByNodeId: Map<string, CanvasImagePreviewSourceState>;
  onFocusNode: (nodeId: string) => void;
}

function normalizedTextLength(value?: string) {
  return (value ?? '').replace(/\s+/g, '').trim().length;
}

function nodeAssetCount(node: CanvasNodeData) {
  return [node.assetId, ...(node.outputAssetIds ?? [])].filter(Boolean).length;
}

function workflowStepStateForNode({
  node,
  inputSummary,
  referenceAssetIds,
  previewAssetIds,
  previewSourceState,
}: {
  node: CanvasNodeData;
  inputSummary?: { images: number; texts: number };
  referenceAssetIds?: string[];
  previewAssetIds?: string[];
  previewSourceState?: CanvasImagePreviewSourceState;
}): Pick<WorkflowStepView, 'state' | 'stateLabel'> {
  if (isNodeRunning(node.status) || previewSourceState?.isRunning) {
    return { state: 'running', stateLabel: '进行中' };
  }

  if (isNodeError(node.status) || previewSourceState?.hasError) {
    return { state: 'error', stateLabel: '需要处理' };
  }

  const stepIndex = node.workflowTemplate?.stepIndex;
  if (stepIndex === 1) {
    const length = normalizedTextLength(node.prompt ?? node.textOutput);
    if (length >= 40) {
      return { state: 'complete', stateLabel: '提示词较完整' };
    }
    if (length >= 16) {
      return { state: 'ready', stateLabel: '提示词可用' };
    }
    return { state: 'missing', stateLabel: '补主体和镜头' };
  }

  if (stepIndex === 2) {
    return nodeAssetCount(node)
      ? { state: 'complete', stateLabel: '已保存快照' }
      : { state: 'missing', stateLabel: '保存 3D 快照' };
  }

  if (stepIndex === 3) {
    if (nodeAssetCount(node)) {
      return { state: 'complete', stateLabel: '已输出图片' };
    }
    const textCount = inputSummary?.texts ?? 0;
    const imageCount = Math.max(inputSummary?.images ?? 0, referenceAssetIds?.length ?? 0);
    return textCount && imageCount
      ? { state: 'ready', stateLabel: '可生成' }
      : { state: 'missing', stateLabel: textCount ? '缺构图参考' : '缺提示词输入' };
  }

  if (stepIndex === 4) {
    return previewAssetIds?.length || nodeAssetCount(node)
      ? { state: 'complete', stateLabel: '已有结果' }
      : { state: 'missing', stateLabel: '等待生成结果' };
  }

  return { state: 'ready', stateLabel: '可继续' };
}

function stepIcon(state: WorkflowStepState) {
  if (state === 'complete' || state === 'ready') {
    return <CheckCircle2 size={15} />;
  }
  if (state === 'running') {
    return <Loader2 className="is-spinning" size={15} />;
  }
  if (state === 'error') {
    return <AlertCircle size={15} />;
  }
  return <CircleDashed size={15} />;
}

function buildTemplateGroups({
  nodes,
  inputSummaryByNodeId,
  inputReferenceAssetIdsByNodeId,
  inputPreviewAssetIdsByNodeId,
  inputPreviewSourceStateByNodeId,
}: Pick<
  CanvasWorkflowTemplateRailProps,
  | 'nodes'
  | 'inputSummaryByNodeId'
  | 'inputReferenceAssetIdsByNodeId'
  | 'inputPreviewAssetIdsByNodeId'
  | 'inputPreviewSourceStateByNodeId'
>): WorkflowTemplateGroup[] {
  const groups = new Map<string, WorkflowTemplateGroup>();

  for (const node of nodes) {
    const template = node.workflowTemplate;
    if (!template || template.kind !== 'video-reference') {
      continue;
    }

    const group = groups.get(template.id) ?? {
      id: template.id,
      label: template.label,
      steps: [],
    };
    const state = workflowStepStateForNode({
      node,
      inputSummary: inputSummaryByNodeId.get(node.id),
      referenceAssetIds: inputReferenceAssetIdsByNodeId.get(node.id),
      previewAssetIds: inputPreviewAssetIdsByNodeId.get(node.id),
      previewSourceState: inputPreviewSourceStateByNodeId.get(node.id),
    });

    group.steps.push({
      node,
      stepIndex: template.stepIndex,
      label: template.stepLabel,
      ...state,
    });
    groups.set(template.id, group);
  }

  return Array.from(groups.values())
    .map((group) => ({
      ...group,
      steps: group.steps.sort((left, right) => left.stepIndex - right.stepIndex),
    }))
    .sort((left, right) => left.steps[0].node.createdAt.localeCompare(right.steps[0].node.createdAt));
}

export const CanvasWorkflowTemplateRail = memo(function CanvasWorkflowTemplateRail({
  nodes,
  selectedNodeIds,
  inputSummaryByNodeId,
  inputReferenceAssetIdsByNodeId,
  inputPreviewAssetIdsByNodeId,
  inputPreviewSourceStateByNodeId,
  onFocusNode,
}: CanvasWorkflowTemplateRailProps) {
  const selectedNodeIdSet = useMemo(() => new Set(selectedNodeIds), [selectedNodeIds]);
  const groups = useMemo(() => buildTemplateGroups({
    nodes,
    inputSummaryByNodeId,
    inputReferenceAssetIdsByNodeId,
    inputPreviewAssetIdsByNodeId,
    inputPreviewSourceStateByNodeId,
  }), [
    inputPreviewAssetIdsByNodeId,
    inputPreviewSourceStateByNodeId,
    inputReferenceAssetIdsByNodeId,
    inputSummaryByNodeId,
    nodes,
  ]);
  const selectedTemplateId = nodes.find((node) => (
    selectedNodeIdSet.has(node.id) &&
    node.workflowTemplate?.kind === 'video-reference'
  ))?.workflowTemplate?.id;
  const activeGroup = groups.find((group) => group.id === selectedTemplateId) ?? groups[0];

  if (!activeGroup?.steps.length) {
    return null;
  }

  const readyCount = activeGroup.steps.filter((step) => step.state === 'complete' || step.state === 'ready').length;
  const activeStep = activeGroup.steps.find((step) => selectedNodeIdSet.has(step.node.id)) ??
    activeGroup.steps.find((step) => step.state !== 'complete') ??
    activeGroup.steps[activeGroup.steps.length - 1];

  return (
    <CanvasPanel
      className="workflow-template-rail canvas-float canvas-hud-panel"
      data-testid="workflow-template-rail"
      data-canvas-surface="workflow-template-rail"
      role="navigation"
      aria-label="视频链路阶段导航"
      onPointerDown={(event) => event.stopPropagation()}
    >
      <header className="workflow-template-rail__header">
        <span className="workflow-template-rail__eyebrow">
          <Sparkles size={14} />
          视频链路
        </span>
        <strong>{activeGroup.label}</strong>
        <small>{readyCount}/{activeGroup.steps.length} 就绪 · 当前：第 {activeStep.stepIndex} 步</small>
      </header>
      <div className="workflow-template-rail__steps">
        {activeGroup.steps.map((step) => {
          const selected = selectedNodeIdSet.has(step.node.id);
          return (
            <button
              className={`workflow-template-rail__step is-${step.state}${selected ? ' is-selected' : ''}`}
              data-testid={`workflow-template-rail-step-${step.stepIndex}`}
              key={step.node.id}
              type="button"
              aria-current={selected ? 'step' : undefined}
              title={`跳到第 ${step.stepIndex} 步：${step.label}，${step.stateLabel}`}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                onFocusNode(step.node.id);
              }}
            >
              <span className="workflow-template-rail__step-index">{step.stepIndex}</span>
              <span className="workflow-template-rail__step-copy">
                <strong>{step.label}</strong>
                <small>{step.stateLabel}</small>
              </span>
              <span className="workflow-template-rail__step-icon" aria-hidden="true">
                {stepIcon(step.state)}
              </span>
            </button>
          );
        })}
      </div>
    </CanvasPanel>
  );
});
