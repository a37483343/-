import { callLLM, type ProviderConfig } from '../../../../services/llm';
import { defaultSmartLayerTransform, type SmartLayerBounds, type SmartLayerObjectCandidate, type SmartLayerText } from '../domain/smartLayerTypes';

export interface SmartLayerAnalysisResult {
  providerLabel: string;
  model: string;
  textLayers: SmartLayerText[];
  objectCandidates: SmartLayerObjectCandidate[];
  warnings: string[];
}

interface SmartLayerVisionPayload {
  texts?: unknown[];
  objects?: unknown[];
  warnings?: unknown[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function finiteNumber(value: unknown, fallback: number) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function normalizedCoordinate(value: unknown) {
  const number = finiteNumber(value, 0);
  return clamp(number > 1 ? number / 100 : number, 0, 1);
}

function normalizeBounds(value: unknown): SmartLayerBounds | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const x = normalizedCoordinate(value.x);
  const y = normalizedCoordinate(value.y);
  const width = normalizedCoordinate(value.width);
  const height = normalizedCoordinate(value.height);
  if (width < 0.002 || height < 0.002) {
    return undefined;
  }
  return {
    x: clamp(x, 0, 1 - width),
    y: clamp(y, 0, 1 - height),
    width: Math.min(width, 1 - x),
    height: Math.min(height, 1 - y),
  };
}

function normalizeColor(value: unknown) {
  if (typeof value !== 'string') {
    return '#ffffff';
  }
  const color = value.trim();
  if (/^#[0-9a-f]{6}$/i.test(color)) {
    return color.toLowerCase();
  }
  if (/^#[0-9a-f]{3}$/i.test(color)) {
    return `#${color.slice(1).split('').map((character) => character.repeat(2)).join('')}`.toLowerCase();
  }
  return '#ffffff';
}

function safeText(value: unknown, maxLength = 800) {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

function parseJsonPayload(content: string): SmartLayerVisionPayload {
  const clean = content.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(clean)?.[1]?.trim();
  const candidate = fenced || clean.slice(clean.indexOf('{'), clean.lastIndexOf('}') + 1);
  if (!candidate) {
    throw new Error('视觉分析没有返回 JSON 图层数据。');
  }
  const value = JSON.parse(candidate) as unknown;
  if (!isRecord(value)) {
    throw new Error('视觉分析返回的图层数据格式不正确。');
  }
  return value as SmartLayerVisionPayload;
}

export function parseSmartLayerVisionResponse(input: {
  content: string;
  width: number;
  height: number;
  now?: string;
}): Pick<SmartLayerAnalysisResult, 'textLayers' | 'objectCandidates' | 'warnings'> {
  const payload = parseJsonPayload(input.content);
  const now = input.now ?? new Date().toISOString();
  const textLayers = (Array.isArray(payload.texts) ? payload.texts : [])
    .slice(0, 160)
    .flatMap((candidate, index) => {
      if (!isRecord(candidate)) {
        return [];
      }
      const text = safeText(candidate.text);
      const bounds = normalizeBounds(candidate.bounds);
      if (!text || !bounds) {
        return [];
      }
      const style = isRecord(candidate.style) ? candidate.style : {};
      const estimatedHeight = bounds.height * input.height;
      const fontSize = clamp(finiteNumber(style.fontSize, estimatedHeight * 0.78), 6, 512);
      const textAlign = style.textAlign === 'center' || style.textAlign === 'right'
        ? style.textAlign
        : 'left';
      const layer: SmartLayerText = {
        id: `text-${index + 1}`,
        type: 'text',
        name: safeText(candidate.name, 80) || `文字 ${index + 1}`,
        text,
        originalText: text,
        bounds,
        style: {
          fontFamily: safeText(style.fontFamily, 120) || 'sans-serif',
          fontSize,
          fontWeight: clamp(Math.round(finiteNumber(style.fontWeight, 500) / 100) * 100, 100, 900),
          fontStyle: style.fontStyle === 'italic' ? 'italic' : 'normal',
          color: normalizeColor(style.color),
          textAlign,
          lineHeight: clamp(finiteNumber(style.lineHeight, 1.2), 0.8, 3),
          letterSpacing: clamp(finiteNumber(style.letterSpacing, 0), -20, 100),
        },
        confidence: clamp(finiteNumber(candidate.confidence, 0.7), 0, 1),
        visible: true,
        opacity: 1,
        transform: defaultSmartLayerTransform(),
        createdAt: now,
        updatedAt: now,
      };
      return [layer];
    });

  const objectCandidates = (Array.isArray(payload.objects) ? payload.objects : [])
    .slice(0, 80)
    .flatMap((candidate, index) => {
      if (!isRecord(candidate)) {
        return [];
      }
      const bounds = normalizeBounds(candidate.bounds);
      const label = safeText(candidate.label, 120);
      if (!bounds || !label) {
        return [];
      }
      return [{
        id: `object-candidate-${index + 1}`,
        label,
        bounds,
        confidence: clamp(finiteNumber(candidate.confidence, 0.6), 0, 1),
        editable: candidate.editable !== false,
      } satisfies SmartLayerObjectCandidate];
    });

  const warnings = (Array.isArray(payload.warnings) ? payload.warnings : [])
    .map((warning) => safeText(warning, 240))
    .filter(Boolean)
    .slice(0, 20);
  return { textLayers, objectCandidates, warnings };
}

function smartLayerVisionPrompt(width: number, height: number) {
  return [
    'Analyze this flattened design image for a layer editor.',
    `Source pixel size: ${width} x ${height}.`,
    'Return JSON only. Detect every visible text block and the main movable visual objects.',
    'All x/y/width/height values must be normalized from 0 to 1 relative to the full image.',
    'Keep multiline text in one block when it shares style and alignment.',
    'Do not invent hidden or illegible text. Use a lower confidence when uncertain.',
    'fontSize is the estimated source pixel size. color must be a six-digit hex value.',
    'Schema:',
    '{"texts":[{"name":"title","text":"...","bounds":{"x":0,"y":0,"width":0,"height":0},"style":{"fontFamily":"sans-serif","fontSize":48,"fontWeight":700,"fontStyle":"normal","color":"#ffffff","textAlign":"left","lineHeight":1.2,"letterSpacing":0},"confidence":0.95}],"objects":[{"label":"product","bounds":{"x":0,"y":0,"width":0,"height":0},"confidence":0.9,"editable":true}],"warnings":[]}',
  ].join('\n');
}

export async function analyzeSmartLayerImage(input: {
  provider: ProviderConfig;
  model?: string;
  image: { name: string; mimeType: string; dataUrl: string; width: number; height: number };
  signal?: AbortSignal;
}): Promise<SmartLayerAnalysisResult> {
  const model = input.model || input.provider.model;
  const result = await callLLM({
    provider: input.provider.providerType,
    baseUrl: input.provider.baseUrl,
    apiKey: input.provider.apiKey,
    model,
    messages: [{
      role: 'user',
      content: smartLayerVisionPrompt(input.image.width, input.image.height),
      images: [{
        name: input.image.name,
        mimeType: input.image.mimeType,
        dataUrl: input.image.dataUrl,
      }],
    }],
    temperature: 0.1,
    maxTokens: 12_000,
    timeoutMs: 180_000,
    signal: input.signal,
  });
  if (!result.ok || !result.content) {
    throw new Error(result.error || '视觉模型没有返回分层分析结果。');
  }
  return {
    providerLabel: input.provider.profileName,
    model,
    ...parseSmartLayerVisionResponse({
      content: result.content,
      width: input.image.width,
      height: input.image.height,
    }),
  };
}

