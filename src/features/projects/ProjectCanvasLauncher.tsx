import {
  ArrowRight,
  Image as ImageIcon,
  Layers3,
  Search,
  Workflow,
} from 'lucide-react';
import type { Project } from '../../types';
import type { ProjectPreviewResult } from '../../utils/projectPreview';

interface ProjectCanvasLauncherProps {
  project?: Project;
  preview?: ProjectPreviewResult;
  onOpen: () => void;
  onCreateAndOpen: () => void;
}

export function ProjectCanvasLauncher({
  project,
  onOpen,
  onCreateAndOpen,
}: ProjectCanvasLauncherProps) {
  return (
    <section className="project-canvas-launcher" aria-labelledby="project-canvas-launcher-title">
      <header className="project-canvas-launcher-copy">
        <span className="project-canvas-launcher-kicker"><i />LIVE CANVAS</span>
        <h2 id="project-canvas-launcher-title">画布结果可直接送入运营</h2>
        <button
          className="project-canvas-enter"
          data-testid="open-infinite-canvas"
          type="button"
          onClick={project ? onOpen : onCreateAndOpen}
        >
          打开无限画布
        </button>
      </header>

      <div className="project-canvas-launcher-map" aria-hidden="true">
        <svg viewBox="0 0 820 250" preserveAspectRatio="none">
          <path className="project-canvas-edge-a" d="M205 93 C315 118 338 156 410 156" />
          <path className="project-canvas-edge-b" d="M492 156 C575 118 610 88 722 80" />
        </svg>

        <span className="project-canvas-map-node is-prompt">
          <Search size={20} />
          <strong>产品卖点</strong>
          <small>保冷 / 户外</small>
        </span>
        <span className="project-canvas-map-node is-model">
          <Workflow size={20} />
          <strong>图像模型</strong>
          <small>统一风格</small>
        </span>
        <span className="project-canvas-map-node is-result">
          <ImageIcon size={20} />
          <strong>主视觉</strong>
          <small>4 张候选</small>
        </span>

        <aside className="project-canvas-next-step">
          <strong>下一步：生成商品场景</strong>
          <p>选中主视觉节点后，右侧运营 Skill 自动接收素材和上下文。</p>
        </aside>
        <span className="project-canvas-orb project-canvas-orb--doc"><Layers3 size={16} /></span>
        <span className="project-canvas-orb project-canvas-orb--flow"><Workflow size={16} /></span>
      </div>
    </section>
  );
}
