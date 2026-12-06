import { runMetaInstructionNode } from './metaInstructionNode';
import type {
  CanvasEdgeData,
  CanvasNodeData,
  CanvasNodeType,
  CanvasPortDefinition,
} from '../types';
import { PORTS } from './nodes/ports';
import { createCanvasNodeDefinitions } from './nodes/registry';
import { runAgent } from './nodes/agent';
import { runGenerator } from './nodes/generator';
import { runLoopNode } from './nodes/loop/loopNodeExecutor';
import { runVideoNode } from './nodes/video';

export { PORTS } from './nodes/ports';

const nodeDefinitions = createCanvasNodeDefinitions({
  runAgent,
  runGenerator,
  runLoop: runLoopNode,
  runMetaInstruction: runMetaInstructionNode,
  runVideo: runVideoNode,
});

export function getNodeDefinition(type: CanvasNodeType) {
  return nodeDefinitions[type] ?? nodeDefinitions['model-call'];
}

export function getCanvasNodeDefinitions() {
  return nodeDefinitions;
}

export function getPortDefinition(node: CanvasNodeData, portId: string, direction?: CanvasPortDefinition['direction']) {
  const definition = getNodeDefinition(node.type);
  return definition.ports.find((port) => port.id === portId && (!direction || port.direction === direction));
}

export function getDefaultOutputPort(node: CanvasNodeData): CanvasPortDefinition | undefined {
  return getNodeDefinition(node.type).ports.find((port) => port.direction === 'output');
}

export function getDefaultInputPort(node: CanvasNodeData): CanvasPortDefinition | undefined {
  return getNodeDefinition(node.type).ports.find((port) => port.direction === 'input');
}

export function inferEdgePorts(edge: Pick<CanvasEdgeData, 'type'>, fromNode?: CanvasNodeData, toNode?: CanvasNodeData) {
  if (edge.type === 'prompt') {
    return { fromPortId: PORTS.textOut, toPortId: PORTS.generatorPromptIn };
  }
  if (edge.type === 'reference') {
    return { fromPortId: PORTS.imageOut, toPortId: PORTS.generatorReferencesIn };
  }
  if (edge.type === 'result') {
    if (toNode?.type === 'video') {
      const fromPortId = fromNode && getPortDefinition(fromNode, PORTS.videoOut, 'output')
        ? PORTS.videoOut
        : PORTS.generatorVideosOut;
      return { fromPortId, toPortId: PORTS.videoIn };
    }
    return { fromPortId: PORTS.generatorImagesOut, toPortId: PORTS.imageIn };
  }
  if (edge.type === 'text-result') {
    return { fromPortId: PORTS.generatorTextOut, toPortId: PORTS.textIn };
  }

  if (toNode?.type === 'loop') {
    const hasImageOut = Boolean(
      fromNode &&
        (getPortDefinition(fromNode, PORTS.imageOut, 'output') ||
          getPortDefinition(fromNode, PORTS.generatorImagesOut, 'output')),
    );
    return {
      fromPortId: hasImageOut
        ? getPortDefinition(fromNode!, PORTS.generatorImagesOut, 'output')
          ? PORTS.generatorImagesOut
          : PORTS.imageOut
        : getDefaultOutputPort(fromNode!)?.id ?? PORTS.textOut,
      toPortId: hasImageOut ? PORTS.imageIn : PORTS.textIn,
    };
  }

  if (fromNode?.type === 'loop') {
    if (toNode && getPortDefinition(toNode, PORTS.generatorPromptIn, 'input')) {
      return { fromPortId: PORTS.textOut, toPortId: PORTS.generatorPromptIn };
    }
    if (toNode && getPortDefinition(toNode, PORTS.generatorReferencesIn, 'input')) {
      return { fromPortId: PORTS.imageOut, toPortId: PORTS.generatorReferencesIn };
    }
  }

  return {
    fromPortId: fromNode ? getDefaultOutputPort(fromNode)?.id ?? '' : '',
    toPortId: toNode ? getDefaultInputPort(toNode)?.id ?? '' : '',
  };
}

export function canConnectPorts(fromNode: CanvasNodeData, fromPortId: string, toNode: CanvasNodeData, toPortId: string) {
  const fromPort = getPortDefinition(fromNode, fromPortId, 'output');
  const toPort = getPortDefinition(toNode, toPortId, 'input');
  return Boolean(fromPort && toPort && fromPort.type === toPort.type);
}
