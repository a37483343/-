import { agentKnowledgeScopeLabel, type ResolvedAgentKnowledgeConfig } from '../../../canvas/agent/agentKnowledgeConfig';
import type {
  CanvasAgentEngine,
  CanvasCodexAuthMode,
  CanvasCodexReasoningEffort,
  CanvasCodexSpeed,
  CanvasNodeData,
} from '../../../types';
import type { AgentReadinessItem } from './AgentReadinessStrip';

export type AgentNodeTone = 'idle' | 'running' | 'success' | 'warning' | 'blocked' | 'error';

export interface AgentNodeBadge {
  label: string;
  tone: AgentNodeTone;
}

export interface AgentNodeSummary {
  primary: string;
  secondary: string;
  detail?: string;
}

export function agentReasoningText(value: CanvasCodexReasoningEffort) {
  if (value === 'low') return '低推理';
  if (value === 'medium') return '中推理';
  if (value === 'xhigh') return '超高推理';
  if (value === 'max') return '最大推理';
  return '高推理';
}

export function agentSpeedText(value: CanvasCodexSpeed, fastModeSupported: boolean) {
  return value === 'fast' && fastModeSupported ? '快速' : '标准';
}

export function agentAuthModeText(mode: CanvasCodexAuthMode) {
  return mode === 'independent' ? '独立额度' : '默认额度';
}

export function createAgentRunBadge(
  running: boolean,
  status: CanvasNodeData['status'],
  readiness: AgentNodeBadge,
): AgentNodeBadge {
  if (running) {
    return { label: '运行中', tone: 'running' };
  }
  if (status === 'success') {
    return { label: '已完成', tone: 'success' };
  }
  if (status === 'error' || status === 'failed') {
    return { label: '异常', tone: 'error' };
  }
  if (readiness.tone === 'blocked') {
    return { label: '需配置', tone: 'blocked' };
  }
  if (readiness.tone === 'warning') {
    return { label: '可运行', tone: 'warning' };
  }
  return { label: '就绪', tone: 'idle' };
}

export function createAgentReadinessSummary(items: AgentReadinessItem[]): AgentNodeBadge {
  const blockedCount = items.filter((item) => item.status === 'blocked').length;
  if (blockedCount) {
    return { label: `${blockedCount} 项阻塞`, tone: 'blocked' };
  }
  const warningCount = items.filter((item) => item.status === 'warning').length;
  if (warningCount) {
    return { label: `${warningCount} 项提醒`, tone: 'warning' };
  }
  return { label: '检查通过', tone: 'success' };
}

export function createAgentContextSummary(input: {
  inputSummary?: { images: number; texts: number };
  knowledgeConfig: ResolvedAgentKnowledgeConfig;
  knowledgeRecordCount: number;
}): AgentNodeSummary {
  const textCount = input.inputSummary?.texts ?? 0;
  const imageCount = input.inputSummary?.images ?? 0;
  const upstreamParts = [
    textCount ? `${textCount} 段文本` : '',
    imageCount ? `${imageCount} 张图片` : '',
  ].filter(Boolean);
  const primary = upstreamParts.length ? upstreamParts.join(' · ') : '无上游输入';
  const secondary = input.knowledgeConfig.enabled
    ? input.knowledgeConfig.scope === 'connected'
      ? `知识库：${agentKnowledgeScopeLabel(input.knowledgeConfig.scope)} · ${input.knowledgeConfig.limit} 条`
      : `知识库：自动项目 · ${input.knowledgeRecordCount} 条`
    : '知识库：关闭';

  return {
    primary,
    secondary,
  };
}

export function createAgentExecutionSummary(input: {
  engine: CanvasAgentEngine;
  modelLabel: string;
  reasoningEffort: CanvasCodexReasoningEffort;
  speed: CanvasCodexSpeed;
  codexAuthMode: CanvasCodexAuthMode;
  fastModeSupported: boolean;
}): AgentNodeSummary {
  if (input.engine === 'codex-sidecar') {
    return {
      primary: 'Codex',
      secondary: input.modelLabel,
      detail: [
        agentReasoningText(input.reasoningEffort),
        agentSpeedText(input.speed, input.fastModeSupported),
        agentAuthModeText(input.codexAuthMode),
      ].join(' · '),
    };
  }

  return {
    primary: '内置模型',
    secondary: input.modelLabel,
    detail: '文本模型执行',
  };
}
