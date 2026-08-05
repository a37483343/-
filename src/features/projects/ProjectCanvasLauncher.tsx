import {
  ArrowRight,
  FileText,
  Image as ImageIcon,
  Layers3,
  MousePointer2,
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
  preview,
  onOpen,
  onCreateAndOpen,
}: ProjectCanvasLauncherProps) {
  return (
    <section className="project-canvas-launcher" aria-labelledby="project-canvas-launcher-title">
      <div className="project-canvas-launcher-map" aria-hidden="true">
        <span className="project-canvas-map-label"><MousePointer2 size={12} />自由编排</span>
        <svg viewBox="0 0 280 116" preserveAspectRatio="none">
          <path d="M62 58 C94 58 88 28 122 28" />
          <path d="M62 58 C96 58 92 88 132 88" />
          <path d="M166 28 C202 28 194 58 226 58" />
          <path d="M176 88 C208 88 198 58 226 58" />
        </svg>
        <span className="project-canvas-map-node is-prompt"><FileText size={16} /></span>
        <span className="project-canvas-map-node is-model"><Workflow size={17} /></span>
        <span className="project-canvas-map-node is-media"><ImageIcon size={16} /></span>
        <span className="project-canvas-map-node is-result"><Layers3 size={17} /></span>
      </div>

      <div className="project-canvas-launcher-copy">
        <span className="project-canvas-launcher-kicker"><i />核心工作区</span>
        <h2 id="project-canvas-launcher-title">画布工作台</h2>
        <p>管理项目内的独立画布，再进入节点画布编排完整的 AI 创作流程。</p>
        <small title={project?.name}>
          {project ? `当前项目：${project.name}` : '选择或新建项目后即可进入'}
        </small>
      </div>

      <div className="project-canvas-launcher-status" aria-label="当前画布状态">
        <span><strong>{preview?.nodeCount ?? 0}</strong> 图片节点</span>
        <span><strong>{preview?.imageCount ?? 0}</strong> 项目图片</span>
        <span><i />本地自动保存</span>
      </div>

      <button
        className="project-canvas-enter"
        data-testid="open-infinite-canvas"
        type="button"
        onClick={project ? onOpen : onCreateAndOpen}
      >
        <Workflow size={17} />
        {project ? '进入画布工作台' : '新建项目并进入工作台'}
        <ArrowRight size={16} />
      </button>
    </section>
  );
}
