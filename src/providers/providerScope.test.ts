import { describe, expect, it } from 'vitest';
import { providersForRuntimeScope } from './providerScope';

const providers = [
  { id: 'user-text-provider' },
  { id: 'platform-managed-text' },
  { id: 'user-image-provider' },
  { id: 'platform-managed-image' },
];

describe('provider runtime scopes', () => {
  it('keeps platform providers exclusive to operations', () => {
    expect(providersForRuntimeScope(providers, 'operations').map((provider) => provider.id)).toEqual([
      'platform-managed-text',
      'platform-managed-image',
    ]);
  });

  it('keeps user providers exclusive to the free canvas', () => {
    expect(providersForRuntimeScope(providers, 'canvas').map((provider) => provider.id)).toEqual([
      'user-text-provider',
      'user-image-provider',
    ]);
  });

  it('returns a stable snapshot while the source provider list is unchanged', () => {
    expect(providersForRuntimeScope(providers, 'canvas')).toBe(
      providersForRuntimeScope(providers, 'canvas'),
    );
    expect(providersForRuntimeScope(providers, 'operations')).toBe(
      providersForRuntimeScope(providers, 'operations'),
    );
  });
});
