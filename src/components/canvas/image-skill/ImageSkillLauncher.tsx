import {
  BookImage,
  Expand,
  Images,
  LayoutTemplate,
  PackageOpen,
  PanelsTopLeft,
  ScanLine,
  Settings2,
  Sparkles,
} from 'lucide-react';
import type { ComponentType } from 'react';
import type { ImageSkillDefinition } from '../../../canvas/imageSkills/imageSkillRegistry';

const skillIcons: Record<ImageSkillDefinition['icon'], ComponentType<{ size?: number }>> = {
  scene: PackageOpen,
  square: ScanLine,
  cover: LayoutTemplate,
  variants: Images,
  resize: Expand,
  detail: PanelsTopLeft,
  brand: BookImage,
  creative: Sparkles,
};

interface ImageSkillLauncherProps {
  skills: ImageSkillDefinition[];
  selectedSkillId: string;
  onSelectSkill: (skill: ImageSkillDefinition) => void;
  onOpenLibrary: () => void;
}

export function ImageSkillIcon({ skill, size = 18 }: { skill: ImageSkillDefinition; size?: number }) {
  const Icon = skillIcons[skill.icon];
  return <Icon size={size} />;
}

export function ImageSkillLauncher({
  skills,
  selectedSkillId,
  onSelectSkill,
  onOpenLibrary,
}: ImageSkillLauncherProps) {
  return (
    <section className="image-skill-launcher" aria-label="常用生图技能">
      <div className="image-skill-launcher__topline">
        <div>
          <strong>常用 Skill</strong>
          <span>{skills.length} 个已固定</span>
          <small>选择技能后，任务表单会自动切换</small>
        </div>
        <button className="image-skill-launcher__manage" type="button" onClick={onOpenLibrary}>
          <Settings2 size={13} /> 管理常用技能
        </button>
      </div>

      <div className="image-skill-launcher__cards">
        {skills.map((skill) => {
          const selected = skill.id === selectedSkillId;
          return (
            <button
              key={skill.id}
              data-skill-id={skill.id}
              className={`image-skill-launcher-card ${selected ? 'is-selected' : ''}`}
              type="button"
              aria-pressed={selected}
              onClick={() => onSelectSkill(skill)}
            >
              <span className="image-skill-launcher-card__icon">
                <ImageSkillIcon skill={skill} />
              </span>
              <span className="image-skill-launcher-card__copy">
                <strong>{skill.title}</strong>
                <small>{skill.description}</small>
              </span>
              {selected ? <em>当前</em> : skill.badge ? <em>{skill.badge}</em> : null}
            </button>
          );
        })}
        <button
          className="image-skill-launcher-card image-skill-launcher-card--library"
          type="button"
          data-testid="open-image-skill-library"
          onClick={onOpenLibrary}
        >
          <span className="image-skill-launcher-card__icon"><Sparkles size={18} /></span>
          <span className="image-skill-launcher-card__copy">
            <strong>全部技能</strong>
            <small>搜索、分类、固定与管理</small>
          </span>
        </button>
      </div>
    </section>
  );
}
