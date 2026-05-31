import {
  Check,
  ChevronDown,
  Loader2,
  Pin,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Star,
  X,
} from 'lucide-react';
import type { CSSProperties } from 'react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { CodexSkillInfo } from '../../services/codexSidecar';

interface CodexSkillPickerProps {
  skills: CodexSkillInfo[];
  status: 'idle' | 'loading' | 'ready' | 'error';
  error?: string;
  disabled?: boolean;
  primarySkillId: string;
  supportingSkillIds: string[];
  pinnedSkillIds: string[];
  recentSkillIds: string[];
  importedSkillIds: string[];
  includeAllLocalSkills: boolean;
  lastRefreshedAt?: number;
  onSetPrimarySkillId: (skillId: string) => void;
  onAddSupportingSkillId: (skillId: string) => void;
  onRemoveSupportingSkillId: (skillId: string) => void;
  onClearSelection: () => void;
  onTogglePinnedSkillId: (skillId: string) => void;
  onSetIncludeAllLocalSkills: (include: boolean) => void;
  onRefresh: () => Promise<CodexSkillInfo[]>;
  onCreateSkill?: () => void;
}

type SkillActionMode = 'primary' | 'support';

const SOURCE_PRIORITY: Record<CodexSkillInfo['source'], number> = {
  codex: 0,
  agent: 1,
  plugin: 2,
};

function skillSearchText(skill: CodexSkillInfo) {
  return `${skill.name} ${skill.description ?? ''} ${skill.sourceLabel}`.toLowerCase();
}

function sourceBadgeLabel(source: CodexSkillInfo['source']) {
  if (source === 'codex') return 'Codex';
  if (source === 'agent') return 'Agent';
  return 'Plugin';
}

function compactDescription(skill?: CodexSkillInfo) {
  return skill?.description?.trim() || skill?.sourceLabel || '';
}

function selectedLabel(skills: CodexSkillInfo[], primarySkillId: string, supportingSkillIds: string[]) {
  const byId = new Map(skills.map((skill) => [skill.id, skill]));
  const primary = primarySkillId ? byId.get(primarySkillId) : undefined;
  const supporting = supportingSkillIds.map((skillId) => byId.get(skillId)).filter(Boolean) as CodexSkillInfo[];
  if (!primary && !supporting.length) {
    return '自动';
  }
  if (!supporting.length) {
    return primary?.name ?? '缺失 Skill';
  }
  return `${primary?.name ?? '主 Skill'} +${supporting.length}`;
}

export function CodexSkillPicker({
  skills,
  status,
  error,
  disabled,
  primarySkillId,
  supportingSkillIds,
  pinnedSkillIds,
  recentSkillIds,
  importedSkillIds,
  includeAllLocalSkills,
  lastRefreshedAt,
  onSetPrimarySkillId,
  onAddSupportingSkillId,
  onRemoveSupportingSkillId,
  onClearSelection,
  onTogglePinnedSkillId,
  onSetIncludeAllLocalSkills,
  onRefresh,
  onCreateSkill,
}: CodexSkillPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<SkillActionMode>('primary');
  const [menuStyle, setMenuStyle] = useState<CSSProperties | undefined>();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const byId = useMemo(() => new Map(skills.map((skill) => [skill.id, skill])), [skills]);
  const primarySkill = primarySkillId ? byId.get(primarySkillId) : undefined;
  const supportingSkills = supportingSkillIds.map((skillId) => byId.get(skillId)).filter(Boolean) as CodexSkillInfo[];
  const missingPinnedIds = pinnedSkillIds.filter((skillId) => !byId.has(skillId));
  const searchAll = includeAllLocalSkills || Boolean(query.trim());
  const selectedIds = new Set([primarySkillId, ...supportingSkillIds].filter(Boolean));

  const filteredSkills = useMemo(() => {
    const cleanQuery = query.trim().toLowerCase();
    return skills
      .filter((skill) => searchAll || skill.source === 'codex' || pinnedSkillIds.includes(skill.id) || recentSkillIds.includes(skill.id) || importedSkillIds.includes(skill.id))
      .filter((skill) => !cleanQuery || skillSearchText(skill).includes(cleanQuery))
      .sort((left, right) => {
        const leftPinned = pinnedSkillIds.includes(left.id) ? 0 : 1;
        const rightPinned = pinnedSkillIds.includes(right.id) ? 0 : 1;
        if (leftPinned !== rightPinned) return leftPinned - rightPinned;
        const leftRecent = recentSkillIds.includes(left.id) ? 0 : 1;
        const rightRecent = recentSkillIds.includes(right.id) ? 0 : 1;
        if (leftRecent !== rightRecent) return leftRecent - rightRecent;
        return SOURCE_PRIORITY[left.source] - SOURCE_PRIORITY[right.source] || left.name.localeCompare(right.name);
      })
      .slice(0, 80);
  }, [importedSkillIds, includeAllLocalSkills, pinnedSkillIds, query, recentSkillIds, searchAll, skills]);

  function updateMenuPosition() {
    const trigger = rootRef.current?.querySelector<HTMLElement>('.codex-skill-trigger');
    if (!trigger || typeof window === 'undefined') {
      return;
    }
    const rect = trigger.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const minimumWidth = Math.min(420, Math.max(280, viewportWidth - 24));
    const menuWidth = Math.min(520, Math.max(minimumWidth, rect.width));
    const left = Math.min(Math.max(12, rect.right - menuWidth), Math.max(12, viewportWidth - menuWidth - 12));
    const spaceBelow = viewportHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openAbove = spaceBelow < 360 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(280, Math.min(520, openAbove ? spaceAbove - 8 : spaceBelow - 8));
    setMenuStyle({
      left,
      width: menuWidth,
      maxHeight,
      top: openAbove ? undefined : rect.bottom + 8,
      bottom: openAbove ? viewportHeight - rect.top + 8 : undefined,
    });
  }

  useLayoutEffect(() => {
    if (!open) {
      return;
    }
    updateMenuPosition();
  }, [open]);

  useEffect(() => {
    if (!open) {
      return undefined;
    }
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (rootRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };
    const handleReposition = () => updateMenuPosition();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (!open || status === 'loading') {
      return;
    }
    const stale = !lastRefreshedAt || Date.now() - lastRefreshedAt > 30000;
    if (status === 'idle' || stale) {
      void onRefresh();
    }
  }, [lastRefreshedAt, onRefresh, open, status]);

  function chooseSkill(skillId: string) {
    if (mode === 'support') {
      if (supportingSkillIds.includes(skillId)) {
        onRemoveSupportingSkillId(skillId);
      } else {
        onAddSupportingSkillId(skillId);
      }
      return;
    }
    onSetPrimarySkillId(skillId);
  }

  const menu = open ? (
    <div ref={menuRef} className="codex-skill-menu codex-skill-menu--portal" style={menuStyle} onPointerDown={(event) => event.stopPropagation()}>
      <header className="codex-skill-menu__header">
        <div>
          <strong>Skills</strong>
          <small>{skills.length ? `${skills.length} 个本机技能` : '等待扫描本机目录'}</small>
        </div>
        <div className="codex-skill-menu__actions">
          {onCreateSkill ? (
            <button
              type="button"
              title="新建 Skill"
              disabled={disabled}
              onClick={() => {
                setOpen(false);
                onCreateSkill();
              }}
            >
              <Plus size={13} />
            </button>
          ) : null}
          <button type="button" title="刷新本机 skills" disabled={status === 'loading'} onClick={() => void onRefresh()}>
            {status === 'loading' ? <Loader2 className="is-spinning" size={13} /> : <RefreshCw size={13} />}
          </button>
        </div>
      </header>

      <div className="codex-skill-search">
        <Search size={13} />
        <input
          value={query}
          placeholder="搜索 skill 名称、说明、来源"
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>

      <div className="codex-skill-toolbar">
        <div className="codex-skill-mode-tabs" role="tablist" aria-label="Skill 调用方式">
          <button type="button" className={mode === 'primary' ? 'is-selected' : ''} onClick={() => setMode('primary')}>设为主 Skill</button>
          <button type="button" className={mode === 'support' ? 'is-selected' : ''} onClick={() => setMode('support')}>添加辅助</button>
        </div>

        <label className="codex-skill-toggle" title="显示全部本机 skills">
          <span>全部本机</span>
          <input
            type="checkbox"
            checked={includeAllLocalSkills}
            onChange={(event) => onSetIncludeAllLocalSkills(event.target.checked)}
          />
        </label>
      </div>

      <button type="button" className="codex-skill-auto-row" onClick={onClearSelection}>
        <span>
          <strong>自动</strong>
          <small>不固定 skill，由 Codex 根据任务判断</small>
        </span>
        {!primarySkillId && !supportingSkillIds.length ? <Check size={14} /> : null}
      </button>

      {missingPinnedIds.length ? (
        <div className="codex-skill-missing-list">
          {missingPinnedIds.map((skillId) => (
            <button key={skillId} type="button" onClick={() => onTogglePinnedSkillId(skillId)}>
              <ShieldAlert size={13} />
              <span>
                <strong>Missing pinned skill</strong>
                <small>{skillId}</small>
              </span>
              <X size={13} />
            </button>
          ))}
        </div>
      ) : null}

      <div className="codex-skill-list">
        {filteredSkills.length ? filteredSkills.map((skill) => {
          const selectedAsPrimary = primarySkillId === skill.id;
          const selectedAsSupport = supportingSkillIds.includes(skill.id);
          return (
            <div key={skill.id} className={`codex-skill-option ${selectedIds.has(skill.id) ? 'is-selected' : ''}`}>
              <button type="button" onClick={() => chooseSkill(skill.id)}>
                <span className={`codex-skill-source-dot is-${skill.source}`} />
                <span>
                  <strong>{skill.name}</strong>
                  <small>{compactDescription(skill)}</small>
                </span>
                <em>{selectedAsPrimary ? '主' : selectedAsSupport ? '辅' : sourceBadgeLabel(skill.source)}</em>
              </button>
              <button
                type="button"
                className={pinnedSkillIds.includes(skill.id) ? 'is-pinned' : ''}
                title={pinnedSkillIds.includes(skill.id) ? '取消固定' : '固定到顶部'}
                onClick={() => onTogglePinnedSkillId(skill.id)}
              >
                <Pin size={12} />
              </button>
            </div>
          );
        }) : (
          <div className="codex-skill-empty">
            <Plus size={16} />
            <span>{error || '没有匹配的 skill。可以拖入包含 SKILL.md 的文件夹安装。'}</span>
          </div>
        )}
      </div>
    </div>
  ) : null;

  return (
    <div ref={rootRef} className={`codex-skill-picker ${open ? 'is-open' : ''}`}>
      <button
        type="button"
        className="codex-skill-trigger"
        disabled={disabled}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="codex-skill-trigger__icon"><Star size={13} /></span>
        <span className="codex-skill-trigger__copy">
          <strong>{selectedLabel(skills, primarySkillId, supportingSkillIds)}</strong>
          <small>{primarySkill ? compactDescription(primarySkill) : supportingSkills.length ? '仅使用辅助 skills' : '自动选择或按 /skill 调用'}</small>
        </span>
        {status === 'loading' ? <Loader2 className="is-spinning" size={14} /> : <ChevronDown size={14} />}
      </button>
      {menu && typeof document !== 'undefined' ? createPortal(menu, document.body) : null}
    </div>
  );
}
