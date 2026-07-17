import type { ImageProviderType, VideoProviderProtocol } from '../../../../types';
import type { ProviderType } from '../../../../services/llm';

export type ApiPresetCategory = 'stable' | 'optional';
export type ApiPresetCapability = 'text' | 'image' | 'video';

export interface ApiProviderPreset {
  id: string;
  name: string;
  category: ApiPresetCategory;
  baseUrl: string;
  registerUrl: string;
  summary: string;
  highlights: string[];
  textProviderType?: ProviderType;
  textModels: string[];
  imageProviderType?: ImageProviderType;
  imageModels: string[];
  videoProtocol?: VideoProviderProtocol;
  videoModels: string[];
}

export const API_PROVIDER_PRESETS: ApiProviderPreset[] = [
  {
    id: 'exellome',
    name: 'EXELLOME',
    category: 'stable',
    baseUrl: 'https://new.exellome.online',
    registerUrl: 'https://new.exellome.online/register',
    summary: '稳定输出 GPT-Image2 和 Nano Banana 的 2K/4K 图像。',
    highlights: ['2K/4K', 'GPT-Image2', 'Nano-Banana'],
    textModels: [],
    imageProviderType: 'openai',
    imageModels: [
      'gpt-image2-2k',
      'gpt-image2-4k',
      'Nano-Banana-2-2k',
      'Nano-Banana-2-4k',
      'Nano-Banana-Pro-2k',
      'Nano-Banana-Pro-4k',
    ],
    videoModels: [],
  },
  {
    id: 'fhl',
    name: 'FHL',
    category: 'stable',
    baseUrl: 'https://www.fhl.mom',
    registerUrl: 'https://www.fhl.mom/register',
    summary: 'OpenAI 兼容接口，可用于文本和图像模型配置。',
    highlights: ['Codex', 'Claude', 'GPT image 2'],
    textProviderType: 'custom',
    textModels: ['gpt-5.5'],
    imageProviderType: 'openai',
    imageModels: ['gpt-image-2', 'gpt-image-2-2k', 'gpt-image-2-4k', 'nano-banana'],
    videoModels: [],
  },
  {
    id: 'vip-gpt',
    name: 'VIP-GPT',
    category: 'stable',
    baseUrl: 'https://www.vip-gpt.net',
    registerUrl: 'https://www.vip-gpt.net/vip-gpt/register',
    summary: '支持 AI 编程、文本模型和图像模型，保存后可继续拉取模型。',
    highlights: ['Codex', 'Claude', 'GPT-image-2'],
    textProviderType: 'custom',
    textModels: ['gpt-5.5'],
    imageProviderType: 'openai',
    imageModels: ['gpt-image-2', 'nano-banana'],
    videoModels: [],
  },
  {
    id: 'apimart',
    name: 'APIMART',
    category: 'stable',
    baseUrl: 'https://api.apimart.ai',
    registerUrl: 'https://apimart.ai/zh',
    summary: '聚合多类生成模型，适合文本、图像和视频混合工作流。',
    highlights: ['图像模型', '视频模型', 'LLM 模型'],
    textProviderType: 'custom',
    textModels: ['gpt-5.5'],
    imageProviderType: 'openai',
    imageModels: ['gpt-image-2'],
    videoProtocol: 'openai-compatible-video',
    videoModels: ['sora-2'],
  },
  {
    id: 'lingjing',
    name: '灵境 API',
    category: 'optional',
    baseUrl: 'https://apistudio.vip',
    registerUrl: 'https://apistudio.vip/register',
    summary: '提供图像、视频和 LLM 模型接入，可按需配置。',
    highlights: ['图像模型', '视频模型', 'LLM 模型'],
    textProviderType: 'custom',
    textModels: ['gpt-5.5'],
    imageProviderType: 'openai',
    imageModels: ['gpt-image-2', 'gemini-3.1-flash-image-preview', 'gemini-3-pro-image-preview'],
    videoProtocol: 'openai-compatible-video',
    videoModels: ['veo3.1-fast'],
  },
  {
    id: 'agnes-ai',
    name: 'Agnes AI',
    category: 'optional',
    baseUrl: 'https://apihub.agnes-ai.com',
    registerUrl: 'https://platform.agnes-ai.com/settings/apiKeys',
    summary: 'Agnes AI 图像与视频接口，可用于测试和轻量工作流。',
    highlights: ['可配置', '图像模型', '视频模型'],
    textModels: [],
    imageProviderType: 'openai',
    imageModels: ['agnes-image-2.1-flash', 'agnes-image-2.0-flash'],
    videoProtocol: 'openai-compatible-video',
    videoModels: ['agnes-video-v2.0'],
  },
];

export function presetCapabilities(preset: ApiProviderPreset): ApiPresetCapability[] {
  return [
    preset.textModels.length ? 'text' : undefined,
    preset.imageModels.length ? 'image' : undefined,
    preset.videoModels.length ? 'video' : undefined,
  ].filter((capability): capability is ApiPresetCapability => Boolean(capability));
}
