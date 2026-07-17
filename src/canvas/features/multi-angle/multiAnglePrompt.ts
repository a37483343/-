import type { CanvasMultiAngleState } from '../../../types';
import type { MultiAngleCamera } from './multiAngleConfig';
import { cameraDirectionLabel } from './multiAngleConfig';

const lensDescriptions: Record<MultiAngleCamera['lensStyle'], string> = {
  standard: 'natural standard-lens perspective with minimal distortion',
  wide: 'wide-angle perspective with controlled edge distortion',
  telephoto: 'telephoto perspective with gentle spatial compression',
  fisheye: 'intentional fisheye perspective with strong curved field of view',
};

function distanceDescription(distance: number) {
  if (distance <= 0.8) return 'close camera distance, subject fills most of the frame';
  if (distance >= 1.7) return 'far camera distance, more surrounding context visible';
  return 'balanced medium camera distance';
}

export function buildMultiAnglePrompt(
  state: CanvasMultiAngleState,
  camera: MultiAngleCamera,
) {
  const preserve: string[] = [];
  if (state.preserveSubject) {
    preserve.push('the same subject identity, silhouette, proportions, pose logic, and distinguishing features');
  }
  if (state.preserveMaterials) {
    preserve.push('the same materials, colors, surface finish, texture, and product details');
  }
  if (state.preserveText) {
    preserve.push('all visible logos, labels, typography, and markings without inventing replacements');
  }

  return [
    'Use the provided source image as the only visual identity reference.',
    `Re-render the same scene from a ${cameraDirectionLabel(camera.yaw, camera.pitch)} camera viewpoint.`,
    `Camera parameters: horizontal orbit ${Math.round(camera.yaw)} degrees, vertical pitch ${Math.round(camera.pitch)} degrees, ${distanceDescription(camera.distance)}, field of view ${Math.round(camera.fieldOfView)} degrees, roll ${Math.round(camera.roll)} degrees, ${lensDescriptions[camera.lensStyle]}.`,
    preserve.length ? `Preserve ${preserve.join('; ')}.` : '',
    'Infer only surfaces that are not visible in the 2D reference, keeping them physically plausible and visually consistent with the visible design.',
    'Do not output a contact sheet, split screen, collage, camera diagram, border, caption, or explanatory text.',
    'Output one clean production-ready image at the requested viewpoint.',
    state.supplementalPrompt.trim()
      ? `Additional scene requirements: ${state.supplementalPrompt.trim()}`
      : '',
  ].filter(Boolean).join('\n');
}
