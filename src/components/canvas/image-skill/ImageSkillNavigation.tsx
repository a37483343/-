import {
  Clock3,
  Grid2X2,
  Image as ImageIcon,
  Info,
  MessageSquareText,
  Palette,
  Pin,
  Search,
  ShoppingBag,
  Sparkles,
  Tags,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type {
  ImageSkillCategory,
  ImageSkillDefinition,
} from '../../../canvas/imageSkills/imageSkillRegistry';
import { ImageSkillIcon } from './ImageSkillLauncher';

type SkillView = 'all' | 'pinned' | 'recent';
type SkillCategoryFilter = 'all' | ImageSkillCategory;

interface ImageSkillNavigationProps {
  skills: ImageSkillDefinition[];
  selectedSkill: ImageSkillDefinition;
  pinnedSkillIds: string[];
  recentSkillIds: string[];
  maxPinnedSkills: number;
  onSelectSkill: (skill: ImageSkillDefinition) => void;
  onTogglePinned: (skillId: string) => void;
}

const categories: Array<{
  id: SkillCategoryFilter;
  label: string;
  icon: typeof Grid2X2;
}> = [
  { id: 'all', label: '全部分类', icon: Grid2X2 },
  { id: 'ecommerce', label: '电商营销', icon: ShoppingBag },
  { id: 'social', label: '社媒内容', icon: MessageSquareText },
  { id: 'brand', label: '品牌创意', icon: Tags },
  { id: 'creative', label: '图片处理', icon: ImageIcon },
  { id: 'general', label: '通用创作', icon: Palette },
];

function searchableText(skill: ImageSkillDefinition) {
  return `${skill.title} ${skill.shortTitle} ${skill.description} ${skill.categoryLabel}`
    .toLocaleLowerCase();
}

export function ImageSkillNavigation({
  skills,
  selectedSkill,
  pinnedSkillIds,
  recentSkillIds,
  maxPinnedSkills,
  onSelectSkill,
  onTogglePinned,
}: ImageSkillNavigationProps) {
  const [view, setView] = useState<SkillView>('all');
  const [category, setCategory] = useState<SkillCategoryFilter>('all');
  const [query, setQuery] = useState('');

  const filteredSkills = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    const recentOrder = new Map(recentSkillIds.map((id, index) => [id, index]));
    return skills
      .filter((skill) => (
        (category === 'all' || skill.category === category)
        && (view !== 'pinned' || pinnedSkillIds.includes(skill.id))
        && (view !== 'recent' || recentOrder.has(skill.id))
        && (!normalizedQuery || searchableText(skill).includes(normalizedQuery))
      ))
      .sort((first, second) => {
        if (first.id === selectedSkill.id) return -1;
        if (second.id === selectedSkill.id) return 1;
        if (view === 'recent') {
          return (recentOrder.get(first.id) ?? 99) - (recentOrder.get(second.id) ?? 99);
        }
        const firstPinned = pinnedSkillIds.includes(first.id);
        const secondPinned = pinnedSkillIds.includes(second.id);
        if (firstPinned !== secondPinned) return firstPinned ? -1 : 1;
        return first.title.localeCompare(second.title, 'zh-CN');
      });
  }, [category, pinnedSkillIds, query, recentSkillIds, selectedSkill.id, skills, view]);

  return (
    <aside className="image-skill-navigation" aria-label="运营 Skills">
      <header>
        <div>
          <Sparkles size={17} />
          <strong>运营 Skills</strong>
        </div>
        <span>{skills.length} 个可用</span>
      </header>

      <label className="image-skill-navigation__search">
        <Search size={15} aria-hidden="true" />
        <input
          type="search"
          value={query}
          placeholder="搜索 Skill"
          aria-label="搜索 Skill"
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>

      <div className="image-skill-navigation__views" role="tablist" aria-label="Skill 视图">
        {([
          ['all', '全部', Grid2X2],
          ['pinned', '常用', Pin],
          ['recent', '最近', Clock3],
        ] as const).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={view === id}
            className={view === id ? 'is-active' : ''}
            onClick={() => setView(id)}
          >
            <Icon size={13} /> {label}
          </button>
        ))}
      </div>

      <nav className="image-skill-navigation__categories" aria-label="业务分类">
        <small>业务分类</small>
        {categories.map((item) => {
          const Icon = item.icon;
          const count = item.id === 'all'
            ? skills.length
            : skills.filter((skill) => skill.category === item.id).length;
          return (
            <button
              key={item.id}
              type="button"
              className={category === item.id ? 'is-active' : ''}
              aria-pressed={category === item.id}
              onClick={() => setCategory(item.id)}
            >
              <Icon size={14} />
              <span>{item.label}</span>
              <b>{count}</b>
            </button>
          );
        })}
      </nav>

      <div className="image-skill-navigation__list" aria-label="Skill 列表">
        <small>{view === 'pinned' ? '常用 Skills' : view === 'recent' ? '最近使用' : '全部 Skills'}</small>
        {filteredSkills.map((skill) => {
          const selected = skill.id === selectedSkill.id;
          const pinned = pinnedSkillIds.includes(skill.id);
          const pinDisabled = !pinned && pinnedSkillIds.length >= maxPinnedSkills;
          return (
            <article key={skill.id} className={selected ? 'is-selected' : ''}>
              <button
                type="button"
                className="image-skill-navigation__select"
                aria-current={selected ? 'true' : undefined}
                onClick={() => onSelectSkill(skill)}
              >
                <span><ImageSkillIcon skill={skill} size={16} /></span>
                <div>
                  <strong>{skill.title}</strong>
                  <small>{skill.description}</small>
                </div>
              </button>
              <button
                type="button"
                className="image-skill-navigation__pin"
                title={pinned ? '取消常用' : pinDisabled ? `最多固定 ${maxPinnedSkills} 个 Skill` : '设为常用'}
                aria-label={pinned ? `取消常用 ${skill.title}` : `设为常用 ${skill.title}`}
                aria-pressed={pinned}
                disabled={pinDisabled}
                onClick={() => onTogglePinned(skill.id)}
              >
                <Pin size={13} fill={pinned ? 'currentColor' : 'none'} />
              </button>
            </article>
          );
        })}
        {!filteredSkills.length ? (
          <div className="image-skill-navigation__empty">没有符合条件的 Skill</div>
        ) : null}
      </div>
      <div className="image-skill-navigation__tip">
        <Info size={16} />
        <p>{'\u4e0a\u4f20\u5546\u54c1\u56fe\u540e\uff0cAI \u4f1a\u8bc6\u522b\u4e3b\u4f53\u3001\u5305\u88c5\u4e0e\u98ce\u683c\uff0c\u5e76\u4e3b\u52a8\u8be2\u95ee\u7f3a\u5931\u4fe1\u606f\u3002'}</p>
      </div>
    </aside>
  );
}
