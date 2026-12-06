import { useState, useRef, useEffect, useCallback, memo } from 'react';
import type { KeyboardEvent, ChangeEvent, DragEvent, PointerEvent } from 'react';
import {
  Sparkles,
  Command,
  AtSign,
  ArrowRight,
  Wand2,
  GitFork,
  Link,
  Sliders,
  LayoutGrid,
  Paperclip,
  Send,
  Loader2,
} from 'lucide-react';
import type { CanvasNodeData } from '../../types';

export interface SlashCommand {
  id: string;
  name: string;
  description: string;
  icon: typeof Sparkles;
  promptTemplate: string;
}

export const SLASH_COMMANDS: SlashCommand[] = [
  {
    id: 'prompt',
    name: '/prompt',
    description: '智能优化并扩充构图与细节提示词',
    icon: Wand2,
    promptTemplate: '请为所选节点优化提示词，强化光影质感与构图细节：',
  },
  {
    id: 'variations',
    name: '/variations',
    description: '基于当前节点画面构思 4 组风格变体',
    icon: GitFork,
    promptTemplate: '请分析当前画面的核心主体，构思 4 个不同视角的衍生变体方案：',
  },
  {
    id: 'connect',
    name: '/connect',
    description: '智能分析并自动连线上下游未连接节点',
    icon: Link,
    promptTemplate: '检查画布中的提示词与生图节点，并建议最优的连线与传参拓扑：',
  },
  {
    id: 'upscale',
    name: '/upscale',
    description: '增强细节分辨率并调整高清生图参数',
    icon: Sliders,
    promptTemplate: '提升目标画面的清晰度，补充精细的材质纹理与微距细节：',
  },
  {
    id: 'workflow',
    name: '/workflow',
    description: '重新规划画布节点排版并整理工作流架构',
    icon: LayoutGrid,
    promptTemplate: '为当前项目规划完整的多阶段 AI 协同创作工作流：',
  },
];

interface AiCommandBarProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: (text: string) => void;
  availableNodes: CanvasNodeData[];
  placeholder?: string;
  loading?: boolean;
  onDropFiles?: (files: FileList) => void;
  onUploadImage?: () => void;
  onCoCreate?: () => void;
  canCoCreate?: boolean;
  coCreateLoading?: boolean;
}

export const AiCommandBar = memo(function AiCommandBar({
  value,
  onChange,
  onSubmit,
  availableNodes,
  placeholder = '输入指令，支持 / 命令与 @ 节点引用...',
  loading = false,
  onDropFiles,
  onUploadImage,
  onCoCreate,
  canCoCreate = false,
  coCreateLoading = false,
}: AiCommandBarProps) {
  const [slashMenuOpen, setSlashMenuOpen] = useState(false);
  const [atMenuOpen, setAtMenuOpen] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [isDragOver, setIsDragOver] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  // Filter slash commands
  const slashQuery = value.startsWith('/') ? value.slice(1).split(' ')[0].toLowerCase() : '';
  const filteredSlashCommands = SLASH_COMMANDS.filter((cmd) =>
    cmd.name.toLowerCase().includes(slashQuery) || cmd.description.toLowerCase().includes(slashQuery)
  );

  // Filter at nodes
  const atIndex = value.lastIndexOf('@');
  const atQuery = atIndex >= 0 ? value.slice(atIndex + 1).split(' ')[0].toLowerCase() : '';
  const filteredNodes = availableNodes.filter((node) =>
    (node.title || node.type).toLowerCase().includes(atQuery)
  ).slice(0, 6);

  useEffect(() => {
    if (value.startsWith('/') && !value.includes(' ')) {
      setSlashMenuOpen(true);
      setAtMenuOpen(false);
      setSelectedIndex(0);
    } else {
      setSlashMenuOpen(false);
    }

    if (atIndex >= 0 && !value.slice(atIndex).includes(' ')) {
      setAtMenuOpen(true);
      setSlashMenuOpen(false);
      setSelectedIndex(0);
    } else {
      setAtMenuOpen(false);
    }
  }, [value, atIndex]);

  const selectSlashCommand = useCallback((command: SlashCommand) => {
    onChange(`${command.promptTemplate} `);
    setSlashMenuOpen(false);
    inputRef.current?.focus();
  }, [onChange]);

  const selectAtNode = useCallback((node: CanvasNodeData) => {
    const beforeAt = value.slice(0, atIndex);
    const nodeLabel = node.title || node.type;
    onChange(`${beforeAt}@${nodeLabel} `);
    setAtMenuOpen(false);
    inputRef.current?.focus();
  }, [atIndex, onChange, value]);

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (slashMenuOpen && filteredSlashCommands.length > 0) {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setSelectedIndex((i) => (i + 1) % filteredSlashCommands.length);
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        setSelectedIndex((i) => (i - 1 + filteredSlashCommands.length) % filteredSlashCommands.length);
        return;
      }
      if (event.key === 'Enter' || event.key === 'Tab') {
        event.preventDefault();
        selectSlashCommand(filteredSlashCommands[selectedIndex]);
        return;
      }
      if (event.key === 'Escape') {
        setSlashMenuOpen(false);
        return;
      }
    }

    if (atMenuOpen && filteredNodes.length > 0) {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setSelectedIndex((i) => (i + 1) % filteredNodes.length);
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        setSelectedIndex((i) => (i - 1 + filteredNodes.length) % filteredNodes.length);
        return;
      }
      if (event.key === 'Enter' || event.key === 'Tab') {
        event.preventDefault();
        selectAtNode(filteredNodes[selectedIndex]);
        return;
      }
      if (event.key === 'Escape') {
        setAtMenuOpen(false);
        return;
      }
    }

    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      if (value.trim() && !loading) {
        onSubmit(value.trim());
      }
    }
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = () => {
    setIsDragOver(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0 && onDropFiles) {
      onDropFiles(e.dataTransfer.files);
      return;
    }

    const textData = e.dataTransfer.getData('text/plain');
    const nodeId = e.dataTransfer.getData('application/canvas-node-id');

    if (nodeId) {
      const droppedNode = availableNodes.find((n) => n.id === nodeId);
      const label = droppedNode?.title || droppedNode?.type || 'Node';
      onChange(`${value ? `${value} ` : ''}@${label} `);
      inputRef.current?.focus();
      return;
    }

    if (textData) {
      onChange(`${value ? `${value} ` : ''}${textData}`);
      inputRef.current?.focus();
    }
  };

  return (
    <div
      className={`ai-command-bar ${isDragOver ? 'is-drag-over' : ''} ${loading ? 'is-loading' : ''}`}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Autocomplete Popup: Slash Commands */}
      {slashMenuOpen && filteredSlashCommands.length > 0 ? (
        <div className="ai-command-palette-menu" role="listbox">
          <div className="ai-command-palette-menu__header">
            <Command size={11} />
            <span>可用快捷指令</span>
          </div>
          {filteredSlashCommands.map((cmd, idx) => {
            const Icon = cmd.icon;
            return (
              <div
                key={cmd.id}
                role="option"
                aria-selected={idx === selectedIndex}
                className={`ai-command-palette-item ${idx === selectedIndex ? 'is-selected' : ''}`}
                onMouseEnter={() => setSelectedIndex(idx)}
                onClick={() => selectSlashCommand(cmd)}
              >
                <div className="ai-command-palette-item__icon">
                  <Icon size={14} />
                </div>
                <div className="ai-command-palette-item__content">
                  <strong>{cmd.name}</strong>
                  <p>{cmd.description}</p>
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      {/* Autocomplete Popup: Node References */}
      {atMenuOpen && filteredNodes.length > 0 ? (
        <div className="ai-command-palette-menu" role="listbox">
          <div className="ai-command-palette-menu__header">
            <AtSign size={11} />
            <span>引用画布节点</span>
          </div>
          {filteredNodes.map((node, idx) => (
            <div
              key={node.id}
              role="option"
              aria-selected={idx === selectedIndex}
              className={`ai-command-palette-item ${idx === selectedIndex ? 'is-selected' : ''}`}
              onMouseEnter={() => setSelectedIndex(idx)}
              onClick={() => selectAtNode(node)}
            >
              <div className="ai-command-palette-item__chip">
                <span>{node.type}</span>
              </div>
              <div className="ai-command-palette-item__content">
                <strong>@{node.title || node.type}</strong>
                <p>已连接到画布上下文</p>
              </div>
            </div>
          ))}
        </div>
      ) : null}

      <div className="ai-command-bar__inner">
        <textarea
          ref={inputRef}
          className="ai-command-bar__input"
          value={value}
          onChange={(e: ChangeEvent<HTMLTextAreaElement>) => onChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          rows={2}
          onPointerDown={(e: PointerEvent<HTMLTextAreaElement>) => e.stopPropagation()}
        />

        <div className="ai-command-bar__footer">
          <div className="ai-command-bar__tools">
            {onUploadImage ? (
              <button
                type="button"
                className="ai-command-bar__tool-btn"
                title="上传图片，可拖到画布生成节点，也可用 @ 引用"
                onClick={onUploadImage}
              >
                <Paperclip size={13} />
                <span>图片</span>
              </button>
            ) : null}

            {onCoCreate ? (
              <button
                type="button"
                className="ai-command-bar__tool-btn"
                title={canCoCreate ? '把当前输入、图片和选中节点上下文交给 AI 做需求共创' : '请先在画布中选中一个节点'}
                disabled={!canCoCreate || coCreateLoading}
                onClick={onCoCreate}
              >
                {coCreateLoading ? <Loader2 className="is-spinning" size={13} /> : <Sparkles size={13} />}
                <span>需求共创</span>
              </button>
            ) : null}

            <div className="ai-command-bar__hints">
              <span className="ai-command-bar__hint-chip">
                <code>/</code> 命令
              </span>
              <span className="ai-command-bar__hint-chip">
                <code>@</code> 引用
              </span>
            </div>
          </div>

          <button
            type="button"
            className="ai-command-bar__submit-btn"
            disabled={!value.trim() || loading}
            title="发送 (Ctrl/Cmd + Enter)"
            onClick={() => {
              if (value.trim() && !loading) {
                onSubmit(value.trim());
              }
            }}
          >
            {loading ? <Loader2 className="is-spinning" size={13} /> : <Send size={13} />}
            <span>发送</span>
          </button>
        </div>
      </div>
    </div>
  );
});
