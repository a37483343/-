import { useState } from 'react';
import type { CodexImageWorkflowResult } from '../../../canvas/codexImageWorkflow';
import { PORTS } from '../../../canvas/nodeRegistry';
import { upsertKnowledge } from '../../../knowledge/storage/knowledgeRepository';
import { useToastStore } from '../../../store/toastStore';
import { useWorkflowStore } from '../../../store/workflowStore';
import type { CanvasNodeData } from '../../../types';
import { compactAgentText } from './useAgentNodeRuntime';

interface UseAgentNodeActionsInput {
  projectId?: string;
  node: CanvasNodeData;
  content: string;
  onPatchNode: (id: string, patch: Partial<CanvasNodeData>, options?: { persist?: boolean; undo?: boolean }) => void;
  onCreateCodexImageWorkflow?: (content: string) => Promise<CodexImageWorkflowResult>;
}

export function useAgentNodeActions({
  projectId,
  node,
  content,
  onPatchNode,
  onCreateCodexImageWorkflow,
}: UseAgentNodeActionsInput) {
  const pushToast = useToastStore((state) => state.pushToast);
  const [imageActionRunning, setImageActionRunning] = useState(false);
  const canUseContent = Boolean(content.trim());

  function writeBack() {
    if (!canUseContent) return;
    onPatchNode(node.id, {
      textOutput: content,
      status: 'success',
      error: undefined,
    });
    pushToast({ tone: 'success', title: '已写回 Agent 节点' });
  }

  function createTextNode() {
    if (!canUseContent) return;
    const workflow = useWorkflowStore.getState();
    const textNode = workflow.addCanvasNode('text', {
      x: node.position.x + node.size.width + 96,
      y: node.position.y + 36,
    }, {
      title: `${node.title || 'Codex'} 结果`,
      prompt: '',
      textOutput: content,
      size: { width: 560, height: 315 },
      status: 'success',
    });
    workflow.addCanvasEdge({
      fromNodeId: node.id,
      fromHandle: 'right',
      fromPortId: 'output',
      toNodeId: textNode.id,
      toHandle: 'left',
      toPortId: PORTS.textIn,
      type: 'text-result',
    });
    pushToast({ tone: 'success', title: '已创建结果文本节点' });
  }

  async function createImageWorkflow() {
    if (!canUseContent || !onCreateCodexImageWorkflow || imageActionRunning) return;
    setImageActionRunning(true);
    try {
      const result = await onCreateCodexImageWorkflow(content);
      pushToast({
        tone: result.ok ? 'success' : 'error',
        title: result.ok ? '已创建图片生成节点' : '未识别到图片提示词',
        detail: result.message,
      });
    } catch (error) {
      pushToast({
        tone: 'error',
        title: '生成图片工作流失败',
        detail: error instanceof Error ? error.message : '无法创建图片生成节点。',
      });
    } finally {
      setImageActionRunning(false);
    }
  }

  function saveMemory() {
    if (!canUseContent) return;
    upsertKnowledge({
      type: 'agent-output',
      title: `${node.title || 'Codex Agent'} 输出`,
      content,
      tags: ['agent-output', 'codex', 'canvas-node'],
      summary: compactAgentText(content, 500),
      relatedNodeIds: [node.id],
      metadata: {
        source: 'agent',
        taskType: 'custom',
        sourceTask: node.prompt,
      },
    }, projectId);
    pushToast({ tone: 'success', title: '已保存到知识库' });
  }

  return {
    canUseContent,
    imageActionRunning,
    writeBack,
    createTextNode,
    createImageWorkflow,
    saveMemory,
  };
}
