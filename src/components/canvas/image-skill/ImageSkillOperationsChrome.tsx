import {
  ArrowLeft,
  Bot,
  CheckCircle2,
  Clock3,
  Image as ImageIcon,
  House,
  Layers3,
  Ratio,
  Save,
  SlidersHorizontal,
  WandSparkles,
  X,
} from 'lucide-react';
import type { ReactNode } from 'react';

interface ImageSkillOperationsHeaderProps {
  skillTitle?: string;
  skillVersion?: number;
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
  skillTitle,
  skillVersion,
  modelControl,
  onOpenHistory,
  onReturnWorkspace,
  closeLabel,
  onClose,
}: ImageSkillOperationsHeaderProps) {
  return (
    <header className={'image-skill-operations-header ' + (modelControl ? 'has-model' : '')}>
      <div className="image-skill-operations-header__brand">
        <img className="image-skill-operations-header__brandmark" src="/brand-mark.svg" alt="" aria-hidden="true" draggable={false} />
        <div>
          <div>
            <strong id="image-skill-workbench-title">
              {'画布图片 Skill / ' + (skillTitle ?? '\u5546\u54c1\u573a\u666f\u56fe')}
            </strong>
          </div>
          <small>{'AI \u770b\u56fe \u00b7 \u4e3b\u52a8\u8ffd\u95ee \u00b7 \u81ea\u52a8\u5f62\u6210\u65b9\u6848'}</small>
        </div>
        <em
          data-testid="active-image-skill-version"
          title="当前执行的 Skill 版本"
        >
          {typeof skillVersion === 'number' ? `v${skillVersion}` : '\u5df2\u52a0\u8f7d'}
        </em>
      </div>

      <div className="image-skill-operations-header__model-stack">
        {modelControl ? <div className="image-skill-operations-header__model">{modelControl}</div> : null}
      </div>

      <div className="image-skill-operations-header__actions">
        <button type="button" data-testid="open-image-skill-history" onClick={onOpenHistory}>
          <Clock3 size={15} /> <span>{'\u4efb\u52a1\u5386\u53f2'}</span>
        </button>
        {onReturnWorkspace ? (
          <button className="image-skill-return-workspace" data-testid="return-project-workspace" type="button" onClick={onReturnWorkspace}>
            <ArrowLeft size={15} /> <span>{'返回项目'}</span>
          </button>
        ) : null}
        <button className="image-skill-return-canvas" type="button" onClick={onClose}>
          <House size={15} /> <span>{closeLabel ?? '\u8fd4\u56de\u65e0\u9650\u753b\u5e03'}</span>
        </button>
        <button className="is-icon image-skill-close" type="button" title={'\u5173\u95ed'} aria-label={'\u5173\u95ed\u751f\u56fe\u5de5\u4f5c\u53f0'} onClick={onClose}>
          <X size={19} />
        </button>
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
  providerId?: string;
  count: number;
  onOpenSkill: () => void;
  onOpenSettings?: () => void;
}

export function ImageSkillOperationsFooter({
  skillTitle,
  imageSize,
  aspectRatio,
  model,
  providerId,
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
      <span><Layers3 size={14} /> 生成数量：<strong>{Math.max(1, count)} 张</strong></span>
      <button type="button" className="image-skill-operations-footer__edit" onClick={onOpenSettings}>
        <SlidersHorizontal size={14} aria-hidden="true" /> 编辑参数
      </button>
    </footer>
  );
}
