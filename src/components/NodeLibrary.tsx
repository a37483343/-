import { FileVideo, Image, Send, Sparkles, Type, WandSparkles } from 'lucide-react';
import type { ReactNode } from 'react';
import { useWorkflowStore } from '../store/workflowStore';
import type { CanvasNodeType } from '../types';

const nodeTemplates: Array<{
  type: CanvasNodeType;
  title: string;
  description: string;
  icon: ReactNode;
}> = [
  { type: 'prompt-optimizer', title: '提示词优化节点', description: '把原始提示词整理为结构化可控版本。', icon: <WandSparkles size={18} /> },
  { type: 'prompt', title: 'Prompt 节点', description: '输入原始提示词、设定和上下文。', icon: <Sparkles size={18} /> },
  { type: 'model-call', title: '模型调用节点', description: '连接 Prompt 或参考图并执行模型调用。', icon: <Send size={18} /> },
  { type: 'result', title: '结果节点', description: '承接模型输出、图片或最终结果。', icon: <Image size={18} /> },
  { type: 'text-organize', title: '文本整理节点', description: '整理、改写或结构化文本内容。', icon: <Type size={18} /> },
  { type: 'media-prompt', title: '图片/视频提示词节点', description: '占位保存图片和视频生成提示词。', icon: <FileVideo size={18} /> },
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
