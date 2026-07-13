export type DirectorWorkbenchViewMode = 'director' | 'camera';
export type DirectorWorkbenchTransformMode = 'translate' | 'rotate' | 'scale';
export type DirectorWorkbenchObjectKind = 'character' | 'prop' | 'camera';
export type DirectorWorkbenchPrimitiveKind = 'box' | 'sphere' | 'cylinder' | 'cone' | 'torus' | 'pyramid';
export type DirectorWorkbenchAspectRatio = 'auto' | '16:9' | '9:16' | '1:1' | '4:3' | '3:4';

export type DirectorVector3 = [number, number, number];

export interface DirectorTransform {
  position: DirectorVector3;
  rotation: DirectorVector3;
  scale: DirectorVector3;
}

export interface DirectorSceneSettings {
  backgroundColor: string;
  showGrid: boolean;
  showGround: boolean;
  showLabels: boolean;
  showRuleOfThirds: boolean;
  snapToGrid: boolean;
}

export interface DirectorWorkbenchObject {
  id: string;
  name: string;
  kind: DirectorWorkbenchObjectKind;
  visible: boolean;
  locked: boolean;
  color: string;
  transform: DirectorTransform;
  primitive?: DirectorWorkbenchPrimitiveKind;
  crowdId?: string;
}

export interface DirectorCameraShot {
  id: string;
  name: string;
  fov: number;
  transform: DirectorTransform;
  target: DirectorVector3;
  lastCaptureUrl?: string;
}

export interface DirectorWorkbenchProject {
  version: 1;
  updatedAt: string;
  scene: DirectorSceneSettings;
  viewMode: DirectorWorkbenchViewMode;
  transformMode: DirectorWorkbenchTransformMode;
  viewportAspectRatio: DirectorWorkbenchAspectRatio;
  selectedObjectId?: string;
  activeCameraId: string;
  objects: DirectorWorkbenchObject[];
  cameras: DirectorCameraShot[];
}
