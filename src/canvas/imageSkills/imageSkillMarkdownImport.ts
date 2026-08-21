import type {
  ImageSkillCategory,
  ImageSkillDefinition,
} from './imageSkillRegistry';
import { MAX_IMAGE_GENERATION_COUNT } from '../imageGenerationLimits';
import { inferImageSkillSequenceSpec } from './imageSkillOutputSpec';

const MAX_ZIP_BYTES = 30 * 1024 * 1024;
const MAX_MARKDOWN_FILES = 200;
const MAX_TOTAL_MARKDOWN_CHARACTERS = 2_000_000;

const VALID_CATEGORIES = new Set<ImageSkillCategory>([
  'ecommerce',
  'social',
  'brand',
  'creative',
  'general',
]);
const VALID_ICONS = new Set<ImageSkillDefinition['icon']>([
  'scene',
  'square',
  'cover',
  'variants',
  'resize',
  'detail',
  'brand',
  'creative',
  'conversation',
  'diagnosis',
  'skill',
]);
const VALID_ASPECT_RATIOS = new Set<ImageSkillDefinition['defaultAspectRatio']>([
  'auto',
  '1:1',
  '2:3',
  '3:4',
  '4:3',
  '16:9',
  '9:16',
]);
const VALID_IMAGE_SIZES = new Set<ImageSkillDefinition['defaultImageSize']>([
  '1K',
  '2K',
  '4K',
]);

type ImportedDefinition = Omit<ImageSkillDefinition, 'id'>;

export interface MarkdownImageSkillCandidate {
  sourcePath: string;
  definition: ImportedDefinition;
}

export interface MarkdownImageSkillZipResult {
  skills: MarkdownImageSkillCandidate[];
  scannedMarkdownFiles: number;
  skippedMarkdownFiles: number;
}

export interface MarkdownRuleContent {
  content: string;
  frontmatterRemoved: boolean;
}

interface ParsedFrontmatter {
  attributes: Record<string, string>;
  body: string;
  hasFrontmatter: boolean;
}

function normalizeFieldName(value: string) {
  return value.replace(/[-_]/g, '').toLocaleLowerCase();
}

function cleanScalar(value: string) {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).replace(/\\([\\"'])/g, '$1').trim();
  }
  return trimmed.replace(/\s+#.*$/, '').trim();
}

function parseFrontmatter(markdown: string): ParsedFrontmatter {
  const normalized = markdown.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');
  if (lines[0]?.trim() !== '---') {
    return { attributes: {}, body: normalized.trim(), hasFrontmatter: false };
  }

  const closingIndex = lines.findIndex((line, index) => (
    index > 0 && (line.trim() === '---' || line.trim() === '...')
  ));
  if (closingIndex < 0) {
    return { attributes: {}, body: normalized.trim(), hasFrontmatter: false };
  }

  const attributes: Record<string, string> = {};
  const frontmatterLines = lines.slice(1, closingIndex);
  for (let index = 0; index < frontmatterLines.length; index += 1) {
    const match = /^([A-Za-z][A-Za-z0-9_-]*):\s*(.*)$/.exec(frontmatterLines[index]);
    if (!match) continue;
    const key = normalizeFieldName(match[1]);
    const rawValue = match[2].trim();
    if (rawValue === '|' || rawValue === '>') {
      const block: string[] = [];
      while (index + 1 < frontmatterLines.length && /^\s+/.test(frontmatterLines[index + 1])) {
        index += 1;
        block.push(frontmatterLines[index].trim());
      }
      attributes[key] = rawValue === '>' ? block.join(' ') : block.join('\n');
    } else {
      attributes[key] = cleanScalar(rawValue);
    }
  }

  return {
    attributes,
    body: lines.slice(closingIndex + 1).join('\n').trim(),
    hasFrontmatter: true,
  };
}

export function extractMarkdownRuleContent(
  markdown: string,
): MarkdownRuleContent {
  const parsed = parseFrontmatter(markdown);
  return {
    content: parsed.body.trim(),
    frontmatterRemoved: parsed.hasFrontmatter,
  };
}

function readAttribute(attributes: Record<string, string>, ...names: string[]) {
  for (const name of names) {
    const value = attributes[normalizeFieldName(name)]?.trim();
    if (value) return value;
  }
  return undefined;
}

function firstHeading(body: string) {
  return /^#\s+(.+)$/m.exec(body)?.[1]?.trim();
}

function firstParagraph(body: string) {
  const paragraphs = body.split(/\n\s*\n/);
  return paragraphs
    .map((paragraph) => paragraph.replace(/^#+\s+.*$/gm, '').trim())
    .find(Boolean);
}

function inferCategory(content: string): ImageSkillCategory {
  const normalized = content.toLocaleLowerCase();
  if (/电商|商品|主图|详情页|sku|ecommerce|product/.test(normalized)) return 'ecommerce';
  if (/社媒|小红书|抖音|封面|social/.test(normalized)) return 'social';
  if (/品牌|视觉识别|brand/.test(normalized)) return 'brand';
  return 'general';
}

function categoryLabel(category: ImageSkillCategory) {
  if (category === 'ecommerce') return '电商';
  if (category === 'social') return '社媒';
  if (category === 'brand') return '品牌';
  if (category === 'general') return '通用 Skill';
  return '创意与处理';
}

function defaultIcon(category: ImageSkillCategory): ImageSkillDefinition['icon'] {
  if (category === 'ecommerce') return 'scene';
  if (category === 'social') return 'cover';
  if (category === 'brand') return 'brand';
  if (category === 'general') return 'skill';
  return 'creative';
}

function parseBoolean(value: string | undefined, fallback: boolean) {
  if (!value) return fallback;
  if (/^(false|no|0|否)$/i.test(value)) return false;
  if (/^(true|yes|1|是)$/i.test(value)) return true;
  return fallback;
}

function inferSkillAspectRatio(source: string): ImageSkillDefinition['defaultAspectRatio'] {
  if (/小红书[\s\S]{0,80}3\s*:\s*4|3\s*:\s*4[\s\S]{0,80}小红书/i.test(source)) return '3:4';
  if (/公众号[\s\S]{0,80}3\s*:\s*1|3\s*:\s*1[\s\S]{0,80}公众号/i.test(source)) return '16:9';
  if (/9\s*:\s*16/.test(source)) return '9:16';
  if (/16\s*:\s*9/.test(source)) return '16:9';
  if (/2\s*:\s*3/.test(source)) return '2:3';
  if (/4\s*:\s*3/.test(source)) return '4:3';
  if (/3\s*:\s*4/.test(source)) return '3:4';
  return '1:1';
}

function isNamedSkillFile(sourcePath: string) {
  return sourcePath.split('/').at(-1)?.toLocaleLowerCase() === 'skill.md';
}

function normalizeArchivePath(value: string) {
  const parts: string[] = [];
  value.replace(/\\/g, '/').split('/').forEach((part) => {
    if (!part || part === '.') return;
    if (part === '..') {
      parts.pop();
      return;
    }
    parts.push(part);
  });
  return parts.join('/');
}

function referencedMarkdownPaths(markdown: string) {
  return Array.from(markdown.matchAll(/(?:\.\.?\/)?references\/[a-zA-Z0-9_./-]+\.md/gi))
    .map((match) => match[0]);
}

function resolveReferencedMarkdownPath(sourcePath: string, relativePath: string) {
  const directory = normalizeArchivePath(sourcePath).split('/').slice(0, -1).join('/');
  return normalizeArchivePath(`${directory}/${relativePath}`);
}

function expandSkillReferenceDocuments(
  instruction: string,
  sourcePath: string,
  markdownByPath: Map<string, string>,
) {
  const sections: string[] = [];
  const queued = referencedMarkdownPaths(instruction)
    .map((referencePath) => resolveReferencedMarkdownPath(sourcePath, referencePath));
  const visited = new Set<string>();

  while (queued.length && visited.size < 24) {
    const resolvedPath = queued.shift()!;
    const lookupKey = resolvedPath.toLocaleLowerCase();
    if (visited.has(lookupKey)) continue;
    visited.add(lookupKey);
    const referencedMarkdown = markdownByPath.get(lookupKey);
    if (!referencedMarkdown) continue;
    sections.push(`[SKILL REFERENCE DOCUMENT: ${resolvedPath}]\n${referencedMarkdown.trim()}`);
    referencedMarkdownPaths(referencedMarkdown).forEach((nestedPath) => {
      queued.push(resolveReferencedMarkdownPath(resolvedPath, nestedPath));
    });
  }

  return sections.length
    ? `${instruction.trim()}\n\n${sections.join('\n\n')}`
    : instruction;
}

export function parseMarkdownImageSkill(
  markdown: string,
  sourcePath = 'SKILL.md',
): MarkdownImageSkillCandidate | undefined {
  const parsed = parseFrontmatter(markdown);
  const frontmatterName = readAttribute(parsed.attributes, 'title', 'name');
  const frontmatterDescription = readAttribute(parsed.attributes, 'description', 'summary');

  if (!isNamedSkillFile(sourcePath) && (!parsed.hasFrontmatter || !frontmatterName || !frontmatterDescription)) {
    return undefined;
  }

  const title = frontmatterName ?? firstHeading(parsed.body);
  const description = frontmatterDescription ?? firstParagraph(parsed.body);
  const instruction = readAttribute(parsed.attributes, 'instruction', 'prompt') ?? parsed.body;
  if (!title || !description || instruction.trim().length < 20) return undefined;

  const explicitCategory = readAttribute(parsed.attributes, 'category') as ImageSkillCategory | undefined;
  const category = explicitCategory && VALID_CATEGORIES.has(explicitCategory)
    ? explicitCategory
    : inferCategory(`${title} ${description}`);
  const rawKind = readAttribute(parsed.attributes, 'kind', 'type');
  const kind = /prompt[-_ ]?diagnosis/i.test(rawKind ?? '')
    ? 'prompt-diagnosis' as const
    : 'image-generate' as const;
  const rawIcon = readAttribute(parsed.attributes, 'icon') as ImageSkillDefinition['icon'] | undefined;
  const icon = rawIcon && VALID_ICONS.has(rawIcon)
    ? rawIcon
    : kind === 'prompt-diagnosis' ? 'diagnosis' : defaultIcon(category);
  const rawOutput = readAttribute(parsed.attributes, 'defaultOutput', 'output', 'outputMode');
  const defaultOutput = rawOutput
    ? /^(none|无|skill|prompt[-_ ]?only)$/i.test(rawOutput) ? 'none' as const : 'image' as const
    : category === 'general' ? 'none' as const : 'image' as const;
  const rawAspectRatio = readAttribute(parsed.attributes, 'defaultAspectRatio', 'aspectRatio');
  const defaultAspectRatio = VALID_ASPECT_RATIOS.has(rawAspectRatio as ImageSkillDefinition['defaultAspectRatio'])
    ? rawAspectRatio as ImageSkillDefinition['defaultAspectRatio']
    : inferSkillAspectRatio(`${title}\n${description}\n${instruction}`);
  const rawImageSize = readAttribute(parsed.attributes, 'defaultImageSize', 'imageSize')?.toLocaleUpperCase();
  const defaultImageSize = VALID_IMAGE_SIZES.has(rawImageSize as ImageSkillDefinition['defaultImageSize'])
    ? rawImageSize as ImageSkillDefinition['defaultImageSize']
    : '2K';
  const parsedCount = Number(readAttribute(parsed.attributes, 'defaultCount', 'count'));
  const defaultCount = Number.isFinite(parsedCount)
    ? Math.min(MAX_IMAGE_GENERATION_COUNT, Math.max(1, Math.round(parsedCount)))
    : 1;
  const rawPlanOutputMode = readAttribute(parsed.attributes, 'outputMode', 'outputStructure', 'planMode');
  const planOutputMode = rawPlanOutputMode
    && ['auto', 'alternatives', 'sequence'].includes(rawPlanOutputMode)
    ? rawPlanOutputMode as NonNullable<ImageSkillDefinition['outputPolicy']>['mode']
    : undefined;
  const parsedOutputCount = Number(readAttribute(parsed.attributes, 'outputCount', 'screenCount', 'planCount'));
  const outputCount = Number.isFinite(parsedOutputCount)
    ? Math.min(30, Math.max(1, Math.round(parsedOutputCount)))
    : undefined;
  const parsedMaxOutputCount = Number(readAttribute(parsed.attributes, 'maxOutputCount', 'maxPlanCount'));
  const maxOutputCount = Number.isFinite(parsedMaxOutputCount)
    ? Math.min(30, Math.max(1, Math.round(parsedMaxOutputCount)))
    : undefined;
  const rawCountMode = readAttribute(parsed.attributes, 'countMode', 'outputCountMode');
  const explicitFixedCount = rawCountMode === 'fixed';
  const inferredSequence = inferImageSkillSequenceSpec(instruction);
  const resolvedOutputMode = inferredSequence?.mode
    ?? planOutputMode
    ?? (outputCount || explicitFixedCount ? 'alternatives' : 'auto');
  const resolvedOutputCount = inferredSequence?.count ?? outputCount ?? 1;
  const resolvedCountMode = inferredSequence || outputCount || explicitFixedCount ? 'fixed' : 'auto';
  const countOrigin = inferredSequence
    ? 'inferred' as const
    : outputCount || explicitFixedCount
      ? 'explicit' as const
      : 'default' as const;
  const resolvedOutputUnit = inferredSequence?.unitLabel
    ?? readAttribute(parsed.attributes, 'outputUnit', 'unitLabel')
    ?? (resolvedOutputMode === 'sequence' ? '屏' : '张');

  return {
    sourcePath,
    definition: {
      kind,
      version: 1,
      title,
      shortTitle: readAttribute(parsed.attributes, 'shortTitle', 'shortName') ?? title.slice(0, 12),
      description,
      category,
      categoryLabel: readAttribute(parsed.attributes, 'categoryLabel') ?? categoryLabel(category),
      icon,
      instruction,
      briefLabel: readAttribute(parsed.attributes, 'briefLabel', 'inputLabel') ?? '画面要求',
      briefPlaceholder: readAttribute(parsed.attributes, 'briefPlaceholder', 'inputPlaceholder') ?? '填写本次任务的具体要求。',
      defaultPlatform: defaultOutput === 'none'
        ? 'none'
        : readAttribute(parsed.attributes, 'defaultPlatform', 'platform') ?? 'xiaohongshu',
      defaultStylePreset: defaultOutput === 'none'
        ? 'none'
        : readAttribute(parsed.attributes, 'defaultStylePreset', 'stylePreset') ?? 'none',
      defaultAspectRatio,
      defaultImageSize,
      defaultCount,
      defaultOutput,
      referenceRecommended: parseBoolean(
        readAttribute(parsed.attributes, 'referenceRecommended', 'recommendReference'),
        true,
      ),
      planPolicy: resolvedOutputMode === 'sequence'
        ? { selectionMode: 'all-required', defaultSelection: 'all' }
        : { selectionMode: 'single', defaultSelection: 'first', maxSelections: 1 },
      outputPolicy: {
        mode: resolvedOutputMode,
        unitLabel: resolvedOutputUnit,
        countMode: resolvedCountMode,
        countOrigin,
        defaultCount: resolvedOutputCount,
        maxCount: inferredSequence?.count
          ?? maxOutputCount
          ?? (resolvedCountMode === 'fixed' ? resolvedOutputCount : 30),
      },
      assistantPolicy: {
        visionRequired: true,
        acceptedImageRoles: ['product', 'style', 'scene'],
        clarificationStrategy: 'ask-if-missing',
        solutionCount: resolvedOutputCount,
        hidePromptFromOperator: true,
      },
      ...(readAttribute(parsed.attributes, 'badge')
        ? { badge: readAttribute(parsed.attributes, 'badge') }
        : {}),
    },
  };
}

export async function extractMarkdownImageSkillsFromZip(
  data: ArrayBuffer,
): Promise<MarkdownImageSkillZipResult> {
  if (data.byteLength > MAX_ZIP_BYTES) {
    throw new Error('ZIP 文件超过 30MB，请移除无关素材后再导入。');
  }

  const { default: JSZip } = await import('jszip');
  let archive: Awaited<ReturnType<typeof JSZip.loadAsync>>;
  try {
    archive = await JSZip.loadAsync(data);
  } catch {
    throw new Error('无法解压这个 ZIP，请确认文件没有损坏或加密。');
  }

  const markdownEntries = Object.values(archive.files)
    .filter((entry) => !entry.dir && /\.md$/i.test(entry.name))
    .sort((left, right) => Number(isNamedSkillFile(right.name)) - Number(isNamedSkillFile(left.name)));
  if (!markdownEntries.length) {
    throw new Error('ZIP 中没有找到 Markdown Skill 文件。');
  }
  if (markdownEntries.length > MAX_MARKDOWN_FILES) {
    throw new Error('ZIP 中的 Markdown 文件超过 200 个，请拆分后再导入。');
  }

  const skills: MarkdownImageSkillCandidate[] = [];
  const markdownByPath = new Map<string, string>();
  let totalCharacters = 0;
  for (const entry of markdownEntries) {
    const markdown = await entry.async('string');
    totalCharacters += markdown.length;
    if (totalCharacters > MAX_TOTAL_MARKDOWN_CHARACTERS) {
      throw new Error('ZIP 中的 Markdown 内容超过 2MB，请移除无关文档后再导入。');
    }
    markdownByPath.set(normalizeArchivePath(entry.name).toLocaleLowerCase(), markdown);
  }
  for (const entry of markdownEntries) {
    const sourcePath = normalizeArchivePath(entry.name);
    const markdown = markdownByPath.get(sourcePath.toLocaleLowerCase()) ?? '';
    const skill = parseMarkdownImageSkill(markdown, sourcePath);
    if (!skill) continue;
    const instruction = expandSkillReferenceDocuments(
      skill.definition.instruction,
      sourcePath,
      markdownByPath,
    );
    const inferredSequence = inferImageSkillSequenceSpec(instruction);
    const inferredRequiredSequence = inferredSequence?.mode === 'sequence'
      ? inferredSequence
      : undefined;
    skills.push({
      ...skill,
      definition: {
        ...skill.definition,
        instruction,
        ...(inferredRequiredSequence ? {
          planPolicy: { selectionMode: 'all-required', defaultSelection: 'all' },
          outputPolicy: {
            mode: 'sequence',
            unitLabel: inferredRequiredSequence.unitLabel,
            countMode: 'fixed',
            countOrigin: 'inferred',
            defaultCount: inferredRequiredSequence.count,
            maxCount: inferredRequiredSequence.count,
          },
          assistantPolicy: {
            ...skill.definition.assistantPolicy,
            solutionCount: inferredRequiredSequence.count,
          },
        } : {}),
      },
    });
  }

  if (!skills.length) {
    throw new Error('没有识别到有效 Skill。请使用 SKILL.md，或为 Markdown 添加 name 和 description 元数据。');
  }

  return {
    skills,
    scannedMarkdownFiles: markdownEntries.length,
    skippedMarkdownFiles: markdownEntries.length - skills.length,
  };
}
