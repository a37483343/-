import {
  ArrowRight,
  CheckCircle2,
  CircleAlert,
  FolderKanban,
  WandSparkles,
} from 'lucide-react';
import {
  DEFAULT_PINNED_IMAGE_SKILL_IDS,
  useAvailableImageSkills,
} from '../../canvas/imageSkills/imageSkillRegistry';
import { ImageSkillIcon } from '../../components/canvas/image-skill/ImageSkillLauncher';
import type { Project } from '../../types';
import type { ProjectPreviewResult } from '../../utils/projectPreview';

interface ProjectOperationsLauncherProps {
  project?: Project;
  preview?: ProjectPreviewResult;
  providerReady: boolean;
  onOpen: () => void;
  onCreateAndOpen: () => void;
}

export function ProjectOperationsLauncher({
  project,
  preview,
  providerReady,
  onOpen,
  onCreateAndOpen,
}: ProjectOperationsLauncherProps) {
  const availableSkills = useAvailableImageSkills();
  const launcherSkills = DEFAULT_PINNED_IMAGE_SKILL_IDS
    .map((skillId) => availableSkills.find((skill) => skill.id === skillId))
    .filter((skill): skill is NonNullable<typeof skill> => Boolean(skill));

  return (
    <section className="project-ops-launcher" aria-labelledby="project-ops-launcher-title">
      <div className="project-ops-launcher-main">
        <header className="project-ops-launcher-intro">
          <span className="project-ops-launcher-icon" aria-hidden="true"><WandSparkles size={25} /></span>
          <div>
            <h2 id="project-ops-launcher-title">运营生图工作台</h2>
            <p>从常用 Skill 开始，上传商品素材、填写画面要求，直接批量生成并加入项目画布。</p>
          </div>
          <div className="project-ops-launcher-badges" aria-label="工作台状态">
            <span>{availableSkills.length} 个 Skill 已发布</span>
            <span>任务自动保存</span>
          </div>
        </header>

        <div className="project-ops-skill-grid" aria-label="常用生图技能">
          {launcherSkills.map((skill, index) => (
            <article className={`project-ops-skill ${index === 0 ? 'is-recommended' : ''}`} key={skill.id}>
              <span aria-hidden="true"><ImageSkillIcon skill={skill} size={17} /></span>
              <div><strong>{skill.title}</strong><small>{skill.description}</small></div>
              {skill.badge ? <em>{skill.badge}</em> : null}
            </article>
          ))}
        </div>
      </div>

      <aside className="project-ops-launcher-action">
        <div className="project-ops-project-context">
          <span aria-hidden="true"><FolderKanban size={17} /></span>
          <div>
            <strong>{project?.name ?? '尚未创建项目'}</strong>
            <small>{project ? '当前选择 · 可在工作台内切换' : '新建项目后直接开始任务'}</small>
          </div>
        </div>

        <div className="project-ops-readiness">
          <p><CheckCircle2 size={13} />常用技能已就绪</p>
          <p><CheckCircle2 size={13} />项目素材 {preview?.imageCount ?? 0} 张</p>
          <p className={providerReady ? 'is-ready' : 'is-warning'}>
            {providerReady ? <CheckCircle2 size={13} /> : <CircleAlert size={13} />}
            {providerReady ? '图片服务可用' : '进入后配置图片服务'}
          </p>
        </div>

        <button className="project-ops-enter" data-testid="open-image-operations" type="button" onClick={project ? onOpen : onCreateAndOpen}>
          {project ? '进入运营生图工作台' : '新建项目并开始'}
          <ArrowRight size={16} />
        </button>
      </aside>
    </section>
  );
}
