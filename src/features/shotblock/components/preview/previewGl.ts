import type { PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { effectivePose } from '../../lib/camera';
import { useStore } from '../../state/store';

export interface PreviewHandle {
  gl: WebGLRenderer;
  scene: Scene;
  camera: PerspectiveCamera;
}

/** Handle to the preview canvas renderer, used by the capture pipelines. */
export const previewGl: { current: PreviewHandle | null } = { current: null };

/**
 * Captures the preview deterministically: applies the active camera pose and
 * forces a synchronous render before reading the canvas. Waiting on the rAF
 * loop instead is unreliable — occluded/background windows throttle rAF and
 * capture stale frames.
 */
export function capturePreviewJpeg(quality = 0.85): string | null {
  const h = previewGl.current;
  if (!h) return null;

  const { cameras, activeCameraId, motionScrub } = useStore.getState();
  const live = cameras.find((c) => c.id === activeCameraId) ?? cameras[0];
  if (live) {
    const cam = effectivePose(live, motionScrub);
    h.camera.position.set(cam.x, cam.y, cam.z);
    h.camera.up.set(0, 1, 0);
    h.camera.lookAt(cam.tx, cam.ty, cam.tz);
    if (cam.roll !== 0) h.camera.rotateZ((-cam.roll * Math.PI) / 180);
  }
  h.gl.render(h.scene, h.camera);
  return h.gl.domElement.toDataURL('image/jpeg', quality);
}
