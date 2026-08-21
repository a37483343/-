import { describe, expect, it } from 'vitest';
import type { CanvasImageSkillPromptVariant, ImageProviderConfig } from '../../types';
import { resolveImageSkill } from './imageSkillRegistry';
import { validateImageSkillProviderCapabilities } from './imageSkillProviderCapabilities';

const variant: CanvasImageSkillPromptVariant = {
  id: 'plan-1',
  title: '中文产品封面',
  prompt: 'compiled locally',
  selected: true,
  executionSpec: {
    headline: '这杯子真的太能装',
    preservationRules: ['保持杯体、杯盖、吸管和手柄结构'],
  },
};

function provider(capabilities?: ImageProviderConfig['capabilities']): ImageProviderConfig {
  return {
    id: 'custom-provider',
    label: 'Custom image provider',
    type: 'openai',
    baseUrl: 'https://example.test/v1',
    apiKey: 'test-key',
    model: 'custom-image-model',
    modelList: ['custom-image-model'],
    capabilities,
  };
}

describe('imageSkillProviderCapabilities', () => {
  it('blocks a vision-required Skill when no reference image is attached', () => {
    const skill = {
      ...resolveImageSkill(),
      title: 'Reference cover',
      assistantPolicy: { visionRequired: true },
    };

    expect(validateImageSkillProviderCapabilities({
      skill,
      variants: [variant],
      providerId: 'custom-provider',
      provider: provider({
        referenceImages: true,
        imageEditing: true,
        chineseText: true,
        exactAspectRatio: true,
      }),
      model: 'custom-image-model',
      referenceCount: 0,
    })).toContain('参考图');
  });

  it('blocks reference-image execution when the provider does not declare reference support', () => {
    expect(validateImageSkillProviderCapabilities({
      skill: resolveImageSkill(),
      variants: [variant],
      providerId: 'custom-provider',
      provider: provider({
        referenceImages: false,
        imageEditing: false,
        chineseText: true,
        exactAspectRatio: true,
      }),
      model: 'custom-image-model',
      referenceCount: 1,
    })).toContain('未声明参考图能力');
  });

  it('accepts a provider that declares every capability required by the plan', () => {
    expect(validateImageSkillProviderCapabilities({
      skill: resolveImageSkill(),
      variants: [variant],
      providerId: 'custom-provider',
      provider: provider({
        referenceImages: true,
        imageEditing: true,
        chineseText: true,
        exactAspectRatio: true,
      }),
      model: 'custom-image-model',
      referenceCount: 1,
    })).toBeUndefined();
  });

  it('accepts managed GPT Image 2 catalog models through their runtime route', () => {
    const managedProvider: ImageProviderConfig = {
      ...provider(),
      id: 'platform-managed-image',
      label: 'Platform image provider',
      model: 'model-gpt-image-2',
      modelList: ['model-gpt-image-2'],
      modelRoutes: {
        'model-gpt-image-2': {
          upstreamModelId: 'gpt-image-2',
          ready: true,
          source: 'admin-personal',
        },
      },
      status: 'success',
    };

    expect(validateImageSkillProviderCapabilities({
      skill: resolveImageSkill(),
      variants: [variant],
      providerId: managedProvider.id,
      provider: managedProvider,
      model: 'model-gpt-image-2',
      referenceCount: 1,
    })).toBeUndefined();
  });
});
