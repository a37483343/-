import {
  Blocks,
  Clapperboard,
  FolderKanban,
  Images,
  Settings2,
  WandSparkles,
  Workflow,
} from 'lucide-react';
import type { ComponentType } from 'react';
import { AppThemeToggle } from '../../components/theme/AppThemeToggle';

interface ProjectWorkspaceNavigationProps {
  hasProject: boolean;
  projectName?: string;
  onOpenCanvas: () => void;
  onOpenImageStudio: () => void;
  onOpenVideoStudio: () => void;
  onOpenAssetLibrary: () => void;
  onOpenSettings: () => void;
}

interface NavigationItemProps {
  label: string;
  icon: ComponentType<{ size?: number }>;
  active?: boolean;
  featured?: boolean;
  canvasEntry?: boolean;
  badge?: string;
  testId?: string;
  disabled?: boolean;
  onClick?: () => void;
}

function NavigationItem({
  label,
  icon: Icon,
  active = false,
  featured = false,
  canvasEntry = false,
  badge,
  testId,
  disabled = false,
  onClick,
}: NavigationItemProps) {
  return (
    <button
      className={`project-hub-nav-item ${active ? 'is-active' : ''} ${featured ? 'is-featured' : ''} ${canvasEntry ? 'is-canvas-entry' : ''}`.trim()}
      data-testid={testId}
      type="button"
      disabled={disabled}
      aria-current={active ? 'page' : undefined}
      title={disabled ? `${label}需要先选择或新建项目` : label}
      onClick={onClick}
    >
      <span aria-hidden="true"><Icon size={19} /></span>
      <strong>{label}</strong>
      {badge ? <em>{badge}</em> : null}
      {featured ? <i aria-label="重点入口" /> : null}
    </button>
  );
}

export function ProjectWorkspaceNavigation({
  hasProject,
  projectName,
  onOpenCanvas,
  onOpenImageStudio,
  onOpenVideoStudio,
  onOpenAssetLibrary,
  onOpenSettings,
}: ProjectWorkspaceNavigationProps) {
  return (
    <aside className="project-hub-nav" aria-label="项目工作区导航">
      <div className="project-hub-nav-main">
        <div className="project-hub-brand" title="画布工作台" aria-label="画布工作台">
          <span><Blocks size={23} /></span>
          <div><strong>画布工作台</strong><small>AI 创作空间</small></div>
        </div>
        <p className="project-hub-nav-group">核心工作区</p>
        <NavigationItem label="首页" icon={FolderKanban} active />
        <NavigationItem label="无限画布" icon={Workflow} canvasEntry badge="核心" testId="nav-infinite-canvas" disabled={!hasProject} onClick={onOpenCanvas} />
        <p className="project-hub-nav-group project-hub-nav-group--operations">运营工具</p>
        <NavigationItem label="运营生图" icon={WandSparkles} featured badge="Skill" testId="nav-image-operations" disabled={!hasProject} onClick={onOpenImageStudio} />
        <NavigationItem label="视频制作" icon={Clapperboard} disabled={!hasProject} onClick={onOpenVideoStudio} />
        <NavigationItem label="资产库" icon={Images} onClick={onOpenAssetLibrary} />
      </div>
      <div className="project-hub-nav-footer">
        <AppThemeToggle className="project-hub-theme-toggle" showLabel />
        <NavigationItem label="API 设置" icon={Settings2} disabled={!hasProject} onClick={onOpenSettings} />
        {projectName ? <small title={projectName}>{projectName}</small> : null}
      </div>
    </aside>
  );
}
