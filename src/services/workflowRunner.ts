import { callLLM } from './llm';
import type { LLMMessage, ProviderConfig } from './llm';
import { createWorkflowId } from '../store/workflowStore';
import type { DirectorConfig, RunLog, ShotRecord } from '../types';

interface SplitShotPayload {
  title?: string;
  duration?: string;
  scene?: string;
  action?: string;
  camera?: string;
  prompt?: string;
}

function extractJsonArray(text: string): unknown[] | null {
  const clean = text.trim().replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
  const start = clean.indexOf('[');
  const end = clean.lastIndexOf(']');
  if (start === -1 || end === -1 || end <= start) {
    return null;
  }

  try {
    const parsed = JSON.parse(clean.slice(start, end + 1));
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function safeText(value: unknown, fallback = '') {
  return typeof value === 'string' && value.trim() ? value.trim() : fallback;
}

export function createFallbackShots(director: DirectorConfig, content: string): ShotRecord[] {
  const now = new Date().toISOString();
  const lines = content
    .split(/\r?\n/)
    .map((line) => line.replace(/^[-*\d.\s]+/, '').trim())
    .filter(Boolean)
    .slice(0, director.shotCount);

  const source = lines.length ? lines : Array.from({ length: director.shotCount }, (_, index) => `镜头 ${index + 1}`);

  return source.map((line, index) => ({
    id: createWorkflowId('shot'),
    index: index + 1,
    title: `镜头 ${index + 1}`,
    duration: '6s',
    scene: line,
    action: line,
    camera: '中景推进，保持画面稳定',
    rawPrompt: line,
    status: 'pending',
    updatedAt: now,
  }));
}

export function parseSplitShots(director: DirectorConfig, content: string): ShotRecord[] {
  const parsed = extractJsonArray(content);
  if (!parsed) {
    return createFallbackShots(director, content);
  }

  const now = new Date().toISOString();
  return parsed.slice(0, director.shotCount).map((item, index) => {
    const shot = (item ?? {}) as SplitShotPayload;
    const scene = safeText(shot.scene, safeText(shot.prompt, `围绕项目目标生成第 ${index + 1} 个镜头。`));
    const action = safeText(shot.action, scene);
    const camera = safeText(shot.camera, '电影感运镜，构图清晰，节奏稳定');

    return {
      id: createWorkflowId('shot'),
      index: index + 1,
      title: safeText(shot.title, `镜头 ${index + 1}`),
      duration: safeText(shot.duration, '6s'),
      scene,
      action,
      camera,
      rawPrompt: safeText(shot.prompt, `${scene}\n${action}\n${camera}`),
      status: 'pending',
      updatedAt: now,
    };
  });
}

function createSplitMessages(director: DirectorConfig): LLMMessage[] {
  return [
    {
      role: 'system',
      content:
        '你是专业视频导演和分镜设计师。只输出 JSON 数组，不要输出 Markdown，不要解释。每个元素必须包含 title、duration、scene、action、camera、prompt。',
    },
    {
      role: 'user',
      content: [
        `语言：${director.language}`,
        `镜头数量：${director.shotCount}`,
        `项目说明：${director.projectBrief}`,
        `角色设定：${director.characterProfile}`,
        `分镜目标：${director.visualGoal}`,
        `视觉风格：${director.styleGuide}`,
        '请拆分为连续镜头。每个 prompt 应适合后续视频生成模型，包含主体、场景、动作、镜头运动、情绪和光影。',
      ].join('\n\n'),
    },
  ];
}

function createPolishMessages(director: DirectorConfig, shot: ShotRecord): LLMMessage[] {
  return [
    {
      role: 'system',
      content:
        '你是视频生成提示词优化器。输出一段可直接用于视频生成的提示词，不要 Markdown，不要解释，控制在 120-180 字。',
    },
    {
      role: 'user',
      content: [
        `项目说明：${director.projectBrief}`,
        `角色设定：${director.characterProfile}`,
        `视觉风格：${director.styleGuide}`,
        `镜头标题：${shot.title}`,
        `时长：${shot.duration}`,
        `场景：${shot.scene}`,
        `动作：${shot.action}`,
        `镜头：${shot.camera}`,
        '请保留人物一致性、时间线、镜头顺序和电影感，补充清晰的画面细节。',
      ].join('\n\n'),
    },
  ];
}

export async function splitShotsWithLLM(provider: ProviderConfig, director: DirectorConfig) {
  const result = await callLLM({
    provider: provider.providerType,
    baseUrl: provider.baseUrl,
    apiKey: provider.apiKey,
    model: provider.model,
    messages: createSplitMessages(director),
    temperature: 0.45,
    maxTokens: 1800,
  });

  if (!result.ok) {
    return {
      ok: false as const,
      error: result.error ?? '镜头拆分失败',
      shots: [],
    };
  }

  return {
    ok: true as const,
    shots: parseSplitShots(director, result.content ?? ''),
  };
}

export async function polishShotWithLLM(provider: ProviderConfig, director: DirectorConfig, shot: ShotRecord) {
  const result = await callLLM({
    provider: provider.providerType,
    baseUrl: provider.baseUrl,
    apiKey: provider.apiKey,
    model: provider.model,
    messages: createPolishMessages(director, shot),
    temperature: 0.55,
    maxTokens: 600,
  });

  if (!result.ok) {
    return {
      ok: false as const,
      error: result.error ?? '提示词润色失败',
    };
  }

  return {
    ok: true as const,
    prompt: result.content?.trim() || shot.rawPrompt,
  };
}

export function createRunLog(
  provider: ProviderConfig,
  log: Omit<RunLog, 'id' | 'providerName' | 'model' | 'startedAt'> & { startedAt?: string },
): RunLog {
  return {
    id: createWorkflowId('log'),
    providerName: provider.profileName,
    model: provider.model,
    startedAt: log.startedAt ?? new Date().toISOString(),
    ...log,
  };
}
