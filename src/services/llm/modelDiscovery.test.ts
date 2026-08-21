import { describe, expect, it } from 'vitest';
import { classifyDiscoveredModel, isPrimaryImageGenerationModel } from './modelDiscovery';

describe('model discovery capability classification', () => {
  it('classifies Grok video relay models as video-capable', () => {
    const result = classifyDiscoveredModel({}, 'grok-imagine-video-1.5-preview');

    expect(result.capabilities).toContain('video');
  });

  it('does not classify a generic Grok image model as video without a video token', () => {
    const result = classifyDiscoveredModel({}, 'grok-imagine-image');

    expect(result.capabilities).toContain('image');
    expect(result.capabilities).not.toContain('video');
  });

  it('marks API models with image input modalities as vision-capable', () => {
    const result = classifyDiscoveredModel({ input_modalities: ['text', 'image'] }, 'custom-model');

    expect(result.capabilities).toContain('vision');
    expect(result.capabilities).toContain('chat');
    expect(result.confidence).toBe('api');
  });

  it('recognizes common VL model identifiers as vision-capable', () => {
    const result = classifyDiscoveredModel({}, 'qwen3-vl-plus');

    expect(result.capabilities).toContain('vision');
    expect(result.capabilities).toContain('chat');
  });

  it('recognizes relay aliases for the supported image model families', () => {
    expect(['image2', 'nano-banana-2', 'nano-banana-pro'].every(isPrimaryImageGenerationModel)).toBe(true);
  });
});
