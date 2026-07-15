/**
 * Capture every camera in sequence (libtv parity: 多机位同时截图 —
 * one click turns all setups into storyboard panels, ready for the
 * printable contact sheet). Drives the preview renderer by switching
 * the active camera and letting React/Three re-render between frames.
 */

import { useStore } from '../../state/store';
import { beginCapture } from './captureBusy';
import { capturePreviewJpeg } from './previewGl';

const RENDER_SETTLE_MS = 350;
const JPEG_QUALITY = 0.85;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export interface CaptureAllResult {
  captured: number;
  skipped: number;
}

export async function captureAllCameras(
  onProgress?: (done: number, total: number) => void,
): Promise<CaptureAllResult> {
  const { cameras, activeCameraId } = useStore.getState();
  let captured = 0;
  let skipped = 0;

  const endCapture = beginCapture();
  try {
    for (const [i, cam] of cameras.entries()) {
      useStore.getState().setActiveCamera(cam.id);
      await sleep(RENDER_SETTLE_MS);
      const dataUrl = capturePreviewJpeg(JPEG_QUALITY);
      if (!dataUrl) {
        skipped += 1;
        continue;
      }
      useStore.getState().captureShot(dataUrl);
      captured += 1;
      onProgress?.(i + 1, cameras.length);
    }

    if (activeCameraId) useStore.getState().setActiveCamera(activeCameraId);
    useStore.getState().setBottomTab('shots');
    return { captured, skipped };
  } finally {
    endCapture();
  }
}
