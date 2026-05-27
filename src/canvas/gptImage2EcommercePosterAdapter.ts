import type { CanvasGenerationConfig, CanvasNodeData } from '../types';
import { ECOMMERCE_POSTER_NODE_TYPE } from './metaInstructionKinds';

const GPT_IMAGE_2_ECOMMERCE_LAYOUT_GUARD_MARKER = '【GPT-image-2 电商海报版式校准】';
const GPT_IMAGE_2_ECOMMERCE_RETRY_MARKER = '【GPT-image-2 裁切修复重试】';

export interface PosterCropRiskResult {
  risky: boolean;
  reasons: string[];
}

export function isGptImage2Model(model?: string) {
  const normalized = model?.trim().toLowerCase().replace(/[\s_]+/g, '-');
  return Boolean(normalized && normalized.includes('gpt-image-2'));
}

export function shouldUseGptImage2EcommercePosterAdapter({
  nodeType,
  model,
}: {
  nodeType: CanvasNodeData['type'];
  model?: string;
}) {
  return nodeType === ECOMMERCE_POSTER_NODE_TYPE && isGptImage2Model(model);
}

export function createGptImage2EcommercePosterPrompt({
  prompt,
  aspectRatio,
}: {
  prompt: string;
  aspectRatio: CanvasGenerationConfig['aspectRatio'];
}) {
  if (prompt.includes(GPT_IMAGE_2_ECOMMERCE_LAYOUT_GUARD_MARKER)) {
    return prompt;
  }

  return [
    GPT_IMAGE_2_ECOMMERCE_LAYOUT_GUARD_MARKER,
    `请为 GPT-image-2 生成一张完整可见的 ${aspectRatio} 竖版电商详情页海报。以下原始需求中的产品、场景、卖点、信息卡、促销文案、徽章、图标和视觉质感都必须保留，不允许因为排版而删除或简化。`,
    '',
    '先执行版式重排，再生成图片：把所有元素放入“圆角海报卡片内部安全区”，不是贴着画布边缘排版。',
    '1. 圆角海报卡片四周保留 8%-10% 内边距，卡片外不能出现任何文字、图标、徽章、卖点或信息卡。',
    '2. 所有中文标题、副标题、右侧主文案、左侧卖点、徽章、底部信息卡、净含量区、产品主体必须完整可见。',
    '3. 禁止任何文字、图标、徽章、产品、信息卡被裁切、贴边、越界、半截显示或伸出圆角卡片边界。',
    '4. 右侧主文案如果存在，改为靠近产品右侧的窄列排版，每行 2-4 个中文字符，整体位于画布 x=66%-88%，不能触碰右边界。',
    '5. 左侧卖点列表整体右移，位于画布 x=10%-30%，圆形图标和文字都必须完整，不允许图标被左边界切掉。',
    '6. 中央产品主体位于画布 x=32%-68%，产品底座、阴影、标注线完整可见。',
    '7. 底部 25% 信息卡区域整体缩小并居中，四个等宽卡片和右侧规格区全部位于 y=77%-94%，左右两端不能被切掉。',
    '8. 如果元素拥挤，优先缩小字号、减少单行字数、压缩行距、增加卡片内边距、调整卡片宽度和纵向间距；不允许删除内容，也不允许用裁切解决拥挤。',
    '9. 最终画面必须看起来像完整成稿海报，不是局部截图、不是超出画布后被截断的设计。',
    '',
    '原始电商海报需求：',
    prompt.trim(),
  ].join('\n');
}

export function createGptImage2EcommercePosterRetryPrompt({
  prompt,
  aspectRatio,
  reasons,
}: {
  prompt: string;
  aspectRatio: CanvasGenerationConfig['aspectRatio'];
  reasons: string[];
}) {
  const cleanPrompt = prompt.includes(GPT_IMAGE_2_ECOMMERCE_RETRY_MARKER)
    ? prompt
    : [
        prompt.trim(),
        '',
        GPT_IMAGE_2_ECOMMERCE_RETRY_MARKER,
        '上一张图疑似出现边缘裁切或元素贴边。请重新生成同一张电商海报，保持产品、卖点、场景、风格、信息层级和画质不变，但把完整版式向画面中心收缩。',
        reasons.length ? `检测原因：${reasons.join('；')}。` : '',
        `生成完整 ${aspectRatio} 成稿：所有元素整体缩小 12%-18%，左右元素内移，底部信息卡缩小并居中，右侧主文案缩小并换行。`,
        '严禁任何文字、图标、徽章、产品底座、底部卡片或规格区贴边、半截、越界、被圆角卡片边缘裁掉。',
        '不要改变产品主体，不要减少卖点和信息卡数量，不要降低商业海报质感。',
      ].filter(Boolean).join('\n');

  return cleanPrompt;
}

function loadImageForInspection(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new window.Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Could not inspect generated image.'));
    image.src = dataUrl;
  });
}

function edgeDetailRatio(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  rect: { x: number; y: number; width: number; height: number },
) {
  let detailed = 0;
  let sampled = 0;
  const step = 2;
  const maxX = Math.min(width - 2, rect.x + rect.width);
  const maxY = Math.min(height - 2, rect.y + rect.height);

  for (let y = Math.max(0, rect.y); y < maxY; y += step) {
    for (let x = Math.max(0, rect.x); x < maxX; x += step) {
      const index = (y * width + x) * 4;
      const rightIndex = (y * width + x + 1) * 4;
      const bottomIndex = ((y + 1) * width + x) * 4;
      const luminance = (pixels[index] + pixels[index + 1] + pixels[index + 2]) / 3;
      const rightLuminance = (pixels[rightIndex] + pixels[rightIndex + 1] + pixels[rightIndex + 2]) / 3;
      const bottomLuminance = (pixels[bottomIndex] + pixels[bottomIndex + 1] + pixels[bottomIndex + 2]) / 3;
      const localContrast = Math.max(Math.abs(luminance - rightLuminance), Math.abs(luminance - bottomLuminance));
      if (localContrast > 42) {
        detailed += 1;
      }
      sampled += 1;
    }
  }

  return sampled ? detailed / sampled : 0;
}

export async function detectPosterCropRisk(dataUrl: string): Promise<PosterCropRiskResult> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { risky: false, reasons: [] };
  }

  try {
    const source = await loadImageForInspection(dataUrl);
    const sourceWidth = source.naturalWidth || source.width;
    const sourceHeight = source.naturalHeight || source.height;
    if (!sourceWidth || !sourceHeight) {
      return { risky: false, reasons: [] };
    }

    const width = 360;
    const height = Math.max(1, Math.round((sourceHeight / sourceWidth) * width));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) {
      return { risky: false, reasons: [] };
    }
    context.drawImage(source, 0, 0, width, height);
    const pixels = context.getImageData(0, 0, width, height).data;
    const edge = Math.max(8, Math.round(width * 0.045));
    const topBottomEdge = Math.max(8, Math.round(height * 0.035));
    const reasons: string[] = [];

    const sideChecks = [
      {
        label: '左侧边缘存在高对比元素，疑似卖点图标或文字贴边',
        rect: { x: 0, y: Math.round(height * 0.08), width: edge, height: Math.round(height * 0.84) },
        threshold: 0.055,
      },
      {
        label: '右侧边缘存在高对比元素，疑似主文案或徽章被裁切',
        rect: { x: width - edge, y: Math.round(height * 0.08), width: edge, height: Math.round(height * 0.84) },
        threshold: 0.055,
      },
      {
        label: '底部边缘存在高对比元素，疑似信息卡或规格区贴边',
        rect: { x: Math.round(width * 0.04), y: height - topBottomEdge, width: Math.round(width * 0.92), height: topBottomEdge },
        threshold: 0.055,
      },
      {
        label: '左侧海报卡片内边缘信息过密，疑似图标或卖点被圆角卡片裁切',
        rect: { x: Math.round(width * 0.045), y: Math.round(height * 0.12), width: Math.round(width * 0.085), height: Math.round(height * 0.72) },
        threshold: 0.14,
      },
      {
        label: '右侧海报卡片内边缘信息过密，疑似主文案被圆角卡片裁切',
        rect: { x: Math.round(width * 0.87), y: Math.round(height * 0.12), width: Math.round(width * 0.085), height: Math.round(height * 0.72) },
        threshold: 0.14,
      },
      {
        label: '底部海报卡片内边缘信息过密，疑似信息卡被圆角卡片裁切',
        rect: { x: Math.round(width * 0.08), y: Math.round(height * 0.88), width: Math.round(width * 0.84), height: Math.round(height * 0.08) },
        threshold: 0.13,
      },
    ];

    sideChecks.forEach((check) => {
      if (edgeDetailRatio(pixels, width, height, check.rect) > check.threshold) {
        reasons.push(check.label);
      }
    });

    return { risky: reasons.length > 0, reasons };
  } catch {
    return { risky: false, reasons: [] };
  }
}
