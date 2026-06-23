import type { CanvasNodeData, CanvasRunContext, CanvasRunResult } from '../../../types';
import { runCanvasVideoGeneration } from './runCanvasVideoGeneration';

export async function runVideoNode(node: CanvasNodeData, context: CanvasRunContext): Promise<CanvasRunResult> {
  return runCanvasVideoGeneration(node, context, {
    promptRequiredMessage: 'Please enter a video prompt on the video node or connect text/image nodes.',
    startedMessage: `Starting Seedance video node: ${node.title}`,
  });
}
