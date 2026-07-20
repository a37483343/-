import { describe, expect, it } from 'vitest';
import {
  multiAngleCameraFromDrag,
  multiAngleLensPreviewScale,
  multiAnglePreviewConfidence,
  multiAngleRigCameraPosition,
  multiAngleRigMarkerYaws,
  multiAngleRigRadius,
  normalizeRigYaw,
} from './multiAngleRig';
import type { MultiAngleCamera } from './multiAngleConfig';

const camera: MultiAngleCamera = {
  yaw: 0,
  pitch: 0,
  distance: 1,
  fieldOfView: 50,
  roll: 0,
  lensStyle: 'standard',
};

describe('multi-angle 3D camera rig', () => {
  it('normalizes yaw around the signed camera orbit', () => {
    expect(normalizeRigYaw(181)).toBe(-179);
    expect(normalizeRigYaw(-181)).toBe(179);
    expect(normalizeRigYaw(540)).toBe(180);
  });

  it('maps pointer movement to yaw and clamped pitch', () => {
    expect(multiAngleCameraFromDrag({ yaw: 170, pitch: 55 }, 50, -100)).toEqual({
      yaw: -169,
      pitch: 60,
    });
    expect(multiAngleCameraFromDrag({ yaw: 0, pitch: -55 }, -100, 100).pitch).toBe(-60);
  });

  it('places the camera on the expected front and side orbit points', () => {
    const radius = multiAngleRigRadius(1);
    const front = multiAngleRigCameraPosition(camera);
    const right = multiAngleRigCameraPosition({ ...camera, yaw: 90 });

    expect(front[0]).toBeCloseTo(0);
    expect(front[2]).toBeCloseTo(radius);
    expect(right[0]).toBeCloseTo(radius);
    expect(right[2]).toBeCloseTo(0);
  });

  it('uses the selected orbit preset while keeping eight positions in single mode', () => {
    expect(multiAngleRigMarkerYaws({ mode: 'single', orbitPreset: 'four' })).toHaveLength(8);
    expect(multiAngleRigMarkerYaws({ mode: 'orbit', orbitPreset: 'three' })).toHaveLength(3);
    expect(multiAngleRigMarkerYaws({ mode: 'orbit', orbitPreset: 'four' })).toHaveLength(4);
    expect(multiAngleRigMarkerYaws({ mode: 'orbit', orbitPreset: 'eight' })).toHaveLength(8);
  });

  it('labels preview certainty without implying unseen geometry is reconstructed', () => {
    expect(multiAnglePreviewConfidence({ yaw: 12, pitch: 8 })).toBe('reference');
    expect(multiAnglePreviewConfidence({ yaw: 55, pitch: 20 })).toBe('inference');
    expect(multiAnglePreviewConfidence({ yaw: 105, pitch: 0 })).toBe('unseen');
  });

  it('keeps the lens crop preview within usable scale bounds', () => {
    expect(multiAngleLensPreviewScale({ distance: 0.6, fieldOfView: 20 })).toBe(1.85);
    expect(multiAngleLensPreviewScale({ distance: 2.4, fieldOfView: 100 })).toBe(0.62);
    expect(multiAngleLensPreviewScale({ distance: 1, fieldOfView: 50 })).toBe(1);
  });
});
