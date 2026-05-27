---
id: project-context-1779850485368-44d0850602e0a8
type: prompt-template
title: "视觉图像反推提示词模板"
createdAt: 2026-05-27T02:54:45.368Z
updatedAt: 2026-05-27T04:04:57.428Z
tags: ["project-context","prompt","style","rule","upload","md","反推提示词","视觉分析","产品图","海报版式","详情页","摄影风格","图生图","ai-classified","domain:ecommerce-image","category:prompt-workflow"]
relatedNodeIds: []
---
# 视觉图像反推提示词模板
> 整理通用、产品图、海报版式、摄影风格和详情页等英文反推模板，用于分析参考图并生成可复用视觉描述。
---
pageType: synthesis
id: synthesis.视觉提示词知识库-反推模板
title: 视觉提示词知识库/反推模板
sourceIds:
 - consolidation:visual-prompt-wiki-2026-05-17
claims:
 - id: visual-prompt-wiki-reverse-templates-refined
 text: 视觉提示词知识库「反推模板」已精修为英文反推模板库。
 status: active
 confidence: 0.9
 evidence:
 - sourceId: consolidation:visual-prompt-wiki-2026-05-17
 path: wiki consolidation
 lines: 2026-05-17 user-approved wiki cleanup
 weight: 1
 note: 合并重复反推模板，按通用、产品、海报版式、摄影风格四类整理。
 updatedAt: 2026-05-17
 updatedAt: 2026-05-17
contradictions: []
questions: []
confidence: 0.9
status: active
updatedAt: 2026-05-17T07:42:00.000Z
---

# 视觉提示词知识库/反推模板

## Notes
<!-- openclaw:human:start -->
<!-- openclaw:human:end -->

## Summary
<!-- openclaw:wiki:generated:start -->
# Reverse Prompt Templates

> Reusable English templates for analyzing a reference image and turning it into prompt-ready visual descriptions. Do not store full finished project prompts here.

## 1. General Reverse Prompt

```text
Analyze this image as an AI image-generation reference with maximum visual precision. Describe it in detail, including the main subject, subject position, scale, composition, camera angle, lighting, color palette, background, atmosphere, materials, visual style, and all important visible elements. For any layout, infographic, UI-like element, repeated object, icon group, label group, chart, indicator, comparison mark, or visual system, describe the exact number, position, arrangement, state, and meaning of each visible element. Focus on reusable visual language rather than brand names or copyrighted elements. End with one concise prompt-ready paragraph that preserves the same visual structure.
```

## 2. Product Image Reverse Prompt

```text
Analyze this product image for AI image generation with maximum product and layout precision. Describe the product presentation, product position, scale, camera angle, composition, background, props, lighting, shadows, reflections, material texture, commercial photography style, and overall premium feeling. If the image includes icons, labels, annotation lines, feature callouts, status indicators, comparison modules, or repeated visual elements, describe the exact count, arrangement, position, state, and meaning of each one. Do not copy brand names, logos, prices, or unrelated text. End with one prompt-ready paragraph that can guide a new product image with the same visual structure.
```

## 3. Poster and Layout Reverse Prompt

```text
Analyze this poster or commercial layout with maximum structural precision. Describe the visual hierarchy, headline placement, product or subject placement, text blocks, icons, labels, arrows, information modules, grid structure, spacing, background treatment, color palette, and overall advertising style. For every visible module, describe its exact position, size relationship, number of items, arrangement, state, and visual meaning. Separate visual structure from specific written content. End with one prompt-ready paragraph focused on layout and commercial visual direction.
```

## 4. Photography and Style Reverse Prompt

```text
Analyze this image as a photography and visual-style reference with maximum visible-detail precision. Describe the camera distance, lens feeling, depth of field, perspective, lighting setup, shadow quality, color grading, mood, styling, texture realism, retouching level, and overall photographic language. Also describe all visible props, repeated elements, subject-object relationships, foreground/midground/background details, and any visual structures that affect the final image. End with one concise prompt-ready paragraph using professional photography vocabulary.
```

## 5. Detail Page Reference Reverse Prompt

```text
Analyze this e-commerce detail-page reference image with maximum structural detail. Describe the section purpose, subject placement, product scale, layout structure, headline position, text area distribution, icon or callout usage, information modules, bottom panels, charts, status indicators, legends, segmented bars, dots, numeric ranges, product-scene relationship, background, lighting, color system, spacing, and commercial design style. For every infographic or UI-like module, describe how many rows, columns, icons, dots, segments, labels, and what each visual state means. Focus on the reusable page framework and visual method, not the exact product, brand, price, or copy. End with one prompt-ready paragraph that preserves the same visual structure.
```

## 6. Image-to-Image Style Extraction

```text
Analyze the reference image and extract only the reusable visual DNA: composition, camera angle, lighting, color palette, background style, material feeling, atmosphere, layout rhythm, commercial quality, and all visible structural details that should be preserved. For repeated objects, icons, labels, panels, indicators, or comparison elements, describe the exact count, arrangement, state, and meaning. Do not describe irrelevant objects that should not appear in the new image. End with a concise style-transfer paragraph.
```

## 7. Required Analysis Checklist

When reverse-prompting a reference image, check these points:

- `main subject`
- `subject position and scale`
- `composition type`
- `layout structure`
- `foreground, midground, background relationship`
- `camera angle and lens feeling`
- `lighting direction and shadow quality`
- `color palette and mood`
- `background and scene details`
- `materials and textures`
- `props and supporting elements`
- `typography and information hierarchy if present`
- `number of icons, labels, rows, columns, panels, and indicator states`
- `meaning of each infographic state, such as dots, bars, levels, percentages, or comparison marks`
- `bottom information panel structure if present`
- `commercial style and finish`
- `visible elements that must not be missed`
- `exact count of repeated elements, icons, labels, dots, bars, panels, props, and modules`
- `position and arrangement of every important visual element`
- `state and meaning of each visual indicator or comparison element`
- `icon visual style, stroke weight, shape language, internal symbol, and label relationship`
- `typography style, font weight, case, texture, edge treatment, distress level, spacing, and readability`

## 8. Output Rule

- End with one prompt-ready paragraph.
- Keep the output visual and reusable.
- Do not include `--ar` or model-specific command flags unless explicitly needed.
- Do not copy brand names, logos, prices, copyrighted characters, or exact image text unless the user explicitly asks to preserve text.
- Do not deposit specific image text into the knowledge base; deposit only reusable structure, such as headline position, icon column, status panel, or indicator scale.
- If the final prompt is in English, translate every important visual structure from the analysis into English.
- Core check: `If someone only reads the final prompt, can they imagine the same image structure as the reference?`
- Detail check: `Have all counts, positions, states, and meanings of visible modules been described?`
- Icon check: `Have the icon style, line weight, outer shape, internal symbol, and label relationship been described?`
- Typography check: `Have the font style, weight, case, texture, edge treatment, spacing, and readability been described?`

## Placement Rules

- Store reverse-prompt templates here.
- Store finished reusable visual phrase blocks in `视觉提示词知识库/视觉词块`.
- Store global model and process rules in `视觉提示词知识库/规则与规格`.
<!-- openclaw:wiki:generated:end -->

## Related
<!-- openclaw:wiki:related:start -->
### Related Pages

- [视觉提示词知识库/改图词块](syntheses/archive-视觉提示词知识库-改图词块.md)
- [视觉提示词知识库/规则与规格](syntheses/视觉提示词知识库-规则与规格.md)
<!-- openclaw:wiki:related:end -->

## Metadata

```json
{
  "source": "ingestion",
  "scope": "project",
  "modality": "text",
  "fingerprint": "hb532cd97",
  "sourceHash": "h5ffa1465",
  "aliases": [
    "视觉提示词知识库-反推模板(1)",
    "视觉图像反推提示词模板"
  ],
  "ingestCount": 1,
  "lastIngestedAt": "2026-05-27T02:54:45.351Z",
  "sourceKnowledgeIds": []
}
```