import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import {
  extractMarkdownImageSkillsFromZip,
  parseMarkdownImageSkill,
} from './imageSkillMarkdownImport';

const productSceneSkill = `---
name: 商品场景图导入测试
description: 根据商品参考图生成可直接用于运营投放的场景图。
category: ecommerce
icon: scene
default_aspect_ratio: 3:4
default_image_size: 4K
default_count: 2
reference_recommended: true
---

# 商品场景图

严格保留参考商品的外观、材质、包装文字和品牌标识，根据运营填写的画面要求生成完整商业场景图。
`;

describe('imageSkillMarkdownImport', () => {
  it('maps standard SKILL.md frontmatter and body to an image skill draft', () => {
    const candidate = parseMarkdownImageSkill(productSceneSkill, 'product-scene/SKILL.md');

    expect(candidate?.sourcePath).toBe('product-scene/SKILL.md');
    expect(candidate?.definition).toMatchObject({
      title: '商品场景图导入测试',
      category: 'ecommerce',
      icon: 'scene',
      defaultAspectRatio: '3:4',
      defaultImageSize: '4K',
      defaultCount: 2,
      referenceRecommended: true,
    });
    expect(candidate?.definition.instruction).toContain('严格保留参考商品');
  });

  it('supports a standalone skill without platform or output defaults', () => {
    const candidate = parseMarkdownImageSkill(`---
name: 电影级写实风格 Skill
description: 将文字需求整理成具有电影质感的画面提示词。
---

根据输入需求组织镜头、光线、色彩和构图要求，输出可直接复用的专业提示词，不绑定电商平台或固定图片规格。
`);

    expect(candidate?.definition).toMatchObject({
      category: 'general',
      categoryLabel: '通用 Skill',
      icon: 'skill',
      defaultOutput: 'none',
      defaultPlatform: 'none',
      defaultStylePreset: 'none',
    });
  });

  it('imports a sequence output policy for multi-screen skills', () => {
    const candidate = parseMarkdownImageSkill(`---
name: 跨境详情页策划
description: 根据商品素材生成连续的电商详情页视觉方案。
outputMode: sequence
outputUnit: 屏
outputCount: 10
countMode: fixed
maxOutputCount: 20
---

识别商品主体、卖点与品牌信息，为每一屏生成独立且可执行的画面方案。
`);

    expect(candidate?.definition.outputPolicy).toEqual({
      mode: 'sequence',
      unitLabel: '屏',
      countMode: 'fixed',
      defaultCount: 10,
      maxCount: 20,
    });
  });

  it('recursively recognizes skills in a ZIP and skips documentation markdown', async () => {
    const archive = new JSZip();
    archive.file('README.md', '# 使用说明\n\n这个文件不是 Skill。');
    archive.file('skills/product-scene/SKILL.md', productSceneSkill);
    archive.file('skills/social-cover.md', `---
name: 社媒封面导入测试
description: 自动生成适合社媒内容流展示的活动封面。
---

生成移动端缩略图中仍然清晰可读的活动封面，保持主体突出并预留安全文字区域。
`);

    const result = await extractMarkdownImageSkillsFromZip(
      await archive.generateAsync({ type: 'arraybuffer' }),
    );

    expect(result.scannedMarkdownFiles).toBe(3);
    expect(result.skippedMarkdownFiles).toBe(1);
    expect(result.skills.map((skill) => skill.definition.title)).toEqual([
      '商品场景图导入测试',
      '社媒封面导入测试',
    ]);
  });

  it('rejects ZIP packages without recognizable Skill markdown', async () => {
    const archive = new JSZip();
    archive.file('README.md', '# 使用说明\n\n只有普通项目说明，没有 Skill 元数据。');

    await expect(extractMarkdownImageSkillsFromZip(
      await archive.generateAsync({ type: 'arraybuffer' }),
    )).rejects.toThrow('没有识别到有效 Skill');
  });
});
