import { ArrowRight, Bot, Camera, ImageIcon, Layers3, Sparkles, Video, Workflow } from 'lucide-react';

export type ModeKey = 'image' | 'video' | 'agent' | 'director' | 'canvas';

interface ModeLandingProps {
  projectCount: number;
  currentProjectName?: string;
  onOpenMode: (mode: ModeKey) => void;
}

const modeCards: Array<{
  key: ModeKey;
  title: string;
  eyebrow: string;
  detail: string;
  icon: typeof ImageIcon;
}> = [
  {
    key: 'image',
    title: '生成图片',
    eyebrow: 'Image',
    detail: '提示词、参考图、比例、批量输出',
    icon: ImageIcon,
  },
  {
    key: 'video',
    title: '生成视频',
    eyebrow: 'Video',
    detail: '镜头、时长、画幅、动态描述',
    icon: Video,
  },
  {
    key: 'agent',
    title: 'Agent',
    eyebrow: 'Assistant',
    detail: '上下文、工具、任务链、结果整理',
    icon: Bot,
  },
  {
    key: 'director',
    title: '导演工作台',
    eyebrow: 'Director',
    detail: '3D 摆位、机位、构图、截图记录',
    icon: Camera,
  },
  {
    key: 'canvas',
    title: '无限画布',
    eyebrow: 'Canvas',
    detail: '项目、节点、连线、模型调用',
    icon: Workflow,
  },
];

export function ModeLanding({ projectCount, currentProjectName, onOpenMode }: ModeLandingProps) {
  return (
    <main className="mode-landing-shell">
      <section className="mode-landing-panel">
        <header className="mode-landing-header">
          <div>
            <span className="mode-landing-kicker">
              <Sparkles size={15} />
              AI Canvas Studio
            </span>
            <h1>创作工作台</h1>
            <p>图片、视频、Agent 与无限画布</p>
          </div>
          <div className="mode-landing-status">
            <Layers3 size={18} />
            <span>本地项目</span>
            <strong>{projectCount}</strong>
          </div>
        </header>

        <div className="mode-card-grid" aria-label="选择功能">
          {modeCards.map((card) => {
            const Icon = card.icon;
            const isCanvas = card.key === 'canvas';
            return (
              <button
                key={card.key}
                className={`mode-card ${isCanvas ? 'mode-card--canvas' : ''}`}
                type="button"
                onClick={() => onOpenMode(card.key)}
              >
                <span className="mode-card__icon" aria-hidden="true">
                  <Icon size={22} />
                </span>
                <span className="mode-card__eyebrow">{card.eyebrow}</span>
                <span className="mode-card__title">{card.title}</span>
                <span className="mode-card__detail">{card.detail}</span>
                {isCanvas && currentProjectName ? (
                  <span className="mode-card__project">当前项目：{currentProjectName}</span>
                ) : null}
                <span className="mode-card__action">
                  进入
                  <ArrowRight size={16} />
                </span>
              </button>
            );
          })}
        </div>
      </section>
    </main>
  );
}
