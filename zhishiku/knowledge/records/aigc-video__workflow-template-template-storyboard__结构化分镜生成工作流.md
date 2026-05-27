---
id: workflow-template:template-storyboard
type: workflow-template
title: "结构化分镜生成工作流"
createdAt: 2026-05-22T14:43:07.603Z
updatedAt: 2026-05-27T04:04:57.425Z
tags: ["workflow","storyboard","shot","分镜生成","镜头语言","提示词","ai-classified","角色动作","光色风格","视频提示词","工作流","domain:aigc-video","category:director-storyboard"]
relatedNodeIds: []
---
# 结构化分镜生成工作流
> 基于画布上下文和知识库生成可执行分镜，包含主体、动作、镜头、光色风格和生成提示词。
请基于当前画布上下文和知识库生成结构化分镜。
输出格式：
1. 镜头编号
2. 画面主体和环境
3. 角色动作与情绪
4. 镜头运动和景别
5. 光线、色彩、风格
6. 可直接用于图像或视频生成的提示词
要求：避免空泛描述，保留可执行的视觉细节。

## Metadata

```json
{
  "source": "workflow-template",
  "taskType": "storyboard",
  "modality": "text",
  "fingerprint": "hb7d48ee8",
  "sourceHash": "h8d0765d",
  "aliases": [
    "生成分镜",
    "结构化分镜生成工作流"
  ]
}
```