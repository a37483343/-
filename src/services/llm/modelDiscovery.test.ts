import { describe, expect, it } from 'vitest';
import { classifyDiscoveredModel } from './modelDiscovery';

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
});
