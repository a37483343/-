import {
  Check,
  Image as ImageIcon,
  RotateCcw,
  Search,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import type {
  ImageSkillCategory,
  ImageSkillDefinition,
} from '../../../canvas/imageSkills/imageSkillRegistry';
import { ImageSkillIcon } from './ImageSkillLauncher';

type SkillPaletteCategory = 'all' | ImageSkillCategory;

export interface ImageSkillDraftImpact {
  brief: string;
  prompt: string;
  references: string;
}

interface ImageSkillCommandPaletteProps {
  open: boolean;
  skills: ImageSkillDefinition[];
  currentSkill: ImageSkillDefinition;
  currentCount: number;
  currentAspectRatio?: string;
  currentImageSize?: string;
  pinnedSkillIds: string[];
  maxPinnedSkills: number;
  getDraftImpact: (skill: ImageSkillDefinition) => ImageSkillDraftImpact;
  onTogglePinned: (skillId: string) => void;
  onRestoreDefaultPins: () => void;
  onApply: (skill: ImageSkillDefinition) => void;
  onClose: () => void;
}

const categoryOptions: Array<{ id: SkillPaletteCategory; label: string }> = [
  { id: 'all', label: '全部 Skill' },
  { id: 'ecommerce', label: '电商' },
  { id: 'social', label: '社媒' },
  { id: 'brand', label: '品牌' },
  { id: 'creative', label: '创意与处理' },
  { id: 'general', label: '通用 Skill' },
];

function skillSearchText(skill: ImageSkillDefinition) {
  return `${skill.title} ${skill.shortTitle} ${skill.description} ${skill.categoryLabel} ${skill.badge ?? ''}`
    .toLocaleLowerCase();
}

function outputLabel(skill: ImageSkillDefinition) {
  return skill.defaultOutput === 'none' ? '分析报告' : `${skill.defaultCount} 张图片`;
}

export function ImageSkillCommandPalette({
  open,
  skills,
  currentSkill,
  currentCount,
  currentAspectRatio,
  currentImageSize,
  pinnedSkillIds,
  maxPinnedSkills,
  getDraftImpact,
  onTogglePinned,
  onRestoreDefaultPins,
  onApply,
  onClose,
}: ImageSkillCommandPaletteProps) {
  const dialogRef = useRef<HTMLElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<SkillPaletteCategory>('all');
  const [pendingSkillId, setPendingSkillId] = useState(currentSkill.id);

  const filteredSkills = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    return skills
      .filter((skill) => (
        (category === 'all' || skill.category === category)
        && (!normalizedQuery || skillSearchText(skill).includes(normalizedQuery))
      ))
      .sort((first, second) => {
        if (first.id === currentSkill.id) return -1;
        if (second.id === currentSkill.id) return 1;
        const firstPinned = pinnedSkillIds.includes(first.id);
        const secondPinned = pinnedSkillIds.includes(second.id);
        if (firstPinned !== secondPinned) return firstPinned ? -1 : 1;
        return first.title.localeCompare(second.title, 'zh-CN');
      });
  }, [category, currentSkill.id, pinnedSkillIds, query, skills]);

  const pendingSkill = skills.find((skill) => skill.id === pendingSkillId) ?? currentSkill;
  const draftImpact = getDraftImpact(pendingSkill);
  const isCurrentSkill = pendingSkill.id === currentSkill.id;
  const pendingPinned = pinnedSkillIds.includes(pendingSkill.id);
  const pendingPinDisabled = !pendingPinned && pinnedSkillIds.length >= maxPinnedSkills;
  const currentOutput = currentSkill.defaultOutput === 'none' ? '分析报告' : `${currentCount} 张图片`;
  const nextOutput = isCurrentSkill ? currentOutput : outputLabel(pendingSkill);
  const nextAspectRatio = isCurrentSkill
    ? currentAspectRatio === 'auto' ? '自动' : currentAspectRatio ?? '跟随当前'
    : pendingSkill.defaultOutput === 'none'
      ? '不生成图片'
      : pendingSkill.defaultAspectRatio === 'auto' ? '自动' : pendingSkill.defaultAspectRatio;
  const nextImageSize = isCurrentSkill
    ? currentImageSize ?? '跟随当前'
    : pendingSkill.defaultOutput === 'none' ? '—' : pendingSkill.defaultImageSize;

  useEffect(() => {
    if (!open) return;
    restoreFocusRef.current = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    setQuery('');
    setCategory('all');
    setPendingSkillId(currentSkill.id);
    const frame = window.requestAnimationFrame(() => searchInputRef.current?.focus());
    return () => {
      window.cancelAnimationFrame(frame);
      restoreFocusRef.current?.focus();
    };
  }, [currentSkill.id, open]);

  useEffect(() => {
    if (!open || !filteredSkills.length) return;
    if (!filteredSkills.some((skill) => skill.id === pendingSkillId)) {
      setPendingSkillId(filteredSkills[0].id);
    }
  }, [filteredSkills, open, pendingSkillId]);

  useEffect(() => {
    if (!open) return;
    function focusSearch(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLocaleLowerCase() !== 'k') return;
      event.preventDefault();
      searchInputRef.current?.focus();
    }
    window.addEventListener('keydown', focusSearch);
    return () => window.removeEventListener('keydown', focusSearch);
  }, [open]);

  if (!open) return null;

  function movePendingSelection(direction: 1 | -1) {
    if (!filteredSkills.length) return;
    const currentIndex = filteredSkills.findIndex((skill) => skill.id === pendingSkill.id);
    const nextIndex = currentIndex < 0
      ? 0
      : (currentIndex + direction + filteredSkills.length) % filteredSkills.length;
    const nextSkill = filteredSkills[nextIndex];
    setPendingSkillId(nextSkill.id);
    document.getElementById(`image-skill-command-option-${nextSkill.id}`)?.scrollIntoView({ block: 'nearest' });
  }

  function handleSearchKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      movePendingSelection(event.key === 'ArrowDown' ? 1 : -1);
      return;
    }
    if (event.key === 'Enter' && filteredSkills.length) {
      event.preventDefault();
      const exactPending = filteredSkills.find((skill) => skill.id === pendingSkill.id);
      setPendingSkillId((exactPending ?? filteredSkills[0]).id);
    }
  }

  function handleDialogKeyDown(event: ReactKeyboardEvent<HTMLElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key !== 'Tab' || !dialogRef.current) return;
    const focusable = Array.from(dialogRef.current.querySelectorAll<HTMLElement>(
      'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
    )).filter((element) => !element.hasAttribute('hidden'));
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return (
    <div
      className="image-skill-command-backdrop"
      role="presentation"
      data-testid="image-skill-command-backdrop"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        ref={dialogRef}
        className="image-skill-command"
        id="image-skill-command-palette"
        role="dialog"
        aria-modal="true"
        aria-labelledby="image-skill-command-title"
        data-testid="image-skill-command-palette"
        onKeyDown={handleDialogKeyDown}
        onPointerDown={(event) => event.stopPropagation()}
      >
        <header className="image-skill-command__header">
          <div className="image-skill-command__heading">
            <span><Sparkles size={17} /></span>
            <div>
              <strong id="image-skill-command-title">切换 Skill</strong>
              <small>选择后先预览影响，不会立即修改当前任务</small>
            </div>
          </div>
          <button type="button" aria-label="关闭 Skill 选择器" onClick={onClose}>
            <X size={17} />
          </button>
        </header>

        <label className="image-skill-command__search">
          <Search size={17} aria-hidden="true" />
          <input
            ref={searchInputRef}
            role="combobox"
            aria-label="搜索 Skill"
            aria-controls="image-skill-command-list"
            aria-expanded="true"
            aria-activedescendant={filteredSkills.some((skill) => skill.id === pendingSkill.id)
              ? `image-skill-command-option-${pendingSkill.id}`
              : undefined}
            value={query}
            placeholder="搜索 Skill、用途或分类…"
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={handleSearchKeyDown}
          />
          <kbd>Ctrl K</kbd>
        </label>

        <div className="image-skill-command__body">
          <nav className="image-skill-command__categories" aria-label="Skill 分类">
            <small>分类</small>
            {categoryOptions.map((item) => {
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
                  <span>{item.label}</span><b>{count}</b>
                </button>
              );
            })}
          </nav>

          <div
            className="image-skill-command__list"
            id="image-skill-command-list"
            role="listbox"
            aria-label="可用 Skill"
          >
            {filteredSkills.map((skill) => {
              const pending = skill.id === pendingSkill.id;
              const current = skill.id === currentSkill.id;
              return (
                <article
                  key={skill.id}
                  className={pending ? 'is-pending' : ''}
                  role="none"
                  data-skill-id={skill.id}
                >
                  <button
                    id={`image-skill-command-option-${skill.id}`}
                    className="image-skill-command__option-main"
                    type="button"
                    role="option"
                    aria-selected={pending}
                    onClick={() => setPendingSkillId(skill.id)}
                  >
                    <span className="image-skill-command__option-icon">
                      <ImageSkillIcon skill={skill} size={18} />
                    </span>
                    <span className="image-skill-command__option-copy">
                      <strong>{skill.title}</strong>
                      <small>{skill.description}</small>
                      <em>{skill.categoryLabel}{skill.badge ? ` · ${skill.badge}` : ''}</em>
                    </span>
                    {current ? <span className="image-skill-command__current"><Check size={11} /> 当前</span> : null}
                  </button>
                </article>
              );
            })}
            {!filteredSkills.length ? (
              <div className="image-skill-command__empty">
                <Search size={20} />
                <strong>没有找到匹配的 Skill</strong>
                <small>试试用途、分类或更短的关键词。</small>
              </div>
            ) : null}
          </div>

          <aside className="image-skill-command__preview" aria-live="polite">
            <div className="image-skill-command__preview-title">
              <span><ImageSkillIcon skill={pendingSkill} size={22} /></span>
              <div>
                <small>待应用</small>
                <strong>{pendingSkill.title}</strong>
                <p>{pendingSkill.description}</p>
              </div>
              <button
                className={`image-skill-command__preview-pin ${pendingPinned ? 'is-pinned' : ''}`}
                type="button"
                disabled={pendingPinDisabled}
                title={pendingPinDisabled ? `最多收藏 ${maxPinnedSkills} 个 Skill` : undefined}
                aria-label={pendingPinned ? `取消收藏 ${pendingSkill.title}` : `收藏 ${pendingSkill.title}`}
                onClick={() => onTogglePinned(pendingSkill.id)}
              >
                <Star size={12} fill={pendingPinned ? 'currentColor' : 'none'} />
                {pendingPinned ? '已收藏' : '收藏'}
              </button>
            </div>

            <section className="image-skill-command__impact">
              <header><strong>应用后变化</strong><small>{isCurrentSkill ? '当前配置' : '提交前预览'}</small></header>
              <dl>
                <div>
                  <dt><ImageIcon size={13} /> 输出</dt>
                  <dd><span>{currentOutput}</span><b>→</b><strong>{nextOutput}</strong></dd>
                </div>
                <div>
                  <dt>画幅</dt>
                  <dd><span>{currentAspectRatio ?? '跟随当前'}</span><b>→</b><strong>{nextAspectRatio}</strong></dd>
                </div>
                <div>
                  <dt>尺寸</dt>
                  <dd><span>{currentImageSize ?? '跟随当前'}</span><b>→</b><strong>{nextImageSize}</strong></dd>
                </div>
              </dl>
            </section>

            <section className="image-skill-command__continuity">
              <strong>任务内容如何处理</strong>
              <ul>
                <li><span>需求</span><p>{draftImpact.brief}</p></li>
                <li><span>Prompt</span><p>{draftImpact.prompt}</p></li>
                <li><span>参考图</span><p>{draftImpact.references}</p></li>
              </ul>
            </section>

            <footer className="image-skill-command__preview-actions">
              <button type="button" onClick={onClose}>取消</button>
              <button
                className="is-primary"
                type="button"
                disabled={isCurrentSkill}
                data-testid="apply-image-skill"
                onClick={() => onApply(pendingSkill)}
              >
                {isCurrentSkill ? <><Check size={14} /> 当前已应用</> : '应用 Skill'}
              </button>
            </footer>
          </aside>
        </div>

        <footer className="image-skill-command__footer">
          <span><kbd>↑</kbd><kbd>↓</kbd> 选择预览　<kbd>Esc</kbd> 关闭</span>
          <button type="button" onClick={onRestoreDefaultPins}><RotateCcw size={12} /> 恢复默认收藏</button>
        </footer>
      </section>
    </div>
  );
}
