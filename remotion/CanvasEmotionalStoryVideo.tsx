import type { CSSProperties } from 'react';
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

export const EMOTIONAL_VIDEO_WIDTH = 1920;
export const EMOTIONAL_VIDEO_HEIGHT = 1080;
export const EMOTIONAL_VIDEO_FPS = 30;
export const EMOTIONAL_VIDEO_DURATION_IN_FRAMES = 2940;

type StoryShot = {
  from: number;
  duration: number;
  image: string;
  tone: 'warm' | 'focus' | 'run' | 'deep' | 'human' | 'resolve';
  eyebrow: string;
  line: string;
  detail: string;
  visual: 'scatter' | 'canvas' | 'runway' | 'layers' | 'control' | 'finish';
};

const shots: StoryShot[] = [
  {
    from: 0,
    duration: 630,
    image: 'main-canvas-wide.png',
    tone: 'warm',
    eyebrow: '不是更漂亮的界面',
    line: '而是把过程留下来',
    detail: '提示词、参考图、参数和结果，从分散窗口回到同一张画布。',
    visual: 'scatter',
  },
  {
    from: 630,
    duration: 410,
    image: 'node-create-wide.png',
    tone: 'focus',
    eyebrow: '本地 AI 节点画布',
    line: '每一步都能连接',
    detail: 'Prompt、图片、模型调用和结果，不再只是孤立卡片。',
    visual: 'canvas',
  },
  {
    from: 1040,
    duration: 500,
    image: 'main-canvas-wide.png',
    tone: 'run',
    eyebrow: '从项目到运行',
    line: '校验、执行、沉淀',
    detail: '文本、图片资产、日志和历史记录会回到当前项目。',
    visual: 'runway',
  },
  {
    from: 1540,
    duration: 530,
    image: 'ui-optimized-preview.png',
    tone: 'deep',
    eyebrow: '真正的价值',
    line: '不是演示页，是工程边界',
    detail: '交互、状态、图校验、执行、模型网关和本地持久化被拆开。',
    visual: 'layers',
  },
  {
    from: 2070,
    duration: 410,
    image: 'image-edit-workspace.png',
    tone: 'human',
    eyebrow: 'AI coding',
    line: 'AI 加速，判断仍然由人完成',
    detail: '兼容、耦合、验收和质量收口，是我自己控制的部分。',
    visual: 'control',
  },
  {
    from: 2480,
    duration: 460,
    image: 'ui-optimized-preview.png',
    tone: 'resolve',
    eyebrow: '面试里的表达',
    line: '从想法，到作品',
    detail: '它展示的是把 AI 能力落到真实前端应用里的过程。',
    visual: 'finish',
  },
];

export const CanvasEmotionalStoryVideo = () => {
  return (
    <AbsoluteFill className="story-root">
      <StoryBackdrop />
      <Sequence from={18}>
        <Audio src={staticFile('remotion-assets/narration-emotional.mp3')} volume={1} />
      </Sequence>
      {shots.map((shot, index) => (
        <Sequence key={shot.eyebrow} from={shot.from} durationInFrames={shot.duration}>
          <StoryShot shot={shot} index={index} />
        </Sequence>
      ))}
      <StoryProgress />
    </AbsoluteFill>
  );
};

const StoryShot = ({ shot, index }: { shot: StoryShot; index: number }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const enter = spring({
    frame,
    fps,
    config: { damping: 20, stiffness: 62, mass: 1 },
  });
  const exit = interpolate(frame, [shot.duration - 42, shot.duration], [1, 0.18], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <AbsoluteFill className={`story-shot story-${shot.tone}`} style={{ opacity: exit }}>
      <CameraImage shot={shot} index={index} />
      <div className="story-vignette" />
      <div
        className="story-caption"
        style={{
          opacity: enter,
          transform: `translateY(${interpolate(enter, [0, 1], [28, 0])}px)`,
        }}
      >
        <span>{shot.eyebrow}</span>
        <h1>{shot.line}</h1>
        <p>{shot.detail}</p>
      </div>
      {shot.visual === 'scatter' && <ScatterVisual />}
      {shot.visual === 'canvas' && <CanvasVisual />}
      {shot.visual === 'runway' && <RunwayVisual />}
      {shot.visual === 'layers' && <LayerVisual />}
      {shot.visual === 'control' && <ControlVisual />}
      {shot.visual === 'finish' && <FinishVisual />}
    </AbsoluteFill>
  );
};

const CameraImage = ({ shot, index }: { shot: StoryShot; index: number }) => {
  const frame = useCurrentFrame();
  const scale = interpolate(frame, [0, shot.duration], [1.05, 1.14], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const x = interpolate(frame, [0, shot.duration], [index % 2 === 0 ? -36 : 30, index % 2 === 0 ? 34 : -28], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const y = interpolate(frame, [0, shot.duration], [index % 3 === 0 ? -18 : 22, index % 3 === 0 ? 24 : -16], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <Img
      className="story-camera-image"
      src={staticFile(`remotion-assets/${shot.image}`)}
      style={{
        transform: `translate(${x}px, ${y}px) scale(${scale})`,
      }}
    />
  );
};

const ScatterVisual = () => {
  const frame = useCurrentFrame();
  const words = ['提示词', '参考图', '模型参数', '生成结果'];
  return (
    <div className="story-scatter">
      {words.map((word, index) => {
        const move = interpolate(frame, [0, 250, 520], [0, 1, 1], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        });
        return (
          <span
            key={word}
            style={
              {
                '--i': index,
                transform: `translate(${(1 - move) * (index % 2 === 0 ? -90 : 90)}px, ${(1 - move) * (index < 2 ? -56 : 56)}px)`,
              } as CSSProperties
            }
          >
            {word}
          </span>
        );
      })}
    </div>
  );
};

const CanvasVisual = () => {
  const frame = useCurrentFrame();
  const progress = interpolate(frame, [40, 260], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <div className="story-node-map">
      <svg viewBox="0 0 700 300" aria-hidden="true">
        <path
          d="M82 152 C188 64, 292 244, 388 152 S550 74, 626 152"
          style={{ strokeDashoffset: 740 - progress * 740 }}
        />
      </svg>
      {['Prompt', 'Image', 'Model', 'Result'].map((node, index) => (
        <strong key={node} style={{ '--i': index } as CSSProperties}>
          {node}
        </strong>
      ))}
    </div>
  );
};

const RunwayVisual = () => {
  const frame = useCurrentFrame();
  const cursor = interpolate(frame, [20, 390], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <div className="story-runway">
      <div className="runway-line">
        <i style={{ left: `${8 + cursor * 84}%` }} />
      </div>
      {['创建项目', '连接节点', '校验图结构', '写回结果'].map((step, index) => (
        <span key={step} style={{ '--i': index } as CSSProperties}>
          {step}
        </span>
      ))}
    </div>
  );
};

const LayerVisual = () => {
  return (
    <div className="story-layers">
      {['交互层', '状态层', '图编译', '执行器', '模型网关', '本地持久化'].map((layer, index) => (
        <span key={layer} style={{ '--i': index } as CSSProperties}>
          {layer}
        </span>
      ))}
    </div>
  );
};

const ControlVisual = () => {
  return (
    <div className="story-control">
      <span>AI 辅助</span>
      <strong>人工把控</strong>
      <small>架构边界 / 数据兼容 / 验收标准</small>
    </div>
  );
};

const FinishVisual = () => {
  return (
    <div className="story-finish">
      {['产品判断', '复杂交互', '模型接入', '工程收口'].map((item, index) => (
        <span key={item} style={{ '--i': index } as CSSProperties}>
          {item}
        </span>
      ))}
    </div>
  );
};

const StoryBackdrop = () => {
  return (
    <AbsoluteFill className="story-backdrop">
      <div className="story-grid" />
      <div className="story-sweep story-sweep-a" />
      <div className="story-sweep story-sweep-b" />
    </AbsoluteFill>
  );
};

const StoryProgress = () => {
  const frame = useCurrentFrame();
  const width = interpolate(frame, [0, EMOTIONAL_VIDEO_DURATION_IN_FRAMES], [0, 100], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <div className="story-progress">
      <span style={{ width: `${width}%` }} />
    </div>
  );
};
