import { useEffect, useMemo } from 'react';
import { codexCanvasAgentProjectId } from '../../../canvas/agent/codexAgentScope';
import {
  useAgentEngineStore,
  type CodexPanelMessage,
} from '../../../store/agentEngineStore';
import type { CanvasNodeData } from '../../../types';

export interface AgentActivityItem {
  id: string;
  label: string;
  detail: string;
  tone: 'thinking' | 'tool' | 'result' | 'error' | 'idle';
  streaming?: boolean;
}

const EMPTY_MESSAGES: CodexPanelMessage[] = [];

export function compactAgentText(content: string, limit = 180) {
  const clean = content.replace(/\s+/g, ' ').trim();
  if (clean.length <= limit) {
    return clean;
  }
  return `${clean.slice(0, limit - 1)}...`;
}

function latestAssistantContent(messages: CodexPanelMessage[], fallback?: string) {
  const assistant = [...messages].reverse().find((message) => (
    message.role === 'assistant' &&
    message.kind === 'message' &&
    Boolean(message.content.trim())
  ));
  return assistant?.content.trim() || fallback?.trim() || '';
}

function activityLabel(message: CodexPanelMessage) {
  if (message.kind === 'thinking') return '思考中';
  if (message.kind === 'tool') return '调用工具';
  if (message.kind === 'image') return '生成图片';
  if (message.kind === 'error') return '执行异常';
  return message.role === 'assistant' ? '生成结果' : '记录';
}

function activityTone(message: CodexPanelMessage): AgentActivityItem['tone'] {
  if (message.kind === 'thinking') return 'thinking';
  if (message.kind === 'tool' || message.kind === 'image') return 'tool';
  if (message.kind === 'error') return 'error';
  return 'result';
}

function createActivityItems(messages: CodexPanelMessage[], running: boolean, codexMode: boolean): AgentActivityItem[] {
  const recent = messages
    .filter((message) => (
      message.kind === 'thinking' ||
      message.kind === 'tool' ||
      message.kind === 'image' ||
      message.kind === 'error'
    ))
    .slice(-3)
    .map((message) => ({
      id: message.id,
      label: activityLabel(message),
      detail: compactAgentText(message.content || '等待输出', 140),
      tone: activityTone(message),
      streaming: message.status === 'streaming',
    }));

  if (recent.length) {
    return recent;
  }

  if (running) {
    return [{
      id: 'waiting',
      label: '等待事件',
      detail: codexMode ? 'Codex 正在启动会话或准备返回流式结果。' : 'Agent 正在执行节点任务。',
      tone: 'thinking',
      streaming: true,
    }];
  }

  return [{
    id: 'idle',
    label: '待运行',
    detail: codexMode ? '运行后会显示思考、工具调用和结果。' : '运行后会显示执行状态和结果。',
    tone: 'idle',
  }];
}

export function useAgentNodeRuntime(
  projectId: string | undefined,
  node: CanvasNodeData,
  options: { connectCodexEvents?: boolean } = {},
) {
  const sessionProjectId = codexCanvasAgentProjectId(projectId, node.id);
  const messages = useAgentEngineStore((state) => state.messagesByProject[sessionProjectId] ?? EMPTY_MESSAGES);
  const busy = useAgentEngineStore((state) => Boolean(state.busyProjectIds[sessionProjectId]));
  const connectProjectEvents = useAgentEngineStore((state) => state.connectProjectEvents);
  const interruptCodexTurn = useAgentEngineStore((state) => state.interruptCodexTurn);
  const clearCodexMessages = useAgentEngineStore((state) => state.clearCodexMessages);
  const running = busy || node.status === 'running' || node.status === 'generating';
  const content = latestAssistantContent(messages, node.textOutput);
  const preview = content ? compactAgentText(content, 260) : '';
  const codexMode = Boolean(options.connectCodexEvents);
  const activities = useMemo(() => createActivityItems(messages, running, codexMode), [codexMode, messages, running]);

  useEffect(() => {
    if (!options.connectCodexEvents) {
      return;
    }
    connectProjectEvents(sessionProjectId);
  }, [connectProjectEvents, options.connectCodexEvents, sessionProjectId]);

  return {
    sessionProjectId,
    messages,
    running,
    content,
    preview,
    activities,
    interruptCodexTurn,
    clearCodexMessages,
  };
}
