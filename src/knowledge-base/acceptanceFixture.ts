import type { CanvasEdgeData, CanvasNodeData, CanvasNodeType, CanvasPoint } from '../types';
import { upsertKnowledge } from './knowledgeStore';
import { DEFAULT_WORKFLOW_TEMPLATES, ensureDefaultWorkflowTemplates } from './workflowTemplates';

interface AcceptanceNodeSpec {
  key: string;
  type: CanvasNodeType;
  position: CanvasPoint;
  patch: Partial<CanvasNodeData>;
}

interface AcceptanceFixtureInput {
  projectId?: string;
  nodes: CanvasNodeData[];
  addNode: (type: CanvasNodeType, position: CanvasPoint, patch?: Partial<CanvasNodeData>) => CanvasNodeData;
  addEdge: (edge: Omit<CanvasEdgeData, 'id' | 'fromPortId' | 'toPortId'> & Partial<Pick<CanvasEdgeData, 'fromPortId' | 'toPortId'>>) => CanvasEdgeData | undefined;
}

export const ACCEPTANCE_FIXTURE_TAG = 'acceptance-fixture';

export function seedAcceptanceKnowledge(projectId?: string) {
  ensureDefaultWorkflowTemplates(projectId);
  [
    {
      id: 'acceptance:project-context',
      type: 'project-context' as const,
      title: '验收项目设定：雨夜赛博短片',
      content: '项目是一支 45 秒赛博都市短片。主角在雨夜寻找丢失的记忆芯片，整体氛围克制、悬疑、带微弱希望。画面强调霓虹倒影、湿润街道、低机位跟拍和冷暖对比。',
      tags: ['project', 'acceptance', ACCEPTANCE_FIXTURE_TAG],
      summary: '赛博雨夜短片项目设定。',
    },
    {
      id: 'acceptance:role',
      type: 'role' as const,
      title: '验收角色设定：林洛',
      content: '林洛是冷静但疲惫的城市档案修复师，随身携带透明数据板。她不使用夸张动作，表演以眼神、停顿和手部细节为主。',
      tags: ['role', 'character', ACCEPTANCE_FIXTURE_TAG],
      summary: '主角林洛的行为和表演规则。',
    },
    {
      id: 'acceptance:storyboard-rule',
      type: 'storyboard-rule' as const,
      title: '验收分镜规则',
      content: '每个分镜必须包含：画面主体、角色动作、镜头运动、光线、情绪、可复用提示词。避免空泛形容词，优先使用可被图像/视频模型执行的视觉描述。',
      tags: ['storyboard', 'rule', ACCEPTANCE_FIXTURE_TAG],
      summary: '结构化分镜输出规则。',
    },
    {
      id: 'acceptance:project-memory',
      type: 'project-memory' as const,
      title: '验收项目记忆',
      content: '本项目后续所有 Agent 输出都应保持“赛博雨夜、克制悬疑、真实电影感”的统一风格。',
      tags: ['memory', 'project-memory', ACCEPTANCE_FIXTURE_TAG],
      summary: '统一风格长期记忆。',
      metadata: { scope: 'project' as const, source: 'manual' as const },
    },
    {
      id: 'acceptance:session-memory',
      type: 'session-memory' as const,
      title: '验收会话记忆',
      content: '本轮验收优先测试：生成分镜、生成视频提示词、反馈沉淀。',
      tags: ['memory', 'session-memory', ACCEPTANCE_FIXTURE_TAG],
      summary: '本轮验收目标。',
      metadata: { scope: 'session' as const, source: 'manual' as const },
    },
  ].forEach((record) => {
    upsertKnowledge({
      ...record,
      relatedNodeIds: [],
      metadata: {
        source: 'manual',
        scope: record.type === 'session-memory' ? 'session' : 'project',
        modality: 'text',
        ...record.metadata,
      },
    }, projectId);
  });
}

function agentPatch(templateIndex: number): Partial<CanvasNodeData> {
  const template = DEFAULT_WORKFLOW_TEMPLATES[templateIndex];
  return {
    title: `验收：${template.title}`,
    prompt: template.taskPrompt,
    generationConfig: {
      mode: 'agent',
      providerId: 'openai-main',
      model: 'gpt-5.2',
      aspectRatio: '16:9',
      imageSize: '2K',
      count: 1,
      strength: 85,
    },
    size: { width: 440, height: 280 },
  };
}

export const ACCEPTANCE_CANVAS_SPECS: AcceptanceNodeSpec[] = [
  {
    key: 'brief',
    type: 'prompt',
    position: { x: -120, y: -40 },
    patch: {
      title: '验收：项目设定',
      prompt: '雨夜赛博都市短片：主角林洛寻找丢失的记忆芯片。需要生成分镜、视频提示词和音乐提示词。',
      size: { width: 520, height: 260 },
    },
  },
  { key: 'storyboard', type: 'agent', position: { x: 520, y: -80 }, patch: agentPatch(0) },
  { key: 'video', type: 'agent', position: { x: 520, y: 250 }, patch: agentPatch(2) },
  { key: 'music', type: 'agent', position: { x: 520, y: 580 }, patch: agentPatch(1) },
  { key: 'summary', type: 'agent', position: { x: 1120, y: 90 }, patch: agentPatch(3) },
];

export function createAcceptanceCanvasFixture(input: AcceptanceFixtureInput) {
  seedAcceptanceKnowledge(input.projectId);
  const existingByTitle = new Map(input.nodes.map((node) => [node.title, node]));
  const createdByKey = new Map<string, CanvasNodeData>();

  ACCEPTANCE_CANVAS_SPECS.forEach((spec) => {
    const title = spec.patch.title ?? spec.key;
    const existing = existingByTitle.get(title);
    const node = existing ?? input.addNode(spec.type, spec.position, spec.patch);
    createdByKey.set(spec.key, node);
  });

  const brief = createdByKey.get('brief');
  const agentKeys = ['storyboard', 'video', 'music', 'summary'];
  if (brief) {
    agentKeys.forEach((key) => {
      const agent = createdByKey.get(key);
      if (!agent) {
        return;
      }
      input.addEdge({
        fromNodeId: brief.id,
        fromHandle: 'right',
        fromPortId: 'text',
        toNodeId: agent.id,
        toHandle: 'left',
        toPortId: 'input',
        type: 'text-result',
      });
    });
  }

  return Array.from(createdByKey.values());
}
