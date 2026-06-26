import type { MouseEvent, PointerEvent, WheelEvent } from 'react';
import { SELECTABLE_FIXED_IMAGE_ASPECT_RATIOS } from '../../../services/imageAspectRatios';
import type { ImageGenerationSize } from '../../../services/llm';
import type { CanvasGenerationConfig } from '../../../types';

export const fixedAspectRatios = SELECTABLE_FIXED_IMAGE_ASPECT_RATIOS;
export const imageSizes = ['1K', '2K', '4K'] as const satisfies readonly ImageGenerationSize[];
export const codexApiImageSizes = ['2K', '4K'] as const satisfies readonly ImageGenerationSize[];
export const metaInstructionCountOptions = [1, 2, 3, 5, 8, 10, 12] as const;
export const META_INSTRUCTION_IMAGE_CONCURRENCY = 2;
export const generationModeLabels: Record<CanvasGenerationConfig['mode'], string> = {
  image: '图片生成',
  video: '视频生成',
  audio: '音频生成',
  text: '文本生成',
  agent: 'Agent 模式',
};
export const NEXT_PHASE_DETAIL = '将在下一阶段接入。';
export const AGENT_NEXT_PHASE_MESSAGE = 'Agent 节点功能将在下一阶段接入。';

export function stopNodeInput(event: PointerEvent<HTMLElement>) {
  event.stopPropagation();
}

export function stopNodeDoubleClick(event: MouseEvent<HTMLElement>) {
  event.preventDefault();
  event.stopPropagation();
}

export function stopNodeWheel(event: WheelEvent<HTMLElement>) {
  event.stopPropagation();
}
