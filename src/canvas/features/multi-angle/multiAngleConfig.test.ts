import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MULTI_ANGLE_STATE,
  applyMultiAngleCameraPreset,
  buildMultiAngleJobs,
  initialMultiAngleState,
  multiAngleOutputCount,
  normalizeMultiAngleState,
} from './multiAngleConfig';

describe('multi-angle configuration', () => {
  it('normalizes persisted camera values and preserves supported output settings', () => {
    const normalized = normalizeMultiAngleState({
      mode: 'orbit',
      presetId: 'front-left',
      orbitPreset: 'eight',
      yaw: 999,
      pitch: -999,
      distance: 0.1,
      fieldOfView: 140,
      roll: -80,
      lensStyle: 'fisheye',
      supplementalPrompt: 'keep the studio background',
      preserveSubject: true,
      preserveMaterials: false,
      preserveText: true,
      providerId: ' provider-a ',
      model: ' model-a ',
      aspectRatio: '16:9',
      imageSize: '4K',
      variantCount: 8,
    });

    expect(normalized).toMatchObject({
      mode: 'orbit',
      presetId: 'front-left',
      orbitPreset: 'eight',
      yaw: 180,
      pitch: -60,
      distance: 0.6,
      fieldOfView: 100,
      roll: -30,
      lensStyle: 'fisheye',
      providerId: 'provider-a',
      model: 'model-a',
      aspectRatio: '16:9',
      imageSize: '4K',
      variantCount: 8,
    });
  });

  it('uses a stable default for new image nodes', () => {
    expect(initialMultiAngleState()).toEqual(DEFAULT_MULTI_ANGLE_STATE);
    expect(initialMultiAngleState()).not.toBe(DEFAULT_MULTI_ANGLE_STATE);
  });

  it('applies camera presets without replacing provider and output settings', () => {
    const current = {
      ...DEFAULT_MULTI_ANGLE_STATE,
      providerId: 'provider-a',
      model: 'model-a',
      variantCount: 4 as const,
    };

    expect(applyMultiAngleCameraPreset(current, 'front-right')).toMatchObject({
      presetId: 'front-right',
      yaw: 45,
      pitch: 0,
      providerId: 'provider-a',
      model: 'model-a',
      variantCount: 4,
    });
  });

  it('builds independent single-view variants and complete orbit groups', () => {
    const variants = buildMultiAngleJobs({
      ...DEFAULT_MULTI_ANGLE_STATE,
      presetId: 'left',
      yaw: -90,
      variantCount: 4,
    });
    const orbit = buildMultiAngleJobs({
      ...DEFAULT_MULTI_ANGLE_STATE,
      mode: 'orbit',
      orbitPreset: 'eight',
      pitch: 12,
    });

    expect(variants).toHaveLength(4);
    expect(variants.every((job) => job.camera.yaw === -90)).toBe(true);
    expect(orbit.map((job) => job.camera.yaw)).toEqual([0, 45, 90, 135, 180, -135, -90, -45]);
    expect(orbit.every((job) => job.camera.pitch === 12)).toBe(true);
    expect(multiAngleOutputCount({ ...DEFAULT_MULTI_ANGLE_STATE, mode: 'orbit', orbitPreset: 'four' })).toBe(4);
  });
});
