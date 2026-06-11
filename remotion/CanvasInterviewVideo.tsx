import type { CSSProperties, ReactNode } from 'react';
import {
  AbsoluteFill,
  Audio,
  Img,
  Sequence,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';

export const VIDEO_WIDTH = 1920;
export const VIDEO_HEIGHT = 1080;
export const VIDEO_FPS = 30;
export const VIDEO_DURATION_IN_FRAMES = 2700;

type Theme = 'mint' | 'blue' | 'amber' | 'ink';

type StoryScene = {
  from: number;
  duration: number;
  kicker: string;
  title: string;
  body: string;
  bullets: string[];
  image?: string;
  theme: Theme;
  mode: 'hero' | 'problem' | 'workflow' | 'architecture' | 'collaboration' | 'closing';
};

const scenes: StoryScene[] = [
  {
    from: 0,
    duration: 420,
    kicker: '01 / PROJECT',
    title: '本地 AI 节点画布',
    body: '把提示词、图片、模型调用和生成结果，从聊天窗口拆出来，放进一个可视化、可追踪、可复用的自由画布。',
    bullets: ['React + TypeScript + Vite', '项目级本地保存', '节点、端口、连线、执行结果统一管理'],
    image: 'main-canvas-wide.png',
    theme: 'mint',
    mode: 'hero',
  },
  {
    from: 420,
    duration: 420,
    kicker: '02 / WHY',
    title: '复杂 AI 创作需要流程视图',
    body: '真实创作里不只有一次问答，还会有参考图、提示词版本、模型参数、生成历史和后续修图。',
    bullets: ['信息不再散落在多个聊天窗口', '每一步都能被连接、复盘和复用', '适合长链路创作与面试展示'],
    image: 'node-create-wide.png',
    theme: 'blue',
    mode: 'problem',
  },
  {
    from: 840,
    duration: 450,
    kicker: '03 / FLOW',
    title: '从项目到运行的完整链路',
    body: '创建本地项目，添加 Prompt、图片、模型调用和结果节点，通过 text、image、json 等端口连接，运行后把结果写回当前项目。',
    bullets: ['节点注册表定义运行能力', '运行前校验图结构', '结果、日志、图片资产可沉淀'],
    image: 'main-canvas-wide.png',
    theme: 'amber',
    mode: 'workflow',
  },
  {
    from: 1290,
    duration: 480,
    kicker: '04 / ENGINEERING',
    title: '工程闭环，不只是 UI demo',
    body: '主画布、状态存储、图编译、节点执行、模型网关和本地持久化被拆成清晰边界，方便继续优化和维护。',
    bullets: ['WorkflowCanvas 负责主交互', 'workflowStore 管理项目级画布状态', 'graphCompiler 与 canvasRunner 承接执行链路'],
    theme: 'ink',
    mode: 'architecture',
  },
  {
    from: 1770,
    duration: 450,
    kicker: '05 / AI CODING',
    title: 'AI 辅助加速，质量边界自己控制',
    body: 'AI 用来辅助需求拆解、代码生成、重构建议和问题定位；架构边界、数据兼容、验收命令和发布收口由我控制。',
    bullets: ['从旧 director/storyboard 逐步转向自由画布', '保留 localStorage 与 IndexedDB 兼容', '用 TypeScript、smoke check 和 checklist 收口'],
    image: 'image-edit-workspace.png',
    theme: 'blue',
    mode: 'collaboration',
  },
  {
    from: 2220,
    duration: 480,
    kicker: '06 / OUTCOME',
    title: '可运行、可维护、可讲清楚',
    body: '这个项目展示的是从产品判断、复杂前端交互、模型接入到本地持久化的完整落地能力，适合作为简历作品集的加分项。',
    bullets: ['真实产品界面', '清晰架构叙事', '面试时可快速展开技术细节'],
    image: 'ui-optimized-preview.png',
    theme: 'mint',
    mode: 'closing',
  },
];

export const CanvasInterviewVideo = () => {
  return (
    <AbsoluteFill className="video-root">
      <VideoBackground />
      <Sequence from={12}>
        <Audio src={staticFile('remotion-assets/narration.wav')} volume={0.98} />
      </Sequence>
      {scenes.map((scene, index) => (
        <Sequence key={scene.kicker} from={scene.from} durationInFrames={scene.duration}>
          <StoryScene scene={scene} index={index} />
        </Sequence>
      ))}
      <GlobalProgress />
    </AbsoluteFill>
  );
};

const StoryScene = ({ scene, index }: { scene: StoryScene; index: number }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const entrance = spring({
    frame,
    fps,
    config: {
      damping: 18,
      stiffness: 70,
      mass: 0.9,
    },
  });
  const exit = interpolate(frame, [scene.duration - 36, scene.duration], [1, 0.9], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const titleY = interpolate(entrance, [0, 1], [34, 0]);

  return (
    <AbsoluteFill className={`scene scene-${scene.theme}`}>
      <div className="scene-shell" style={{ opacity: exit }}>
        <main
          className="copy-panel"
          style={{
            transform: `translateY(${titleY}px)`,
            opacity: entrance,
          }}
        >
          <div className="kicker-row">
            <span className="kicker">{scene.kicker}</span>
            <span className="time-pill">90 秒作品集短片</span>
          </div>
          <h1>{scene.title}</h1>
          <p className="scene-body">{scene.body}</p>
          <ul className="bullet-list">
            {scene.bullets.map((bullet, bulletIndex) => (
              <li key={bullet}>
                <span>{String(bulletIndex + 1).padStart(2, '0')}</span>
                {bullet}
              </li>
            ))}
          </ul>
        </main>

        <section className="visual-panel">
          {scene.mode === 'hero' && <HeroVisual image={scene.image} />}
          {scene.mode === 'problem' && <ProblemVisual image={scene.image} />}
          {scene.mode === 'workflow' && <WorkflowVisual image={scene.image} />}
          {scene.mode === 'architecture' && <ArchitectureVisual />}
          {scene.mode === 'collaboration' && <CollaborationVisual image={scene.image} />}
          {scene.mode === 'closing' && <ClosingVisual image={scene.image} index={index} />}
        </section>
      </div>
    </AbsoluteFill>
  );
};

const HeroVisual = ({ image }: { image?: string }) => {
  return (
    <div className="hero-visual">
      <ScreenshotFrame image={image} label="AI 节点画布 / 自由连接工作流" />
      <NodeFlow compact={false} />
    </div>
  );
};

const ProblemVisual = ({ image }: { image?: string }) => {
  const frame = useCurrentFrame();
  const drift = interpolate(frame, [0, 420], [0, -18], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <div className="problem-visual">
      <div className="problem-stack" style={{ transform: `translateY(${drift}px)` }}>
        {['参考图', '提示词版本', '模型参数', '生成结果', '历史记录'].map((item, index) => (
          <div className="problem-card" key={item} style={{ '--delay': index } as CSSProperties}>
            <span>{item}</span>
            <strong>需要被组织</strong>
          </div>
        ))}
      </div>
      <ScreenshotFrame image={image} label="节点创建与素材沉淀" />
    </div>
  );
};

const WorkflowVisual = ({ image }: { image?: string }) => {
  return (
    <div className="workflow-visual">
      <ScreenshotFrame image={image} label="从 Prompt 到模型调用再到结果节点" />
      <div className="workflow-strip">
        {['Project', 'Prompt', 'Image', 'Model Call', 'Result'].map((step, index) => (
          <div className="workflow-step" key={step}>
            <span>{index + 1}</span>
            <strong>{step}</strong>
          </div>
        ))}
      </div>
    </div>
  );
};

const ArchitectureVisual = () => {
  const layers = [
    ['WorkflowCanvas', '画布交互与主视图'],
    ['workflowStore', '节点、连线、配置、结果'],
    ['graphCompiler', '端口、依赖、环校验'],
    ['canvasRunner', '节点调度与执行'],
    ['LLM / Image Gateway', '文本与图片模型接入'],
    ['projectStorage / IndexedDB', '项目与图片资产持久化'],
  ];

  return (
    <div className="architecture-visual">
      <div className="architecture-map">
        {layers.map(([name, detail], index) => (
          <div className="architecture-layer" key={name}>
            <span>{String(index + 1).padStart(2, '0')}</span>
            <div>
              <strong>{name}</strong>
              <small>{detail}</small>
            </div>
          </div>
        ))}
      </div>
      <div className="architecture-note">
        <strong>核心判断</strong>
        <p>把 provider、执行引擎和本地持久化拆开，后续优化不会把主画布越改越重。</p>
      </div>
    </div>
  );
};

const CollaborationVisual = ({ image }: { image?: string }) => {
  return (
    <div className="collaboration-visual">
      <ScreenshotFrame image={image} label="高级图片编辑与结果管理" />
      <div className="quality-board">
        <QualityItem label="需求拆解" value="AI 辅助" />
        <QualityItem label="架构边界" value="人工把控" />
        <QualityItem label="兼容策略" value="保留数据" />
        <QualityItem label="验收收口" value="TypeScript + Smoke" />
      </div>
    </div>
  );
};

const ClosingVisual = ({ image }: { image?: string; index: number }) => {
  return (
    <div className="closing-visual">
      <ScreenshotFrame image={image} label="最终可展示界面" />
      <div className="closing-badges">
        {['产品判断', '复杂交互', '模型接入', '本地持久化', 'AI 协作开发'].map((badge) => (
          <span key={badge}>{badge}</span>
        ))}
      </div>
    </div>
  );
};

const ScreenshotFrame = ({ image, label }: { image?: string; label: string }) => {
  const frame = useCurrentFrame();
  const scale = interpolate(frame, [0, 420], [1.015, 1.055], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <div className="screenshot-frame">
      <div className="window-bar">
        <span />
        <span />
        <span />
        <strong>{label}</strong>
      </div>
      {image ? (
        <Img
          className="screenshot-image"
          src={staticFile(`remotion-assets/${image}`)}
          style={{ transform: `scale(${scale})` }}
        />
      ) : null}
    </div>
  );
};

const NodeFlow = ({ compact }: { compact: boolean }) => {
  const frame = useCurrentFrame();
  const nodes = compact
    ? ['Prompt', 'Model', 'Result']
    : ['Prompt', 'Image', 'Model', 'Optimize', 'Result'];
  const lineProgress = interpolate(frame, [20, 110], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <div className={`node-flow ${compact ? 'node-flow-compact' : ''}`}>
      <svg className="node-flow-lines" viewBox="0 0 860 170" aria-hidden="true">
        <path
          d="M120 84 C260 12, 330 145, 455 84 S650 34, 760 84"
          style={{ strokeDashoffset: 760 - 760 * lineProgress }}
        />
      </svg>
      {nodes.map((node, index) => (
        <div className="flow-node" key={node} style={{ '--i': index } as CSSProperties}>
          <span />
          <strong>{node}</strong>
        </div>
      ))}
    </div>
  );
};

const QualityItem = ({ label, value }: { label: string; value: string }) => {
  return (
    <div className="quality-item">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
};

const VideoBackground = () => {
  return (
    <AbsoluteFill className="video-background">
      <div className="grid-layer" />
      <div className="soft-band soft-band-a" />
      <div className="soft-band soft-band-b" />
    </AbsoluteFill>
  );
};

const GlobalProgress = () => {
  const frame = useCurrentFrame();
  const width = interpolate(frame, [0, VIDEO_DURATION_IN_FRAMES], [0, 100], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const activeScene = scenes.findIndex(
    (scene) => frame >= scene.from && frame < scene.from + scene.duration,
  );

  return (
    <div className="global-progress">
      <div className="global-progress-track">
        <span style={{ width: `${width}%` }} />
      </div>
      <div className="scene-dots">
        {scenes.map((scene, index) => (
          <i key={scene.kicker} className={index === activeScene ? 'active' : ''} />
        ))}
      </div>
    </div>
  );
};

export const Caption = ({ children }: { children: ReactNode }) => {
  return <p className="caption">{children}</p>;
};
