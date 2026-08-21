import type { LLMImageAttachment } from '../../services/llm';
import type { ImageAssetRecord } from '../../utils/assetRepository';
import type { VideoSkillDefinition } from './videoSkillStore';

export interface VideoSkillPlanningContext {
  platform: string;
  aspectRatio: '9:16' | '16:9' | '1:1';
  durationSeconds: number;
  goal: string;
  productName: string;
  hasReferenceVideo: boolean;
  referenceFrameCount: number;
}

export interface PlannedVideoPromptShot {
  id: string;
  index: number;
  title: string;
  objective: string;
  prompt: string;
}

const MAX_PLANNED_SHOTS = 12;

function compact(value: string) {
  return value.replace(/\r/g, '').trim();
}

function stripFieldLabel(value: string, labels: string[]) {
  const matcher = new RegExp(`^(?:${labels.join('|')})\\s*[：:]\\s*`, 'i');
  return compact(value).replace(matcher, '').trim();
}

function fieldFromBlock(block: string, labels: string[]) {
  const pattern = new RegExp(
    `(?:^|\\n)\\s*(?:${labels.join('|')})\\s*[：:]\\s*([\\s\\S]*?)(?=\\n\\s*(?:标题|镜头标题|目的|目标|镜头目的|提示词|完整提示词|视频提示词)\\s*[：:]|$)`,
    'i',
  );
  return compact(block.match(pattern)?.[1] ?? '');
}

function headingTitle(block: string, index: number) {
  const heading = block
    .split('\n')
    .map((line) => line.trim())
    .find(Boolean)
    ?.replace(/^#{1,6}\s*/, '')
    .replace(/^\[?SHOT(?:\s+\d+)?\]?\s*[-—|｜:]?\s*/i, '')
    .replace(/^第\s*\d+\s*(?:镜|段)\s*[-—|｜:]?\s*/i, '')
    .replace(/^镜头\s*\d+\s*[-—|｜:]?\s*/i, '')
    .trim();
  return heading || `第 ${index + 1} 镜`;
}

function parseShotBlock(block: string, index: number): PlannedVideoPromptShot | undefined {
  const title = fieldFromBlock(block, ['标题', '镜头标题']) || headingTitle(block, index);
  const objective = fieldFromBlock(block, ['目的', '目标', '镜头目的']) || '完成当前镜头的运营表达目标';
  let prompt = fieldFromBlock(block, ['提示词', '完整提示词', '视频提示词']);
  if (!prompt) {
    prompt = compact(block
      .split('\n')
      .filter((line) => !/^\s*(?:\[\/?SHOT|标题|镜头标题|目的|目标|镜头目的)\b/i.test(line))
      .join('\n'));
  }
  prompt = stripFieldLabel(prompt, ['提示词', '完整提示词', '视频提示词']);
  if (!prompt) return undefined;
  return {
    id: `video-ai-shot-${Date.now()}-${index}`,
    index: index + 1,
    title: title.slice(0, 80),
    objective: objective.slice(0, 180),
    prompt,
  };
}

export function parseVideoSkillPlanResponse(content: string): PlannedVideoPromptShot[] {
  const normalized = compact(content);
  if (!normalized) return [];

  const taggedBlocks = [...normalized.matchAll(/\[SHOT(?:\s+\d+)?\]([\s\S]*?)\[\/SHOT\]/gi)]
    .map((match) => compact(match[1] ?? ''))
    .filter(Boolean);
  const blocks = taggedBlocks.length
    ? taggedBlocks
    : normalized
      .split(/(?=^(?:#{1,6}\s*)?(?:第\s*\d+\s*(?:镜|段)|镜头\s*\d+|SHOT\s*\d+)\s*[-—|｜:]?.*$)/gim)
      .map(compact)
      .filter(Boolean);

  return blocks
    .map(parseShotBlock)
    .filter((shot): shot is PlannedVideoPromptShot => Boolean(shot))
    .slice(0, MAX_PLANNED_SHOTS)
    .map((shot, index) => ({ ...shot, index: index + 1 }));
}

export function buildVideoSkillPlanningSystemPrompt(
  skill: VideoSkillDefinition,
  context: VideoSkillPlanningContext,
) {
  const referenceRule = context.hasReferenceVideo
    ? `你会收到按时间顺序抽取的 ${context.referenceFrameCount} 张参考视频关键帧。结合关键帧的场景变化、构图、动作推进和视觉节奏，自适应判断分镜数量；不要套用固定四镜模板。`
    : '当前没有参考视频。请根据商品素材、目标时长和 Skill 规则，自适应判断合理的分镜数量。';
  return [
    '你是运营视频提示词规划助手。你的唯一职责是严格执行当前 Video Skill，输出可复制到视频模型的逐镜中文提示词；不要调用视频模型。',
    '',
    `【当前 Skill】${skill.title}`,
    `【Skill 用途】${skill.description}`,
    '【Skill 唯一执行规则】',
    skill.instruction,
    '',
    '【本次任务】',
    `投放平台：${context.platform}`,
    `画面比例：${context.aspectRatio}`,
    `总时长：约 ${context.durationSeconds} 秒`,
    `商品素材名称：${context.productName}`,
    `补充目标：${context.goal.trim() || '未补充，按 Skill 和素材可见信息执行'}`,
    referenceRule,
    '',
    '【强制要求】',
    `- 分镜数量必须由素材节奏、目标时长和 Skill 决定，最多 ${skill.shotPlanning.maxShots} 镜，不得读取或复述后台旧分镜模板。`,
    '- 参考视频关键帧只用于分析节奏、景别、运镜、动作与转场，不得复制原视频人物、品牌、Logo、口播或版权素材。',
    '- 商品外观、颜色、比例、材质、包装和标识以商品图可见信息为准，不得虚构功能、参数、认证、价格、促销或品牌事实。',
    '- 每一镜必须有独立标题、镜头目的，以及一段无需二次补写、可直接用于视频模型的完整提示词。',
    '- 各镜头的时长总和应接近本次总时长，并保持前后主体和视觉连续性。',
    '',
    '【输出格式】只输出以下纯文本结构，不要 JSON，不要前言或总结：',
    '[SHOT]',
    '标题：一句简洁的镜头标题',
    '目的：这一镜在运营视频中的作用',
    '提示词：包含建议时长、主体、场景、动作、景别、运镜、光线、画面构图、前后连续性和禁止项的完整中文提示词',
    '[/SHOT]',
    '按实际分镜数量重复以上区块。',
  ].join('\n');
}

function waitForMediaEvent(
  media: HTMLVideoElement,
  eventName: 'loadedmetadata' | 'seeked',
  timeoutMs = 8000,
) {
  return new Promise<void>((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      cleanup();
      reject(new Error(eventName === 'loadedmetadata' ? '无法读取参考视频信息。' : '读取参考视频关键帧超时。'));
    }, timeoutMs);
    const onSuccess = () => { cleanup(); resolve(); };
    const onError = () => { cleanup(); reject(new Error('参考视频无法解码，请更换 MP4、MOV 或 WebM 文件。')); };
    const cleanup = () => {
      window.clearTimeout(timeout);
      media.removeEventListener(eventName, onSuccess);
      media.removeEventListener('error', onError);
    };
    media.addEventListener(eventName, onSuccess, { once: true });
    media.addEventListener('error', onError, { once: true });
  });
}

export async function sampleReferenceVideoFrames(
  asset: ImageAssetRecord,
  frameCount = 8,
): Promise<LLMImageAttachment[]> {
  if (!asset.mimeType.startsWith('video/')) return [];
  const video = document.createElement('video');
  video.muted = true;
  video.preload = 'auto';
  video.playsInline = true;
  video.src = asset.dataUrl;
  await waitForMediaEvent(video, 'loadedmetadata');
  if (!Number.isFinite(video.duration) || video.duration <= 0) {
    throw new Error('参考视频时长无效，无法自动拆解。');
  }

  const count = Math.max(3, Math.min(10, frameCount));
  const canvas = document.createElement('canvas');
  const sourceWidth = Math.max(1, video.videoWidth);
  const sourceHeight = Math.max(1, video.videoHeight);
  const scale = Math.min(1, 960 / sourceWidth, 960 / sourceHeight);
  canvas.width = Math.max(1, Math.round(sourceWidth * scale));
  canvas.height = Math.max(1, Math.round(sourceHeight * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('浏览器无法创建视频关键帧画布。');

  const frames: LLMImageAttachment[] = [];
  for (let index = 0; index < count; index += 1) {
    const progress = count === 1 ? 0.5 : 0.04 + (index / (count - 1)) * 0.92;
    const targetTime = Math.min(Math.max(0, video.duration * progress), Math.max(0, video.duration - 0.05));
    if (Math.abs(video.currentTime - targetTime) > 0.01) {
      video.currentTime = targetTime;
      await waitForMediaEvent(video, 'seeked');
    }
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    frames.push({
      name: `参考视频关键帧-${String(index + 1).padStart(2, '0')}`,
      mimeType: 'image/jpeg',
      dataUrl: canvas.toDataURL('image/jpeg', 0.82),
    });
  }
  video.removeAttribute('src');
  video.load();
  return frames;
}
