import { memo, type PointerEvent } from 'react';
import type { CanvasNodeData } from '../../../types';

function stopAgentInput(event: PointerEvent<HTMLElement>) {
  event.stopPropagation();
}

export const AgentTaskBox = memo(function AgentTaskBox({
  node,
  contextChips,
  onPatchNode,
}: {
  node: CanvasNodeData;
  contextChips: string[];
  onPatchNode: (id: string, patch: Partial<CanvasNodeData>, options?: { persist?: boolean; undo?: boolean }) => void;
}) {
  return (
    <section className="agent-node-task-box">
      <header>
        <span>Agent 任务</span>
      </header>
      <textarea
        value={node.prompt ?? ''}
        placeholder="描述这个 Agent 节点要完成的任务..."
        rows={3}
        onPointerDown={stopAgentInput}
        onChange={(event) => onPatchNode(node.id, { prompt: event.target.value })}
      />
      <div className="agent-node-context-chips">
        {contextChips.map((chip) => (
          <span key={chip}>{chip}</span>
        ))}
      </div>
    </section>
  );
});
