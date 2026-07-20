import type { CanvasMultiAngleState } from '../../../types';
import { MULTI_ANGLE_ORBIT_PRESETS, type MultiAngleCamera } from './multiAngleConfig';

export type MultiAngleRigPoint = [number, number, number];

const RIG_TARGET_Y = 1.55;

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export function normalizeRigYaw(value: number) {
  const normalized = ((value + 180) % 360 + 360) % 360 - 180;
  return normalized === -180 ? 180 : normalized;
}

export function multiAngleRigRadius(distance: number) {
  return 3.8 + (clamp(distance, 0.6, 2.4) - 1) * 1.55;
}

export function multiAngleRigCameraPosition(camera: MultiAngleCamera): MultiAngleRigPoint {
  const radius = multiAngleRigRadius(camera.distance);
  const yaw = (camera.yaw * Math.PI) / 180;
  const pitch = (camera.pitch * Math.PI) / 180;
  return [
    Math.sin(yaw) * radius,
    RIG_TARGET_Y + Math.sin(pitch) * radius * 0.68,
    Math.cos(yaw) * radius,
  ];
}

export function multiAngleRigTarget(): MultiAngleRigPoint {
  return [0, RIG_TARGET_Y, 0];
}

export function multiAngleRigOrbitPoints(distance: number, segments = 96): MultiAngleRigPoint[] {
  const radius = multiAngleRigRadius(distance);
  return Array.from({ length: Math.max(12, segments) + 1 }, (_, index) => {
    const angle = (index / Math.max(12, segments)) * Math.PI * 2;
    return [Math.sin(angle) * radius, 0.055, Math.cos(angle) * radius];
  });
}

export function multiAngleRigMarkerYaws(state: Pick<CanvasMultiAngleState, 'mode' | 'orbitPreset'>) {
  if (state.mode === 'orbit') {
    return (MULTI_ANGLE_ORBIT_PRESETS.find((preset) => preset.id === state.orbitPreset) ?? MULTI_ANGLE_ORBIT_PRESETS[1])
      .angles.map((angle) => ({ yaw: angle.yaw, label: angle.label }));
  }
  return [
    { yaw: 0, label: '正面' },
    { yaw: 45, label: '右前' },
    { yaw: 90, label: '右侧' },
    { yaw: 135, label: '右后' },
    { yaw: 180, label: '背面' },
    { yaw: -135, label: '左后' },
    { yaw: -90, label: '左侧' },
    { yaw: -45, label: '左前' },
  ];
}

export function multiAngleCameraFromDrag(
  camera: Pick<MultiAngleCamera, 'yaw' | 'pitch'>,
  deltaX: number,
  deltaY: number,
) {
  return {
    yaw: normalizeRigYaw(camera.yaw + deltaX * 0.42),
    pitch: clamp(camera.pitch - deltaY * 0.32, -60, 60),
  };
}

export function multiAngleLensPreviewScale(camera: Pick<MultiAngleCamera, 'distance' | 'fieldOfView'>) {
  return clamp((1 / camera.distance) * (50 / camera.fieldOfView), 0.62, 1.85);
}

export type MultiAnglePreviewConfidence = 'reference' | 'inference' | 'unseen';

export function multiAnglePreviewConfidence(
  camera: Pick<MultiAngleCamera, 'yaw' | 'pitch'>,
): MultiAnglePreviewConfidence {
  const yaw = Math.abs(normalizeRigYaw(camera.yaw));
  const pitch = Math.abs(camera.pitch);
  if (yaw <= 25 && pitch <= 15) return 'reference';
  if (yaw <= 70 && pitch <= 38) return 'inference';
  return 'unseen';
}
