/**
 * Joint-level pose rig (libtv parity: 姿势预设库 + 关节级控制).
 * A 15-DOF stylized humanoid: whole-body recline, head pitch/yaw, torso
 * lean/twist, per-arm shoulder pitch/spread + elbow, per-leg hip + knee.
 * Angles are degrees; positive = forward (swing toward facing direction),
 * except spread (away from body) and bodyPitch (recline onto the back).
 * Pure math here — the mannequin mesh and the eyeline/label overlays both
 * derive geometry from this module so heights stay consistent.
 */

import type { Actor, ActorPose, PoseRig } from './types';

export const DEFAULT_RIG: PoseRig = {
  bodyPitch: 0,
  headPitch: 0,
  headYaw: 0,
  torsoPitch: 0,
  torsoYaw: 0,
  lShoulderPitch: 0,
  lShoulderSpread: 6,
  lElbow: 8,
  rShoulderPitch: 0,
  rShoulderSpread: 6,
  rElbow: 8,
  lHipPitch: 0,
  lKnee: 0,
  rHipPitch: 0,
  rKnee: 0,
};

export interface JointDef {
  key: keyof PoseRig;
  label: string;
  group: '身体' | '头部' | '左臂' | '右臂' | '左腿' | '右腿';
  min: number;
  max: number;
}

export const JOINT_DEFS: JointDef[] = [
  { key: 'bodyPitch', label: '倒伏', group: '身体', min: -90, max: 90 },
  { key: 'torsoPitch', label: '前倾', group: '身体', min: -30, max: 90 },
  { key: 'torsoYaw', label: '扭转', group: '身体', min: -50, max: 50 },
  { key: 'headPitch', label: '俯仰', group: '头部', min: -45, max: 45 },
  { key: 'headYaw', label: '转向', group: '头部', min: -80, max: 80 },
  { key: 'lShoulderPitch', label: '肩摆', group: '左臂', min: -60, max: 180 },
  { key: 'lShoulderSpread', label: '展开', group: '左臂', min: 0, max: 160 },
  { key: 'lElbow', label: '肘弯', group: '左臂', min: 0, max: 145 },
  { key: 'rShoulderPitch', label: '肩摆', group: '右臂', min: -60, max: 180 },
  { key: 'rShoulderSpread', label: '展开', group: '右臂', min: 0, max: 160 },
  { key: 'rElbow', label: '肘弯', group: '右臂', min: 0, max: 145 },
  { key: 'lHipPitch', label: '髋摆', group: '左腿', min: -40, max: 120 },
  { key: 'lKnee', label: '膝弯', group: '左腿', min: 0, max: 145 },
  { key: 'rHipPitch', label: '髋摆', group: '右腿', min: -40, max: 120 },
  { key: 'rKnee', label: '膝弯', group: '右腿', min: 0, max: 145 },
];

/** Chinese display names for pose presets; stored keys stay English. */
export const POSE_LABELS: Record<ActorPose, string> = {
  standing: '站立',
  sitting: '坐姿',
  walking: '行走',
  running: '奔跑',
  pointing: '指向',
  fighting: '打斗',
  crouching: '蹲伏',
  fallen: '倒地',
  talking: '对话',
};

/** One-click pose presets (libtv parity: 站/坐/走/跑/指/打斗/蹲/倒地/对话). */
export const POSE_PRESETS: Record<ActorPose, Partial<PoseRig>> = {
  standing: {},
  sitting: { torsoPitch: 4, lHipPitch: 85, rHipPitch: 85, lKnee: 85, rKnee: 85, lElbow: 25, rElbow: 25 },
  walking: {
    torsoPitch: 4,
    lHipPitch: 24,
    lKnee: 8,
    rHipPitch: -14,
    rKnee: 30,
    lShoulderPitch: -18,
    rShoulderPitch: 22,
    lElbow: 20,
    rElbow: 28,
  },
  running: {
    torsoPitch: 16,
    lHipPitch: 50,
    lKnee: 35,
    rHipPitch: -28,
    rKnee: 95,
    lShoulderPitch: -38,
    rShoulderPitch: 48,
    lElbow: 90,
    rElbow: 95,
  },
  pointing: { rShoulderPitch: 82, rElbow: 4, rShoulderSpread: 4, headYaw: 0, torsoYaw: -6 },
  fighting: {
    torsoPitch: 14,
    torsoYaw: 22,
    headPitch: 6,
    lHipPitch: 20,
    lKnee: 22,
    rHipPitch: -10,
    rKnee: 26,
    lShoulderPitch: 48,
    lShoulderSpread: 18,
    lElbow: 115,
    rShoulderPitch: 75,
    rShoulderSpread: 10,
    rElbow: 30,
  },
  crouching: {
    torsoPitch: 38,
    headPitch: -12,
    lHipPitch: 105,
    rHipPitch: 105,
    lKnee: 130,
    rKnee: 130,
    lShoulderPitch: 35,
    rShoulderPitch: 35,
    lElbow: 45,
    rElbow: 45,
  },
  fallen: {
    bodyPitch: 86,
    headPitch: -8,
    lShoulderSpread: 42,
    rShoulderSpread: 28,
    lElbow: 20,
    rElbow: 35,
    lHipPitch: 10,
    lKnee: 18,
    rKnee: 8,
  },
  talking: { torsoYaw: -4, rShoulderPitch: 32, rElbow: 75, rShoulderSpread: 12, lElbow: 18 },
};

export const POSE_KEYS = Object.keys(POSE_PRESETS) as ActorPose[];

/** Pose descriptor woven into AI prompts; standing is the default and silent. */
const POSE_DESCRIPTORS: Record<ActorPose, string> = {
  standing: '',
  sitting: 'seated',
  walking: 'walking',
  running: 'running mid-stride',
  pointing: 'pointing ahead',
  fighting: 'in a fighting stance',
  crouching: 'crouching low',
  fallen: 'lying on the ground',
  talking: 'gesturing in conversation',
};

export function poseDescriptor(pose: string | undefined): string {
  return POSE_DESCRIPTORS[(pose ?? 'standing') as ActorPose] ?? '';
}

export function isPoseKey(v: unknown): v is ActorPose {
  return typeof v === 'string' && v in POSE_PRESETS;
}

/** Preset merged over the neutral rig — the base before per-joint overrides. */
export function presetRig(pose: ActorPose): PoseRig {
  return { ...DEFAULT_RIG, ...POSE_PRESETS[pose] };
}

/** Effective rig for an actor: preset base, then any saved joint overrides. */
export function resolveRig(actor: Pick<Actor, 'pose' | 'rig'>): PoseRig {
  const base = presetRig(isPoseKey(actor.pose) ? actor.pose : 'standing');
  return actor.rig ? { ...base, ...clampRig(actor.rig) } : base;
}

/** Clamp untrusted joint values to their limits; drop non-finite entries. */
export function clampRig(partial: Partial<PoseRig>): Partial<PoseRig> {
  const out: Partial<PoseRig> = {};
  for (const def of JOINT_DEFS) {
    const v = partial[def.key];
    if (typeof v === 'number' && Number.isFinite(v)) {
      out[def.key] = Math.min(Math.max(v, def.min), def.max);
    }
  }
  return out;
}

/** Segment lengths as fractions of character height (≈7.5-head figure). */
export const SEG = {
  thigh: 0.24,
  shin: 0.26,
  torso: 0.3,
  neckHead: 0.13,
  headR: 0.075,
  /** pelvis rest height when lying flat */
  lyingPelvis: 0.15,
} as const;

const rad = (d: number) => (d * Math.PI) / 180;

/** Vertical extent of one leg under hip/knee bend, as a height fraction. */
function legRise(hip: number, knee: number): number {
  return SEG.thigh * Math.cos(rad(hip)) + SEG.shin * Math.cos(rad(hip - knee));
}

/** Pelvis pivot height (m): the tallest planted leg, eased down when reclined. */
export function pelvisY(rig: PoseRig, height: number): number {
  const standing = Math.max(legRise(rig.lHipPitch, rig.lKnee), legRise(rig.rHipPitch, rig.rKnee), 0.12);
  const t = Math.min(Math.abs(rig.bodyPitch), 90) / 90;
  return height * (standing + (SEG.lyingPelvis - standing) * t);
}

/**
 * Head-center height (m) by forward kinematics: pelvis → torso → head.
 * Sign convention matches the mannequin mesh: bodyPitch reclines backward
 * (+rotX) while torso lean and head nod pitch forward (-rotX), so the
 * effective tilt from vertical is bodyPitch − torsoPitch (− headPitch).
 */
export function headHeightY(actor: Pick<Actor, 'pose' | 'rig' | 'height'>): number {
  const rig = resolveRig(actor);
  const h = actor.height;
  const torsoTilt = rad(rig.bodyPitch - rig.torsoPitch);
  const headTilt = rad(rig.bodyPitch - rig.torsoPitch - rig.headPitch);
  return pelvisY(rig, h) + h * SEG.torso * Math.cos(torsoTilt) + h * SEG.neckHead * Math.cos(headTilt);
}
