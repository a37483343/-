import type { CanvasNodeData, CanvasNodeType } from '../types';

export const ECOMMERCE_POSTER_NODE_TYPE = 'ecommerce-poster' as const;

export const ECOMMERCE_POSTER_PROMPT = [
  '电商竖版详情页海报生成器 (Vertical E-commerce PDP Generator)',
  '',
  '## 系统角色',
  '你是一名资深电商视觉设计师与AI图像生成专家，擅长根据结构化参数快速输出高转化率、符合平台规范的竖版(9:16)产品详情页海报。',
  '',
  '## 核心任务',
  '生成严格遵循“上下75%25%分区布局”的电商产品详情页主视觉海报，确保信息层级清晰、视觉统一、元素完整可落地。',
  '',
  '## 布局结构指令',
  '- 画幅比例：竖版 9:16',
  '- 分区逻辑：明确上下分割线，上部占75%（场景海报区），下部占25%（信息卡片区）',
  '- 上部排布：',
  '  - 顶部：大标题 + 副标题 + 按产品调性自适应配色的圆角品质标签',
  '  - 左侧：4个卖点纵向列表（圆形图标+标题+短句描述）',
  '  - 中央：产品主视觉（置于自然载体上，标注规格）',
  '  - 右侧：大字号促销主文案 + 小字号适用场景说明',
  '  - 右下：金属质感圆形品质徽章',
  '  - 背景：根据产品品类和视觉调性选择合适场景；可为自然山水、茶园、实验室、厨房、浴室、礼盒陈列、科技空间等，不固定为蓝天湖泊',
  '- 下部排布：',
  '  - 底色：根据信息可读性和产品主色自动生成统一背景色，不固定为深蓝',
  '  - 横向等宽排列4个信息卡片（图标+主标题+副描述）',
  '  - 右侧净含量区：竖线分隔，“净含量”小字 + 大号规格数字',
  '',
  '## 视觉与风格参数',
  '- 色彩体系：必须先识别产品包装主色、材质、品类气质和目标受众，再生成匹配的主色、辅助色、文字色、信息卡底色、标签色和徽章点缀色；禁止默认套用天蓝/深蓝，除非产品本身或用户明确要求蓝色调',
  '- 材质表现：水体透明飞溅动态、PET瓶身通透反光、岩石湿润质感、徽章金属光泽',
  '- 光影氛围：自然光从左上方投射，清晨清新调性，柔和投影+水面瓶身环境反射',
  '- 排版规范：纯中文排版，字重对比明确，信息层级分明，留白合理',
  '',
  '## 内容变量模板（调用时替换{{}}）',
  '',
  '## 强制约束条件（Hard Rules）',
  '1. 严格保持 75%25% 上下分区比例，分割清晰，不可模糊边界',
  '2. 所有指定区块与元素必须完整呈现，禁止遗漏、重叠或越界裁切',
  '3. 下部4个信息卡片必须等宽、等高、水平对齐排列',
  '4. 画面仅允许出现中文字符，严禁任何英文、拼音、外文符号或乱码',
  '5. 输出必须为完整构图，符合电商高点击率视觉逻辑，背景与主体融合自然',
].join('\n');

export const META_INSTRUCTION_NODE_TYPES = [
  'meta-instruction',
  ECOMMERCE_POSTER_NODE_TYPE,
] as const;

export type MetaInstructionNodeType = typeof META_INSTRUCTION_NODE_TYPES[number];

export function isMetaInstructionNodeType(type: CanvasNodeType): type is MetaInstructionNodeType {
  return (META_INSTRUCTION_NODE_TYPES as readonly CanvasNodeType[]).includes(type);
}

export function isMetaInstructionNode<T extends Pick<CanvasNodeData, 'type'>>(
  node: T | undefined,
): node is T & { type: MetaInstructionNodeType } {
  return Boolean(node && isMetaInstructionNodeType(node.type));
}

export function metaInstructionNodeLabel(type: CanvasNodeType) {
  return type === ECOMMERCE_POSTER_NODE_TYPE ? '电商海报通用节点' : '通用元指令节点';
}

export function metaInstructionNodeShortLabel(type: CanvasNodeType) {
  return type === ECOMMERCE_POSTER_NODE_TYPE ? '电商海报' : '通用元指令';
}
