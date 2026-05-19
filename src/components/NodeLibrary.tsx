import { Bot, FileAudio, FileVideo, Image, Sparkles, Type } from 'lucide-react';
import type { ReactNode } from 'react';
import { useWorkflowStore } from '../store/workflowStore';
import type { CanvasNodeType } from '../types';

const nodeTemplates: Array<{
  type: CanvasNodeType;
  title: string;
  description: string;
  icon: ReactNode;
}> = [
  { type: 'generator', title: '图片生成', description: 'Prompt、模型、比例和数量控制。', icon: <Sparkles size={18} /> },
  { type: 'image', title: '图片节点', description: '上传、拖入或粘贴图片。', icon: <Image size={18} /> },
  { type: 'text', title: '文本节点', description: '记录提示词、设定和说明。', icon: <Type size={18} /> },
  { type: 'video', title: '视频节点', description: '占位视频生成链路。', icon: <FileVideo size={18} /> },
  { type: 'audio', title: '音频节点', description: '占位音频生成链路。', icon: <FileAudio size={18} /> },
  { type: 'agent', title: 'Agent 节点', description: '占位自动化编排入口。', icon: <Bot size={18} /> },
];

export function NodeLibrary() {
  const addCanvasNode = useWorkflowStore((state) => state.addCanvasNode);
  const canvasNodes = useWorkflowStore((state) => state.canvasNodes);

  function addNode(type: CanvasNodeType) {
    const offset = canvasNodes.length * 28;
    addCanvasNode(type, { x: 180 + offset, y: 120 + offset });
  }

  return (
    <aside className="node-library">
      <div className="panel-heading">
        <p className="eyebrow">Canvas Kit</p>
        <h2>节点库</h2>
      </div>
      <div className="node-library-list">
        {nodeTemplates.map((node) => (
          <button
            className="node-library-item"
            key={node.type}
            type="button"
            onClick={() => addNode(node.type)}
          >
            <span className="node-library-icon node-library-icon--idle">
              {node.icon}
            </span>
            <span>
              <strong>{node.title}</strong>
              <small>{node.description}</small>
            </span>
          </button>
        ))}
      </div>
      <div className="config-note">
        也可以在画布空白处右键添加节点，或把图片文件直接拖进画布。
      </div>
    </aside>
  );
}
