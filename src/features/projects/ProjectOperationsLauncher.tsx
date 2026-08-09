import {
  ArrowRight,
  Box,
  Image as ImageIcon,
  Search,
  Sparkles,
  Video,
} from 'lucide-react';
import type { Project } from '../../types';
import type { ProjectPreviewResult } from '../../utils/projectPreview';

interface ProjectOperationsLauncherProps {
  project?: Project;
  preview?: ProjectPreviewResult;
  providerReady: boolean;
  onOpen: () => void;
  onCreateAndOpen: () => void;
}

const operationCards = [
  {
    title: 'Prompt 诊断',
    description: '描述检查 → 可控生成建议',
    icon: Search,
    tone: 'blue',
  },
  {
    title: '视频制作',
    description: '图片与素材 → 短片内容',
    icon: Video,
    tone: 'orange',
  },
  {
    title: '资产整理',
    description: '结果归档 → 项目素材库',
    icon: Box,
    tone: 'cyan',
  },
  {
    title: '批量变体',
    description: '单张主图 → 多套方向',
    icon: ImageIcon,
    tone: 'purple',
  },
] as const;

export function ProjectOperationsLauncher({
  project,
  onOpen,
  onCreateAndOpen,
}: ProjectOperationsLauncherProps) {
  return (
    <section className="project-ops-launcher" aria-labelledby="project-ops-launcher-title">
      <header className="project-ops-launcher-intro">
        <div>
          <span className="project-ops-kicker"><i />OPERATIONS STUDIO</span>
          <h2 id="project-ops-launcher-title">运营工作台</h2>
        </div>
        <strong className="project-ops-ready-badge">12 Skill Ready</strong>
      </header>

      <section className="project-ops-feature-card" aria-label="主推运营能力">
        <div className="project-ops-feature-visual" aria-hidden="true" />
        <div className="project-ops-feature-copy">
          <strong>主推能力：商品场景图</strong>
          <p>接收画布里的主视觉，直接生成商品展示、投放图和详情页场景。</p>
          <button type="button" onClick={project ? onOpen : onCreateAndOpen}>
            开始生成 <ArrowRight size={13} />
          </button>
        </div>
      </section>

      <div className="project-ops-skill-grid" aria-label="运营能力">
        {operationCards.map((card) => {
          const Icon = card.icon;
          return (
            <article className={`project-ops-skill project-ops-skill--${card.tone}`} key={card.title}>
              <span aria-hidden="true"><Icon size={18} /></span>
              <div>
                <strong>{card.title}</strong>
                <small>{card.description}</small>
              </div>
              <ArrowRight size={15} />
            </article>
          );
        })}
      </div>

      <aside className="project-ops-launcher-action">
        <div>
          <strong>当前推荐任务：生成 6组商品场景</strong>
          <small>已接收「主视觉」节点结果，可直接进入运营。</small>
        </div>
        <button className="project-ops-enter" data-testid="open-image-operations" type="button" onClick={project ? onOpen : onCreateAndOpen}>
          进入运营
        </button>
      </aside>
    </section>
  );
}
