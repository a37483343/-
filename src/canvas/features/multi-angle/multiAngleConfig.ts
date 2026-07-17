import type {
  CanvasMultiAngleLensStyle,
  CanvasMultiAngleOrbitPreset,
  CanvasMultiAnglePresetId,
  CanvasMultiAngleState,
  CanvasMultiAngleVariantCount,
} from '../../../types';

export interface MultiAngleCamera {
  yaw: number;
  pitch: number;
  distance: number;
  fieldOfView: number;
  roll: number;
  lensStyle: CanvasMultiAngleLensStyle;
}

export interface MultiAngleCameraPreset {
  id: CanvasMultiAnglePresetId;
  label: string;
  shortLabel: string;
  camera: Pick<MultiAngleCamera, 'yaw' | 'pitch'>;
}

export interface MultiAngleGenerationJob {
  id: string;
  label: string;
  camera: MultiAngleCamera;
  variantIndex?: number;
}

export const MULTI_ANGLE_CAMERA_PRESETS: MultiAngleCameraPreset[] = [
  { id: 'custom', label: '自定义视角', shortLabel: '自定义', camera: { yaw: 0, pitch: 0 } },
  { id: 'front', label: '正面视角', shortLabel: '正面', camera: { yaw: 0, pitch: 0 } },
  { id: 'front-left', label: '左前 45°', shortLabel: '左前 45°', camera: { yaw: -45, pitch: 0 } },
  { id: 'front-right', label: '右前 45°', shortLabel: '右前 45°', camera: { yaw: 45, pitch: 0 } },
  { id: 'left', label: '左侧视角', shortLabel: '左侧', camera: { yaw: -90, pitch: 0 } },
  { id: 'right', label: '右侧视角', shortLabel: '右侧', camera: { yaw: 90, pitch: 0 } },
  { id: 'back', label: '背面视角', shortLabel: '背面', camera: { yaw: 180, pitch: 0 } },
  { id: 'top', label: '俯视视角', shortLabel: '俯视', camera: { yaw: 0, pitch: 38 } },
  { id: 'low', label: '仰视视角', shortLabel: '仰视', camera: { yaw: 0, pitch: -24 } },
];

export const MULTI_ANGLE_ORBIT_PRESETS: Array<{
  id: CanvasMultiAngleOrbitPreset;
  label: string;
  detail: string;
  angles: Array<{ label: string; yaw: number }>;
}> = [
  {
    id: 'three',
    label: '三视图',
    detail: '左前、正面、右前',
    angles: [
      { label: '左前 45°', yaw: -45 },
      { label: '正面', yaw: 0 },
      { label: '右前 45°', yaw: 45 },
    ],
  },
  {
    id: 'four',
    label: '四视图',
    detail: '正、右、背、左',
    angles: [
      { label: '正面', yaw: 0 },
      { label: '右侧', yaw: 90 },
      { label: '背面', yaw: 180 },
      { label: '左侧', yaw: -90 },
    ],
  },
  {
    id: 'eight',
    label: '八视图',
    detail: '每 45° 环绕一周',
    angles: [
      { label: '正面', yaw: 0 },
      { label: '右前 45°', yaw: 45 },
      { label: '右侧', yaw: 90 },
      { label: '右后 45°', yaw: 135 },
      { label: '背面', yaw: 180 },
      { label: '左后 45°', yaw: -135 },
      { label: '左侧', yaw: -90 },
      { label: '左前 45°', yaw: -45 },
    ],
  },
];

export const DEFAULT_MULTI_ANGLE_STATE: CanvasMultiAngleState = {
  mode: 'single',
  presetId: 'front',
  orbitPreset: 'four',
  yaw: 0,
  pitch: 0,
  distance: 1,
  fieldOfView: 50,
  roll: 0,
  lensStyle: 'standard',
  supplementalPrompt: '',
  preserveSubject: true,
  preserveMaterials: true,
  preserveText: true,
  aspectRatio: '1:1',
  imageSize: '2K',
  variantCount: 1,
};

const presetIds = new Set(MULTI_ANGLE_CAMERA_PRESETS.map((preset) => preset.id));
const orbitPresetIds = new Set(MULTI_ANGLE_ORBIT_PRESETS.map((preset) => preset.id));
const lensStyles = new Set<CanvasMultiAngleLensStyle>(['standard', 'wide', 'telephoto', 'fisheye']);
const variantCounts = new Set<CanvasMultiAngleVariantCount>([1, 2, 4, 8]);
const aspectRatios = new Set(['auto', '1:1', '2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9', '2:1', '1:2', '3:1', '1:3']);

function clamp(value: unknown, min: number, max: number, fallback: number) {
  const numberValue = Number(value);
  return Number.isFinite(numberValue) ? Math.min(max, Math.max(min, numberValue)) : fallback;
}

export function normalizeMultiAngleState(
  state?: Partial<CanvasMultiAngleState>,
): CanvasMultiAngleState | undefined {
  if (!state) {
    return undefined;
  }
  return {
    mode: state.mode === 'orbit' ? 'orbit' : 'single',
    presetId: presetIds.has(state.presetId as CanvasMultiAnglePresetId)
      ? state.presetId as CanvasMultiAnglePresetId
      : DEFAULT_MULTI_ANGLE_STATE.presetId,
    orbitPreset: orbitPresetIds.has(state.orbitPreset as CanvasMultiAngleOrbitPreset)
      ? state.orbitPreset as CanvasMultiAngleOrbitPreset
      : DEFAULT_MULTI_ANGLE_STATE.orbitPreset,
    yaw: clamp(state.yaw, -180, 180, DEFAULT_MULTI_ANGLE_STATE.yaw),
    pitch: clamp(state.pitch, -60, 60, DEFAULT_MULTI_ANGLE_STATE.pitch),
    distance: clamp(state.distance, 0.6, 2.4, DEFAULT_MULTI_ANGLE_STATE.distance),
    fieldOfView: clamp(state.fieldOfView, 20, 100, DEFAULT_MULTI_ANGLE_STATE.fieldOfView),
    roll: clamp(state.roll, -30, 30, DEFAULT_MULTI_ANGLE_STATE.roll),
    lensStyle: lensStyles.has(state.lensStyle as CanvasMultiAngleLensStyle)
      ? state.lensStyle as CanvasMultiAngleLensStyle
      : DEFAULT_MULTI_ANGLE_STATE.lensStyle,
    supplementalPrompt: typeof state.supplementalPrompt === 'string'
      ? state.supplementalPrompt.slice(0, 2000)
      : '',
    preserveSubject: state.preserveSubject !== false,
    preserveMaterials: state.preserveMaterials !== false,
    preserveText: state.preserveText !== false,
    providerId: typeof state.providerId === 'string' && state.providerId.trim()
      ? state.providerId.trim()
      : undefined,
    model: typeof state.model === 'string' && state.model.trim() ? state.model.trim() : undefined,
    aspectRatio: aspectRatios.has(state.aspectRatio ?? '')
      ? state.aspectRatio as CanvasMultiAngleState['aspectRatio']
      : DEFAULT_MULTI_ANGLE_STATE.aspectRatio,
    imageSize: state.imageSize === '1K' || state.imageSize === '4K' ? state.imageSize : '2K',
    variantCount: variantCounts.has(state.variantCount as CanvasMultiAngleVariantCount)
      ? state.variantCount as CanvasMultiAngleVariantCount
      : DEFAULT_MULTI_ANGLE_STATE.variantCount,
  };
}

export function initialMultiAngleState(state?: Partial<CanvasMultiAngleState>) {
  return normalizeMultiAngleState(state) ?? { ...DEFAULT_MULTI_ANGLE_STATE };
}

export function applyMultiAngleCameraPreset(
  state: CanvasMultiAngleState,
  presetId: CanvasMultiAnglePresetId,
): CanvasMultiAngleState {
  const preset = MULTI_ANGLE_CAMERA_PRESETS.find((candidate) => candidate.id === presetId);
  if (!preset) {
    return state;
  }
  return {
    ...state,
    presetId,
    yaw: preset.camera.yaw,
    pitch: preset.camera.pitch,
  };
}

export function multiAngleCameraFromState(state: CanvasMultiAngleState): MultiAngleCamera {
  return {
    yaw: state.yaw,
    pitch: state.pitch,
    distance: state.distance,
    fieldOfView: state.fieldOfView,
    roll: state.roll,
    lensStyle: state.lensStyle,
  };
}

export function buildMultiAngleJobs(state: CanvasMultiAngleState): MultiAngleGenerationJob[] {
  const camera = multiAngleCameraFromState(state);
  if (state.mode === 'orbit') {
    const orbit = MULTI_ANGLE_ORBIT_PRESETS.find((preset) => preset.id === state.orbitPreset) ?? MULTI_ANGLE_ORBIT_PRESETS[1];
    return orbit.angles.map((angle, index) => ({
      id: `${orbit.id}-${index}`,
      label: angle.label,
      camera: { ...camera, yaw: angle.yaw },
    }));
  }

  const preset = MULTI_ANGLE_CAMERA_PRESETS.find((candidate) => candidate.id === state.presetId);
  const label = preset?.label ?? cameraDirectionLabel(camera.yaw, camera.pitch);
  return Array.from({ length: state.variantCount }, (_, index) => ({
    id: `single-${index}`,
    label: state.variantCount > 1 ? `${label} · 变体 ${index + 1}` : label,
    camera,
    variantIndex: index,
  }));
}

export function multiAngleOutputCount(state: CanvasMultiAngleState) {
  return buildMultiAngleJobs(state).length;
}

export function cameraDirectionLabel(yaw: number, pitch: number) {
  const pitchLabel = pitch >= 18 ? '俯视' : pitch <= -18 ? '仰视' : '';
  const normalizedYaw = yaw === -180 ? 180 : yaw;
  let yawLabel = '正面';
  if (normalizedYaw >= 157 || normalizedYaw <= -157) yawLabel = '背面';
  else if (normalizedYaw >= 112) yawLabel = '右后';
  else if (normalizedYaw >= 67) yawLabel = '右侧';
  else if (normalizedYaw >= 22) yawLabel = '右前';
  else if (normalizedYaw <= -112) yawLabel = '左后';
  else if (normalizedYaw <= -67) yawLabel = '左侧';
  else if (normalizedYaw <= -22) yawLabel = '左前';
  return pitchLabel ? `${pitchLabel} · ${yawLabel}` : yawLabel;
}
