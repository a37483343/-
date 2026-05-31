import { CornerDownLeft, Plus, Search, Star } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import type { CodexSkillInfo } from '../../services/codexSidecar';

interface CodexSlashMenuProps {
  open: boolean;
  query: string;
  mode: 'primary' | 'support';
  skills: CodexSkillInfo[];
  onPick: (skill: CodexSkillInfo, mode: 'primary' | 'support') => void;
  onClose: () => void;
}

function matches(skill: CodexSkillInfo, query: string) {
  const clean = query.trim().toLowerCase();
  if (!clean) {
    return true;
  }
  return `${skill.name} ${skill.description ?? ''} ${skill.sourceLabel}`.toLowerCase().includes(clean);
}

export function CodexSlashMenu({
  open,
  query,
  mode,
  skills,
  onPick,
  onClose,
}: CodexSlashMenuProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const results = useMemo(
    () => skills.filter((skill) => matches(skill, query)).slice(0, 8),
    [query, skills],
  );

  useEffect(() => {
    if (!open) {
      return undefined;
    }
    const handlePointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        onClose();
      }
    };
    window.addEventListener('pointerdown', handlePointerDown);
    return () => window.removeEventListener('pointerdown', handlePointerDown);
  }, [onClose, open]);

  if (!open) {
    return null;
  }

  return (
    <div ref={rootRef} className="codex-slash-menu" onPointerDown={(event) => event.stopPropagation()}>
      <header>
        {mode === 'support' ? <Plus size={14} /> : <Star size={14} />}
        <span>{mode === 'support' ? '添加辅助 Skill' : '选择主 Skill'}</span>
        <em><CornerDownLeft size={11} /> Enter</em>
      </header>
      {results.length ? (
        <div className="codex-slash-results">
          {results.map((skill) => (
            <button key={skill.id} type="button" onClick={() => onPick(skill, mode)}>
              <span className={`codex-skill-source-dot is-${skill.source}`} />
              <span>
                <strong>{skill.name}</strong>
                <small>{skill.description || skill.sourceLabel}</small>
              </span>
            </button>
          ))}
        </div>
      ) : (
        <div className="codex-slash-empty">
          <Search size={14} />
          <span>没有匹配的 skill</span>
        </div>
      )}
    </div>
  );
}
