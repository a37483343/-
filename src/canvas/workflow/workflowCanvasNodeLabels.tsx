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
import type { ReactNode } from 'react';
import { ECOMMERCE_POSTER_NODE_TYPE } from '../metaInstructionKinds';
import type { CanvasNodeType } from '../../types';

export const workflowCanvasNodeTypeMeta: Record<CanvasNodeType, { label: string; icon: ReactNode }> = {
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

export function getWorkflowCanvasNodeTypeLabel(type: CanvasNodeType) {
  return workflowCanvasNodeTypeMeta[type]?.label ?? workflowCanvasNodeTypeMeta['model-call'].label;
}
