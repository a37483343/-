---
id: project-context-1779850485359-2578796d95992
type: workflow-template
title: "视觉提示词规则与流程规范"
createdAt: 2026-05-27T02:54:45.359Z
updatedAt: 2026-05-27T04:04:57.436Z
tags: ["project-context","prompt","style","rule","upload","md","视觉提示词","工作流","规则规范","参考图","反推提示词","电商海报","图像生成","ai-classified","domain:ecommerce-image","category:prompt-workflow"]
relatedNodeIds: []
---
# 视觉提示词规则与流程规范
> 整理视觉提示词知识库结构、检索流程、提示词顺序、尺寸质量、参考图和反推规则，适用于商业图像生成。
---
pageType: synthesis
id: synthesis.视觉提示词知识库-规则与规格
title: 视觉提示词知识库/规则与规格
sourceIds:
 - consolidation:visual-prompt-wiki-2026-05-17
claims:
 - id: visual-prompt-wiki-rules-specs-refined
 text: 视觉提示词知识库「规则与规格」收口为稳定流程原则，不堆叠临时补丁规则。
 status: active
 confidence: 0.9
 evidence:
 - sourceId: consolidation:visual-prompt-wiki-2026-05-17
 path: wiki consolidation
 lines: 2026-05-17 rule consolidation
 weight: 1
 note: 将参考图、反推、沉淀等补丁式规则合并为少量稳定原则。
 updatedAt: 2026-05-17
 updatedAt: 2026-05-17
contradictions: []
questions: []
confidence: 0.9
status: active
updatedAt: 2026-05-17T08:59:00.000Z
---

# 视觉提示词知识库/规则与规格

## Notes
<!-- openclaw:human:start -->
<!-- openclaw:human:end -->

## Summary
<!-- openclaw:wiki:generated:start -->
# Rules and Specifications

> Stable workflow principles for image generation, image editing, reverse prompting, prompt writing, reference handling, text rendering, and knowledge-base recording. Do not append small patch rules repeatedly; merge new lessons into the nearest existing principle.

## 1. Knowledge Base Structure

The visual prompt knowledge base uses three main pages:

- `Visual Phrase Blocks` → reusable prompt phrases for image generation, e-commerce poster layout, typography, information modules, scene language, and image-editing controls
- `Reverse Prompt Templates` → reference-image analysis templates and reverse-prompt checklists
- `Rules and Specifications` → model, size, quality, process, reference handling, and recording rules

Rules:

- Do not create new top-level modules by source, industry, quality label, platform, page type, or temporary origin.
- Treat carousel main images, Amazon A+ images, detail pages, Taobao detail pages, marketplace modules, and similar commercial page formats as e-commerce poster variants, not separate categories.
- Store the reusable visual mechanism instead: poster structure, information hierarchy, comparison module, specification band, product hero layout, icon callout, scene proof, or series consistency.

## 2. Recording Language and Content Boundaries

- Record reusable phrase blocks and templates in English by default.
- Translate into Chinese only when the user asks for a Chinese explanation.
- Do not store full finished prompts.
- Do not store long project reviews.
- Do not store exact image text, exact numeric values, brand names, prices, or product-specific one-off details.
- Store reusable visual structure, visual method, typography effect, layout logic, lighting method, material expression, or editing control instead.

## 3. Visual Task Workflow

Standard flow:

```text
Understand the request → Vector search the knowledge base → Read relevant phrase blocks → Write the prompt → Generate / edit / reverse → Review the result → Deposit transferable reusable phrases if useful
```

Mandatory principles:

- Run knowledge-base/vector search before serious image generation, image editing, reverse prompting, or prompt optimization.
- Use only relevant phrase blocks; do not overload the prompt with decorative words.
- The final prompt must clearly describe the image structure, not only mood or style.
- After completion, run the phrase-deposit closing check when reusable content appears.

## 4. Prompt Writing Structure

Recommended prompt order:

```text
Main subject + scene + composition + camera angle + lighting + color mood + material/texture + style + image quality + constraints
```

For commercial images:

```text
Subject + commercial purpose + layout/composition + lighting + material + product/portrait treatment + background + image quality
```

For reference-based generation:

```text
New subject + reference composition + reference layout structure + reference camera angle + reference lighting + reference mood + required changes + constraints
```

## 5. Model, Size, and Quality Rules

- Use the image model specified by the active tool or skill.
- Choose size based on final use; infer aspect ratio if the user does not provide one.
- Detail page sections usually need vertical or long-form composition.
- Poster, product-page, marketplace, and key visual images usually need portrait, square, or long-form composition according to final placement; do not turn platform names into knowledge-base categories.
- Product catalog images usually need square or clean centered framing.
- Do not invent model-specific flags unless the active tool supports them.
- Use high-quality mode for final commercial images and draft mode only for exploration.
- Prioritize clear subject, clean composition, realistic lighting, and commercial finish.
- Do not sacrifice product fidelity for decorative style.

## 6. Reference and Reverse-Prompt Rules

A reference image can provide:

- composition and layout structure
- camera angle and lens feeling
- lighting and shadow quality
- color palette and atmosphere
- visual rhythm and commercial finish
- typography style and text hierarchy
- icon, label, chart, panel, indicator, or information-module structure
- foreground, midground, background relationships

A reference image should not automatically provide:

- exact text content unless requested
- exact numeric values
- brand names, logos, prices, or copyrighted characters
- unrelated products, irrelevant people, or incidental objects

Reverse-prompting must capture:

- exact count, position, arrangement, state, and meaning of important visible elements
- typography style, font weight, case, texture, edge treatment, spacing, and readability
- icon style, stroke weight, outer shape, internal symbol, and label relationship
- module structure, indicator states, percentage/range logic, comparison marks, and repeated elements

Core checks:

```text
If someone only reads the final prompt, can they imagine the same image structure as the reference?
Have all important counts, positions, states, meanings, typography effects, and icon details been described?
```

## 7. Product Image Rules

When a product image is provided:

- Treat it as the product identity anchor.
- Preserve the real product appearance.
- Do not over-describe the product's physical details in the prompt.
- Let the product image carry exact shape, color, logo, label, buttons, texture, and proportions.
- Use the prompt mainly to control scene, composition, lighting, camera angle, mood, and layout.
- Do not redesign the product unless requested.

## 8. Text Rendering Rules

- AI image models may not render text perfectly.
- Use short text only when necessary.
- For complex copy, foreign-language copy, or strict commercial typography, prefer a no-text image with reserved blank areas for later design.
- If text must be generated, specify exact text and require no extra characters.
- Always check spelling, duplication, and readability after generation.
- Do not deposit specific generated or reference-image text into the knowledge base; deposit reusable text layout and typography structure instead.

## 9. Image Editing Rules

- Editing prompts should state what changes and what stays unchanged.
- Use `change only...` when the edit scope must be strict.
- Preserve subject identity, geometry, framing, and lighting unless the user asks otherwise.
- For product edits, do not restyle or redesign the product.
- For text replacement, keep typography hierarchy and layout unless the user asks for redesign.

## 10. Iteration Rules

When a result is wrong, adjust only the key failure point:

- wrong subject → clarify the subject
- wrong composition → strengthen layout and position terms
- wrong camera angle → add camera/perspective terms
- weak lighting → add lighting direction and shadow terms
- weak commercial quality → add finish and retouching terms
- product distortion → reduce product description and strengthen preservation rules
- bad text → reduce generated text or reserve blank space

Do not rewrite the entire prompt blindly after every failed image.

## 11. Reusable Phrase Deposit Rules

After image generation, image editing, reverse prompting, or prompt optimization:

- Check whether transferable reusable phrase blocks appeared.
- Use transferability as the standard: if the expression can still help after changing the product, scene, or project, generalize it and save it.
- Transferable content includes composition methods, layout structures, lighting methods, material expressions, typography effects, icon/information modules, editing control phrases, reverse-check rules, and actionable stylization mechanisms.
- Do not save exact image text, exact numeric values, exact product names, brand-specific details, or one-off incidental details.
- Write phrase blocks for vector search retrieval: prefer short mechanism phrases shaped as `use case + visual mechanism + position/context + purpose`; use a few long structure blocks only when the full visual relationship is important.
- For stylization, do not save vague mood words alone, such as `premium`, `dynamic`, `futuristic`, or `high-end`; extract the operational style mechanism instead: color strategy, lighting method, material texture, lens attitude, motion language, post-processing treatment, commercial finish, or the source of visual tension.
- Prefer merging into the three existing main pages.
- Do not create duplicate modules.
- Use vector search plus local exact/near-duplicate checking before writing.
- Run wiki lint after meaningful updates.
- Report the deposit result in the final reply using one exact standard format: `词块沉淀：已检查，新增 X 条。` or `词块沉淀：已检查，已有相似词，无需新增。`.

## 12. Rule Maintenance Rules

- Do not append a new standalone rule for every small correction.
- When a new lesson appears, first merge it into the nearest existing principle.
- Rewrite the relevant section if needed, instead of stacking patch-like bullets.
- Keep rules short, stable, and operational.
- If a rule becomes too specific, generalize it or move it into the relevant phrase page.

## Placement Rules

- Store this page for process rules, model rules, quality rules, and recording rules only.
- Store reusable visual phrase blocks in `视觉提示词知识库/视觉词块`.
- Store reverse-prompt templates in `视觉提示词知识库/反推模板`.
<!-- openclaw:wiki:generated:end -->

## Related
<!-- openclaw:wiki:related:start -->
### Related Pages

- [视觉提示词知识库/反推模板](syntheses/视觉提示词知识库-反推模板.md)
- [视觉提示词知识库/改图词块](syntheses/archive-视觉提示词知识库-改图词块.md)
<!-- openclaw:wiki:related:end -->

## Metadata

```json
{
  "source": "ingestion",
  "scope": "project",
  "modality": "text",
  "fingerprint": "h4d1327aa",
  "sourceHash": "h11b66148",
  "aliases": [
    "视觉提示词知识库-规则与规格(1)",
    "视觉提示词规则与流程规范"
  ],
  "ingestCount": 1,
  "lastIngestedAt": "2026-05-27T02:54:45.325Z",
  "sourceKnowledgeIds": []
}
```