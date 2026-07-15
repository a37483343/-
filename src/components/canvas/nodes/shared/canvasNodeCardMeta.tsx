import type { ReactNode } from 'react';
import {
  Bot,
  Box,
  Clapperboard,
  FileAudio,
  FileVideo,
  Image as ImageIcon,
  MessageSquare,
  Send,
  Settings2,
  ShoppingBag,
  Type,
} from 'lucide-react';
import { ECOMMERCE_POSTER_NODE_TYPE } from '../../../../canvas/metaInstructionKinds';
import { getNodeDefinition } from '../../../../canvas/nodeRegistry';
import { isNodeError, isNodeRunning } from '../../../../canvas/features/execution/nodeRunState';
import type { CanvasNodeData, CanvasNodeType } from '../../../../types';

export const AGENT_KNOWLEDGE_TEST_PROMPT = [
  '请基于当前项目知识库完成一次 Agent 连通性检查：',
  '1. 总结你检索到的关键资料。',
  '2. 列出命中的知识标题或来源。',
  '3. 给出下一步可执行建议。',
  '如果没有命中知识库，请明确说明缺少哪些资料。',
].join('\n');

const typeMeta: Record<CanvasNodeType, { label: string; icon: ReactNode }> = {
  shotblock: { label: 'Shotblock 3D storyboard', icon: <Clapperboard size={18} /> },
  [ECOMMERCE_POSTER_NODE_TYPE]: { label: '电商海报通用节点', icon: <ShoppingBag size={18} /> },
  prompt: { label: 'Prompt 节点', icon: <MessageSquare size={18} /> },
  'model-call': { label: '模型调用节点', icon: <Send size={18} /> },
  result: { label: '结果节点', icon: <ImageIcon size={18} /> },
  'text-organize': { label: '文本整理节点', icon: <Type size={18} /> },
  'media-prompt': { label: '图片/视频提示词节点', icon: <FileVideo size={18} /> },
  api: { label: 'API 设置', icon: <Settings2 size={18} /> },
  text: { label: '文本', icon: <Type size={18} /> },
  image: { label: '图片预览', icon: <ImageIcon size={18} /> },
  video: { label: '视频', icon: <FileVideo size={18} /> },
  audio: { label: '音频', icon: <FileAudio size={18} /> },
  scene3d: { label: '3D 取景', icon: <Box size={18} /> },
  director: { label: '已停用节点', icon: <Box size={18} /> },
  agent: { label: 'Agent', icon: <Bot size={18} /> },
  generator: { label: '图片生成', icon: <ImageIcon size={18} /> },
};

export function isResultNode(node: CanvasNodeData) {
  return node.type === 'result' || node.type === 'image';
}

export function hasInputPorts(node: CanvasNodeData) {
  return getNodeDefinition(node.type).ports.some((port) => port.direction === 'input');
}

export function canvasNodeTypeMeta(type: CanvasNodeType) {
  return typeMeta[type] ?? typeMeta['model-call'];
}

export function canvasStatusLabel(status: CanvasNodeData['status']) {
  if (isNodeRunning(status)) {
    return '生成中';
  }
  if (isNodeError(status)) {
    return '异常';
  }
  if (status === 'success') {
    return '完成';
  }
  return status;
}
