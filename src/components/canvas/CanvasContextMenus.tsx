import {
  Bot,
  Box,
  Clapperboard,
  Clipboard,
  FileVideo,
  Image as ImageIcon,
  Maximize2,
  Send,
  Sparkles,
  ShoppingBag,
  Type,
  Upload,
  X,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { PORTS } from '../../canvas/nodeRegistry';
import type { CanvasEdgeHandle, CanvasPoint } from '../../types';
import { CanvasIconButton, CanvasMenu, CanvasMenuItemButton } from './ui';

export type CanvasConnectionActionType = 'text' | 'image-preview' | 'image' | 'video' | 'agent';

export interface ConnectionActionMenuState {
  x: number;
  y: number;
  world: CanvasPoint;
  fromNodeId: string;
  fromHandle: CanvasEdgeHandle;
  fromPortId: string;
}

interface MenuPosition {
  x: number;
  y: number;
}

interface CanvasCreateMenuProps {
  state: MenuPosition;
  onUpload: () => void;
  onAddText: () => void;
  onAddEcommercePoster: () => void;
  onAddImagePreview: () => void;
  onAddScene3D: () => void;
  onAddShotblock: () => void;
  onAddImageGeneration: () => void;
  onAddVideoReferenceTemplate: () => void;
  onAddVideo: () => void;
  onAddAgent: () => void;
  onFitScreen: () => void;
  onPaste: () => void;
}

interface ConnectionActionMenuProps {
  state: ConnectionActionMenuState;
  onSelect: (type: CanvasConnectionActionType) => void;
  onClose: () => void;
}

function MenuItem({ children, icon, onClick }: { children: ReactNode; icon: ReactNode; onClick: () => void }) {
  return (
    <CanvasMenuItemButton onClick={onClick}>
      {icon}
      <span>{children}</span>
    </CanvasMenuItemButton>
  );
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

export function CanvasCreateMenu({
  state,
  onUpload,
  onAddText,
  onAddEcommercePoster,
  onAddImagePreview,
  onAddScene3D,
  onAddShotblock,
  onAddImageGeneration,
  onAddVideoReferenceTemplate,
  onAddVideo,
  onAddAgent,
  onFitScreen,
  onPaste,
}: CanvasCreateMenuProps) {
  return (
    <CanvasMenu style={{ left: state.x, top: state.y }}>
      <MenuItem icon={<Upload size={16} />} onClick={onUpload}>
        上传
      </MenuItem>
      <MenuItem icon={<Type size={16} />} onClick={onAddText}>
        添加文本节点
      </MenuItem>
      <MenuItem icon={<ShoppingBag size={16} />} onClick={onAddEcommercePoster}>
        添加电商海报通用节点
      </MenuItem>
      <MenuItem icon={<ImageIcon size={16} />} onClick={onAddImagePreview}>
        添加图片预览节点
      </MenuItem>
      <MenuItem icon={<Box size={16} />} onClick={onAddScene3D}>
        添加 3D 取景节点
      </MenuItem>
      <MenuItem icon={<Clapperboard size={16} />} onClick={onAddShotblock}>
        添加 Shotblock 3D 分镜节点
      </MenuItem>
      <MenuItem icon={<Send size={16} />} onClick={onAddImageGeneration}>
        添加图片生成节点
      </MenuItem>
      <MenuItem icon={<Sparkles size={16} />} onClick={onAddVideoReferenceTemplate}>
        视频同款链路
      </MenuItem>
      <MenuItem icon={<FileVideo size={16} />} onClick={onAddVideo}>
        添加视频节点
      </MenuItem>
      <MenuItem icon={<Bot size={16} />} onClick={onAddAgent}>
        添加Agent节点
      </MenuItem>
      <MenuItem icon={<Maximize2 size={16} />} onClick={onFitScreen}>
        适应屏幕
      </MenuItem>
      <div className="canvas-menu-separator" role="separator" />
      <MenuItem icon={<Clipboard size={16} />} onClick={onPaste}>
        粘贴
      </MenuItem>
    </CanvasMenu>
  );
}
