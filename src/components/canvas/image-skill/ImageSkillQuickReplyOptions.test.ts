import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { CanvasImageSkillQuickReplyGroup } from '../../../types';
import {
  buildImageSkillQuickReplyFormReply,
  buildImageSkillQuickReplySelectionReply,
  imageSkillQuickReplyDisplayKey,
  imageSkillQuickReplyGroupIsComplete,
  ImageSkillQuickReplyOptions,
  updateImageSkillQuickReplySelection,
} from './ImageSkillQuickReplyOptions';

const group: CanvasImageSkillQuickReplyGroup = {
  id: 'scene-scope',
  label: '投放场景范围',
  mode: 'multiple',
  choices: [
    {
      id: 'advanced',
      key: 'A',
      title: '允许高级场景展示',
      reply: '允许高级场景展示',
    },
    {
      id: 'white-background',
      key: 'B',
      title: '仅做商品展示',
      reply: '仅做商品展示',
    },
    {
      id: 'missing',
      title: '不应被提交',
      reply: '不应被提交',
    },
  ],
};

describe('buildImageSkillQuickReplySelectionReply', () => {
  it('submits selected complete replies in the Skill group order', () => {
    expect(buildImageSkillQuickReplySelectionReply(group, ['white-background', 'advanced'])).toBe([
      '投放场景范围：',
      '- 允许高级场景展示',
      '- 仅做商品展示',
    ].join('\n'));
  });

  it('returns an empty payload when nothing is selected', () => {
    expect(buildImageSkillQuickReplySelectionReply(group, [])).toBe('');
  });

  it('replaces a single choice locally without submitting another group', () => {
    const initial = updateImageSkillQuickReplySelection({}, group.id, 'advanced', false);
    const replaced = updateImageSkillQuickReplySelection(initial, group.id, 'white-background', false);

    expect(initial).toEqual({ [group.id]: ['advanced'] });
    expect(replaced).toEqual({ [group.id]: ['white-background'] });
  });

  it('adds and removes multiple choices locally', () => {
    const first = updateImageSkillQuickReplySelection({}, group.id, 'advanced', true);
    const second = updateImageSkillQuickReplySelection(first, group.id, 'white-background', true);
    const removed = updateImageSkillQuickReplySelection(second, group.id, 'advanced', true);

    expect(second).toEqual({ [group.id]: ['advanced', 'white-background'] });
    expect(removed).toEqual({ [group.id]: ['white-background'] });
  });

  it('builds one complete reply in Skill group and choice order', () => {
    const ageGroup: CanvasImageSkillQuickReplyGroup = {
      id: 'age',
      label: '确认适用年龄段',
      mode: 'single',
      choices: [
        { id: 'toddler', title: '婴幼童', reply: '婴幼童' },
        { id: 'child', title: '小童', reply: '小童' },
      ],
    };

    expect(buildImageSkillQuickReplyFormReply(
      [ageGroup, group],
      {
        [group.id]: ['white-background', 'advanced'],
        [ageGroup.id]: ['child'],
      },
    )).toBe([
      '确认适用年龄段：',
      '- 小童',
      '',
      '投放场景范围：',
      '- 允许高级场景展示',
      '- 仅做商品展示',
    ].join('\n'));
  });

  it('shows a user-controlled multiple switch even when the Skill group is single', () => {
    const markup = renderToStaticMarkup(createElement(ImageSkillQuickReplyOptions, {
      groups: [{ ...group, mode: 'single' }],
      disabled: false,
      onQuickReply: () => undefined,
      variant: 'recognition',
    }));

    expect(markup).toContain('多选');
    expect(markup).toContain('开启投放场景范围多选');
  });

  it('stages grouped answers behind one disabled final submit button', () => {
    const secondGroup: CanvasImageSkillQuickReplyGroup = {
      ...group,
      id: 'audience',
      label: '确认适用年龄段',
    };
    const markup = renderToStaticMarkup(createElement(ImageSkillQuickReplyOptions, {
      groups: [group, secondGroup],
      disabled: false,
      onQuickReply: () => undefined,
      variant: 'recognition',
    }));

    expect(markup).toContain('已完成 0/2 项');
    expect(markup).toContain('还需选择 2 项');
    expect(markup).toContain('确认并发送');
    expect(markup).not.toContain('确认选择</button>');
    expect(markup).toContain('image-skill-quick-reply-form__submit" disabled=""');
  });

  it('keeps a standalone planning command immediate and outside the answer form', () => {
    const planningGroup: CanvasImageSkillQuickReplyGroup = {
      id: 'planning',
      label: '快捷回答',
      mode: 'single',
      choices: [{
        id: 'start',
        title: '开始10屏策划并生图',
        reply: '开始10屏策划并生图',
      }],
    };
    const markup = renderToStaticMarkup(createElement(ImageSkillQuickReplyOptions, {
      groups: [planningGroup],
      disabled: false,
      onQuickReply: () => undefined,
      variant: 'recognition',
    }));

    expect(markup).not.toContain('确认全部选择');
    expect(markup).not.toContain('开启快捷回答多选');
    expect(markup).toContain('is-primary');
  });

  it('keeps a trailing check slot for every choice in single mode', () => {
    const markup = renderToStaticMarkup(createElement(ImageSkillQuickReplyOptions, {
      groups: [{ ...group, mode: 'single' }],
      disabled: false,
      onQuickReply: () => undefined,
      variant: 'recognition',
    }));

    expect(markup.match(/image-skill-quick-reply__check/g)).toHaveLength(group.choices.length);
    expect(markup).toContain('image-skill-quick-reply__key');
    expect(markup).toContain('image-skill-quick-reply__body');
  });

  it('generates unlimited display-only keys when a group has no keys', () => {
    const choice = { ...group.choices[0], key: undefined };
    const unkeyedGroup = {
      ...group,
      choices: group.choices.map(({ key: _key, ...unkeyedChoice }) => unkeyedChoice),
    };
    const markup = renderToStaticMarkup(createElement(ImageSkillQuickReplyOptions, {
      groups: [unkeyedGroup],
      disabled: false,
      onQuickReply: () => undefined,
      variant: 'recognition',
    }));

    expect(imageSkillQuickReplyDisplayKey(choice, 0, 3)).toBe('A');
    expect(imageSkillQuickReplyDisplayKey(choice, 25, 30)).toBe('Z');
    expect(imageSkillQuickReplyDisplayKey(choice, 26, 30)).toBe('AA');
    expect(imageSkillQuickReplyDisplayKey(choice, 27, 30)).toBe('AB');
    expect(imageSkillQuickReplyDisplayKey({ ...choice, key: '自定义' }, 0, 3)).toBe('A');
    expect(imageSkillQuickReplyDisplayKey(choice, 0, 1)).toBe('');
    expect(markup).toContain('image-skill-quick-reply__key">A</span>');
    expect(markup).toContain('image-skill-quick-reply__key">B</span>');
    expect(markup).toContain('image-skill-quick-reply__key">C</span>');
  });

  it('shows generated letter labels while preserving model business keys', () => {
    const businessKeyGroup: CanvasImageSkillQuickReplyGroup = {
      ...group,
      choices: [
        { ...group.choices[0], key: '3-5岁', title: '幼童阶段' },
        { ...group.choices[1], key: '6-8岁', title: '儿童阶段' },
        { ...group.choices[2], key: '9-12岁', title: '大童阶段' },
      ],
    };
    const markup = renderToStaticMarkup(createElement(ImageSkillQuickReplyOptions, {
      groups: [businessKeyGroup],
      disabled: false,
      onQuickReply: () => undefined,
      variant: 'recognition',
    }));

    expect(markup).toContain('image-skill-quick-reply__key">A</span>');
    expect(markup).toContain('image-skill-quick-reply__key">B</span>');
    expect(markup).toContain('image-skill-quick-reply__key">C</span>');
    expect(markup).toContain('image-skill-quick-reply__semantic-key">3-5岁</span>');
    expect(markup).toContain('image-skill-quick-reply__semantic-key">6-8岁</span>');
    expect(markup).toContain('image-skill-quick-reply__semantic-key">9-12岁</span>');
  });

  it('renders a conditional text field for a selected text answer', () => {
    const textGroup: CanvasImageSkillQuickReplyGroup = {
      id: 'copy',
      label: '封面文案',
      mode: 'single',
      choices: [{
        id: 'provide-title',
        title: '提供主标题文字',
        reply: '提供主标题文字',
        requiresText: true,
        inputLabel: '主标题文字',
        inputPlaceholder: '输入最终显示在封面上的文字',
      }],
    };
    const markup = renderToStaticMarkup(createElement(ImageSkillQuickReplyOptions, {
      groups: [textGroup],
      disabled: false,
      onQuickReply: () => undefined,
      variant: 'inline',
    }));

    expect(markup).not.toContain('输入最终显示在封面上的文字');
    expect(markup).toContain('还需选择 1 项');
  });

  it('includes the typed answer in the assistant payload', () => {
    const textGroup: CanvasImageSkillQuickReplyGroup = {
      id: 'copy',
      label: '封面文案',
      mode: 'single',
      choices: [{
        id: 'provide-title',
        title: '提供主标题文字',
        reply: '提供主标题文字',
        requiresText: true,
        inputLabel: '主标题文字',
      }],
    };
    expect(buildImageSkillQuickReplySelectionReply(textGroup, ['provide-title'], {
      'copy::provide-title': '3秒让人记住你的产品',
    })).toBe([
      '封面文案：',
      '- 提供主标题文字',
      '  主标题文字：3秒让人记住你的产品',
    ].join('\n'));
    expect(imageSkillQuickReplyGroupIsComplete(
      textGroup,
      ['provide-title'],
      {},
    )).toBe(false);
    expect(imageSkillQuickReplyGroupIsComplete(
      textGroup,
      ['provide-title'],
      { 'copy::provide-title': '3秒让人记住你的产品' },
    )).toBe(true);
  });
});
