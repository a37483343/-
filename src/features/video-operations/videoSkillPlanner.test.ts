import { describe, expect, it } from 'vitest';
import { parseVideoSkillPlanResponse } from './videoSkillPlanner';

describe('videoSkillPlanner', () => {
  it('parses adaptive shot blocks without requiring JSON', () => {
    const shots = parseVideoSkillPlanResponse(`
[SHOT]
标题：前三秒问题钩子
目的：建立停留感
提示词：时长 3 秒，竖版近景，商品从画面外进入，镜头快速推近，保持商品外观一致。
[/SHOT]
[SHOT]
标题：核心卖点演示
目的：建立使用价值
提示词：时长 5 秒，中近景跟拍用户操作商品，只呈现素材可见功能，柔和侧光。
[/SHOT]
    `);

    expect(shots).toHaveLength(2);
    expect(shots[0]).toMatchObject({
      index: 1,
      title: '前三秒问题钩子',
      objective: '建立停留感',
    });
    expect(shots[1].prompt).toContain('只呈现素材可见功能');
  });

  it('caps malformed overlong output at twelve shots', () => {
    const response = Array.from({ length: 15 }, (_, index) => `
[SHOT]
标题：镜头 ${index + 1}
目的：目标 ${index + 1}
提示词：完整提示词 ${index + 1}
[/SHOT]`).join('\n');

    expect(parseVideoSkillPlanResponse(response)).toHaveLength(12);
  });
});

