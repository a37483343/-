import type { CanvasCodexImageWorkflowSettings, CanvasGenerationConfig } from '../types';
import { SELECTABLE_FIXED_IMAGE_ASPECT_RATIOS } from '../services/imageAspectRatios';
import { createAssetId, ensureImageAssetPreview, type ImageAssetRecord } from '../utils/assetRepository';

export interface CodexImagePromptItem {
  index: number;
  title: string;
  prompt: string;
  aspectRatio?: CanvasGenerationConfig['aspectRatio'];
}

export interface CodexImageWorkflowResult {
  ok: boolean;
  message: string;
  promptCount: number;
  generatedCount: number;
  generatorNodeIds: string[];
  previewNodeIds: string[];
  imageAssetIds: string[];
}

export type CodexImageWorkflowOptions = Partial<CanvasCodexImageWorkflowSettings>;

export interface CodexImageStitchResult {
  ok: boolean;
  message: string;
  imageAssetId?: string;
  nodeId?: string;
}

const SCREEN_HEADING_PATTERN = /(?:^|\n)\s*(?:#{1,4}\s*)?(?:[-*]\s*)?(?:\*\*)?\s*(?:第\s*)?(\d{1,2})\s*(?:屏|页|頁|段|图|圖|张|張|screen)\b[^\n]*/gi;
const GENERATION_HEADING_PATTERN = /(?:^|\n)\s*(?:#{1,4}\s*)?(?:[-*]\s*)?(?:\*\*)?\s*(?:生成|画面|圖片|图片|Image|Prompt)\s*(\d{1,2})\s*[：:.\-、]?[^\n]*/gi;
const ASPECT_RATIO_VALUES: readonly CanvasGenerationConfig['aspectRatio'][] = SELECTABLE_FIXED_IMAGE_ASPECT_RATIOS;
const MAX_STITCH_WIDTH = 1600;
const MAX_STITCH_HEIGHT = 30000;
const IMAGE_PLAN_HINT_PATTERN = /(?:prompt|image|screen|banner|poster|detail|hero|ecommerce|product|\u751f\u6210|\u56fe\u7247|\u56fe\u50cf|\u753b\u9762|\u8be6\u60c5\u9875|\u957f\u56fe|\u6d77\u62a5|\u4e3b\u56fe|\u573a\u666f|\u955c\u5934|\u89c6\u89c9|\u7b2c\s*\d+\s*\u5c4f)/i;
const ASPECT_RATIO_PATTERN = /(\d{1,2})\s*(?::|：|比|x|X|\/)\s*(\d{1,2})/;
const FINAL_PROMPT_SECTION_PATTERN = /(?:^|\n)\s*(?:#{1,4}\s*)?(?:[-*]\s*)?(?:\*\*)?\s*(?:\[|【)?\s*(?:(?:final\s+)?(?:image\s+)?prompts?|最终(?:确认)?的?(?:生图|出图|图片生成|图像生成|AI\s*绘图|绘图)?(?:提示词|文案|清单|列表|方案)|(?:成品|确认(?:好|后)?|可执行|正式)(?:生图|出图|图片生成|图像生成|AI\s*绘图|绘图)?(?:提示词|文案|清单|列表|方案)|(?:生图|出图|图片生成|图像生成|AI\s*绘图|绘图)(?:提示词|文案|清单|列表|方案))\s*(?:如下|如下所示)?\s*(?:\]|】)?\s*(?:[:：]\s*)?(?:\*\*)?\s*$/gim;
const NUMBERED_PROMPT_START_PATTERN = /^\s*(?:[-*]\s*)?(?:\*\*)?\s*(?:(?:第\s*)?(\d{1,2})\s*(屏|页|頁|段|图|圖|张|張|screen)\s*[：:.\-、]?\s*|(\d{1,2})\s*[.)、]\s+)(.+)$/i;
const PROMPT_TITLE_PATTERN = /^([^：:，,。.\n]{2,36})[：:]\s*/;
const NUMBERED_PROMPT_HINT_PATTERN = /(?:\d{3,5}\s*[xX×]\s*\d{3,5}\s*(?:px)?|\b\d{1,2}\s*:\s*\d{1,2}\b|prompt|image|screen|banner|poster|detail|hero|ecommerce|product|logo|amazon|tiktok|shopify|square|portrait|landscape|background|illustration|cartoon|render|robot|character|主视觉|卖点|结构|场景|详情|海报|主图|屏|画面|镜头|构图|视觉|产品|尺寸|标题|副标题|背景|光影|摄影|电商|折叠|便携|展示|生成)/i;
const NUMBERED_PROMPT_STRONG_HINT_PATTERN = /(?:prompt|image|screen|banner|poster|detail|hero|ecommerce|amazon|tiktok|shopify|square|portrait|landscape|background|illustration|cartoon|render|robot|character|主视觉|卖点|结构|场景|详情|海报|主图|屏|画面|镜头|构图|视觉|标题|副标题|背景|光影|摄影|电商|展示|生成)/i;
const REPORT_FIELD_TITLE_PATTERN = /^(?:识别报告|品牌(?:名称|名|规格|调性)?|产品(?:名称|类型|规格|尺寸|尺寸比例|材质|卖点)?|核心卖点|目标(?:受众|国家|地区|市场)|包装|外观|特殊需求|使用语言|电商平台|平台|参考图|上传图|容量|颜色|材质|尺寸)$/;

function normalizeCodexContent(content: string) {
  return content
    .replace(/```[\w-]*\n?/g, '')
    .replace(/```/g, '')
    .replace(/\r\n/g, '\n')
    .trim();
}

function cleanPromptBlock(block: string) {
  return block
    .replace(/^\s*(?:#{1,4}\s*)?(?:[-*]\s*)?(?:\*\*)?\s*/g, '')
    .replace(/\*\*/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function splitByPattern(content: string, pattern: RegExp) {
  const matches = [...content.matchAll(pattern)];
  if (!matches.length) {
    return [];
  }

  return matches.map((match, matchIndex) => {
    const start = match.index ?? 0;
    const end = matches[matchIndex + 1]?.index ?? content.length;
    const rawBlock = content.slice(start, end).trim();
    const numericIndex = Number(match[1]);
    return {
      index: Number.isFinite(numericIndex) ? numericIndex : matchIndex + 1,
      title: cleanPromptBlock(match[0]).replace(/\n/g, ' ').slice(0, 48) || `第 ${matchIndex + 1} 屏`,
      prompt: cleanPromptBlock(rawBlock),
    };
  }).filter((item) => item.prompt.length > 16);
}

interface NumberedPromptCandidate {
  index: number;
  sourceIndex?: number;
  title: string;
  prompt: string;
  startLine: number;
  endLine: number;
}

function promptTitleFromText(text: string, fallbackIndex: number) {
  const clean = text.replace(/\*\*/g, '').trim();
  const titleMatch = clean.match(PROMPT_TITLE_PATTERN);
  if (titleMatch?.[1]) {
    return titleMatch[1].trim().slice(0, 48);
  }
  return clean
    .split(/[，,。.\n]/)[0]
    ?.trim()
    .slice(0, 48) || `第 ${fallbackIndex} 屏`;
}

function looksLikeNumberedImagePrompt(text: string) {
  const clean = text.trim();
  const title = clean.match(PROMPT_TITLE_PATTERN)?.[1]?.trim();
  if (title && REPORT_FIELD_TITLE_PATTERN.test(title)) {
    return false;
  }
  return clean.length > 48 &&
    NUMBERED_PROMPT_HINT_PATTERN.test(clean) &&
    NUMBERED_PROMPT_STRONG_HINT_PATTERN.test(clean);
}

function splitByNumberedPromptItems(content: string): NumberedPromptCandidate[] {
  const items: NumberedPromptCandidate[] = [];
  let current: { sourceIndex?: number; lines: string[]; startLine: number; endLine: number } | undefined;

  function flushCurrent() {
    if (!current) {
      return;
    }
    const prompt = cleanPromptBlock(current.lines.join('\n'));
    if (looksLikeNumberedImagePrompt(prompt)) {
      const index = items.length + 1;
      items.push({
        index,
        sourceIndex: current.sourceIndex,
        title: promptTitleFromText(prompt, index),
        prompt,
        startLine: current.startLine,
        endLine: current.endLine,
      });
    }
    current = undefined;
  }

  content.replace(/\r\n/g, '\n').split('\n').forEach((rawLine, lineIndex) => {
    const line = rawLine.trim();
    const numbered = line.match(NUMBERED_PROMPT_START_PATTERN);
    if (numbered) {
      const rawIndex = Number(numbered[1] || numbered[3]);
      const text = (numbered[4] || '').trim();
      const isPromptStart = looksLikeNumberedImagePrompt(text) || Boolean(numbered[2]);
      if (isPromptStart) {
        flushCurrent();
        current = {
          sourceIndex: Number.isFinite(rawIndex) ? rawIndex : undefined,
          lines: [text],
          startLine: lineIndex,
          endLine: lineIndex,
        };
        return;
      }
    }

    if (current) {
      current.lines.push(rawLine);
      current.endLine = lineIndex;
    }
  });

  flushCurrent();
  return items;
}

function finalPromptSectionCandidates(content: string) {
  const matches = [...content.matchAll(FINAL_PROMPT_SECTION_PATTERN)];
  for (let index = matches.length - 1; index >= 0; index -= 1) {
    const match = matches[index];
    const start = (match.index ?? 0) + match[0].length;
    const items = splitByNumberedPromptItems(content.slice(start));
    if (items.length) {
      return items;
    }
  }
  return [];
}

function lastNumberedPromptCluster(items: NumberedPromptCandidate[]) {
  if (items.length <= 1) {
    return items;
  }

  const clusters: NumberedPromptCandidate[][] = [];
  items.forEach((item) => {
    const previousCluster = clusters[clusters.length - 1];
    const previousItem = previousCluster?.[previousCluster.length - 1];
    if (!previousCluster || !previousItem || item.startLine - previousItem.endLine > 4) {
      clusters.push([item]);
      return;
    }
    previousCluster.push(item);
  });

  return clusters
    .slice()
    .reverse()
    .find((cluster) => cluster.length > 1) ?? clusters[clusters.length - 1] ?? items;
}

function splitByParagraphs(content: string) {
  return content
    .split(/\n\s*\n/g)
    .map((block) => cleanPromptBlock(block))
    .filter((block) => block.length > 80)
    .slice(0, 12)
    .map((prompt, index) => ({
      index: index + 1,
      title: `第 ${index + 1} 屏`,
      prompt,
    }));
}

function looksLikeImagePromptPlan(content: string) {
  return IMAGE_PLAN_HINT_PATTERN.test(content);
}

export function inferCodexImageAspectRatio(prompt: string): CanvasGenerationConfig['aspectRatio'] | undefined {
  const compact = prompt.replace(/\s+/g, '');
  const explicit = ASPECT_RATIO_VALUES.find((ratio) => compact.includes(ratio));
  if (explicit) {
    return explicit;
  }

  const normalizedRatio = compact.match(ASPECT_RATIO_PATTERN);
  if (normalizedRatio) {
    const ratio = `${Number(normalizedRatio[1])}:${Number(normalizedRatio[2])}` as CanvasGenerationConfig['aspectRatio'];
    if ((ASPECT_RATIO_VALUES as readonly string[]).includes(ratio)) {
      return ratio;
    }
  }

  if (/详情页|長圖|长图|竖版|竖屏|手机屏|mobile|portrait/i.test(prompt)) {
    return '9:16';
  }
  if (/横版|横屏|banner|wide|landscape/i.test(prompt)) {
    return '16:9';
  }
  if (/方图|方形|正方形|主图|square/i.test(prompt)) {
    return '1:1';
  }
  return undefined;
}

export function extractCodexImagePrompts(content: string, limit = 20): CodexImagePromptItem[] {
  const clean = normalizeCodexContent(content);
  if (!clean) {
    return [];
  }

  const finalSectionItems = finalPromptSectionCandidates(clean);
  const numberedItems = finalSectionItems.length
    ? finalSectionItems
    : lastNumberedPromptCluster(splitByNumberedPromptItems(clean));
  const screenItems = numberedItems.length ? [] : splitByPattern(clean, SCREEN_HEADING_PATTERN);
  const generationItems = numberedItems.length || screenItems.length ? [] : splitByPattern(clean, GENERATION_HEADING_PATTERN);
  const promptItems = screenItems.length
    ? screenItems
    : numberedItems.length
      ? numberedItems
      : generationItems.length
        ? generationItems
        : looksLikeImagePromptPlan(clean)
          ? splitByParagraphs(clean)
          : [];

  return promptItems.slice(0, limit).map((item, index) => ({
    ...item,
    index: index + 1,
    title: item.title || `第 ${index + 1} 屏`,
    aspectRatio: inferCodexImageAspectRatio(item.prompt),
  }));
}

function canvasToDataUrl(canvas: HTMLCanvasElement, mimeType: string) {
  return new Promise<string>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('无法导出拼接图片。'));
        return;
      }
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(reader.error || new Error('无法读取拼接图片。'));
      reader.readAsDataURL(blob);
    }, mimeType);
  });
}

function loadAssetImage(asset: ImageAssetRecord) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`无法读取图片：${asset.name || asset.id}`));
    image.src = asset.dataUrl;
  });
}

export async function stitchImageAssetsVertically(
  assets: ImageAssetRecord[],
  options: {
    name?: string;
    gap?: number;
    background?: string;
    maxWidth?: number;
  } = {},
): Promise<ImageAssetRecord> {
  if (!assets.length) {
    throw new Error('没有可拼接的图片。');
  }

  const loaded = await Promise.all(assets.map(async (asset) => ({
    asset,
    image: await loadAssetImage(asset),
  })));
  const naturalSizes = loaded.map(({ asset, image }) => ({
    width: asset.width || image.naturalWidth || image.width || 1,
    height: asset.height || image.naturalHeight || image.height || 1,
  }));
  const widest = Math.max(...naturalSizes.map((size) => size.width));
  let targetWidth = Math.max(1, Math.min(options.maxWidth ?? MAX_STITCH_WIDTH, widest));
  let scaledHeights = naturalSizes.map((size) => Math.max(1, Math.round(size.height * (targetWidth / size.width))));
  const gap = Math.max(0, Math.round(options.gap ?? 0));
  let targetHeight = scaledHeights.reduce((sum, height) => sum + height, 0) + gap * Math.max(0, loaded.length - 1);

  if (targetHeight > MAX_STITCH_HEIGHT) {
    const scale = MAX_STITCH_HEIGHT / targetHeight;
    targetWidth = Math.max(1, Math.floor(targetWidth * scale));
    scaledHeights = naturalSizes.map((size) => Math.max(1, Math.round(size.height * (targetWidth / size.width))));
    targetHeight = scaledHeights.reduce((sum, height) => sum + height, 0) + gap * Math.max(0, loaded.length - 1);
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = Math.max(1, targetHeight);
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('当前浏览器不支持图片拼接。');
  }
  context.fillStyle = options.background ?? '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);

  let y = 0;
  loaded.forEach(({ image }, index) => {
    const height = scaledHeights[index] ?? 1;
    context.drawImage(image, 0, y, targetWidth, height);
    y += height + gap;
  });

  const dataUrl = await canvasToDataUrl(canvas, 'image/png');
  return ensureImageAssetPreview({
    id: createAssetId('codex-stitch'),
    name: options.name ?? 'codex-detail-page.png',
    mimeType: 'image/png',
    dataUrl,
    createdAt: new Date().toISOString(),
    width: canvas.width,
    height: canvas.height,
  });
}
