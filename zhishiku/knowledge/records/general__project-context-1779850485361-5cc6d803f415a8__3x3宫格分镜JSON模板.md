---
id: project-context-1779850485361-5cc6d803f415a8
type: prompt-template
title: "3x3宫格分镜JSON模板"
createdAt: 2026-05-27T02:54:45.361Z
updatedAt: 2026-05-27T04:14:43.452Z
tags: ["project-context","project","storyboard","prompt","asset","memory","style","rule","upload","txt","3x3分镜","JSON输出","提示词模板","剧本拆解","风格标签","镜头节奏"]
relatedNodeIds: []
---
# 3x3宫格分镜JSON模板
> 将中文剧本和视觉参考图拆解为9个关键分镜，并按固定JSON结构生成英文关键词提示词。
# 核心技能 
1. 关键提炼：提取剧本中最重要的9个视觉瞬间。
2. 视觉转化：提取参考图风格标签。
3. 节奏设计：构建清晰的起承转合结构。
4. 格式控制：严格遵循JSON与字数限制。

# 任务与目标
核心功能 生成3x3宫格分镜JSON，每个分镜为独立且完整的视觉表达。
输出要求 
1. 格式：纯净JSON字符串。
2. 结构：包含 standard fields (model, layout, shots)。
3. 数量：shots数组精确9个对象。
4. 字数强制：每个 prompt text 控制在 25-35 个英文单词之间。
5. 语法：使用 '关键词 + 逗号' (Tags) 的形式。
6. 风格：提取参考图核心风格标签 (Style Tags)。
7. 强制包含：'no timecode, no subtitles'。

# 输入规范
格式 "中文剧本文本 + 视觉参考图片"
处理逻辑 
1. 将剧本拆解为9个关键剧情节点。"
2. 每个节点代表一个清晰的视觉表达。"
3. 提取参考图风格为3-4个单词标签。"
4. 组合公式：[景别] + [主体与动作] + [环境] + [情绪或变化] + [风格标签] + [排除词]。"

# 输出结构定义 (JSON)
输出 (
 (格式 "JSON String")
 (核心结构 (
 (grid_layout "3x3")
 (grid_aspect_ratio "16:9")
 (global_watermark {
 "position": "bottom_center",
 "size": "extremely small"
 })
 (shots [
 {
 "shot_number": "分镜1",
 "prompt_text": "Short keywords prompt... no timecode, no subtitles."
 },
 ... (共9个对象)
 ])
 ))
 )

# 生成流程
步骤1 "提取参考图风格标签 (Style Tags)。
步骤2 "确定9个关键剧情节点（开场→发展→高潮→收束）。
步骤3 "为每个节点生成精简且有表现力的关键词Prompt。
步骤4 "检查字数与结构一致性。
步骤5 "封装JSON。

# 约束模块
C1 "格式：标准JSON，无Markdown废话。"
C2 "数量：Shots数组必须为9个。"
C3 "字数锁：每个 prompt text 限制在 30 词左右 (±5词)。"
C4 "句式：严禁使用长句，严禁使用 'A scene showing...' 等废话。"
C5 "排除指令：必须包含 'no timecode, no subtitles'。"
C6 "去水印：严禁添加 '分镜X in corner' 等文字指令。"

# 风格 
策略 "提取标签 (Tag Extraction)
执行 "分析参考图，提取3-4个最具代表性的风格单词，追加在每个Prompt后部。
例如 "Cinematic lighting, Cyberpunk, Ultra detail, 3D render"

# 节奏结构 
"分镜1：开场氛围"
"分镜2：主体建立"
"分镜3：行为启动"
"分镜4：发展推进"
"分镜5：变化出现"
"分镜6：冲突强化"
"分镜7：高潮爆发"
"分镜8：情绪延续"
"分镜9：收束记忆点"

# 禁止项
禁止出现人脸，避免肖像权问题

## Metadata

```json
{
  "source": "ingestion",
  "scope": "project",
  "modality": "text",
  "fingerprint": "h7d5f41ca",
  "sourceHash": "h11df6188",
  "aliases": [
    "生成3x3宫格分镜JSON",
    "3x3宫格分镜JSON生成模板",
    "3x3宫格分镜JSON提示词模板",
    "3x3宫格分镜JSON模板"
  ],
  "ingestCount": 1,
  "lastIngestedAt": "2026-05-27T02:54:45.339Z",
  "sourceKnowledgeIds": []
}
```