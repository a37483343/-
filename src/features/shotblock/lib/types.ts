/** Scene entity types shared by the store, 3D components, and pure helpers. */

import type { Movement } from './prompt';
import type { ShotSizeCode } from './shotSize';

export type ActorPose =
  | 'standing'
  | 'sitting'
  | 'walking'
  | 'running'
  | 'pointing'
  | 'fighting'
  | 'crouching'
  | 'fallen'
  | 'talking';

/**
 * Joint-level pose: 15 degrees of freedom in degrees. Positive = forward
 * swing, except spreads (away from body) and bodyPitch (recline onto back).
 * Limits and presets live in lib/pose.ts.
 */
export interface PoseRig {
  bodyPitch: number;
  headPitch: number;
  headYaw: number;
  torsoPitch: number;
  torsoYaw: number;
  lShoulderPitch: number;
  lShoulderSpread: number;
  lElbow: number;
  rShoulderPitch: number;
  rShoulderSpread: number;
  rElbow: number;
  lHipPitch: number;
  lKnee: number;
  rHipPitch: number;
  rKnee: number;
}

export interface GroundMark {
  x: number;
  z: number;
  rotY: number;
}

export interface Actor {
  id: string;
  name: string;
  color: string;
  x: number;
  z: number;
  /** facing, radians around Y */
  rotY: number;
  /** meters (standing) */
  height: number;
  pose: ActorPose;
  /** joint overrides on top of the pose preset (degrees, see PoseRig) */
  rig?: Partial<PoseRig>;
  /** hidden from viewport render, framing analysis and capture snapshots */
  hidden?: boolean;
  /** eyeline: which entity this character is looking at */
  lookTargetId?: string;
  /** blocking path: walk start/end marks */
  walkA?: GroundMark;
  walkB?: GroundMark;
}

export type PropKind =
  | 'cube'
  | 'cylinder'
  | 'table'
  | 'chair'
  | 'sofa'
  | 'bed'
  | 'counter'
  | 'sink'
  | 'desk'
  | 'shelf'
  | 'lamp'
  | 'light'
  | 'door'
  | 'window'
  | 'wall'
  | 'tree'
  | 'car'
  | 'marker'
  | 'crowd'
  | 'model';

export interface PropItem {
  id: string;
  name: string;
  kind: PropKind;
  x: number;
  z: number;
  rotY: number;
  /** width, depth, height in meters */
  w: number;
  d: number;
  h: number;
  color: string;
  /** crowd kind only: array dimensions */
  rows?: number;
  cols?: number;
  /** hidden from viewport render (outliner eye toggle) */
  hidden?: boolean;
  /** model kind only: imported GLB asset id (lib/modelAssets) */
  assetId?: string;
}

export interface CameraMarkSnap {
  x: number;
  y: number;
  z: number;
  tx: number;
  ty: number;
  tz: number;
  focal: number;
}

export interface CameraItem {
  id: string;
  name: string;
  x: number;
  y: number;
  z: number;
  /** look-at target */
  tx: number;
  ty: number;
  tz: number;
  /** dutch roll, degrees */
  roll: number;
  /** mm */
  focal: number;
  sensorId: string;
  /** f-number */
  aperture: number;
  movement: Movement;
  /** camera-move keyframes in order; ≥2 defines a path (libtv 运镜轨迹) */
  marks?: CameraMarkSnap[];
}

export interface ShotCameraSnap {
  x: number;
  y: number;
  z: number;
  tx: number;
  ty: number;
  tz: number;
  roll: number;
  focal: number;
  sensorId: string;
  aperture: number;
  movement: Movement;
  marks?: CameraMarkSnap[];
}

export interface ShotActorSnap {
  id: string;
  name: string;
  x: number;
  z: number;
  /** marker color at capture, for prompt position references */
  color?: string;
  /** pose preset at capture, for prompt pose descriptors */
  pose?: ActorPose;
}

export interface Shot {
  id: string;
  /** setup code, e.g. "1A" */
  code: string;
  title: string;
  /** JPEG data URL captured from the camera preview */
  thumbnail: string;
  camera: ShotCameraSnap;
  /** source camera id, for recapture */
  cameraId?: string;
  actors: ShotActorSnap[];
  axisAId?: string;
  axisBId?: string;
  shotSize: ShotSizeCode;
  /** primary framed subject at capture time */
  subjectId?: string;
  durationSec: number;
  /** editable action/description line */
  action: string;
  dialogue: string;
  notes: string;
  /** auto-classified move note, e.g. "Push in 1.5m" */
  moveNote: string;
  /** delivery aspect at capture, e.g. "16:9" */
  aspectId: string;
}

export type Selection =
  | { type: 'actor'; id: string }
  | { type: 'prop'; id: string }
  | { type: 'camera'; id: string }
  | null;

export type ViewMode = '3d' | 'top';
export type GizmoMode = 'move' | 'rotate';
export type BottomTab = 'shots' | 'board' | 'animatic' | 'chat';

export interface OverlayFlags {
  thirds: boolean;
  safe: boolean;
  axis: boolean;
  eyelines: boolean;
  paths: boolean;
  labels: boolean;
}
