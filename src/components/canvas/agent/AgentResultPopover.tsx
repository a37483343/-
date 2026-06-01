import { FileText } from 'lucide-react';
import { memo, type PointerEvent } from 'react';
import { AgentActionBar } from './AgentActionBar';

function stopResultPopoverPointer(event: PointerEvent<HTMLElement>) {
  event.stopPropagation();
}

export const AgentResultPopover = memo(function AgentResultPopover({
  open,
  running,
  canStop,
  canUseContent,
  imageActionRunning,
  hasMessages,
  canCreateImages,
  preview,
  onStop,
  onWriteBack,
  onCreateText,
  onCreateImages,
  onSaveMemory,
  onClear,
}: {
  open: boolean;
  running: boolean;
  canStop: boolean;
  canUseContent: boolean;
  imageActionRunning: boolean;
  hasMessages: boolean;
  canCreateImages: boolean;
  preview: string;
  onStop: () => void;
  onWriteBack: () => void;
  onCreateText: () => void;
  onCreateImages: () => void;
  onSaveMemory: () => void;
  onClear: () => void;
}) {
  if (!open) {
    return null;
  }

  return (
    <section className="agent-node-result-popover" onPointerDown={stopResultPopoverPointer}>
      <header>
        <span><FileText size={13} /> 结果与操作</span>
        <strong>{canUseContent ? '可使用' : running ? '生成中' : '无结果'}</strong>
      </header>
      <div className={`agent-node-result-preview ${preview ? '' : 'is-empty'}`}>
        <span>结果预览</span>
        <p>{preview || '运行 Agent 后，这里会显示可写回、建文本、生成图或保存到知识库的结果。'}</p>
      </div>
      <AgentActionBar
        running={running}
        canStop={canStop}
        canUseContent={canUseContent}
        imageActionRunning={imageActionRunning}
        hasMessages={hasMessages}
        canCreateImages={canCreateImages}
        onStop={onStop}
        onWriteBack={onWriteBack}
        onCreateText={onCreateText}
        onCreateImages={onCreateImages}
        onSaveMemory={onSaveMemory}
        onClear={onClear}
      />
    </section>
  );
});
