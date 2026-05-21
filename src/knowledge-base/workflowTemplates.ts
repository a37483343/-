import { upsertKnowledge } from './knowledgeStore';
import type { AgentTaskType, WorkflowTemplate } from './types';

export const DEFAULT_WORKFLOW_TEMPLATES: WorkflowTemplate[] = [
  {
    id: 'template-storyboard',
    title: '生成分镜',
    description: '把项目、角色和风格上下文拆成可执行分镜。',
    taskType: 'storyboard',
    tags: ['workflow', 'storyboard', 'shot'],
    requiredNodeTypes: ['prompt', 'agent', 'text'],
    taskPrompt: [
      '请基于当前画布上下文和知识库生成结构化分镜。',
      '输出格式：',
      '1. 镜头编号',
      '2. 画面主体和环境',
      '3. 角色动作与情绪',
      '4. 镜头运动和景别',
      '5. 光线、色彩、风格',
      '6. 可直接用于图像或视频生成的提示词',
      '要求：避免空泛描述，保留可执行的视觉细节。',
    ].join('\n'),
  },
  {
    id: 'template-music-prompt',
    title: '生成音乐提示词',
    description: '根据故事情绪和画面节奏生成音乐生成提示词。',
    taskType: 'music-prompt',
    tags: ['workflow', 'music', 'prompt'],
    requiredNodeTypes: ['prompt', 'agent', 'text'],
    taskPrompt: [
      '请基于项目上下文、角色设定和分镜生成音乐提示词。',
      '输出包含：整体情绪、曲风、节奏 BPM、主要乐器、段落变化、适配画面段落、负面提示词。',
      '要求：音乐描述要服务画面，不要喧宾夺主。',
    ].join('\n'),
  },
  {
    id: 'template-video-prompt',
    title: '生成视频提示词',
    description: '把分镜或图片说明转成视频生成提示词。',
    taskType: 'video-prompt',
    tags: ['workflow', 'video', 'prompt'],
    requiredNodeTypes: ['prompt', 'agent', 'text'],
    taskPrompt: [
      '请基于当前节点和知识库生成视频提示词。',
      '输出包含：主体、场景、动作、镜头运动、光线、风格、时长建议、负面提示词。',
      '要求：每条提示词可以直接粘贴到视频生成模型中使用。',
    ].join('\n'),
  },
  {
    id: 'template-node-summary',
    title: '总结节点',
    description: '总结当前节点和相邻节点，沉淀为知识库上下文。',
    taskType: 'summarize-node',
    tags: ['workflow', 'summary', 'node'],
    requiredNodeTypes: ['agent', 'text'],
    taskPrompt: [
      '请总结当前节点与相邻节点的信息。',
      '输出包含：项目上下文、角色设定、素材信息、分镜规则、可复用 Prompt、后续建议。',
      '要求：内容要适合直接写入知识库。',
    ].join('\n'),
  },
  {
    id: 'template-create-node',
    title: '创建节点',
    description: '根据任务生成一个新的文本节点内容。',
    taskType: 'create-node',
    tags: ['workflow', 'canvas-node'],
    requiredNodeTypes: ['agent', 'text'],
    taskPrompt: [
      '请根据当前任务和知识库生成一个适合作为新画布文本节点的内容。',
      '输出包含：推荐节点标题、节点正文、推荐标签、与现有节点的关系。',
    ].join('\n'),
  },
  {
    id: 'template-connect-node',
    title: '连接节点',
    description: '分析当前节点关系，给出节点连接建议。',
    taskType: 'connect-node',
    tags: ['workflow', 'canvas-edge'],
    requiredNodeTypes: ['agent', 'text'],
    taskPrompt: [
      '请分析当前画布节点关系，给出节点连接建议。',
      '输出包含：源节点 ID、目标节点 ID、连接原因、推荐执行顺序。',
      '要求：不要臆造不存在的节点 ID。',
    ].join('\n'),
  },
];

export function getWorkflowTemplate(id: string) {
  return DEFAULT_WORKFLOW_TEMPLATES.find((template) => template.id === id);
}

export function inferAgentTaskType(input: string): AgentTaskType {
  const value = input.toLowerCase();
  if (/分镜|storyboard|shot/.test(value)) {
    return 'storyboard';
  }
  if (/音乐|music|audio|bgm|配乐/.test(value)) {
    return 'music-prompt';
  }
  if (/视频|video|运镜/.test(value)) {
    return 'video-prompt';
  }
  if (/总结|摘要|summary|沉淀/.test(value)) {
    return 'summarize-node';
  }
  if (/创建节点|新节点|create node/.test(value)) {
    return 'create-node';
  }
  if (/连接节点|连线|connect/.test(value)) {
    return 'connect-node';
  }
  return 'custom';
}

export function ensureDefaultWorkflowTemplates(projectId?: string) {
  DEFAULT_WORKFLOW_TEMPLATES.forEach((template) => {
    upsertKnowledge({
      id: `workflow-template:${template.id}`,
      type: 'workflow-template',
      title: template.title,
      content: template.taskPrompt,
      tags: template.tags,
      summary: template.description,
      relatedNodeIds: [],
      metadata: {
        source: 'workflow-template',
        taskType: template.taskType,
        modality: 'text',
      },
    }, projectId);
  });
}
