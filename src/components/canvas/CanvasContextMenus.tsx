import {
  Bot,
  FileVideo,
  Image as ImageIcon,
  Type,
  X,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { PORTS } from '../../canvas/nodeRegistry';
import type { CanvasEdgeHandle, CanvasPoint } from '../../types';
import { CanvasIconButton, CanvasMenu } from './ui';

export { CanvasNodePieMenu as CanvasCreateMenu } from './CanvasNodePieMenu';

export type CanvasConnectionActionType = 'text' | 'image-preview' | 'image' | 'video' | 'agent';

export interface ConnectionActionMenuState {
  x: number;
  y: number;
  world: CanvasPoint;
  fromNodeId: string;
  fromHandle: CanvasEdgeHandle;
  fromPortId: string;
}
interface ConnectionActionMenuProps {
  state: ConnectionActionMenuState;
  onSelect: (type: CanvasConnectionActionType) => void;
  onClose: () => void;
}

const connectionActionItems: Array<{
  type: CanvasConnectionActionType;
  title: string;
  subtitle: string;
  icon: ReactNode;
  imageOutputOnly?: boolean;
}> = [
  { type: 'text', title: '大模型语言', subtitle: 'Gemini、GPT5.5、DeepSeek 文本推理', icon: <Type size={19} /> },
  { type: 'image-preview', title: '图片预览', subtitle: '接收上游图片并放大预览', icon: <ImageIcon size={19} />, imageOutputOnly: true },
  { type: 'image', title: '图片', subtitle: '生成图像或参考图延展', icon: <ImageIcon size={19} /> },
  { type: 'video', title: '视频', subtitle: '视频提示词与占位节点', icon: <FileVideo size={19} /> },
  { type: 'agent', title: '脚本 / Agent', subtitle: '检索知识库并执行任务', icon: <Bot size={19} /> },
];

export function ConnectionActionMenu({ state, onSelect, onClose }: ConnectionActionMenuProps) {
  const visibleItems = connectionActionItems.filter((item) => (
    !item.imageOutputOnly ||
    state.fromPortId === PORTS.imageOut ||
    state.fromPortId === PORTS.generatorImagesOut
  ));

  return (
    <CanvasMenu className="connection-action-menu" style={{ left: state.x, top: state.y }}>
      <div className="connection-action-menu__header">
        <strong>引用该节点生成</strong>
        <CanvasIconButton title="关闭" onClick={onClose}>
          <X size={14} />
        </CanvasIconButton>
      </div>
      <div className="connection-action-menu__list">
        {visibleItems.map((item) => (
          <button
            className="connection-action-item"
            type="button"
            key={item.type}
            onClick={() => onSelect(item.type)}
          >
            <span className="connection-action-item__icon">{item.icon}</span>
            <span>
              <strong>{item.title}</strong>
              <small>{item.subtitle}</small>
            </span>
          </button>
        ))}
      </div>
    </CanvasMenu>
  );
}
