import {
  Bot,
  BrainCircuit,
  Check,
  Clapperboard,
  Eye,
  EyeOff,
  FolderOpen,
  Gauge,
  House,
  ImageIcon,
  KeyRound,
  Loader2,
  MessageSquare,
  Monitor,
  Play,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Upload,
  Video,
  Wifi,
  Workflow,
  X,
} from 'lucide-react';
import { type ChangeEvent, type DragEvent, useEffect, useMemo, useRef, useState } from 'react';
import { searchKnowledge } from '../knowledge-base/knowledgeSearch';
import { generateImage, testImageProvider } from '../services/imageGeneration';
import { callLLM, type GenerateImageInput, type ImageGenerationSize, type ProviderConfig } from '../services/llm';
import { providerTypeLabel, useApiStore } from '../store/apiStore';
import { useToastStore } from '../store/toastStore';
import { useWorkflowStore } from '../store/workflowStore';
import type { ImageProviderConfig } from '../types';
import { fileToDataUrl } from '../utils/imageAssets';
import { ToastViewport } from './ToastViewport';

export type StudioMode = 'image' | 'video' | 'agent';

interface GenerationStudioProps {
  mode: StudioMode;
  onBackHome: () => void;
  onModeChange: (mode: StudioMode) => void;
  onOpenCanvas: () => void;
}

interface AssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  tone?: 'normal' | 'error';
}

interface ImageResult {
  id: string;
  prompt: string;
  ratio: string;
  resolution: string;
  providerLabel: string;
  model: string;
  createdAt?: string;
  dataUrl?: string;
  mimeType?: string;
  error?: string;
}

interface ReferenceImagePreview {
  key: string;
  name: string;
  url: string;
}

interface VideoDraft {
  id: string;
  prompt: string;
  duration: string;
  aspect: string;
  fps: string;
}

interface AssistantQuickAction {
  id: string;
  label: string;
  icon: typeof ImageIcon;
  selected?: boolean;
  run: () => void | Promise<void>;
}

const studioModes: Array<{
  key: StudioMode;
  label: string;
  icon: typeof ImageIcon;
  placeholder: string;
}> = [
  { key: 'image', label: '图片', icon: ImageIcon, placeholder: '生成的图片会出现在这里' },
  { key: 'video', label: '视频', icon: Video, placeholder: '视频预览与配置会出现在这里' },
  { key: 'agent', label: 'Agent', icon: Bot, placeholder: 'Agent 任务结果会出现在这里' },
];

type StudioAspectRatio = NonNullable<GenerateImageInput['aspectRatio']> | 'auto';

const ratioOptions: StudioAspectRatio[] = ['1:1', '2:3', '3:4', '9:16', '16:9', '3:2', '4:3', 'auto'];
const imageSizeOptions: ImageGenerationSize[] = ['1K', '2K', '4K'];
const videoModelOptions = [
  { value: 'veo-3', label: 'Veo 3（Google）' },
  { value: 'seedance-2', label: 'Seedance 2.0' },
  { value: 'kling-2.1', label: '可灵 2.1' },
  { value: 'hailuo-02', label: '海螺 02' },
  { value: 'vidu-q1', label: 'VIDU Q1' },
  { value: 'runway-gen-4', label: 'Runway Gen-4' },
  { value: 'luma-ray-2', label: 'Luma Ray 2' },
  { value: 'pika-2.2', label: 'Pika 2.2' },
];
const durationOptions = ['5s', '8s', '12s', '20s'];
type AgentTaskType = 'ecommerce-image' | 'aigc-video';
type AgentReferenceSource = 'none' | 'task' | 'canvas' | 'knowledge';
type AgentOutputMode = 'plan' | 'prompts' | 'storyboard' | 'checklist';

const agentTaskTypeOptions: Array<{ value: AgentTaskType; label: string; description: string }> = [
  { value: 'ecommerce-image', label: '电商图方案', description: '卖点、画面、Prompt、检查标准' },
  { value: 'aigc-video', label: 'AIGC 视频分镜', description: '导演意图、镜头、连续性、节奏' },
];

const agentReferenceOptions: Array<{ value: AgentReferenceSource; label: string }> = [
  { value: 'task', label: '当前任务' },
  { value: 'canvas', label: '当前画布' },
  { value: 'knowledge', label: '知识库' },
  { value: 'none', label: '不使用上下文' },
];

const agentOutputOptions: Array<{ value: AgentOutputMode; label: string }> = [
  { value: 'plan', label: '执行方案' },
  { value: 'prompts', label: 'Prompt 组' },
  { value: 'storyboard', label: '分镜表' },
  { value: 'checklist', label: '检查清单' },
];

const textImageModelPattern = /(gpt-image|dall|imagen|image-preview|nano-banana|stable-diffusion|flux|midjourney)/i;

function videoModelLabel(value: string) {
  return videoModelOptions.find((option) => option.value === value)?.label ?? value;
}

function fileSummary(files: File[]) {
  if (!files.length) {
    return '';
  }
  if (files.length === 1) {
    return files[0].name;
  }
  return `${files[0].name} 等 ${files.length} 个文件`;
}

function isImageFile(file: File) {
  return file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|avif|heic|heif)$/i.test(file.name);
}

function fileKey(file: File) {
  return `${file.name}-${file.size}-${file.lastModified}`;
}

function truncateText(value: string, maxLength: number) {
  const chars = Array.from(value);
  return chars.length > maxLength ? `${chars.slice(0, maxLength).join('')}...` : value;
}

function fileStem(name: string) {
  const dotIndex = name.lastIndexOf('.');
  return dotIndex > 0 ? name.slice(0, dotIndex) : name;
}

function mentionTokenLabel(name: string) {
  return truncateText(fileStem(name), 6);
}

function compactFileLabel(name: string) {
  return truncateText(name, 18);
}

function createId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function imageProviderLabel(provider?: ImageProviderConfig) {
  if (!provider) {
    return '未配置图片供应商';
  }
  if (provider.type === 'openai') {
    return provider.label && provider.label !== 'OpenAI Image'
      ? `GPT / OpenAI · ${provider.label}`
      : 'GPT / OpenAI';
  }
  return provider.label;
}

function imageModelLabel(model: string) {
  const labels: Record<string, string> = {
    'gpt-image-2': 'GPT Image 2 / OpenAI',
    nanobanana2: 'Nano Banana 2 大模型 / Gemini',
    'nano-banana-pro': 'Nano Banana Pro / Gemini',
    'gemini-3.1-flash-image-preview': 'Nano Banana 2 大模型 / Gemini',
    'gemini-2.5-flash-image': 'Nano Banana 2 大模型 / Gemini',
    'gemini-3-pro-image-preview': 'Nano Banana Pro / Gemini',
  };
  return labels[model] ?? model;
}

function textProviderLabel(provider?: ProviderConfig) {
  if (!provider) {
    return '未配置文本供应商';
  }
  const typeLabel = provider.providerType === 'openai-compatible' ? 'GPT / OpenAI' : providerTypeLabel(provider.providerType);
  return `${typeLabel} · ${provider.profileName}`;
}

function agentTaskTypeLabel(value: AgentTaskType) {
  return agentTaskTypeOptions.find((option) => option.value === value)?.label ?? value;
}

function agentReferenceLabel(value: AgentReferenceSource) {
  return agentReferenceOptions.find((option) => option.value === value)?.label ?? value;
}

function agentOutputLabel(value: AgentOutputMode) {
  return agentOutputOptions.find((option) => option.value === value)?.label ?? value;
}

function agentOutputInstruction(value: AgentOutputMode) {
  switch (value) {
    case 'prompts':
      return '输出一组可直接复制使用的 Prompt，并按用途分组。';
    case 'storyboard':
      return '输出分镜表，包含镜头、画面、动作、节奏和生成提示词。';
    case 'checklist':
      return '输出检查清单，按执行前、生成中、交付前分组。';
    case 'plan':
    default:
      return '输出可执行方案，包含目标、步骤、关键产物和下一步。';
  }
}

function agentDomainTag(value: AgentTaskType) {
  return value === 'ecommerce-image' ? 'domain:ecommerce-image' : 'domain:aigc-video';
}

function statusText(status?: string) {
  if (status === 'loading') {
    return '测试中';
  }
  if (status === 'success') {
    return '已连接';
  }
  if (status === 'error') {
    return '连接失败';
  }
  return '未测试';
}

function textModelWarning(model: string) {
  return textImageModelPattern.test(model)
    ? '当前选择的是图片生成模型，不适合用于 Agent 对话。请切换到 GPT、Gemini、DeepSeek、Qwen 等文本模型。'
    : undefined;
}

function imageAspectRatio(value: StudioAspectRatio): GenerateImageInput['aspectRatio'] | undefined {
  return value === 'auto' ? undefined : value;
}

function imageSize(value: string): ImageGenerationSize {
  return imageSizeOptions.includes(value as ImageGenerationSize) ? (value as ImageGenerationSize) : '4K';
}

async function readReferenceImages(files: File[]): Promise<NonNullable<GenerateImageInput['referenceImages']>> {
  return Promise.all(
    files.slice(0, 10).map(async (file) => ({
      name: file.name,
      mimeType: file.type || 'image/png',
      dataUrl: await fileToDataUrl(file),
    })),
  );
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : '未知错误';
}

function formatResultTime(value?: string) {
  if (!value) {
    return '本次会话';
  }
  return new Date(value).toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function GenerationStudio({ mode, onBackHome, onModeChange, onOpenCanvas }: GenerationStudioProps) {
  const pushToast = useToastStore((state) => state.pushToast);
  const imageProviders = useWorkflowStore((state) => state.imageProviders);
  const activeImageProviderId = useWorkflowStore((state) => state.activeImageProviderId);
  const setActiveImageProvider = useWorkflowStore((state) => state.setActiveImageProvider);
  const updateImageProvider = useWorkflowStore((state) => state.updateImageProvider);
  const currentProjectId = useWorkflowStore((state) => state.currentProjectId);
  const canvasNodes = useWorkflowStore((state) => state.canvasNodes);
  const textProviders = useApiStore((state) => state.providers);
  const activeTextProviderId = useApiStore((state) => state.activeProviderId);
  const setActiveTextProvider = useApiStore((state) => state.setActiveProvider);
  const updateTextProvider = useApiStore((state) => state.updateProvider);
  const setTextProviderStatus = useApiStore((state) => state.setProviderStatus);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const videoFilesRef = useRef<HTMLInputElement>(null);
  const imagePromptRef = useRef<HTMLTextAreaElement>(null);

  const activeImageProvider = imageProviders.find((provider) => provider.id === activeImageProviderId) ?? imageProviders[0];
  const activeTextProvider = textProviders.find((provider) => provider.id === activeTextProviderId) ?? textProviders[0];
  const activeTextWarning = activeTextProvider ? textModelWarning(activeTextProvider.model) : undefined;

  const [imagePrompt, setImagePrompt] = useState('保湿不油腻，4K 高清，产品质感真实');
  const [imageRatio, setImageRatio] = useState<StudioAspectRatio>('2:3');
  const [imageCount, setImageCount] = useState('2');
  const [imageResolution, setImageResolution] = useState<ImageGenerationSize>('4K');
  const [referenceImages, setReferenceImages] = useState<File[]>([]);
  const [referenceImagePreviews, setReferenceImagePreviews] = useState<ReferenceImagePreview[]>([]);
  const [imageResults, setImageResults] = useState<ImageResult[]>([]);
  const [selectedImageResult, setSelectedImageResult] = useState<ImageResult | undefined>();
  const [imageLoading, setImageLoading] = useState(false);
  const [showImageKey, setShowImageKey] = useState(false);
  const [isImageDragActive, setIsImageDragActive] = useState(false);
  const [promptMentionOpen, setPromptMentionOpen] = useState(false);
  const [promptMentionQuery, setPromptMentionQuery] = useState('');
  const [mentionedReferenceKeys, setMentionedReferenceKeys] = useState<string[]>([]);

  const [videoModel, setVideoModel] = useState('veo-3');
  const [videoPrompt, setVideoPrompt] = useState('产品缓慢旋转，柔和棚拍光，背景保持干净');
  const [videoDuration, setVideoDuration] = useState('8s');
  const [videoFps, setVideoFps] = useState('24fps');
  const [videoAspect, setVideoAspect] = useState('16:9');
  const [videoFrames, setVideoFrames] = useState<File[]>([]);
  const [videoDraft, setVideoDraft] = useState<VideoDraft | undefined>();

  const [agentTask, setAgentTask] = useState('你是一个专业的绘图助手，请基于当前任务给出可执行方案。');
  const [agentTaskType, setAgentTaskType] = useState<AgentTaskType>('ecommerce-image');
  const [agentReferenceSource, setAgentReferenceSource] = useState<AgentReferenceSource>('task');
  const [agentOutputMode, setAgentOutputMode] = useState<AgentOutputMode>('plan');
  const [agentLoading, setAgentLoading] = useState(false);
  const [showTextKey, setShowTextKey] = useState(false);
  const [activeQuickActionId, setActiveQuickActionId] = useState('');
  const [assistantInput, setAssistantInput] = useState('');
  const [assistantMessages, setAssistantMessages] = useState<AssistantMessage[]>([
    { id: 'assistant-ready', role: 'assistant', text: '当前工作台已就绪，可以发送需求或调整左侧参数。' },
  ]);

  const activeMode = studioModes.find((item) => item.key === mode) ?? studioModes[0];
  const promptMentionMatches = useMemo(() => {
    const query = promptMentionQuery.trim().toLocaleLowerCase();
    if (!query) {
      return referenceImagePreviews;
    }
    return referenceImagePreviews.filter((image) => image.name.toLocaleLowerCase().includes(query));
  }, [promptMentionQuery, referenceImagePreviews]);
  const mentionedReferenceImages = useMemo(
    () => mentionedReferenceKeys
      .map((key) => referenceImagePreviews.find((image) => image.key === key))
      .filter((image): image is ReferenceImagePreview => Boolean(image)),
    [mentionedReferenceKeys, referenceImagePreviews],
  );

  useEffect(() => {
    document.body.classList.add('studio-mode-active');
    return () => document.body.classList.remove('studio-mode-active');
  }, []);

  useEffect(() => {
    const previews = referenceImages.map((file) => ({
      key: fileKey(file),
      name: file.name,
      url: URL.createObjectURL(file),
    }));
    setReferenceImagePreviews(previews);
    return () => {
      previews.forEach((preview) => URL.revokeObjectURL(preview.url));
    };
  }, [referenceImages]);

  useEffect(() => {
    const activeKeys = new Set(referenceImagePreviews.map((image) => image.key));
    setMentionedReferenceKeys((keys) => keys.filter((key) => activeKeys.has(key)));
  }, [referenceImagePreviews]);

  function addAssistantMessage(role: AssistantMessage['role'], text: string, tone: AssistantMessage['tone'] = 'normal') {
    setAssistantMessages((messages) => [...messages, { id: createId(role), role, text, tone }].slice(-8));
  }

  function addReferenceImages(files: File[]) {
    const imageFiles = files.filter(isImageFile);
    if (!imageFiles.length) {
      pushToast({ tone: 'info', title: '未选择图片', detail: '请上传 PNG、JPG、WebP 等图片文件。' });
      return;
    }

    const known = new Set(referenceImages.map(fileKey));
    const nextImages = [...referenceImages];
    imageFiles.forEach((file) => {
      const key = fileKey(file);
      if (!known.has(key) && nextImages.length < 10) {
        known.add(key);
        nextImages.push(file);
      }
    });
    setReferenceImages(nextImages);
    pushToast({
      tone: 'success',
      title: '本地图片已载入',
      detail: `当前参考图 ${Math.min(nextImages.length, 10)}/10，可在提示词中输入 @ 引用。`,
    });
  }

  function updateFolder(event: ChangeEvent<HTMLInputElement>) {
    addReferenceImages(Array.from(event.target.files ?? []));
    event.target.value = '';
  }

  function updateImagePromptValue(value: string) {
    setImagePrompt(value);
    setMentionedReferenceKeys((keys) => keys.filter((key) => {
      const image = referenceImagePreviews.find((item) => item.key === key);
      return image ? value.includes(`@${mentionTokenLabel(image.name)}`) : false;
    }));
  }

  function handleReferenceDrop(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    setIsImageDragActive(false);
    addReferenceImages(Array.from(event.dataTransfer.files ?? []));
  }

  function updatePromptMentionState(target: HTMLTextAreaElement) {
    const beforeCursor = target.value.slice(0, target.selectionStart ?? target.value.length);
    const match = beforeCursor.match(/@([^\s@]*)$/);
    setPromptMentionQuery(match?.[1] ?? '');
    setPromptMentionOpen(Boolean(referenceImages.length && match));
  }

  function insertImageMention(file: File) {
    const target = imagePromptRef.current;
    const mention = `@${mentionTokenLabel(file.name)} `;
    const key = fileKey(file);
    if (!target) {
      setImagePrompt((value) => `${value}${value.endsWith(' ') || !value ? '' : ' '}${mention}`);
      setMentionedReferenceKeys((keys) => (keys.includes(key) ? keys : [...keys, key]));
      setPromptMentionOpen(false);
      return;
    }

    const selectionStart = target.selectionStart ?? imagePrompt.length;
    const selectionEnd = target.selectionEnd ?? selectionStart;
    const beforeCursor = imagePrompt.slice(0, selectionStart);
    const match = beforeCursor.match(/@([^\s@]*)$/);
    const prefix = match ? beforeCursor.slice(0, beforeCursor.length - match[0].length) : beforeCursor;
    const nextValue = `${prefix}${mention}${imagePrompt.slice(selectionEnd)}`;
    const nextCursor = `${prefix}${mention}`.length;
    setImagePrompt(nextValue);
    setMentionedReferenceKeys((keys) => (keys.includes(key) ? keys : [...keys, key]));
    setPromptMentionOpen(false);
    window.setTimeout(() => {
      target.focus();
      target.setSelectionRange(nextCursor, nextCursor);
    }, 0);
  }

  function updateVideoFrames(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []).filter((file) => file.type.startsWith('image/') || file.type.startsWith('video/'));
    setVideoFrames(files.slice(0, 2));
    pushToast({
      tone: files.length ? 'success' : 'info',
      title: files.length ? '首帧 / 尾帧已记录' : '未选择视频参考',
      detail: files.length ? fileSummary(files.slice(0, 2)) : undefined,
    });
  }

  function validateImageProvider(provider?: ImageProviderConfig) {
    if (!provider) {
      return '请先在画布 API 设置节点里配置图片供应商。';
    }
    if (!provider.baseUrl.trim() || !provider.apiKey.trim() || !provider.model.trim()) {
      return '请先填写图片 API 的 Base URL、API Key 和模型。';
    }
    return undefined;
  }

  function validateTextProvider(provider?: ProviderConfig) {
    if (!provider) {
      return '请先在画布 API 设置节点里配置文本供应商。';
    }
    if (!provider.baseUrl.trim() || !provider.apiKey.trim() || !provider.model.trim()) {
      return '请先填写文本 API 的 Base URL、API Key 和模型。';
    }
    return textModelWarning(provider.model);
  }

  async function testActiveImageProvider() {
    const provider = activeImageProvider;
    const validation = validateImageProvider(provider);
    if (validation || !provider) {
      pushToast({ tone: 'error', title: '图片 API 配置不完整', detail: validation });
      return;
    }

    updateImageProvider(provider.id, { status: 'loading', error: undefined });
    const result = await testImageProvider(provider);
    updateImageProvider(provider.id, {
      status: result.ok ? 'success' : 'error',
      error: result.ok ? undefined : result.error,
      lastCheckedAt: new Date().toISOString(),
    });
    pushToast({
      tone: result.ok ? 'success' : 'error',
      title: result.ok ? '图片 API 连接成功' : '图片 API 连接失败',
      detail: result.ok ? '已真实生成一张测试图并丢弃，接口、密钥和额度可用。' : result.error,
    });
  }

  async function testActiveTextProvider() {
    const provider = activeTextProvider;
    const validation = validateTextProvider(provider);
    if (validation || !provider) {
      if (provider) {
        setTextProviderStatus(provider.id, 'error', validation);
      }
      pushToast({ tone: 'error', title: '文本 API 不可用', detail: validation });
      return;
    }

    setTextProviderStatus(provider.id, 'loading');
    const result = await callLLM({
      provider: provider.providerType,
      baseUrl: provider.baseUrl,
      apiKey: provider.apiKey,
      model: provider.model,
      messages: [{ role: 'user', content: 'ping' }],
      temperature: 0,
      maxTokens: 16,
      timeoutMs: 15000,
    });
    setTextProviderStatus(provider.id, result.ok ? 'success' : 'error', result.ok ? undefined : result.error);
    pushToast({
      tone: result.ok ? 'success' : 'error',
      title: result.ok ? '文本 API 连接成功' : '文本 API 连接失败',
      detail: result.ok ? `${textProviderLabel(provider)} 可以正常调用。` : result.error,
    });
  }

  function canvasReferenceContext() {
    if (!canvasNodes.length) {
      return '当前画布暂无节点。';
    }
    return canvasNodes.slice(0, 16).map((node, index) => [
      `${index + 1}. ${node.title || node.type}`,
      `类型：${node.type}`,
      node.prompt ? `Prompt：${truncateText(node.prompt, 240)}` : '',
      node.textOutput ? `输出：${truncateText(node.textOutput, 240)}` : '',
    ].filter(Boolean).join('\n')).join('\n\n');
  }

  function knowledgeReferenceContext(task: string) {
    const domainTag = agentDomainTag(agentTaskType);
    let results = searchKnowledge({
      projectId: currentProjectId,
      keyword: task,
      tags: [domainTag],
      type: 'all',
      limit: 6,
    });
    if (!results.length) {
      results = searchKnowledge({
        projectId: currentProjectId,
        keyword: task,
        type: 'all',
        limit: 6,
      });
    }
    if (!results.length) {
      return '未检索到匹配知识。请基于当前任务输出，并说明建议补充哪些知识库资料。';
    }
    return results.map((result, index) => [
      `${index + 1}. ${result.record.title}`,
      `类型：${result.record.type}`,
      result.record.tags.length ? `标签：${result.record.tags.join(', ')}` : '',
      result.record.summary ? `摘要：${truncateText(result.record.summary, 260)}` : '',
      `内容：${truncateText(result.record.content, 520)}`,
    ].filter(Boolean).join('\n')).join('\n\n');
  }

  function agentReferenceContext(task: string) {
    switch (agentReferenceSource) {
      case 'canvas':
        return canvasReferenceContext();
      case 'knowledge':
        return knowledgeReferenceContext(task);
      case 'none':
        return '不附加额外上下文。';
      case 'task':
      default:
        return '仅使用当前任务描述。';
    }
  }

  async function runImageGeneration() {
    const provider = activeImageProvider;
    const validation = validateImageProvider(provider);
    const prompt = imagePrompt.trim();
    if (!prompt) {
      pushToast({ tone: 'info', title: '请输入提示词' });
      return;
    }
    if (validation || !provider) {
      pushToast({ tone: 'error', title: '无法开始生成', detail: validation });
      return;
    }

    const count = Math.max(1, Math.min(4, Number(imageCount) || 1));
    const size = imageSize(imageResolution);
    setImageLoading(true);
    updateImageProvider(provider.id, { status: 'loading', error: undefined });

    try {
      const result = await generateImage(provider, {
        prompt,
        model: provider.model,
        aspectRatio: imageAspectRatio(imageRatio),
        imageSize: size,
        count,
        referenceImages: await readReferenceImages(referenceImages),
      });

      const createdAt = new Date().toISOString();

      if (!result.ok) {
        updateImageProvider(provider.id, { status: 'error', error: result.error, lastCheckedAt: new Date().toISOString() });
        pushToast({ tone: 'error', title: '图片生成失败', detail: result.error });
        setImageResults([{
          id: createId('image-error'),
          prompt,
          ratio: imageRatio,
          resolution: size,
          providerLabel: imageProviderLabel(provider),
          model: result.model ?? provider.model,
          createdAt,
          error: result.error ?? '图片生成失败',
        }]);
        return;
      }

      const images = result.images?.length
        ? result.images
        : result.imageDataUrl
          ? [{ dataUrl: result.imageDataUrl, mimeType: result.mimeType ?? 'image/png' }]
          : [];
      if (!images.length) {
        throw new Error('图片 API 没有返回可展示的图片。');
      }

      const completedModel = result.model ?? provider.model;

      setImageResults(images.map((image, index) => ({
        id: createId(`image-${index}`),
        prompt,
        ratio: imageRatio,
        resolution: size,
        providerLabel: imageProviderLabel(provider),
        model: completedModel,
        createdAt,
        dataUrl: image.dataUrl,
        mimeType: image.mimeType,
      })));
      updateImageProvider(provider.id, { status: 'success', error: undefined, lastCheckedAt: new Date().toISOString() });
      pushToast({
        tone: 'success',
        title: '图片已生成',
        detail: `${imageProviderLabel(provider)} · ${completedModel} · ${images.length} 张`,
      });
      addAssistantMessage('assistant', `图片生成完成：${imageRatio}，${size}，${images.length} 张。`);
    } catch (error) {
      const message = errorMessage(error);
      updateImageProvider(provider.id, { status: 'error', error: message, lastCheckedAt: new Date().toISOString() });
      pushToast({ tone: 'error', title: '图片生成失败', detail: message });
      setImageResults([{
        id: createId('image-error'),
        prompt,
        ratio: imageRatio,
        resolution: size,
        providerLabel: imageProviderLabel(provider),
        model: provider.model,
        createdAt: new Date().toISOString(),
        error: message,
      }]);
    } finally {
      setImageLoading(false);
    }
  }

  async function runAgentPrompt(content: string, showUserMessage: boolean) {
    const provider = activeTextProvider;
    const validation = validateTextProvider(provider);
    const prompt = content.trim();
    if (!prompt) {
      pushToast({ tone: 'info', title: '请输入 Agent 任务' });
      return;
    }
    if (showUserMessage) {
      addAssistantMessage('user', prompt);
    }
    if (validation || !provider) {
      addAssistantMessage('assistant', validation ?? '文本 API 不可用。', 'error');
      pushToast({ tone: 'error', title: 'Agent 无法执行', detail: validation });
      return;
    }

    setAgentLoading(true);
    setTextProviderStatus(provider.id, 'loading');
    const recentMessages = assistantMessages
      .filter((message) => message.tone !== 'error')
      .slice(-6)
      .map((message) => ({ role: message.role, content: message.text }));

    const result = await callLLM({
      provider: provider.providerType,
      baseUrl: provider.baseUrl,
      apiKey: provider.apiKey,
      model: provider.model,
      messages: [
        {
          role: 'system',
          content:
            '你是 AI 创作工作台中的创意任务 Agent。你服务两类任务：电商图方案和 AIGC 视频分镜。请给出结构化、可执行、适合后续转成画布节点的结果；不要声称使用了没有提供的工具或资料。',
        },
        ...recentMessages,
        {
          role: 'user',
          content: [
            `当前板块：${activeMode.label}`,
            `任务类型：${agentTaskTypeLabel(agentTaskType)}`,
            `参考来源：${agentReferenceLabel(agentReferenceSource)}`,
            `输出形式：${agentOutputLabel(agentOutputMode)}`,
            `输出要求：${agentOutputInstruction(agentOutputMode)}`,
            `参考内容：\n${agentReferenceContext(prompt)}`,
            `任务：${prompt}`,
          ].join('\n'),
        },
      ],
      temperature: 0.35,
      maxTokens: 900,
      timeoutMs: 45000,
    });

    setAgentLoading(false);
    setTextProviderStatus(provider.id, result.ok ? 'success' : 'error', result.ok ? undefined : result.error);
    if (result.ok) {
      addAssistantMessage('assistant', result.content || '模型已返回空内容。');
      pushToast({ tone: 'success', title: 'Agent 已返回结果', detail: `${textProviderLabel(provider)} · ${provider.model}` });
      return;
    }

    addAssistantMessage('assistant', result.error || '调用失败。', 'error');
    pushToast({ tone: 'error', title: 'Agent 调用失败', detail: result.error });
  }

  async function handlePrimaryAction() {
    if (mode === 'image') {
      await runImageGeneration();
      return;
    }

    if (mode === 'video') {
      setVideoDraft({
        id: createId('video'),
        prompt: videoPrompt,
        duration: videoDuration,
        aspect: videoAspect,
        fps: videoFps,
      });
      pushToast({
        tone: 'info',
        title: '视频配置已保存',
        detail: '视频生成能力将在下一阶段接入。',
      });
      addAssistantMessage('assistant', `已记录视频配置：${videoModelLabel(videoModel)}，${videoDuration}，${videoAspect}，${videoFps}。`);
      return;
    }

    await runAgentPrompt(agentTask, true);
  }

  async function handleAssistantSend() {
    const text = assistantInput.trim();
    if (!text) {
      pushToast({ tone: 'info', title: '请输入消息' });
      return;
    }
    setAssistantInput('');
    await runAgentPrompt(text, true);
  }

  function latestImageContext() {
    const latest = imageResults.find((result) => result.dataUrl) ?? imageResults[0];
    return [
      `当前图片提示词：${imagePrompt || '未填写'}`,
      `当前图片模型：${activeImageProvider?.model ?? '未配置'}`,
      `当前图片供应商：${imageProviderLabel(activeImageProvider)}`,
      `出图规格：${imageRatio} / ${imageResolution} / ${imageCount} 张`,
      `参考图：${referenceImages.length ? referenceImages.map((file) => file.name).join('、') : '未上传'}`,
      `最近生成图：${latest ? `${latest.providerLabel} / ${latest.model} / ${latest.ratio} / ${latest.resolution}` : '暂无'}`,
      latest?.prompt ? `最近生成提示词：${latest.prompt}` : '',
    ].filter(Boolean).join('\n');
  }

  function videoContext() {
    return [
      `视频模型：${videoModelLabel(videoModel)}`,
      `镜头描述：${videoPrompt || '未填写'}`,
      `规格：${videoDuration} / ${videoAspect} / ${videoFps}`,
      `首尾帧：${videoFrames.length ? videoFrames.map((file) => file.name).join('、') : '未上传'}`,
      '注意：视频生成能力将在下一阶段接入，本次只做配置、脚本和镜头方案准备。',
    ].join('\n');
  }

  function runAssistantShortcut(id: string, content: string) {
    setActiveQuickActionId(id);
    void runAgentPrompt(content, true);
  }

  function getAssistantActions(): AssistantQuickAction[] {
    if (mode === 'image') {
      return [
        {
          id: 'image-prompt',
          label: '提示词优化',
          icon: Sparkles,
          selected: activeQuickActionId === 'image-prompt',
          run: () => runAssistantShortcut(
            'image-prompt',
            `请基于当前图片生成参数，优化为更稳定、更适合直接出图的中文提示词。只给出优化后的提示词和简短修改理由。\n\n${latestImageContext()}`,
          ),
        },
        {
          id: 'image-reference',
          label: '参考图分析',
          icon: ImageIcon,
          selected: activeQuickActionId === 'image-reference',
          run: () => runAssistantShortcut(
            'image-reference',
            `请基于当前参考图文件、最近生成图的提示词和生成参数，整理可复用的主体、构图、风格、光线和风险点。不要声称看到了像素内容，只分析已提供的上下文。\n\n${latestImageContext()}`,
          ),
        },
        {
          id: 'image-original',
          label: '原图创作',
          icon: BrainCircuit,
          selected: activeQuickActionId === 'image-original',
          run: () => runAssistantShortcut(
            'image-original',
            `请围绕当前图片任务给出一套原图创作方案，包含画面目标、构图、材质、光线、负面规避和可直接用于生成的提示词。\n\n${latestImageContext()}`,
          ),
        },
      ];
    }

    if (mode === 'video') {
      return [
        {
          id: 'video-shot',
          label: '镜头优化',
          icon: Video,
          selected: activeQuickActionId === 'video-shot',
          run: () => runAssistantShortcut(
            'video-shot',
            `请优化当前视频镜头描述，让它更适合后续视频生成模型执行，输出镜头运动、主体动作、光线、节奏和最终提示词。\n\n${videoContext()}`,
          ),
        },
        {
          id: 'video-frame',
          label: '首尾帧检查',
          icon: ImageIcon,
          selected: activeQuickActionId === 'video-frame',
          run: () => runAssistantShortcut(
            'video-frame',
            `请检查当前首帧/尾帧配置是否足够支持视频生成，指出缺失项，并给出下一步需要补充的画面要求。\n\n${videoContext()}`,
          ),
        },
        {
          id: 'video-script',
          label: '分镜脚本',
          icon: Clapperboard,
          selected: activeQuickActionId === 'video-script',
          run: () => runAssistantShortcut(
            'video-script',
            `请把当前视频需求整理成 3-5 个可执行分镜，每个分镜包含时长、镜头、动作、画面重点和提示词。\n\n${videoContext()}`,
          ),
        },
      ];
    }

    return [];
  }

  function renderImageControls() {
    if (!activeImageProvider) {
      return <p className="studio-empty-note">请先在无限画布的 API 设置节点中配置图片供应商。</p>;
    }
    const imageModelOptions = Array.from(new Set([
      activeImageProvider.model,
      ...(activeImageProvider.modelList ?? []),
    ].filter(Boolean)));

    return (
      <>
        <label
          className={`studio-field studio-local-image-field ${isImageDragActive ? 'is-dragging' : ''}`}
          onDragEnter={(event) => {
            event.preventDefault();
            setIsImageDragActive(true);
          }}
          onDragOver={(event) => {
            event.preventDefault();
            setIsImageDragActive(true);
          }}
          onDragLeave={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
              setIsImageDragActive(false);
            }
          }}
          onDrop={handleReferenceDrop}
        >
          <span>
            <ShieldCheck size={13} />
            本地图片素材
          </span>
          {referenceImagePreviews.length ? (
            <div className="studio-reference-dock">
              <div className="studio-reference-scroll" aria-label="已上传图片">
                {referenceImagePreviews.map((image) => (
                  <button className="studio-reference-thumb" key={image.key} type="button" title={image.name}>
                    <img src={image.url} alt="" />
                  </button>
                ))}
              </div>
              <button
                className={`studio-reference-add ${isImageDragActive ? 'is-dragging' : ''}`}
                type="button"
                disabled={referenceImages.length >= 10}
                onClick={() => folderInputRef.current?.click()}
              >
                <Upload size={15} />
                <span>{referenceImages.length >= 10 ? '已满' : '继续上传'}</span>
              </button>
            </div>
          ) : (
            <button
              className={`studio-folder-button studio-folder-button--drop ${isImageDragActive ? 'is-dragging' : ''}`}
              type="button"
              onClick={() => folderInputRef.current?.click()}
            >
              <FolderOpen size={15} />
              选择图片 / 拖拽
            </button>
          )}
          <small className="studio-field-note">
            {referenceImages.length
              ? `已载入 ${referenceImages.length}/10 张，缩略图可滑动查看。`
              : '支持点击选择本地图片，也可以把图片拖到这里。'}
          </small>
        </label>

        <label className="studio-field">
          <span>
            <Sparkles size={13} />
            图片供应商
          </span>
          <select value={activeImageProvider.id} onChange={(event) => setActiveImageProvider(event.target.value)}>
            {imageProviders.map((provider) => (
              <option key={provider.id} value={provider.id}>{imageProviderLabel(provider)}</option>
            ))}
          </select>
        </label>

        <label className="studio-field">
          <span>Base URL</span>
          <input
            value={activeImageProvider.baseUrl}
            placeholder="https://api.openai.com/v1"
            onChange={(event) => updateImageProvider(activeImageProvider.id, { baseUrl: event.target.value })}
          />
        </label>

        <label className="studio-field">
          <span>
            <KeyRound size={13} />
            API 密钥
          </span>
          <div className="studio-secret-field">
            <input
              type={showImageKey ? 'text' : 'password'}
              value={activeImageProvider.apiKey}
              placeholder="输入图片生成 API Key"
              onChange={(event) => updateImageProvider(activeImageProvider.id, { apiKey: event.target.value })}
            />
            <button type="button" title={showImageKey ? '隐藏密钥' : '显示密钥'} onClick={() => setShowImageKey((value) => !value)}>
              {showImageKey ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
        </label>

        <label className="studio-field">
          <span>
            <SlidersHorizontal size={13} />
            模型
          </span>
          <select
            value={activeImageProvider.model}
            onChange={(event) => updateImageProvider(activeImageProvider.id, { model: event.target.value })}
          >
            {imageModelOptions.map((model) => (
              <option key={model} value={model}>{imageModelLabel(model)}</option>
            ))}
          </select>
        </label>

        <div className={`studio-status-line studio-status-line--${activeImageProvider.status ?? 'idle'}`}>
          <span>{statusText(activeImageProvider.status)}</span>
          {activeImageProvider.error ? <small>{activeImageProvider.error}</small> : null}
        </div>
        <button
          className="studio-secondary-button"
          type="button"
          disabled={(activeImageProvider.status ?? 'idle') === 'loading'}
          onClick={() => void testActiveImageProvider()}
        >
          {(activeImageProvider.status ?? 'idle') === 'loading' ? <Loader2 className="is-spinning" size={15} /> : <Wifi size={15} />}
          测试图片连接
        </button>

        <label className="studio-field studio-field--prompt">
          <span>
            <MessageSquare size={13} />
            提示词
          </span>
          <div className="studio-prompt-mention-shell">
            {mentionedReferenceImages.length ? (
              <div className="studio-mentioned-images" aria-label="已引用图片">
                {mentionedReferenceImages.map((image) => (
                  <span className="studio-mentioned-image" key={image.key} title={image.name}>
                    <img src={image.url} alt="" />
                    <span>@{compactFileLabel(image.name)}</span>
                  </span>
                ))}
              </div>
            ) : null}
            <div className="studio-prompt-editor">
              <textarea
                ref={imagePromptRef}
                value={imagePrompt}
                placeholder={referenceImages.length ? '输入提示词，键入 @ 可引用已上传图片' : '输入提示词'}
                onChange={(event) => {
                  updateImagePromptValue(event.target.value);
                  updatePromptMentionState(event.currentTarget);
                }}
                onKeyUp={(event) => updatePromptMentionState(event.currentTarget)}
                onClick={(event) => updatePromptMentionState(event.currentTarget)}
                onFocus={(event) => updatePromptMentionState(event.currentTarget)}
                onBlur={() => window.setTimeout(() => setPromptMentionOpen(false), 140)}
              />
              {promptMentionOpen ? (
                <div className="studio-mention-menu">
                  {promptMentionMatches.length ? promptMentionMatches.map((image, index) => {
                    const file = referenceImages.find((item) => fileKey(item) === image.key);
                    if (!file) {
                      return null;
                    }
                    return (
                      <button key={image.key} type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => insertImageMention(file)}>
                        <img src={image.url} alt="" />
                        <span>@{compactFileLabel(image.name)}</span>
                        <small>参考图 {index + 1}</small>
                      </button>
                    );
                  }) : (
                    <p className="studio-mention-empty">没有匹配的图片</p>
                  )}
                </div>
              ) : null}
            </div>
          </div>
        </label>

        <div className="studio-field">
          <span>
            <Monitor size={13} />
            出图比例
          </span>
          <div className="ratio-grid">
            {ratioOptions.map((ratio) => (
              <button
                key={ratio}
                className={ratio === imageRatio ? 'is-selected' : ''}
                type="button"
                onClick={() => setImageRatio(ratio)}
              >
                <i aria-hidden="true" />
                {ratio}
              </button>
            ))}
          </div>
        </div>

        <div className="studio-two-col">
          <label className="studio-field">
            <span>数量</span>
            <select value={imageCount} onChange={(event) => setImageCount(event.target.value)}>
              <option value="1">1</option>
              <option value="2">2</option>
              <option value="4">4</option>
            </select>
          </label>
          <label className="studio-field">
            <span>分辨率</span>
            <select value={imageResolution} onChange={(event) => setImageResolution(imageSize(event.target.value))}>
              {imageSizeOptions.map((size) => (
                <option key={size} value={size}>{size}</option>
              ))}
            </select>
          </label>
        </div>

      </>
    );
  }

  function renderVideoControls() {
    return (
      <>
        <div className="studio-inline-alert">
          <Clapperboard size={16} />
          <span>视频生成能力将在下一阶段接入</span>
        </div>

        <label className="studio-field">
          <span>
            <Sparkles size={13} />
            视频模型
          </span>
          <select value={videoModel} onChange={(event) => setVideoModel(event.target.value)}>
            {videoModelOptions.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
        </label>

        <label className="studio-field studio-field--prompt">
          <span>
            <MessageSquare size={13} />
            镜头描述
          </span>
          <textarea value={videoPrompt} onChange={(event) => setVideoPrompt(event.target.value)} />
        </label>

        <div className="studio-field">
          <span>
            <Gauge size={13} />
            时长
          </span>
          <div className="choice-grid">
            {durationOptions.map((duration) => (
              <button
                key={duration}
                className={duration === videoDuration ? 'is-selected' : ''}
                type="button"
                onClick={() => setVideoDuration(duration)}
              >
                {duration}
              </button>
            ))}
          </div>
        </div>

        <div className="studio-two-col">
          <label className="studio-field">
            <span>帧率</span>
            <select value={videoFps} onChange={(event) => setVideoFps(event.target.value)}>
              <option value="24fps">24fps</option>
              <option value="30fps">30fps</option>
              <option value="60fps">60fps</option>
            </select>
          </label>
          <label className="studio-field">
            <span>画幅</span>
            <select value={videoAspect} onChange={(event) => setVideoAspect(event.target.value)}>
              <option value="16:9">16:9</option>
              <option value="9:16">9:16</option>
              <option value="1:1">1:1</option>
            </select>
          </label>
        </div>

        <button className="studio-upload" type="button" onClick={() => videoFilesRef.current?.click()}>
          <Upload size={16} />
          首帧 / 尾帧（{videoFrames.length}/2）
        </button>
        {videoFrames.length ? <small className="studio-field-note">{fileSummary(videoFrames)}</small> : null}
      </>
    );
  }

  function renderAgentControls() {
    if (!activeTextProvider) {
      return <p className="studio-empty-note">请先在无限画布的 API 设置节点中配置文本供应商。</p>;
    }

    return (
      <>
        <label className="studio-field">
          <span>
            <BrainCircuit size={13} />
            Agent 供应商
          </span>
          <select value={activeTextProvider.id} onChange={(event) => setActiveTextProvider(event.target.value)}>
            {textProviders.map((provider) => (
              <option key={provider.id} value={provider.id}>{textProviderLabel(provider)}</option>
            ))}
          </select>
        </label>

        <label className="studio-field">
          <span>Base URL</span>
          <input
            value={activeTextProvider.baseUrl}
            placeholder="https://api.openai.com/v1"
            onChange={(event) => updateTextProvider(activeTextProvider.id, { baseUrl: event.target.value })}
          />
        </label>

        <label className="studio-field">
          <span>
            <KeyRound size={13} />
            API 密钥
          </span>
          <div className="studio-secret-field">
            <input
              type={showTextKey ? 'text' : 'password'}
              value={activeTextProvider.apiKey}
              placeholder="输入文本模型 API Key"
              onChange={(event) => updateTextProvider(activeTextProvider.id, { apiKey: event.target.value })}
            />
            <button type="button" title={showTextKey ? '隐藏密钥' : '显示密钥'} onClick={() => setShowTextKey((value) => !value)}>
              {showTextKey ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
        </label>

        <label className="studio-field">
          <span>
            <SlidersHorizontal size={13} />
            Agent 模型
          </span>
          <input
            value={activeTextProvider.model}
            list="studio-agent-models"
            onChange={(event) => updateTextProvider(activeTextProvider.id, { model: event.target.value })}
          />
          <datalist id="studio-agent-models">
            {activeTextProvider.modelList.map((model) => (
              <option key={model} value={model} />
            ))}
          </datalist>
        </label>

        <div className={`studio-status-line studio-status-line--${activeTextProvider.status}`}>
          <span>{statusText(activeTextProvider.status)}</span>
          <small>{activeTextWarning ?? activeTextProvider.error ?? textProviderLabel(activeTextProvider)}</small>
        </div>
        <button
          className="studio-secondary-button"
          type="button"
          disabled={activeTextProvider.status === 'loading'}
          onClick={() => void testActiveTextProvider()}
        >
          {activeTextProvider.status === 'loading' ? <Loader2 className="is-spinning" size={15} /> : <Wifi size={15} />}
          测试 Agent 连接
        </button>

        <label className="studio-field studio-field--prompt">
          <span>
            <MessageSquare size={13} />
            任务
          </span>
          <textarea value={agentTask} onChange={(event) => setAgentTask(event.target.value)} />
        </label>

        <div className="studio-field">
          <span>
            <SlidersHorizontal size={13} />
            任务类型
          </span>
          <div className="agent-task-grid">
            {agentTaskTypeOptions.map((option) => (
              <button
                key={option.value}
                className={agentTaskType === option.value ? 'is-selected' : ''}
                type="button"
                onClick={() => setAgentTaskType(option.value)}
              >
                <strong>{option.label}</strong>
                <small>{option.description}</small>
              </button>
            ))}
          </div>
        </div>

        <div className="studio-two-col">
          <label className="studio-field">
            <span>参考来源</span>
            <select value={agentReferenceSource} onChange={(event) => setAgentReferenceSource(event.target.value as AgentReferenceSource)}>
              {agentReferenceOptions.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </label>
          <label className="studio-field">
            <span>输出形式</span>
            <select value={agentOutputMode} onChange={(event) => setAgentOutputMode(event.target.value as AgentOutputMode)}>
              {agentOutputOptions.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </label>
        </div>
      </>
    );
  }

  function renderControls() {
    if (mode === 'image') {
      return renderImageControls();
    }
    if (mode === 'video') {
      return renderVideoControls();
    }
    return renderAgentControls();
  }

  function renderStage() {
    if (mode === 'video') {
      return (
        <>
          <div className="studio-stage-hint">
            <Sparkles size={16} />
            <span>{activeMode.placeholder}</span>
          </div>
          <div className="studio-stage-banner">
            <Clapperboard size={28} />
            <strong>视频生成能力将在下一阶段接入</strong>
            <span>当前页面先支持参数配置、热门模型展示、首尾帧记录和预览占位，后续可直接接入真实视频任务。</span>
          </div>
          <div className="studio-video-preview">
            <div className="studio-video-frame">
              <Play size={34} />
            </div>
            <dl>
              <div>
                <dt>模型</dt>
                <dd>{videoModelLabel(videoModel)}</dd>
              </div>
              <div>
                <dt>规格</dt>
                <dd>{videoDuration} · {videoAspect} · {videoFps}</dd>
              </div>
              <div>
                <dt>参考</dt>
                <dd>{videoFrames.length ? `${videoFrames.length} 个文件` : '未添加'}</dd>
              </div>
            </dl>
          </div>
          {videoDraft ? <div className="studio-stage-status">已保存视频配置：{videoDraft.duration} / {videoDraft.aspect}</div> : null}
        </>
      );
    }

    if (mode === 'agent') {
      return (
        <>
          <div className="studio-stage-hint">
            <Sparkles size={16} />
            <span>{activeMode.placeholder}</span>
          </div>
          <div className="studio-agent-summary">
            <BrainCircuit size={28} />
            <strong>{activeTextProvider?.model ?? '未配置模型'}</strong>
            <span>{agentTask}</span>
            <div>
              <em>{agentTaskTypeLabel(agentTaskType)}</em>
              <em>{agentReferenceLabel(agentReferenceSource)}</em>
              <em>{agentOutputLabel(agentOutputMode)}</em>
            </div>
          </div>
        </>
      );
    }

    const previewItems: ImageResult[] = imageResults.length
      ? imageResults
      : Array.from({ length: 3 }, (_, index) => ({
        id: `empty-${index}`,
        prompt: imagePrompt,
        ratio: imageRatio,
        resolution: imageResolution,
        providerLabel: imageProviderLabel(activeImageProvider),
        model: activeImageProvider?.model ?? '',
      }));

    const outputClassName = [
      'studio-output-strip',
      imageResults.length === 1 ? 'studio-output-strip--single' : '',
      imageResults.length > 1 ? 'studio-output-strip--grid' : '',
    ].filter(Boolean).join(' ');

    return (
      <>
        <div className="studio-stage-hint">
          <Sparkles size={16} />
          <span>{imageLoading ? '正在调用真实图片 API...' : activeMode.placeholder}</span>
        </div>
        <div className={outputClassName}>
          {previewItems.map((result, index) => (
            <button
              key={result.id}
              className={`studio-result-card ${imageResults.length ? 'is-ready' : ''}`}
              type="button"
              disabled={!result.dataUrl}
              onClick={() => {
                if (result.dataUrl) {
                  setSelectedImageResult(result);
                }
              }}
            >
              <span className="studio-result-media">
                {result.dataUrl ? <img src={result.dataUrl} alt={`生成图片 ${index + 1}`} /> : <ImageIcon size={24} />}
              </span>
              <strong>{result.error ? '生成失败' : imageResults.length ? `图片 ${index + 1}` : '等待生成'}</strong>
              <span>{result.providerLabel} · {result.model}</span>
              <span>{result.ratio} · {result.resolution}</span>
              {result.dataUrl ? <em>点击查看提示词</em> : null}
              {result.error ? <small>{result.error}</small> : null}
            </button>
          ))}
        </div>
      </>
    );
  }

  const ActiveIcon = activeMode.icon;
  const primaryBusy = imageLoading || agentLoading;
  const assistantActions = getAssistantActions();

  return (
    <main className={`studio-shell studio-shell--${mode}`}>
      <input
        ref={folderInputRef}
        className="studio-hidden-input"
        type="file"
        accept="image/*"
        multiple
        onChange={updateFolder}
      />
      <input ref={videoFilesRef} className="studio-hidden-input" type="file" accept="image/*,video/*" multiple onChange={updateVideoFrames} />

      <header className="studio-topbar">
        <button className="ghost-button" type="button" onClick={onBackHome}>
          <House size={16} />
          功能首页
        </button>

        <div className="studio-tabs" role="tablist" aria-label="生成类型">
          {studioModes.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.key}
                className={item.key === mode ? 'is-active' : ''}
                type="button"
                role="tab"
                aria-selected={item.key === mode}
                onClick={() => onModeChange(item.key)}
              >
                <Icon size={16} />
                {item.label}
              </button>
            );
          })}
        </div>

        <button className="primary-button" type="button" onClick={onOpenCanvas}>
          <Workflow size={16} />
          无限画布
        </button>
      </header>

      <section className="studio-layout">
        <aside className="studio-control-panel">
          <div className="studio-panel-title">
            <ActiveIcon size={18} />
            <strong>{activeMode.label}</strong>
          </div>
          {renderControls()}
          <button className="studio-launch-button" type="button" disabled={primaryBusy} onClick={() => void handlePrimaryAction()}>
            {primaryBusy ? <Loader2 className="is-spinning" size={18} /> : <Sparkles size={18} />}
            {mode === 'agent' ? (agentLoading ? '执行中...' : '开始执行') : mode === 'video' ? '保存配置' : imageLoading ? '生成中...' : '开始生成'}
          </button>
        </aside>

        <section className="studio-stage" aria-label="生成结果">
          {renderStage()}
        </section>

        <aside className="studio-assistant">
          <header>
            <span>
              <Bot size={17} />
              AI助手
            </span>
            <strong>{activeTextProvider ? statusText(activeTextProvider.status) : '未配置'}</strong>
          </header>
          <div className="studio-assistant-canvas">
            {assistantMessages.map((message) => (
              <p
                key={message.id}
                className={`studio-assistant-message studio-assistant-message--${message.role} ${message.tone === 'error' ? 'is-error' : ''}`}
              >
                {message.text}
              </p>
            ))}
            {agentLoading ? (
              <p className="studio-assistant-message studio-assistant-message--assistant">
                正在请求 {activeTextProvider?.model ?? '模型'}...
              </p>
            ) : null}
          </div>
          {mode !== 'agent' && assistantActions.length ? (
            <div className="studio-assistant-context">
              {assistantActions.map((action) => {
                const ActionIcon = action.icon;
                return (
                  <button
                    key={action.id}
                    className={action.selected ? 'is-selected' : ''}
                    type="button"
                    disabled={agentLoading}
                    onClick={() => void action.run()}
                  >
                    {action.selected ? <Check size={13} /> : <ActionIcon size={13} />}
                    {action.label}
                  </button>
                );
              })}
            </div>
          ) : null}
          {mode !== 'agent' ? (
            <select value={activeTextProvider?.id ?? ''} onChange={(event) => setActiveTextProvider(event.target.value)}>
              {textProviders.map((provider) => (
                <option key={provider.id} value={provider.id}>{textProviderLabel(provider)} · {provider.model}</option>
              ))}
            </select>
          ) : null}
          <div className="studio-assistant-composer">
            <textarea value={assistantInput} placeholder="输入消息或粘贴参考图" onChange={(event) => setAssistantInput(event.target.value)} />
            <button type="button" disabled={agentLoading} onClick={() => void handleAssistantSend()}>
              {agentLoading ? <Loader2 className="is-spinning" size={15} /> : <Send size={15} />}
              发送
            </button>
          </div>
        </aside>
      </section>
      {selectedImageResult ? (
        <div className="studio-image-detail-backdrop" role="presentation" onClick={() => setSelectedImageResult(undefined)}>
          <section
            className="studio-image-detail"
            role="dialog"
            aria-modal="true"
            aria-label="生成图片详情"
            onClick={(event) => event.stopPropagation()}
          >
            <button className="studio-image-detail__close" type="button" onClick={() => setSelectedImageResult(undefined)}>
              <X size={18} />
              关闭
            </button>
            <figure>
              <img src={selectedImageResult.dataUrl} alt="生成图片详情" />
            </figure>
            <aside>
              <h2>生成图片详情</h2>
              <dl>
                <div>
                  <dt>供应商</dt>
                  <dd>{selectedImageResult.providerLabel}</dd>
                </div>
                <div>
                  <dt>模型</dt>
                  <dd>{selectedImageResult.model}</dd>
                </div>
                <div>
                  <dt>规格</dt>
                  <dd>{selectedImageResult.ratio} · {selectedImageResult.resolution}</dd>
                </div>
                <div>
                  <dt>时间</dt>
                  <dd>{formatResultTime(selectedImageResult.createdAt)}</dd>
                </div>
              </dl>
              <label>
                <span>完整提示词</span>
                <textarea readOnly value={selectedImageResult.prompt} />
              </label>
            </aside>
          </section>
        </div>
      ) : null}
      <ToastViewport />
    </main>
  );
}
