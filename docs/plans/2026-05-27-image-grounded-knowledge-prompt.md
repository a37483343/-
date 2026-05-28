# Image-Grounded Knowledge Prompt Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Upgrade the studio "AI 生成提示词" flow so uploaded product images, optional user product text, and project knowledge are fused into a product context before selecting knowledge and composing image prompts.

**Architecture:** Add a focused product-context layer in `src/knowledge-base/` instead of adding more logic to `GenerationStudio.tsx`. The flow becomes: studio input -> product context builder -> knowledge retrieval/selection -> prompt composer -> review/apply UI. Canvas can later reuse the same module.

**Tech Stack:** React 19, TypeScript, Vite, existing `callLLM`, existing knowledge store/search modules, existing reference-image thumbnail utilities.

---

## Current State

- `src/components/GenerationStudio.tsx` already owns the studio image prompt UI, reference image list, text provider status, and `runKnowledgePromptComposer`.
- `src/knowledge-base/imagePromptComposer.ts` already performs text-only knowledge selection and final prompt composition.
- `src/services/llm/types.ts` already supports `LLMMessage.images`, so image-aware LLM calls can reuse existing provider plumbing.
- `src/knowledge-base/types.ts` already has optional knowledge metadata and `KnowledgeModality`, so metadata can be extended without breaking old localStorage/IndexedDB data.
- `src/knowledge-base/vectorSearchAdapter.ts` exists as a future hook, but current composer mostly relies on catalog selection plus keyword fallback.

## Target Flow

```text
reference images + optional user prompt/product text
  -> ProductContextBuilder
  -> product context JSON: product category, attributes, visual clues, user facts, task intent, retrieval hints
  -> knowledge shortlist + LLM rerank
  -> compact knowledge context
  -> final image prompt JSON
  -> review panel: recognized product, selected knowledge, final prompt, missing info
```

## Data Contract

Create `src/knowledge-base/productContext.ts`.

```ts
import type { ImageGenerationSize, LLMImageAttachment, ProviderConfig } from '../services/llm';
import type { ImagePromptComposerTaskType } from './imagePromptComposer';

export interface ProductContextCandidate {
  label: string;
  confidence: number;
  evidence: string[];
}

export interface ProductContext {
  canonicalProduct: string;
  productCategory: string;
  candidates: ProductContextCandidate[];
  userFacts: string[];
  visualAttributes: string[];
  inferredUseCases: string[];
  taskIntent: string;
  retrievalHints: string[];
  uncertainty: string[];
  confidence: number;
}

export interface BuildProductContextInput {
  projectId?: string;
  userPrompt: string;
  taskType: ImagePromptComposerTaskType;
  aspectRatio?: string;
  imageSize?: ImageGenerationSize;
  referenceImages?: LLMImageAttachment[];
  provider: ProviderConfig;
  signal?: AbortSignal;
}
```

Rules:

- User-provided facts outrank knowledge facts.
- Knowledge facts outrank image recognition.
- Image recognition outranks model guesses.
- Guesses must be represented as uncertainty, not as hard facts.
- If no image is supplied, still build a context from user text.

## Task 1: Add Product Context Builder

**Files:**

- Create: `src/knowledge-base/productContext.ts`
- Modify only if needed: `src/services/llm/types.ts`

**Steps:**

1. Add `ProductContext` types and `buildProductContext`.
2. Use `callLLM` with `messages[0].images` when `referenceImages.length > 0`.
3. Request strict JSON output with fields from the contract above.
4. Parse defensively using the same `stripCodeFence` / JSON extraction pattern as `imagePromptComposer.ts`.
5. Add fallback context when the vision call fails:
   - `canonicalProduct`: empty string
   - `taskIntent`: user prompt
   - `retrievalHints`: tokenized user prompt + task type + aspect ratio
   - `uncertainty`: include the failure reason
6. Do not block prompt generation if product recognition fails.

Suggested system behavior:

```text
识别上传图片中的主要商品/主体。优先提取可用于商业视觉海报提示词和知识库检索的信息。
不要编造品牌、型号、材质、功效或参数。用户明确提供的信息优先。
只输出 JSON。
```

## Task 2: Extend Image Prompt Composer Input

**Files:**

- Modify: `src/knowledge-base/imagePromptComposer.ts`

**Steps:**

1. Extend `ImagePromptComposerStage`:
   - `analyzing`
   - `retrieving`
   - `screening`
   - `composing`
   - `waiting`
2. Extend `ComposeImagePromptInput`:

```ts
referenceImages?: LLMImageAttachment[];
productContextOverride?: ProductContext;
```

3. Extend `ComposeImagePromptResult`:

```ts
productContext?: ProductContext;
```

4. In `composeImagePromptWithKnowledge`, run:

```ts
input.onStage?.('analyzing');
const productContext = input.productContextOverride ?? await buildProductContext(...);
```

5. Keep cancellation behavior by checking `signal.aborted` before and after the product-context call.

## Task 3: Make Knowledge Retrieval Product-Aware

**Files:**

- Modify: `src/knowledge-base/imagePromptComposer.ts`
- Optional later: `src/knowledge-base/knowledgeSearch.ts`

**Steps:**

1. Replace `buildRetrievalKeyword(input)` with `buildRetrievalKeyword(input, productContext)`.
2. Include:
   - user prompt
   - canonical product
   - product category
   - visual attributes
   - inferred use cases
   - retrieval hints
   - aspect ratio / image size
3. Update `buildKnowledgeSelectionMessages` so the LLM selector sees product context before the catalog.
4. Require the selector to classify selected knowledge into roles:
   - `product-fact`
   - `brand-rule`
   - `visual-style`
   - `prompt-template`
   - `avoid-rule`
   - `example-case`
5. Keep `maxSources` at 3 for MVP, but internally allow protected rules:
   - include up to 2 normal sources
   - include 1 avoid-rule/brand-rule if strongly matched
6. If no strong product match exists, return zero knowledge sources rather than forcing generic material.

## Task 4: Improve Final Prompt Composition

**Files:**

- Modify: `src/knowledge-base/imagePromptComposer.ts`

**Steps:**

1. Update `buildComposerMessages(input, knowledgeContext, productContext)`.
2. Require final JSON to include:

```json
{
  "structuredBrief": "...",
  "finalPrompt": "...",
  "negativePrompt": "...",
  "missingInfo": ["..."]
}
```

3. Add composer rules:
   - use product context as the primary subject definition
   - use selected knowledge as constraints and enrichment
   - do not invent brand/model/specifications
   - if image recognition is uncertain, phrase prompt around visible features
   - for commercial poster tasks, include product hero composition, scene, lighting, material, scale, typography constraints, clean background, and negative prompt

## Task 5: Wire Studio Reference Images Into Composer

**Files:**

- Modify: `src/components/GenerationStudio.tsx`

**Steps:**

1. In `runKnowledgePromptComposer`, allow running when either:
   - `imagePrompt.trim()` exists, or
   - `referenceImages.length > 0`
2. If prompt is empty but images exist, use a default task:

```ts
const prompt = imagePrompt.trim() || '根据参考图生成产品商业视觉海报提示词';
```

3. Read images with existing `readAssistantReferenceImages(referenceImages)`.
4. Pass `referenceImages: requestImages` into `composeImagePromptWithKnowledge`.
5. On image read failure, show the existing toast style and stop.
6. Update disabled states and button titles near the `studio-knowledge-generate-button`.

## Task 6: Add Product Recognition UI In Review

**Files:**

- Modify: `src/components/GenerationStudio.tsx`
- Modify: app stylesheet used by studio components

**Steps:**

1. Update `knowledgePromptStageLabel`:
   - `analyzing`: `识别产品信息`
2. In the result card, change success text to include recognized product:

```text
已识别：沙发 / 家居家具；检索 25 条目录，选中 3 条资料。
```

3. In the review modal, add a compact "AI 已理解" block:
   - product
   - category
   - visual attributes
   - task intent
   - uncertainty
4. Keep the first version read-only.
5. Add a second-stage edit action later:
   - "修正识别"
   - user edits product/category/attributes
   - rerun retrieval using `productContextOverride`

## Task 7: Optional Knowledge Metadata Enhancement

**Files:**

- Modify: `src/knowledge-base/types.ts`
- Modify later as needed: ingestion/classifier files

**Steps:**

1. Add optional metadata fields only:

```ts
productNames?: string[];
productCategories?: string[];
visualRoles?: Array<'product-fact' | 'brand-rule' | 'visual-style' | 'prompt-template' | 'avoid-rule' | 'example-case'>;
usageContexts?: string[];
```

2. Do not migrate existing records.
3. Existing records remain valid because all fields are optional.
4. Use these fields only as scoring bonuses when present.

## Task 8: Verification

**Commands:**

```powershell
.\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit
npm run dev
```

Manual checks:

1. Text only: prompt `生成产品商业视觉海报`, no images. Expected: old behavior still works, no crash.
2. Image only: upload sofa image, leave prompt blank, click `AI 生成提示词`. Expected: product context identifies sofa or records uncertainty; prompt still generated.
3. Image + text: upload sofa image, prompt `生成高端家居竖版商业海报`. Expected: retrieval favors sofa/home/furniture/visual poster material.
4. Wrong recognition: upload ambiguous chair/sofa image. Expected: uncertainty shown, no hard fake product specs.
5. Knowledge overload: many knowledge records present. Expected: selected source count remains small and reasons are visible.
6. Non-vision model: if model cannot accept images, expected fallback error/uncertainty and text-only generation path.

## Acceptance Criteria

- Users can generate an image prompt with only product image(s) plus a broad intent.
- The system displays what product it believes the image contains.
- Knowledge selection uses recognized product/category/attributes, not only the raw user prompt.
- The final prompt does not invent factual brand/product details.
- Existing text-only knowledge prompt generation remains compatible.
- No change touches the old director/storyboard path.
- TypeScript check passes.
