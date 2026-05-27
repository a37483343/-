---
id: project-context-1779858840178-2b5054d248045
type: project-context
title: "SKILL"
createdAt: 2026-05-27T05:14:00.178Z
updatedAt: 2026-05-27T05:14:00.178Z
tags: ["project-context","project","storyboard","prompt","style","rule","category:project","upload","md"]
relatedNodeIds: []
---
# SKILL
> Imported from SKILL.md
---
name: visual-prompt-director
description: 用于创作高端 AI 视觉提示词、改图提示词、参考图反推提示词、产品商业场景海报、高端产品主视觉、电商详情页 9 图、人像写真海报和 3x3 分镜 JSON。用户要求写图像生成 prompt、优化提示词、分析参考图、做产品海报、生成详情页切片、做人像概念海报、写改图指令或输出结构化分镜时使用。
---

# 视觉提示词导演

这个 skill 用来把产品、人像、剧本、参考图或创意简报，转成可执行的视觉方案和图像生成提示词。核心原则是：先控制画面结构，再谈风格词。

## 第一步

1. 先判断用户的任务类型。
2. 只读取对应的参考文件，不要一次性加载全部资料。
3. 如果有上传产品、人像或参考图，先保护它的身份和结构，再加入风格。
4. 输出用户真正需要的结果：提示词、海报方案、详情页 9 图、参考图反推、改图指令或 JSON。

## 任务路由

- 通用图像提示词 / 提示词优化：读 `references/prompt-rules.md` 和 `references/visual-phrase-blocks.md`。
- 参考图反推提示词：读 `references/reverse-prompt.md`。
- 上传产品图生成商业场景海报：读 `references/product-scene-poster.md`。
- 高端 16:9 横版产品主视觉 / 电影级产品广告：读 `references/premium-product-kv.md`。
- 电商详情页、A+ 图、9 张产品切片图：读 `references/ecommerce-detail-slices.md`。
- 上传人像生成摄影概念海报：读 `references/portrait-concept-poster.md`。
- 中文剧本 / 故事生成 3x3 九宫格分镜 JSON：读 `references/storyboard-3x3-json.md`；如果输出要保存为文件或必须严格可解析，用 `scripts/validate_storyboard_json.py` 校验。
- 改图提示词：读 `references/prompt-rules.md`；重点写清楚“改什么”和“保留什么”。

## 核心规则

- 先明确主体、使用场景、目标人群、商业目的和画幅规格。
- 做产品图时，必须保护产品形状、比例、配色逻辑、logo、标签、按钮、纹理、材质、包装和品牌识别点。
- 做人像图时，必须保护五官比例、脸型、眼神、鼻唇形状、发型走向、肤色、年龄感、表情、身材比例和整体气质。
- 做参考图反推时，提取构图、镜头、光影、色彩、材质、空间层级、文字位置、图标模块和信息节奏；不要照搬具体品牌、价格、版权文案或无关物体。
- 生成图中文字时，尽量少写，并放在安全留白区。如果必须生成准确文字，要明确写出文字内容，并提醒后期可能需要人工排版修正。
- 优先沉淀可复用的视觉机制：主次层级、视觉权重、镜头角度、材质对比、场景逻辑、转化叙事和负面约束。

## 默认输出习惯

除非用户另有要求：

- 给图像模型使用的最终 prompt 用英文写。
- 用户用中文提问时，用中文解释创意判断。
- 严肃商业视觉必须包含负面约束。
- 只写视觉上能成立的内容，不编造产品功效、认证、医疗效果或性能承诺。
- 信息不足时，做保守假设，并明确标注“假设”。

## Metadata

```json
{
  "source": "ingestion",
  "scope": "project",
  "modality": "text",
  "fingerprint": "h95d4a72a",
  "sourceHash": "h6ddfae3b",
  "aliases": [
    "SKILL"
  ],
  "ingestCount": 1,
  "lastIngestedAt": "2026-05-27T05:14:00.157Z",
  "sourceKnowledgeIds": []
}
```