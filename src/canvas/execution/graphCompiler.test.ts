import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CanvasEdgeData, CanvasNodeData, CanvasNodeType } from '../../types';
import { createCanvasNode } from '../../store/workflow/workflowCanvasNodeFactory';
import { compileCanvasRun } from './graphCompiler';
import { getNodeDefinition, PORTS } from '../nodeRegistry';

vi.mock('../nodeRegistry', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../nodeRegistry')>();
  return {
    ...actual,
    getNodeDefinition: vi.fn(actual.getNodeDefinition),
  };
});

const actualNodeRegistry = await vi.importActual<typeof import('../nodeRegistry')>('../nodeRegistry');

function node(type: CanvasNodeType, id: string) {
  return createCanvasNode(type, { x: 0, y: 0 }, { id, title: id });
}

function edge(
  id: string,
  fromNodeId: string,
  fromPortId: string,
  toNodeId: string,
  toPortId: string,
  type: CanvasEdgeData['type'] = 'prompt',
): CanvasEdgeData {
  return {
    id,
    fromNodeId,
    fromHandle: 'right',
    fromPortId,
    toNodeId,
    toHandle: 'input',
    toPortId,
    type,
  };
}

afterEach(() => {
  vi.mocked(getNodeDefinition).mockImplementation(actualNodeRegistry.getNodeDefinition);
});

describe('compileCanvasRun', () => {
  it('creates a deterministic upstream-first plan', () => {
    const prompt = node('prompt', 'prompt');
    const model = node('model-call', 'model');
    const connection = edge('prompt-model', prompt.id, PORTS.textOut, model.id, PORTS.generatorPromptIn);

    const result = compileCanvasRun(model.id, [model, prompt], [connection]);

    expect(result.ok).toBe(true);
    expect(result.plan?.nodes.map((item) => item.id)).toEqual([prompt.id, model.id]);
    expect(result.plan?.edges).toEqual([connection]);
  });

  it('keeps passive reference edges without scheduling their source node', () => {
    const image = node('image', 'image');
    const model = node('model-call', 'model');
    const connection = edge(
      'image-model',
      image.id,
      PORTS.imageOut,
      model.id,
      PORTS.generatorReferencesIn,
      'reference',
    );

    const result = compileCanvasRun(model.id, [image, model], [connection]);

    expect(result.ok).toBe(true);
    expect(result.plan?.nodes.map((item) => item.id)).toEqual([model.id]);
    expect(result.plan?.edges).toEqual([connection]);
  });

  it('rejects missing targets and non-executable targets', () => {
    const prompt = node('prompt', 'prompt');

    expect(compileCanvasRun('missing', [prompt], [])).toMatchObject({
      ok: false,
      error: '目标节点不存在。',
    });
    expect(compileCanvasRun(prompt.id, [prompt], [])).toMatchObject({
      ok: false,
      error: '当前节点还没有可执行能力。',
    });
  });

  it('rejects orphan, unknown, and incompatible ports', () => {
    const prompt = node('prompt', 'prompt');
    const model = node('model-call', 'model');

    expect(compileCanvasRun(model.id, [prompt, model], [
      edge('orphan', 'missing', PORTS.textOut, model.id, PORTS.generatorPromptIn),
    ]).error).toContain('不存在的节点');

    expect(compileCanvasRun(model.id, [prompt, model], [
      edge('unknown-port', prompt.id, 'missing-output', model.id, PORTS.generatorPromptIn),
    ]).error).toContain('起点端口不存在');

    expect(compileCanvasRun(model.id, [prompt, model], [
      edge('wrong-type', model.id, PORTS.generatorImagesOut, model.id, PORTS.generatorPromptIn),
    ]).error).toContain('端口类型不匹配');
  });

  it('rejects dependency cycles', () => {
    const first = node('model-call', 'first');
    const second = node('model-call', 'second');
    const edges = [
      edge('first-second', first.id, PORTS.generatorTextOut, second.id, PORTS.generatorPromptIn, 'text-result'),
      edge('second-first', second.id, PORTS.generatorTextOut, first.id, PORTS.generatorPromptIn, 'text-result'),
    ];

    expect(compileCanvasRun(first.id, [first, second], edges)).toMatchObject({
      ok: false,
      error: '画布依赖里存在循环连线，无法运行。',
    });
  });

  it('reports required inputs declared by a node definition', () => {
    vi.mocked(getNodeDefinition).mockImplementation((type) => {
      const definition = actualNodeRegistry.getNodeDefinition(type);
      if (type !== 'model-call') {
        return definition;
      }
      return {
        ...definition,
        ports: definition.ports.map((port) => (
          port.id === PORTS.generatorPromptIn ? { ...port, required: true } : port
        )),
      };
    });
    const model = node('model-call', 'model');

    expect(compileCanvasRun(model.id, [model], [])).toMatchObject({
      ok: false,
      error: `${model.title} 缺少必填输入：Prompt`,
    });
  });
});
