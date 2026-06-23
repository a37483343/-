import type { PointerEvent, ReactNode, RefObject } from 'react';
import type { CanvasNodeData } from '../../../types';
import { NodeModeChips } from './shared';

interface CanvasNodeSelectedControlsProps {
  node: CanvasNodeData;
  nodeViewSelectedControls?: ReactNode;
  generatorControls?: ReactNode;
  metaInstructionControls?: ReactNode;
  agentControls?: ReactNode;
  promptEditorRef: RefObject<HTMLTextAreaElement | null>;
  promptPlaceholder: string;
  isResult: boolean;
  isGenerator: boolean;
  isMetaInstruction: boolean;
  isAgent: boolean;
  isInlineTextNode: boolean;
  fallbackNote: ReactNode;
  onPatch: (id: string, patch: Partial<CanvasNodeData>, options?: { persist?: boolean; undo?: boolean }) => void;
  onStopPointerDown: (event: PointerEvent<HTMLElement>) => void;
  onNextPhase: (label: string) => void;
}

export function CanvasNodeSelectedControls({
  node,
  nodeViewSelectedControls,
  generatorControls,
  metaInstructionControls,
  agentControls,
  promptEditorRef,
  promptPlaceholder,
  isResult,
  isGenerator,
  isMetaInstruction,
  isAgent,
  isInlineTextNode,
  fallbackNote,
  onPatch,
  onStopPointerDown,
  onNextPhase,
}: CanvasNodeSelectedControlsProps) {
  const showFallbackNote = !nodeViewSelectedControls &&
    node.type !== 'prompt' &&
    node.type !== 'text' &&
    !isMetaInstruction &&
    !isAgent;

  return (
    <>
      {nodeViewSelectedControls}

      {!nodeViewSelectedControls && isGenerator ? generatorControls : null}

      {!isResult && !isGenerator ? (
        <>
          {!nodeViewSelectedControls ? (
            <>
              {isInlineTextNode || isMetaInstruction || isAgent ? null : (
                <NodeModeChips
                  mode={node.type === 'agent' ? 'agent' : undefined}
                  nodeType={node.type}
                  onNextPhase={onNextPhase}
                  onStopPointerDown={onStopPointerDown}
                />
              )}
              {isMetaInstruction || isAgent ? null : (
                <textarea
                  ref={promptEditorRef}
                  className="node-prompt-field"
                  value={node.prompt ?? ''}
                  placeholder={promptPlaceholder}
                  onPointerDown={onStopPointerDown}
                  onChange={(event) => onPatch(node.id, { prompt: event.target.value })}
                />
              )}
            </>
          ) : null}
          {metaInstructionControls}
          {isAgent && !nodeViewSelectedControls ? agentControls : null}
          {showFallbackNote ? fallbackNote : null}
        </>
      ) : null}
    </>
  );
}
