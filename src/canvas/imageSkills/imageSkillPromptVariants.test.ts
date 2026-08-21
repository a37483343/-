import { describe, expect, it } from 'vitest';
import { createDefaultImageSkillConfig, resolveImageSkill } from './imageSkillRegistry';
import {
  buildImageSkillAssistantRequest,
  buildPromptVariantRequest,
  completeImageSkillPromptVariants,
  createImageSkillQuickReplyGroupsFromValues,
  createFreePromptVariants,
  createFallbackPromptVariants,
  createImageSkillAssistantFallbackVariants,
  filterImageSkillQuickReplyGroupsBySkill,
  isImageSkillContinuationConfirmation,
  isImageSkillVisibleFactsContinuationRequest,
  parseNaturalNeedsInputMetadata,
  parsePromptVariants,
  parseImageSkillAssistantResponse,
  normalizeImageSkillQuickReplies,
} from './imageSkillPromptVariants';
import {
  anchorImageSkillVariantsToReference,
  imageSkillVariantsMatchReferenceFindings,
} from './imageSkillExecutionSpec';

describe('imageSkillPromptVariants', () => {
  it('creates ten Skill-faithful local fallback plans without fixed visual directions', () => {
    const variants = createFallbackPromptVariants(
      createDefaultImageSkillConfig('product-scene', '保留包装，放入森林场景'),
    );

    expect(variants).toHaveLength(10);
    variants.splice(3);
    expect(variants.map((variant) => variant.title)).toEqual(['忠实执行 01', '忠实执行 02', '忠实执行 03']);
    expect(variants.every((variant) => variant.selected)).toBe(true);
    expect(variants.every((variant) => variant.prompt.includes('保留包装'))).toBe(true);
    expect(variants.every((variant) => variant.prompt.includes('严格按照 Skill 原文'))).toBe(true);
    expect(variants.some((variant) => variant.prompt.includes('夜景质感'))).toBe(false);
  });

  it('parses structured model output and falls back when the response is invalid', () => {
    const fallback = createFallbackPromptVariants(createDefaultImageSkillConfig('product-scene', '森林场景'));
    const parsed = parsePromptVariants(JSON.stringify({
      prompts: [
        { title: '方向 A', description: '说明 A', prompt: '完整 Prompt A' },
        { title: '方向 B', description: '说明 B', prompt: '完整 Prompt B' },
        { title: '方向 C', description: '说明 C', prompt: '完整 Prompt C' },
      ],
    }), fallback);

    expect(parsed.map((variant) => variant.prompt)).toEqual(['完整 Prompt A', '完整 Prompt B', '完整 Prompt C']);
    expect(parsePromptVariants('not json', fallback)).toBe(fallback);
  });

  it('preserves the authored page prompt alongside structured execution metadata', () => {
    const fallback = createFallbackPromptVariants(createDefaultImageSkillConfig('product-scene', '测试商品'));
    const [variant] = parsePromptVariants(JSON.stringify({
      prompts: [{
        title: '中文封面',
        prompt: '完整逐屏提示词：灰蓝色吸管杯位于画面右侧，左侧显示中文标题。',
        execution: {
          subjectFacts: ['灰蓝色带手柄吸管杯'],
          headline: '这杯子真的太能装',
          composition: '产品位于右侧，标题位于左侧',
          preservationRules: ['保持杯体、杯盖、吸管和手柄结构'],
          negativeConstraints: ['不要添加不存在的品牌标识'],
        },
      }],
    }), fallback);

    expect(variant.executionSpec).toMatchObject({
      headline: '这杯子真的太能装',
      composition: '产品位于右侧，标题位于左侧',
    });
    expect(variant.prompt).toBe('完整逐屏提示词：灰蓝色吸管杯位于画面右侧，左侧显示中文标题。');
    expect(variant.prompt).not.toContain('Visible subject facts:');
  });

  it('keeps execution-only legacy responses readable without changing new prompt precedence', () => {
    const fallback = createFallbackPromptVariants(createDefaultImageSkillConfig('product-scene', '测试商品'));
    const [variant] = parsePromptVariants(JSON.stringify({
      prompts: [{
        title: '旧版方案',
        execution: {
          subjectFacts: ['灰蓝色带手柄吸管杯'],
          preservationRules: ['保持杯体结构'],
        },
      }],
    }), fallback);

    expect(variant.prompt).toContain('Visible subject facts:');
    expect(variant.prompt).toContain('Preservation rules:');
  });

  it('anchors every page to the same recognized product identity', () => {
    const findings = ['灰蓝色杯体', '带手柄、杯盖和吸管'];
    const variants = anchorImageSkillVariantsToReference([
      {
        id: 'page-1',
        title: '第1屏',
        prompt: 'old prompt',
        selected: true,
        executionSpec: {
          subjectFacts: ['示例鞋子'],
          headline: '大容量通勤杯',
          preservationRules: ['保持鞋底结构'],
        },
      },
      {
        id: 'page-2',
        title: '第2屏',
        prompt: 'old prompt 2',
        selected: true,
        executionSpec: { composition: '产品居中' },
      },
    ], findings);

    expect(imageSkillVariantsMatchReferenceFindings(variants, findings)).toBe(true);
    expect(variants.map((variant) => variant.executionSpec?.subjectFacts)).toEqual([findings, findings]);
    expect(variants.map((variant) => variant.prompt)).toEqual(['old prompt', 'old prompt 2']);
    expect(variants[0].executionSpec?.preservationRules).toEqual([
      expect.stringContaining('sole product identity source'),
    ]);
  });

  it('asks the model for self-contained numbered prompts without requiring JSON', () => {
    const draft = createDefaultImageSkillConfig('product-scene', '森林场景');
    const request = buildPromptVariantRequest(resolveImageSkill(draft.skillId), draft);

    expect(request).toContain('只可在 Skill 明确允许的自由度内形成差异');
    expect(request).toContain('每个方案必须自包含');
    expect(request).toContain('complete, self-contained image-generation prompt');
    expect(request).toContain('JSON is not required');
    expect(request).toContain('第1屏 | 页面标题');
    expect(request).toContain('提示词：');
    expect(request).toContain('参考图是当前主体身份的唯一来源');
    expect(request).toContain('森林场景');
    expect(request).toContain('Skill 原文是最高优先级');
  });

  it('keeps clarification choices grounded in the active Skill instead of generic fallbacks', () => {
    const draft = createDefaultImageSkillConfig('product-scene', '测试商品');
    const request = buildImageSkillAssistantRequest(
      resolveImageSkill(draft.skillId),
      draft,
      1,
    );

    expect(request).toContain('Infer every fact that is reliably visible in the reference image automatically');
    expect(request).toContain('If the Skill does not require a fact, do not ask for it');
    expect(request).toContain('never invent a generic image-only, product-info, or supplement-materials choice');
    expect(request).toContain('Every choice must be traceable to a missing field, an explicit Skill rule, or an explicit operator request');
  });

  it('filters generic branches unless the active Skill explicitly declares them', () => {
    const skill = resolveImageSkill('product-scene');
    const groups = [{
      id: 'creation-basis',
      label: '请选择创作依据',
      mode: 'single' as const,
      choices: [
        { id: 'image-only', title: '仅基于图片生成', reply: '仅基于图片生成' },
        { id: 'product-info', title: '补充产品资料后生成', reply: '补充产品资料后生成' },
      ],
    }];
    const filtered = filterImageSkillQuickReplyGroupsBySkill(groups, [], skill);

    expect(filtered.groups).toEqual([]);
    expect(filtered.quickReplies).toEqual([]);
    expect(filterImageSkillQuickReplyGroupsBySkill(
      groups,
      [],
      { ...skill, instruction: skill.instruction + '；仅基于图片生成' },
    ).groups[0].choices).toHaveLength(1);
  });
  it('parses the assistant reply and prompt list together', () => {
    const fallback = createFallbackPromptVariants(createDefaultImageSkillConfig('product-scene', 'test'));
    const parsed = parseImageSkillAssistantResponse(JSON.stringify({
      reply: 'Created two directions.',
      prompts: [
        { title: 'A', prompt: 'Prompt A' },
        { title: 'B', prompt: 'Prompt B' },
      ],
    }), fallback, 2);

    expect(parsed.reply).toBe('Created two directions.');
    expect(parsed.prompts.map((variant) => variant.prompt)).toEqual(['Prompt A', 'Prompt B']);
    expect(parsed.hasCompletePrompts).toBe(true);
  });

  it('keeps execution-only legacy assistant responses usable', () => {
    const fallback = createFallbackPromptVariants(createDefaultImageSkillConfig('product-scene', 'test'));
    const parsed = parseImageSkillAssistantResponse(JSON.stringify({
      stage: 'ready',
      prompts: [{
        title: 'Page 1',
        execution: { subjectFacts: ['blue tumbler'] },
      }],
    }), fallback, 1);

    expect(parsed.prompts[0].prompt).toContain('Visible subject facts:');
    expect(parsed.hasCompletePrompts).toBe(true);
  });

  it('does not substitute local fallback plans when a JSON reply has no prompt', () => {
    const fallback = createFallbackPromptVariants(createDefaultImageSkillConfig('product-scene', 'test'));
    const parsed = parseImageSkillAssistantResponse(JSON.stringify({
      stage: 'ready',
      reply: '方案已整理。',
      prompts: [],
    }), fallback, 10);

    expect(parsed.prompts).toHaveLength(0);
    expect(parsed.hasCompletePrompts).toBe(false);
  });

  it('parses a natural-language multi-screen reply into one plan per screen', () => {
    const fallback = createFallbackPromptVariants(createDefaultImageSkillConfig('product-scene', 'test'));
    const parsed = parseImageSkillAssistantResponse([
      '已根据参考图整理完成。',
      '第1屏 | 纯白主图',
      '提示词：保持参考商品结构，纯白背景，商品居中，柔和棚拍光。',
      '第2屏 | 家庭场景',
      '提示词：保持参考商品结构，放在明亮客厅中，突出真实使用情境。',
      '第3屏 | 卖点细节',
      '提示词：保持参考商品结构，以局部特写展示材质和关键组件。',
    ].join('\n'), fallback, 10);

    expect(parsed.stage).toBe('ready');
    expect(parsed.reply).toBe('已根据参考图整理完成。');
    expect(parsed.prompts).toHaveLength(3);
    expect(parsed.prompts.map((variant) => variant.title)).toEqual([
      '纯白主图',
      '家庭场景',
      '卖点细节',
    ]);
    expect(parsed.prompts[1].prompt).toContain('明亮客厅');
    expect(parsed.outputSpec).toMatchObject({ count: 3, countSource: 'assistant' });
    expect(parsed.hasCompletePrompts).toBe(true);
  });

  it('parses one labeled natural-language prompt', () => {
    const fallback = createFallbackPromptVariants(createDefaultImageSkillConfig('product-scene', 'test'));
    const parsed = parseImageSkillAssistantResponse(
      '方案已就绪。\n提示词：商品居中，纯白背景，保留原始包装和全部可见文字。',
      fallback,
      10,
    );

    expect(parsed.prompts).toHaveLength(1);
    expect(parsed.prompts[0].prompt).toContain('商品居中');
    expect(parsed.hasCompletePrompts).toBe(true);
  });

  it('keeps a natural-language clarification as a conversation instead of a plan', () => {
    const fallback = createFallbackPromptVariants(createDefaultImageSkillConfig('product-scene', 'test'));
    const parsed = parseImageSkillAssistantResponse(
      '[NEEDS_INPUT] 请确认需要投放的平台？',
      fallback,
      10,
    );

    expect(parsed.stage).toBe('needs-input');
    expect(parsed.prompts).toHaveLength(0);
    expect(parsed.hasCompletePrompts).toBe(false);
  });

  it('does not turn numbered clarification questions into page plans', () => {
    const fallback = createFallbackPromptVariants(createDefaultImageSkillConfig('product-scene', 'test'));
    const parsed = parseImageSkillAssistantResponse([
      'from PIL import Image',
      "img=Image.open('/mnt/data/image_1.webp')",
      '[NEEDS_INPUT]',
      '图片已经识别，还需要确认：',
      '**imageSummary标题：** 合生元派星婴幼儿配方奶粉罐装参考图',
      '**imageSummary副标题：** 当前图片已确认产品包装正面信息',
      '**可确认的图片信息：**',
      '- 产品类型：婴幼儿配方奶粉罐装产品。',
      '- 包装形式：白色主体、金色顶盖。',
      '**未确认：** 净含量和官方资料。',
      '1. **目标国家/地区和电商平台是什么？**',
      '- 例如：美国 Amazon US、美国 TikTok Shop、加拿大 Shopify、日本 Rakuten 等。',
      '2. **请确认实际销售产品信息。**',
      '3. **是否已有确认版识别报告？**',
    ].join('\n'), fallback, 10);

    expect(parsed.stage).toBe('needs-input');
    expect(parsed.prompts).toHaveLength(0);
    expect(parsed.reply).toContain('目标国家/地区');
    expect(parsed.reply).not.toContain('from PIL');
    expect(parsed.reply).not.toContain('[NEEDS_INPUT]');
    expect(parsed.imageSummary).toEqual({
      title: '合生元派星婴幼儿配方奶粉罐装参考图',
      subtitle: '当前图片已确认产品包装正面信息',
    });
    expect(parsed.imageFindings).toEqual([
      '产品类型：婴幼儿配方奶粉罐装产品。',
      '包装形式：白色主体、金色顶盖。',
    ]);
    expect(parsed.missingFields).toHaveLength(3);
    expect(parsed.quickReplies).toEqual([
      '美国 Amazon US',
      '美国 TikTok Shop',
      '加拿大 Shopify',
      '日本 Rakuten',
      '按当前图片识别结果确认产品',
      '暂无官方资料，按图片可见信息继续',
    ]);
  });

  it('parses the compact recognition card from the current ecommerce report wording', () => {
    const fallback = createFallbackPromptVariants(createDefaultImageSkillConfig('product-scene', 'test'));
    const parsed = parseImageSkillAssistantResponse([
      '[NEEDS_INPUT]',
      '标题：蓝灰色带手柄吸管杯产品图',
      '副标题：用于跨境电商视觉策划师的产品外观识别参考',
      '【图片识别初步结果（基于当前图片可见信息）】',
      '- 产品类型：疑似大容量带手柄随行杯 / 保温杯类产品。',
      '- 外观颜色：蓝灰色主体，底部有浅色环形装饰。',
      '- 结构特征：圆柱杯身、侧面固定大手柄、顶部透明杯盖。',
      '- 材质外观推测：主体呈现磨砂塑料或金属混合质感。',
      '当前缺少以下必要信息，无法进入10屏视觉策划：',
      '1. 目标国家/地区：',
      '2. 目标电商平台：',
      '3. 产品确认信息（至少补充以下一项）：品牌名 / 型号 / 容量 / 材质 / 实际销售组合',
      '请补充以上信息后，我会先输出完整【识别报告】并等待确认。',
      '快速选项：选项A 美国 Amazon US | 选项B 东南亚 Shopee | 选项C 其他国家/平台（请填写）',
    ].join('\n'), fallback, 10);

    expect(parsed.stage).toBe('needs-input');
    expect(parsed.prompts).toHaveLength(0);
    expect(parsed.imageSummary).toEqual({
      title: '蓝灰色带手柄吸管杯产品图',
      subtitle: '用于跨境电商视觉策划师的产品外观识别参考',
    });
    expect(parsed.imageFindings).toEqual([
      '产品类型：疑似大容量带手柄随行杯 / 保温杯类产品。',
      '外观颜色：蓝灰色主体，底部有浅色环形装饰。',
      '结构特征：圆柱杯身、侧面固定大手柄、顶部透明杯盖。',
      '材质外观推测：主体呈现磨砂塑料或金属混合质感。',
    ]);
    expect(parsed.missingFields).toEqual([
      '目标国家/地区：',
      '目标电商平台：',
      '产品确认信息（至少补充以下一项）：品牌名 / 型号 / 容量 / 材质 / 实际销售组合',
    ]);
    expect(parsed.quickReplies).toEqual([
      'A · 美国 Amazon US',
      'B · 东南亚 Shopee',
      'C · 其他国家/平台（请填写）',
    ]);
  });

  it('prefers multiline A B C actions over example parameter values', () => {
    const parsed = parseNaturalNeedsInputMetadata([
      '2. 材质：',
      '- 例如：不锈钢、塑料、其他',
      '3. 销售组合：',
      '- 是否包含吸管、备用杯盖、清洁刷等配件？',
      '',
      '快捷选项：',
      'A | 补充容量、材质、配件信息后继续',
      'B | 仅确认外观信息，参数全部标记待确认后继续',
      'C | 提供完整产品资料后执行',
    ].join('\n'));

    expect(parsed.quickReplies).toEqual([
      'A · 补充容量、材质、配件信息后继续',
      'B · 仅确认外观信息，参数全部标记待确认后继续',
      'C · 提供完整产品资料后执行',
    ]);
  });

  it('pairs separated A B C labels with their action text', () => {
    const parsed = parseNaturalNeedsInputMetadata(
      '快捷选项：选项A | 继续执行9屏基础还原 | 选项B | 上传高清标签稿后再执行 | 选项C | 上传工艺资料后执行工艺增强版',
    );

    expect(parsed.quickReplies).toEqual([
      'A · 继续执行9屏基础还原',
      'B · 上传高清标签稿后再执行',
      'C · 上传工艺资料后执行工艺增强版',
    ]);
  });

  it('groups multiline A/B answer bundles instead of exposing every detail as a button', () => {
    const values = [
      'A',
      '女童真人试穿',
      '年龄6-8岁',
      '保留商品全部结构细节',
      'B',
      '女童真人试穿',
      '年龄3-5岁',
      '突出可爱自然风格',
    ];
    const groups = createImageSkillQuickReplyGroupsFromValues(values);

    expect(groups).toHaveLength(1);
    expect(groups[0].choices).toHaveLength(2);
    expect(groups[0].choices[0]).toMatchObject({
      key: 'A',
      title: '女童真人试穿',
      summary: '年龄6-8岁 · 保留商品全部结构细节',
    });
    expect(groups[0].choices[0].reply).toContain('年龄6-8岁');
    expect(normalizeImageSkillQuickReplies(values)).toEqual([
      'A · 女童真人试穿；年龄6-8岁；保留商品全部结构细节',
      'B · 女童真人试穿；年龄3-5岁；突出可爱自然风格',
    ]);

    const parsed = parseNaturalNeedsInputMetadata([
      '当前缺少以下必要信息：',
      '1. 儿童模特方案',
      '快捷选项：',
      ...values,
    ].join('\n'));
    expect(parsed.quickReplyGroups[0].choices).toHaveLength(2);
    expect(parsed.quickReplies).toEqual([
      'A · 女童真人试穿；年龄6-8岁；保留商品全部结构细节',
      'B · 女童真人试穿；年龄3-5岁；突出可爱自然风格',
    ]);
  });

  it('preserves every Skill-defined legacy choice without an A/B or six-choice cap', () => {
    const values = Array.from({ length: 8 }, (_, index) => [
      String.fromCharCode(65 + index),
      `Skill方案 ${index + 1}`,
      `对应事实 ${index + 1}`,
    ]).flat();

    const groups = createImageSkillQuickReplyGroupsFromValues(values);

    expect(groups).toHaveLength(1);
    expect(groups[0].choices).toHaveLength(8);
    expect(normalizeImageSkillQuickReplies(values)).toHaveLength(8);
  });

  it('keeps structured quick reply groups in the assistant response', () => {
    const fallback = createFallbackPromptVariants(createDefaultImageSkillConfig('product-scene', 'test'));
    const parsed = parseImageSkillAssistantResponse(JSON.stringify({
      stage: 'needs-input',
      reply: '请选择一套儿童模特方案。',
      missingFields: ['儿童模特方案'],
      quickReplyGroups: [{
        id: 'model-choice',
        questionId: 'child-model',
        label: '儿童模特方案',
        mode: 'single',
        choices: [
          {
            id: 'A',
            key: 'A',
            title: '女童真人试穿',
            facts: { 年龄: '6-8岁', 方向: '保留商品全部结构细节' },
            reply: '选择 A：女童真人试穿，年龄 6-8 岁，保留商品全部结构细节',
          },
          {
            id: 'B',
            key: 'B',
            title: '女童真人试穿',
            summary: '年龄 3-5 岁 · 突出可爱自然风格',
            reply: '选择 B：女童真人试穿，年龄 3-5 岁，突出可爱自然风格',
          },
        ],
      }],
      prompts: [],
    }), fallback, 3);

    expect(parsed.quickReplyGroups).toHaveLength(1);
    expect(parsed.quickReplyGroups[0].choices.map((choice) => choice.key)).toEqual(['A', 'B']);
    expect(parsed.quickReplies).toEqual([
      '选择 A：女童真人试穿，年龄 6-8 岁，保留商品全部结构细节',
      '选择 B：女童真人试穿，年龄 3-5 岁，突出可爱自然风格',
    ]);
  });

  it('keeps a Skill-defined group with one choice', () => {
    const fallback = createFallbackPromptVariants(createDefaultImageSkillConfig('product-scene', 'test'));
    const parsed = parseImageSkillAssistantResponse(JSON.stringify({
      stage: 'needs-input',
      reply: '请按 Skill 要求确认唯一个方案。',
      missingFields: ['方案'],
      quickReplyGroups: [{
        id: 'single-required-choice',
        label: '方案',
        mode: 'single',
        choices: [{
          id: 'required',
          title: '按当前 Skill 执行',
          reply: '按当前 Skill 执行',
        }],
      }],
      prompts: [],
    }), fallback, 3);

    expect(parsed.quickReplyGroups).toHaveLength(1);
    expect(parsed.quickReplyGroups[0].choices).toHaveLength(1);
    expect(parsed.quickReplies).toEqual(['按当前 Skill 执行']);
  });

  it('keeps numbered questions in the conversation when the model omits the marker', () => {
    const fallback = createFallbackPromptVariants(createDefaultImageSkillConfig('product-scene', 'test'));
    const parsed = parseImageSkillAssistantResponse([
      '图片已识别，请补充以下信息：',
      '1. 目标平台是什么？',
      '2. 是否需要保留包装上的全部文字？',
    ].join('\n'), fallback, 10);

    expect(parsed.stage).toBe('needs-input');
    expect(parsed.prompts).toHaveLength(0);
    expect(parsed.reply).toContain('目标平台');
  });

  it('keeps an unstructured model explanation in the assistant instead of failing or creating a plan', () => {
    const fallback = createFallbackPromptVariants(createDefaultImageSkillConfig('product-scene', 'test'));
    const parsed = parseImageSkillAssistantResponse(
      '图片内容已经读取，当前资料仍在等待确认，之后才能整理页面方案。',
      fallback,
      10,
    );

    expect(parsed.stage).toBe('needs-input');
    expect(parsed.prompts).toHaveLength(0);
    expect(parsed.reply).toContain('等待确认');
    expect(parsed.quickReplies).toEqual([]);
  });

  it('keeps an incomplete natural response in the assistant confirmation flow', () => {
    const fallback = createFallbackPromptVariants(createDefaultImageSkillConfig('product-scene', 'test'));
    const parsed = parseImageSkillAssistantResponse(
      '图片已经读取，但尚未形成可执行方案。请确认当前素材后继续。',
      fallback,
      10,
    );

    expect(parsed.stage).toBe('needs-input');
    expect(parsed.prompts).toHaveLength(0);
    expect(parsed.hasCompletePrompts).toBe(false);
    expect(parsed.quickReplies).toEqual([]);
  });

  it('keeps a JSON response without prompts in the assistant confirmation flow', () => {
    const fallback = createFallbackPromptVariants(createDefaultImageSkillConfig('product-scene', 'test'));
    const parsed = parseImageSkillAssistantResponse(JSON.stringify({
      stage: 'ready',
      reply: '请先确认当前商品信息。',
      missingFields: ['商品信息'],
      quickReplies: ['确认当前商品'],
      prompts: [],
    }), fallback, 10);

    expect(parsed.stage).toBe('needs-input');
    expect(parsed.prompts).toHaveLength(0);
    expect(parsed.quickReplies).toEqual(['确认当前商品']);
  });

  it('normalizes separated labels in structured quick replies without changing ordinary replies', () => {
    const fallback = createFallbackPromptVariants(createDefaultImageSkillConfig('product-scene', 'test'));
    const parsed = parseImageSkillAssistantResponse(JSON.stringify({
      stage: 'needs-input',
      reply: '请选择下一步。',
      missingFields: ['执行方式'],
      quickReplies: [
        '选项A',
        '继续执行9屏基础还原',
        '选项B',
        '上传高清标签稿后再执行',
        '选项C',
        '上传工艺资料后执行工艺增强版',
      ],
      prompts: [],
    }), fallback, 10);

    expect(parsed.quickReplies).toEqual([
      'A · 继续执行9屏基础还原',
      'B · 上传高清标签稿后再执行',
      'C · 上传工艺资料后执行工艺增强版',
    ]);

    const ordinary = parseImageSkillAssistantResponse(JSON.stringify({
      stage: 'needs-input',
      reply: '请选择平台。',
      missingFields: ['目标平台'],
      quickReplies: ['Amazon', 'TikTok Shop'],
      prompts: [],
    }), fallback, 10);

    expect(ordinary.quickReplies).toEqual(['Amazon', 'TikTok Shop']);
  });

  it('forbids paginating a resolved Skill sequence', () => {
    const skill = {
      ...resolveImageSkill('product-scene'),
      instruction: '完整输出10屏跨境电商主图。',
    };
    const draft = createDefaultImageSkillConfig(skill.id, 'Amazon US');
    const request = buildImageSkillAssistantRequest(skill, draft, 1, 10, {
      mode: 'sequence',
      unitLabel: '屏',
      count: 10,
      countSource: 'skill',
    });

    expect(request).toContain('Never paginate a sequence');
    expect(request).toContain('ask whether to continue');
    expect(request).toContain('return exactly 10 prompts');
    expect(request).toContain('sole task and creative authority');
    expect(request).toContain('[ACTIVE SKILL — VERBATIM, HIGHEST PRIORITY]');
    expect(request).toContain(skill.instruction);
    expect(request).toContain('Do not invent requirements');
  });

  it('does not send a stale count of two when the application has not read a count from the Skill', () => {
    const skill = {
      ...resolveImageSkill('product-scene'),
      instruction: '严格按照本 Skill 的完整流程输出全部页面，不得省略。',
    };
    const draft = createDefaultImageSkillConfig(skill.id, '日本 Amazon');
    const request = buildImageSkillAssistantRequest(skill, draft, 1, 2, {
      mode: 'sequence',
      unitLabel: '屏',
      count: 2,
      countSource: 'assistant',
    }, false);

    expect(request).not.toContain('The required output is 2');
    expect(request).not.toContain('return exactly 2 prompts');
    expect(request).toContain('Ignore saved, default, manual, and previous plan counts');
    expect(request).toContain('Enumerate every distinct deliverable');
    expect(request).toContain('never collapse them into one generic plan');
    expect(request).toContain('the complete Skill is authoritative');
  });

  it('recognizes a model question asking permission to continue screens 3-10', () => {
    expect(isImageSkillContinuationConfirmation({
      reply: '已完成前2屏，是否继续生成3-10屏？',
      missingFields: [],
      quickReplies: ['继续生成3-10屏'],
    })).toBe(true);
    expect(isImageSkillContinuationConfirmation({
      reply: '请选择目标平台。',
      missingFields: ['目标平台'],
      quickReplies: ['Amazon US', 'TikTok Shop'],
    })).toBe(false);
  });

  it('recognizes an operator decision to continue with visible facts without matching ordinary replies', () => {
    expect(isImageSkillVisibleFactsContinuationRequest('按当前图片可见信息继续')).toBe(true);
    expect(isImageSkillVisibleFactsContinuationRequest('按当前信息制作10屏（仅使用已确认卖点）')).toBe(true);
    expect(isImageSkillVisibleFactsContinuationRequest('暂无官方资料，按图片可见信息继续')).toBe(true);
    expect(isImageSkillVisibleFactsContinuationRequest('请继续补充目标平台')).toBe(false);
    expect(isImageSkillVisibleFactsContinuationRequest('重新识别图片')).toBe(false);
  });

  it('keeps numbered screen prompts as separate free-generation tasks', () => {
    const prompts = Array.from({ length: 10 }, (_, index) => `第${index + 1}屏 | 页面 ${index + 1}\n完整提示词 ${index + 1}`).join('\n');
    const variants = createFreePromptVariants(prompts);

    expect(variants).toHaveLength(10);
    expect(variants.map((variant) => variant.title)).toEqual(
      Array.from({ length: 10 }, (_, index) => `页面 ${index + 1}`),
    );
    expect(variants[9].prompt).toContain('第10屏');
  });

  it('extracts Markdown screen headings as free-generation task titles', () => {
    const variants = createFreePromptVariants([
      '**第1屏 | Amazon纯白主图**',
      '提示词：产品居中，纯白背景。',
      '**第2屏 | 核心价值主视觉**',
      '提示词：展示核心卖点。',
    ].join('\n'));

    expect(variants.map((variant) => variant.title)).toEqual([
      'Amazon纯白主图',
      '核心价值主视觉',
    ]);
  });

  it('keeps blank-line paragraphs inside each numbered free-generation task', () => {
    const prompts = Array.from({ length: 10 }, (_, index) => (
      `\u7b2c${index + 1}\u5c4f | Page ${index + 1}\n\n`
      + `\u63d0\u793a\u8bcd\uff1aComplete prompt ${index + 1}\n\n`
      + `\u7ec6\u8282\uff1aKeep this paragraph in task ${index + 1}`
    )).join('\n\n');
    const variants = createFreePromptVariants(prompts);

    expect(variants).toHaveLength(10);
    expect(variants[0].prompt).toContain('Complete prompt 1');
    expect(variants[0].prompt).toContain('Keep this paragraph in task 1');
    expect(variants[9].prompt).toContain('Complete prompt 10');
  });

  it('keeps the assistant resolved sequence count with the generated plans', () => {
    const fallback = createFallbackPromptVariants(createDefaultImageSkillConfig('product-scene', 'test'));
    const prompts = Array.from({ length: 10 }, (_, index) => ({
      title: `第${index + 1}屏`,
      prompt: `Prompt ${index + 1}`,
    }));
    const parsed = parseImageSkillAssistantResponse(JSON.stringify({
      stage: 'ready',
      outputSpec: { mode: 'sequence', unitLabel: '屏', count: 10, countSource: 'skill' },
      prompts,
    }), fallback, 30);

    expect(parsed.outputSpec).toEqual({ mode: 'sequence', unitLabel: '屏', count: 10, countSource: 'skill' });
    expect(parsed.prompts).toHaveLength(10);
  });

  it('keeps all ten authored screen prompts after product identity anchoring', () => {
    const fallback = createFallbackPromptVariants(createDefaultImageSkillConfig('product-scene', 'test'));
    const prompts = Array.from({ length: 10 }, (_, index) => ({
      title: `第${index + 1}屏`,
      prompt: `第${index + 1}屏完整生图提示词，包含独立构图、文案、光线和场景要求。`,
      execution: {
        subjectFacts: ['灰蓝色带手柄吸管杯'],
        preservationRules: ['保持产品结构'],
      },
    }));
    const parsed = parseImageSkillAssistantResponse(JSON.stringify({
      stage: 'ready',
      outputSpec: { mode: 'sequence', unitLabel: '屏', count: 10, countSource: 'skill' },
      prompts,
    }), fallback, 10);
    const anchored = anchorImageSkillVariantsToReference(
      parsed.prompts,
      ['灰蓝色杯体', '带手柄、杯盖和吸管'],
    );

    expect(parsed.hasCompletePrompts).toBe(true);
    expect(anchored).toHaveLength(10);
    expect(anchored.map((variant) => variant.prompt)).toEqual(
      prompts.map((item) => item.prompt),
    );
  });

  it('writes a natural ten-screen plan to variants even when prompts mention unconfirmed facts', () => {
    const fallback = createFallbackPromptVariants(createDefaultImageSkillConfig('product-scene', 'test'));
    const response = [
      '[可执行方案]',
      ...Array.from({ length: 10 }, (_, index) => [
        `**第${index + 1}屏 | Amazon US 页面 ${index + 1}**`,
        '',
        `提示词：创建第${index + 1}屏完整商品视觉，严格还原参考图，不新增未确认容量、认证或功能事实。`,
        '',
        '---',
      ].join('\n')),
    ].join('\n');

    const parsed = parseImageSkillAssistantResponse(response, fallback, 10);

    expect(parsed.stage).toBe('ready');
    expect(parsed.hasCompletePrompts).toBe(true);
    expect(parsed.prompts).toHaveLength(10);
    expect(parsed.prompts[0].title).toBe('Amazon US 页面 1');
    expect(parsed.prompts[0].prompt).toContain('不新增未确认容量');
    expect(parsed.prompts[0].prompt).not.toContain('---');
  });

  it('builds ten separate fallback plans from numbered Skill screens', () => {
    const baseSkill = resolveImageSkill('product-scene');
    const skill = {
      ...baseSkill,
      title: '跨境电商视觉策划师',
      instruction: Array.from({ length: 10 }, (_, index) => (
        `第${index + 1}屏 | 页面主题 ${index + 1}\n提示词：只生成第${index + 1}屏的完整画面。`
      )).join('\n\n'),
    };
    const draft = createDefaultImageSkillConfig(skill.id, 'Amazon US');
    const variants = createImageSkillAssistantFallbackVariants(skill, draft, '', 10);

    expect(variants).toHaveLength(10);
    expect(variants[0].title).toContain('第1屏');
    expect(variants[9].title).toContain('第10屏');
    expect(variants[9].prompt).toContain('只生成第10屏');
    expect(variants[9].prompt).not.toContain('只生成第1屏');
  });

  it('fills a partial model response to the exact Skill count', () => {
    const fallback = Array.from({ length: 10 }, (_, index) => ({
      id: `fallback-${index + 1}`,
      title: `第${index + 1}屏`,
      prompt: `Fallback ${index + 1}`,
      selected: true,
    }));
    const primary = fallback.slice(0, 2).map((variant, index) => ({
      ...variant,
      id: `model-${index + 1}`,
      prompt: `Model ${index + 1}`,
    }));
    const completed = completeImageSkillPromptVariants(primary, fallback, 10);

    expect(completed).toHaveLength(10);
    expect(completed[0].prompt).toBe('Model 1');
    expect(completed[1].prompt).toBe('Model 2');
    expect(completed[9].prompt).toBe('Fallback 10');
  });

  it('merges model pages 3-4 by screen number without replacing existing pages 1-2', () => {
    const variants = (prefix: string, from: number, to: number) => Array.from(
      { length: to - from + 1 },
      (_, index) => {
        const number = from + index;
        return {
          id: `${prefix}-${number}`,
          title: `第${number}屏 | 页面 ${number}`,
          prompt: `${prefix} ${number}`,
          selected: true,
        };
      },
    );
    const completed = completeImageSkillPromptVariants(
      variants('model', 3, 4),
      variants('fallback', 1, 10),
      10,
      variants('existing', 1, 2),
    );

    expect(completed).toHaveLength(10);
    expect(completed.map((variant) => variant.prompt)).toEqual([
      'existing 1',
      'existing 2',
      'model 3',
      'model 4',
      'fallback 5',
      'fallback 6',
      'fallback 7',
      'fallback 8',
      'fallback 9',
      'fallback 10',
    ]);
  });

  it('keeps plans hidden while the assistant needs more input', () => {
    const fallback = createFallbackPromptVariants(createDefaultImageSkillConfig('product-scene', 'test'));
    const parsed = parseImageSkillAssistantResponse(JSON.stringify({
      stage: 'needs-input',
      reply: 'Where will this image be used?',
      imageFindings: ['White footwear product'],
      imageSummary: { title: 'White footwear', subtitle: 'Product reference' },
      missingFields: ['target channel'],
      quickReplies: ['Amazon', 'TikTok Shop'],
      prompts: [],
    }), fallback, 3);

    expect(parsed.stage).toBe('needs-input');
    expect(parsed.prompts).toEqual([]);
    expect(parsed.imageFindings).toEqual(['White footwear product']);
    expect(parsed.imageSummary).toEqual({ title: 'White footwear', subtitle: 'Product reference' });
    expect(parsed.missingFields).toEqual(['target channel']);
    expect(parsed.quickReplies).toEqual(['Amazon', 'TikTok Shop']);
  });

});
