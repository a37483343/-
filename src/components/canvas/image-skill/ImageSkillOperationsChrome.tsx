import {
  Bot,
  CheckCircle2,
  Clock3,
  Coins,
  Gauge,
  Image as ImageIcon,
  LayoutDashboard,
  Layers3,
  ListTodo,
  Ratio,
  Save,
  SlidersHorizontal,
  UserRound,
  WandSparkles,
  X,
} from 'lucide-react';
import type { ReactNode } from 'react';

interface ImageSkillOperationsHeaderProps {
  skillTitle?: string;
  paletteOpen?: boolean;
  taskQueueCount: number;
  generating?: boolean;
  canGenerate?: boolean;
  modelControl?: ReactNode;
  onOpenSkill?: () => void;
  onOpenQueue: () => void;
  onOpenHistory: () => void;
  onGenerateNext?: () => void;
  onReturnWorkspace?: () => void;
  closeLabel?: string;
  onClose: () => void;
}

export function ImageSkillOperationsHeader({
  taskQueueCount,
  modelControl,
  onOpenQueue,
  onOpenHistory,
  onReturnWorkspace,
  closeLabel,
  onClose,
}: ImageSkillOperationsHeaderProps) {
  return (
    <header className={`image-skill-operations-header ${modelControl ? 'has-model' : ''}`}>
      <div className="image-skill-operations-header__brand">
        <span><WandSparkles size={20} /></span>
        <div>
          <strong id="image-skill-workbench-title">运营工作台</strong>
          <small>Skill 驱动的批量内容生产</small>
        </div>
      </div>

      {modelControl ? <div className="image-skill-operations-header__model">{modelControl}</div> : null}

      <div className="image-skill-operations-header__actions">
        <button type="button" aria-label={`任务队列，共 ${taskQueueCount} 个任务`} onClick={onOpenQueue}>
          <ListTodo size={15} />
          <span>任务队列</span>
          <b>{taskQueueCount}</b>
        </button>
        <button type="button" data-testid="open-image-skill-history" onClick={onOpenHistory}>
          <Clock3 size={15} /> <span>历史记录</span>
        </button>
        <span className="image-skill-operations-header__user"><UserRound size={15} /> 运营同学</span>
        {onReturnWorkspace ? (
          <button
            className="is-icon"
            data-testid="return-project-workspace"
            type="button"
            title="返回工作台"
            aria-label="返回工作台"
            onClick={onReturnWorkspace}
          >
            <LayoutDashboard size={16} />
          </button>
        ) : closeLabel ? (
          <button className="is-icon" type="button" title={closeLabel} aria-label={closeLabel} onClick={onClose}>
            <LayoutDashboard size={16} />
          </button>
        ) : (
          <button className="is-icon" type="button" title="关闭" aria-label="关闭生图工作台" onClick={onClose}>
            <X size={17} />
          </button>
        )}
      </div>
    </header>
  );
}

interface ImageSkillOperationsStatusBarProps {
  inputReady: boolean;
  hasPromptVariants: boolean;
  canGenerate: boolean;
  running: boolean;
  queuedTaskCount: number;
}

export function ImageSkillOperationsStatusBar({
  inputReady,
  hasPromptVariants,
  canGenerate,
  running,
  queuedTaskCount,
}: ImageSkillOperationsStatusBarProps) {
  const status = running
    ? '生成中'
    : canGenerate
      ? '可生成'
      : hasPromptVariants
        ? '待连接图片服务'
        : inputReady
          ? '可生成 Prompt'
          : '待完善需求';

  return (
    <div className="image-skill-operations-status" role="status" aria-label={`当前状态：${status}`}>
      <div>
        <span className={canGenerate || running ? 'is-ready' : ''}>
          <CheckCircle2 size={14} /> {status}
        </span>
        <span className={queuedTaskCount ? 'has-queue' : ''}>
          <Layers3 size={14} /> {queuedTaskCount ? `${queuedTaskCount} 个批次排队` : '队列空闲'}
        </span>
      </div>
      <div>
        <span>上次保存：刚刚</span>
        <span><Save size={13} /> 自动保存</span>
      </div>
    </div>
  );
}

interface ImageSkillOperationsFooterProps {
  skillTitle: string;
  imageSize?: string;
  aspectRatio?: string;
  model?: string;
  strength?: number;
  count: number;
  onOpenSkill: () => void;
  onOpenSettings?: () => void;
}

function strengthLabel(value?: number) {
  if (!Number.isFinite(value)) return '80%';
  const normalized = (value as number) <= 1 ? (value as number) * 100 : value as number;
  return `${Math.round(normalized)}%`;
}

export function ImageSkillOperationsFooter({
  skillTitle,
  imageSize,
  aspectRatio,
  model,
  strength,
  count,
  onOpenSkill,
  onOpenSettings = onOpenSkill,
}: ImageSkillOperationsFooterProps) {
  return (
    <footer className="image-skill-operations-footer" aria-label="当前生成参数">
      <button type="button" onClick={onOpenSkill}>
        <WandSparkles size={14} /> 当前 Skill：<strong>{skillTitle}</strong>
      </button>
      <span><ImageIcon size={14} /> 分辨率：<strong>{imageSize || '跟随模型'}</strong></span>
      <span><Ratio size={14} /> 比例：<strong>{aspectRatio || '自动'}</strong></span>
      <span><Bot size={14} /> 模型：<strong>{model || '未选择'}</strong></span>
      <span><Gauge size={14} /> 风格强度：<strong>{strengthLabel(strength)}</strong></span>
      <span><Layers3 size={14} /> 生成数量：<strong>{Math.max(1, count)} 张</strong></span>
      <button type="button" className="image-skill-operations-footer__edit" onClick={onOpenSettings}>
        <SlidersHorizontal size={14} aria-hidden="true" /> 编辑参数
      </button>
      <span className="image-skill-operations-footer__cost">
        预计消耗：<Coins size={14} /> <strong>{Math.max(1, count) * 8} 积分</strong>
      </span>
    </footer>
  );
}
