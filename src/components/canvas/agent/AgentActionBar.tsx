import { FilePlus2, Image as ImageIcon, Loader2, Save, Square, Trash2, Wand2 } from 'lucide-react';
import { memo } from 'react';

export const AgentActionBar = memo(function AgentActionBar({
  running,
  canStop,
  canUseContent,
  imageActionRunning,
  hasMessages,
  canCreateImages,
  onStop,
  onWriteBack,
  onCreateText,
  onCreateImages,
  onSaveMemory,
  onClear,
}: {
  running: boolean;
  canStop: boolean;
  canUseContent: boolean;
  imageActionRunning: boolean;
  hasMessages: boolean;
  canCreateImages: boolean;
  onStop: () => void;
  onWriteBack: () => void;
  onCreateText: () => void;
  onCreateImages: () => void;
  onSaveMemory: () => void;
  onClear: () => void;
}) {
  return (
    <footer className="agent-node-action-bar">
      <button type="button" disabled={!running || !canStop} onClick={onStop}>
        <Square size={12} />
        停止
      </button>
      <button type="button" disabled={!canUseContent} onClick={onWriteBack}>
        <Wand2 size={12} />
        写回
      </button>
      <button type="button" disabled={!canUseContent} onClick={onCreateText}>
        <FilePlus2 size={12} />
        建文本
      </button>
      <button type="button" disabled={!canUseContent || !canCreateImages || imageActionRunning} onClick={onCreateImages}>
        {imageActionRunning ? <Loader2 className="is-spinning" size={12} /> : <ImageIcon size={12} />}
        生成图
      </button>
      <button type="button" disabled={!canUseContent} onClick={onSaveMemory}>
        <Save size={12} />
        存记忆
      </button>
      <button type="button" disabled={!hasMessages && !canUseContent} onClick={onClear}>
        <Trash2 size={12} />
        清空
      </button>
    </footer>
  );
});
