import type {CSSProperties, ReactNode} from 'react';
import {
  AbsoluteFill,
  Easing,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import {
  Box,
  Check,
  ChevronDown,
  Image as ImageIcon,
  Link2,
  LoaderCircle,
  Play,
  Save,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import './material-mvp-preview.css';

export const MATERIAL_MVP_VIDEO_WIDTH = 720;
export const MATERIAL_MVP_VIDEO_HEIGHT = 1280;
export const MATERIAL_MVP_VIDEO_FPS = 30;
export const MATERIAL_MVP_VIDEO_DURATION_IN_FRAMES = 1260;

type Tone = {
  main: string;
  deep: string;
  light: string;
  glow: string;
};

const MINT: Tone = {
  main: '#74dcb0',
  deep: '#174c37',
  light: '#dff8ec',
  glow: 'rgba(83, 228, 165, 0.48)',
};

const AMBER: Tone = {
  main: '#d99650',
  deep: '#6a351e',
  light: '#f7dfc4',
  glow: 'rgba(231, 154, 79, 0.5)',
};

function clampInterpolate(frame: number, input: number[], output: number[]) {
  return interpolate(frame, input, output, {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.inOut(Easing.cubic),
  });
}

function appear(frame: number, from: number, duration = 18) {
  return clampInterpolate(frame, [from, from + duration], [0, 1]);
}

function currentTone(frame: number): Tone {
  const progress = clampInterpolate(frame, [755, 850], [0, 1]);
  const mix = (from: string, to: string) => {
    const parse = (value: string) => value.match(/[\da-f]{2}/gi)?.map((part) => Number.parseInt(part, 16)) ?? [0, 0, 0];
    const a = parse(from);
    const b = parse(to);
    const channel = (index: number) => Math.round(a[index] + (b[index] - a[index]) * progress);
    return `rgb(${channel(0)}, ${channel(1)}, ${channel(2)})`;
  };
  return {
    main: mix(MINT.main, AMBER.main),
    deep: mix(MINT.deep, AMBER.deep),
    light: mix(MINT.light, AMBER.light),
    glow: progress < 0.5 ? MINT.glow : AMBER.glow,
  };
}

export const MaterialMvpPreviewVideo = () => {
  const frame = useCurrentFrame();
  const tone = currentTone(frame);
  const introOpacity = clampInterpolate(frame, [0, 12, 72, 94], [0, 1, 1, 0]);
  const outroOpacity = clampInterpolate(frame, [1165, 1192, 1259], [0, 1, 1]);
  const camera = cameraTransform(frame);

  return (
    <AbsoluteFill className="mvp-root">
      <div className="mvp-ambient mvp-ambient-a" />
      <div className="mvp-ambient mvp-ambient-b" />
      <CanvasHeader frame={frame} />
      <div className="mvp-viewport">
        <div
          className="mvp-world"
          style={{
            transform: `translate3d(${camera.x}px, ${camera.y}px, 0) scale(${camera.scale})`,
          }}
        >
          <CanvasEdges frame={frame} tone={tone} />
          <ReferenceImageNode frame={frame} />
          <MaterialNode frame={frame} tone={tone} />
          <MaterialEditor frame={frame} tone={tone} />
          <Scene3DNode frame={frame} tone={tone} />
          <PromptNode frame={frame} />
          <GeneratorNode frame={frame} />
          <ResultNode frame={frame} tone={tone} />
          <CreateMaterialMenu frame={frame} />
        </div>
      </div>
      <Cursor frame={frame} />
      <SceneCaption frame={frame} />
      <VideoProgress frame={frame} />

      <AbsoluteFill className="mvp-intro" style={{opacity: introOpacity}}>
        <div className="mvp-intro-mark"><Sparkles size={26} /></div>
        <span>AI NODE CANVAS · MATERIAL MVP</span>
        <h1>图片到 3D 材质<br />再到 AI 成图</h1>
        <p>完成后的视觉效果样片</p>
      </AbsoluteFill>

      <AbsoluteFill className="mvp-outro" style={{opacity: outroOpacity, pointerEvents: 'none'}}>
        <div className="mvp-outro-card">
          <span>VISUAL PROTOTYPE</span>
          <h2>这就是 MVP 完成后的核心体验</h2>
          <p>确认视觉与交互方向后，再进入正式功能开发。</p>
          <div><Check size={18} /> 等待你的确认</div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

function cameraTransform(frame: number) {
  if (frame < 500) {
    return {
      x: clampInterpolate(frame, [0, 120, 280, 500], [10, 6, -138, -205]),
      y: clampInterpolate(frame, [0, 120, 280, 500], [126, 112, 66, -24]),
      scale: clampInterpolate(frame, [0, 120, 500], [0.76, 0.76, 0.79]),
    };
  }
  if (frame < 940) {
    return {
      x: clampInterpolate(frame, [500, 620, 940], [-205, -195, -195]),
      y: clampInterpolate(frame, [500, 620, 940], [-24, -560, -560]),
      scale: clampInterpolate(frame, [500, 620, 940], [0.79, 0.9, 0.9]),
    };
  }
  return {
    x: clampInterpolate(frame, [940, 1050, 1160], [-195, -145, -145]),
    y: clampInterpolate(frame, [940, 1050, 1160], [-560, -610, -610]),
    scale: clampInterpolate(frame, [940, 1050, 1160], [0.9, 0.76, 0.76]),
  };
}

const CanvasHeader = ({frame}: {frame: number}) => {
  const saved = frame > 945;
  return (
    <div className="mvp-header">
      <div className="mvp-project-pill">
        <span className="mvp-project-logo"><Sparkles size={15} /></span>
        <div><strong>AI 节点画布</strong><small>材质工作流 / MVP</small></div>
      </div>
      <div className="mvp-header-actions">
        <span><Link2 size={14} /> 连接</span>
        <span className={saved ? 'is-saved' : ''}>
          {saved ? <Check size={14} /> : <LoaderCircle size={14} />}
          {saved ? '已保存' : '自动保存'}
        </span>
      </div>
    </div>
  );
};

const CanvasEdges = ({frame, tone}: {frame: number; tone: Tone}) => {
  const imageToMaterial = clampInterpolate(frame, [100, 166], [0, 1]);
  const materialToScene = clampInterpolate(frame, [555, 645], [0, 1]);
  const promptToGenerator = clampInterpolate(frame, [930, 995], [0, 1]);
  const sceneToGenerator = clampInterpolate(frame, [955, 1025], [0, 1]);
  const generatorToResult = clampInterpolate(frame, [1040, 1110], [0, 1]);

  return (
    <svg className="mvp-edges" viewBox="0 0 1120 1880" aria-hidden="true">
      <Edge path="M380 405 C420 405 418 430 455 430" progress={imageToMaterial} color="#45b5ea" />
      <Edge path="M765 480 C852 480 805 820 885 820" progress={materialToScene} color={tone.main} glow={tone.glow} />
      <Edge path="M350 1425 C390 1425 390 1460 430 1460" progress={promptToGenerator} color="#61d3a4" />
      <Edge path="M580 1144 C630 1240 570 1320 610 1390" progress={sceneToGenerator} color="#a78bfa" />
      <Edge path="M700 1460 C770 1460 760 1485 815 1485" progress={generatorToResult} color="#f1bd65" />
    </svg>
  );
};

const Edge = ({path, progress, color, glow}: {path: string; progress: number; color: string; glow?: string}) => (
  <>
    <path className="mvp-edge-back" d={path} />
    <path
      className="mvp-edge-live"
      d={path}
      pathLength={1}
      style={{
        stroke: color,
        strokeDasharray: 1,
        strokeDashoffset: 1 - progress,
        filter: `drop-shadow(0 0 8px ${glow ?? color})`,
      }}
    />
  </>
);

const Node = ({
  className = '',
  icon,
  title,
  eyebrow,
  selected,
  status,
  children,
  style,
}: {
  className?: string;
  icon: ReactNode;
  title: string;
  eyebrow: string;
  selected?: boolean;
  status?: string;
  children: ReactNode;
  style?: CSSProperties;
}) => (
  <section className={`mvp-node ${selected ? 'is-selected' : ''} ${className}`} style={style}>
    <header>
      <span className="mvp-node-icon">{icon}</span>
      <div><small>{eyebrow}</small><strong>{title}</strong></div>
      {status ? <em>{status}</em> : null}
    </header>
    {children}
  </section>
);

const ReferenceImageNode = ({frame}: {frame: number}) => {
  const selected = frame >= 72 && frame < 170;
  return (
    <Node
      className="mvp-reference-node"
      icon={<ImageIcon size={18} />}
      eyebrow="IMAGE INPUT"
      title="磨砂透明材质参考"
      selected={selected}
      status="1 张图片"
      style={{left: 80, top: 230, width: 300}}
    >
      <div className="mvp-reference-art">
        <div className="mvp-reference-product">
          <span className="mvp-ref-cap" />
          <span className="mvp-ref-body" />
          <span className="mvp-ref-highlight" />
        </div>
        <div className="mvp-reference-note">保留半透明、薄荷绿与细腻磨砂表面</div>
      </div>
      <div className="mvp-node-footer"><span>2048 × 2048</span><span>PNG</span></div>
      <span className="mvp-port mvp-port-output" />
    </Node>
  );
};

const CreateMaterialMenu = ({frame}: {frame: number}) => {
  const opacity = clampInterpolate(frame, [112, 124, 157, 170], [0, 1, 1, 0]);
  return (
    <div className="mvp-create-menu" style={{opacity, transform: `translateY(${(1 - opacity) * 12}px)`}}>
      <small>引用图片创建</small>
      <div><span><Sparkles size={18} /></span><strong>创建材质</strong><em>AI + PBR</em></div>
      <div><span><ImageIcon size={18} /></span><strong>图片生成</strong><em>参考图</em></div>
    </div>
  );
};

const MaterialNode = ({frame, tone}: {frame: number; tone: Tone}) => {
  const entrance = spring({frame: Math.max(0, frame - 145), fps: 30, config: {damping: 18, stiffness: 90}});
  const running = frame >= 182 && frame < 290;
  const ready = frame >= 290;
  const selected = frame >= 170 && frame < 520;
  const generation = clampInterpolate(frame, [185, 280], [0, 1]);
  const roughness = clampInterpolate(frame, [340, 430], [0.18, 0.58]);

  return (
    <Node
      className="mvp-material-node"
      icon={<Sparkles size={18} />}
      eyebrow="PBR MATERIAL"
      title="AI 磨砂透明材质"
      selected={selected}
      status={running ? '生成中' : ready ? '材质就绪' : '等待生成'}
      style={{
        left: 455,
        top: 250,
        width: 310,
        opacity: entrance,
        transform: `scale(${0.9 + entrance * 0.1})`,
      }}
    >
      <div className="mvp-material-stage">
        <MaterialSphere tone={tone} ready={ready} roughness={roughness} />
        {running ? (
          <div className="mvp-generation-overlay">
            <LoaderCircle size={22} />
            <strong>生成无缝纹理</strong>
            <span><i style={{width: `${generation * 100}%`}} /></span>
            <small>{Math.round(generation * 100)}%</small>
          </div>
        ) : null}
      </div>
      <div className="mvp-map-row">
        {['Base', 'Normal', 'Rough'].map((label, index) => (
          <span key={label} className={ready ? 'is-ready' : ''}>
            <i style={{background: index === 0 ? tone.main : index === 1 ? '#8399ff' : '#aeb7b3'}} />
            {label}
          </span>
        ))}
      </div>
      <button className="mvp-primary-button">
        {running ? <LoaderCircle size={16} /> : <Play size={16} />}
        {ready ? '重新生成' : running ? '生成中…' : '生成材质'}
      </button>
      <span className="mvp-port mvp-port-input" />
      <span className="mvp-port mvp-port-output mvp-port-material" style={{background: tone.main, boxShadow: `0 0 16px ${tone.glow}`}} />
    </Node>
  );
};

const MaterialSphere = ({tone, ready, roughness}: {tone: Tone; ready: boolean; roughness: number}) => {
  const shine = 0.78 - roughness * 0.45;
  return (
    <div
      className={`mvp-material-sphere ${ready ? 'is-ready' : ''}`}
      style={{
        '--sphere-main': ready ? tone.main : '#d9dedb',
        '--sphere-deep': ready ? tone.deep : '#77817c',
        '--sphere-light': ready ? tone.light : '#f4f6f5',
        '--sphere-shine': shine,
        boxShadow: `0 30px 40px -24px ${tone.glow}`,
      } as CSSProperties}
    />
  );
};

const MaterialEditor = ({frame, tone}: {frame: number; tone: Tone}) => {
  const opacity = clampInterpolate(frame, [312, 334, 505, 525], [0, 1, 1, 0]);
  const roughness = clampInterpolate(frame, [350, 430], [22, 58]);
  const transmission = clampInterpolate(frame, [395, 465], [38, 76]);
  const tintProgress = clampInterpolate(frame, [755, 850], [0, 1]);
  return (
    <aside className="mvp-material-editor" style={{opacity, transform: `translateX(${(1 - opacity) * 22}px)`}}>
      <header><span><SlidersHorizontal size={17} /></span><div><small>MATERIAL SETTINGS</small><strong>实时材质参数</strong></div></header>
      <label><span>颜色 Tint</span><div className="mvp-color-value"><i style={{background: tone.main}} /><em>{tintProgress > 0.55 ? '#D99650' : '#74DCB0'}</em></div></label>
      <Slider label="粗糙度" value={roughness} />
      <Slider label="透光率" value={transmission} />
      <Slider label="法线强度" value={42} />
      <div className="mvp-editor-tabs"><span className="is-active">基础</span><span>高级</span><ChevronDown size={14} /></div>
      <small className="mvp-editor-hint"><Check size={13} /> 参数变化将同步到已连接的 3D 模型</small>
    </aside>
  );
};

const Slider = ({label, value}: {label: string; value: number}) => (
  <label className="mvp-slider">
    <span><strong>{label}</strong><em>{Math.round(value)}%</em></span>
    <i><b style={{width: `${value}%`}} /><u style={{left: `${value}%`}} /></i>
  </label>
);

const Scene3DNode = ({frame, tone}: {frame: number; tone: Tone}) => {
  const entrance = spring({frame: Math.max(0, frame - 500), fps: 30, config: {damping: 19, stiffness: 72}});
  const connected = frame >= 645;
  const stale = frame >= 805 && frame < 930;
  const saved = frame >= 930;
  const selected = frame >= 520 && frame < 970;
  const rotate = clampInterpolate(frame, [660, 760], [-8, 5]);

  return (
    <Node
      className="mvp-scene-node"
      icon={<Box size={18} />}
      eyebrow="3D SCENE · GLB"
      title="产品扣具 / 3D 取景"
      selected={selected}
      status={stale ? '快照已过期' : saved ? '快照已更新' : connected ? '材质已连接' : '3 个材质槽'}
      style={{
        left: 350,
        top: 760,
        width: 530,
        opacity: entrance,
        transform: `scale(${0.92 + entrance * 0.08})`,
      }}
    >
      <div className="mvp-material-slot-rail">
        <Slot label="Shell" active={connected} color={connected ? tone.main : '#b8c1bd'} />
        <Slot label="Frame" active={false} color="#252b2a" />
        <Slot label="Logo" active={false} color="#edf1ef" />
      </div>
      <div className="mvp-scene-stage">
        <div className="mvp-scene-grid" />
        <Buckle tone={tone} connected={connected} rotate={rotate} />
        {selected && connected ? <TransformGizmo /> : null}
        {stale ? <div className="mvp-stale-badge"><LoaderCircle size={14} /> 材质已变化，需要更新快照</div> : null}
        {saved ? <div className="mvp-saved-badge"><Check size={14} /> 已写入最新 3D 快照</div> : null}
      </div>
      <div className="mvp-scene-actions">
        <span><SlidersHorizontal size={15} /> 调整视角</span>
        <button className={stale ? 'is-attention' : ''}><Save size={15} /> 保存快照</button>
      </div>
      <span className="mvp-port mvp-port-output mvp-scene-output" />
    </Node>
  );
};

const Slot = ({label, active, color}: {label: string; active: boolean; color: string}) => (
  <div className={`mvp-slot ${active ? 'is-active' : ''}`}>
    <i style={{background: color}} />
    <span>{label}</span>
    {active ? <Check size={11} /> : null}
  </div>
);

const Buckle = ({tone, connected, rotate}: {tone: Tone; connected: boolean; rotate: number}) => (
  <div className="mvp-buckle-wrap" style={{transform: `translate(-50%, -50%) rotate(${rotate}deg)`}}>
    <svg className="mvp-buckle" viewBox="0 0 420 250">
      <defs>
        <linearGradient id="strapGradient" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#26332f" />
          <stop offset="0.52" stopColor="#47685c" />
          <stop offset="1" stopColor="#18231f" />
        </linearGradient>
        <linearGradient id="bodyGradient" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={connected ? tone.light : '#f3f5f4'} stopOpacity={connected ? 0.92 : 1} />
          <stop offset="0.38" stopColor={connected ? tone.main : '#b7c0bc'} stopOpacity={connected ? 0.78 : 1} />
          <stop offset="1" stopColor={connected ? tone.deep : '#515c57'} stopOpacity={connected ? 0.9 : 1} />
        </linearGradient>
        <filter id="buckleShadow" x="-30%" y="-30%" width="160%" height="180%">
          <feDropShadow dx="0" dy="18" stdDeviation="14" floodColor="#16231f" floodOpacity="0.28" />
        </filter>
      </defs>
      <path d="M6 84 C64 62 103 60 145 76 L143 172 C91 188 48 186 4 164 Z" fill="url(#strapGradient)" opacity="0.92" />
      <path d="M274 70 C318 54 365 56 418 82 L417 168 C366 190 322 190 277 174 Z" fill="url(#strapGradient)" opacity="0.92" />
      <g filter="url(#buckleShadow)">
        <path d="M113 48 Q132 22 166 27 L275 35 Q309 37 321 67 L311 184 Q304 215 270 220 L157 216 Q126 213 112 184 Z" fill="url(#bodyGradient)" stroke="rgba(255,255,255,.74)" strokeWidth="5" />
        <path d="M144 71 Q158 51 184 54 L257 58 Q280 60 287 82 L279 166 Q276 189 252 191 L177 188 Q153 186 145 165 Z" fill="rgba(18,28,25,.52)" stroke="rgba(255,255,255,.28)" strokeWidth="3" />
        <rect x="162" y="93" width="108" height="58" rx="18" fill="rgba(255,255,255,.14)" />
        <path d="M191 112 L210 95 L236 111 L226 142 L198 139 Z" fill="rgba(255,255,255,.9)" />
        <text x="218" y="174" textAnchor="middle" fill="rgba(255,255,255,.92)" fontSize="17" fontWeight="700">CANVAS LAB</text>
      </g>
    </svg>
  </div>
);

const TransformGizmo = () => (
  <div className="mvp-gizmo" aria-hidden="true">
    <i className="gizmo-x" /><i className="gizmo-y" /><i className="gizmo-z" />
    <b className="gizmo-ring-a" /><b className="gizmo-ring-b" />
  </div>
);

const PromptNode = ({frame}: {frame: number}) => {
  const opacity = appear(frame, 900, 24);
  return (
    <Node
      className="mvp-prompt-node"
      icon={<Sparkles size={17} />}
      eyebrow="PROMPT"
      title="产品场景视觉"
      style={{left: 40, top: 1325, width: 310, opacity}}
    >
      <p>保持 3D 扣具结构与最新琥珀材质，连接真实织带，柔和棚拍光线，极简品牌广告。</p>
      <span className="mvp-port mvp-port-output" />
    </Node>
  );
};

const GeneratorNode = ({frame}: {frame: number}) => {
  const opacity = appear(frame, 940, 24);
  const running = frame >= 1015 && frame < 1090;
  const progress = clampInterpolate(frame, [1018, 1085], [0, 1]);
  return (
    <Node
      className="mvp-generator-node"
      icon={<Sparkles size={18} />}
      eyebrow="IMAGE GENERATOR"
      title="3D 参考图生图"
      selected={frame >= 980 && frame < 1115}
      status={running ? '生成中' : frame >= 1090 ? '完成' : '2 个输入'}
      style={{left: 430, top: 1330, width: 270, opacity}}
    >
      <div className="mvp-generator-inputs"><span>Prompt</span><span>3D 快照</span></div>
      <div className="mvp-generator-model"><strong>Gemini Image</strong><small>1:1 · 2K</small></div>
      <button className="mvp-primary-button"><Play size={16} /> {running ? `生成 ${Math.round(progress * 100)}%` : '生成图片'}</button>
      <span className="mvp-port mvp-port-input" />
      <span className="mvp-port mvp-port-output" />
    </Node>
  );
};

const ResultNode = ({frame, tone}: {frame: number; tone: Tone}) => {
  const entrance = spring({frame: Math.max(0, frame - 1080), fps: 30, config: {damping: 18, stiffness: 68}});
  return (
    <Node
      className="mvp-result-node"
      icon={<ImageIcon size={18} />}
      eyebrow="AI GENERATED IMAGE"
      title="最终场景图"
      status="已生成"
      selected={frame >= 1110}
      style={{left: 815, top: 1300, width: 330, opacity: entrance, transform: `scale(${0.9 + entrance * 0.1})`}}
    >
      <div className="mvp-result-art" style={{'--result-tone': tone.main, '--result-deep': tone.deep} as CSSProperties}>
        <div className="mvp-result-strap mvp-result-strap-a" />
        <div className="mvp-result-strap mvp-result-strap-b" />
        <Buckle tone={tone} connected rotate={-5} />
        <span className="mvp-result-glow" />
        <strong>FORM × MATERIAL</strong>
      </div>
      <div className="mvp-node-footer"><span>2048 × 2048</span><span>下载 · 编辑</span></div>
    </Node>
  );
};

const Cursor = ({frame}: {frame: number}) => {
  const points = [
    {f: 70, x: 280, y: 430},
    {f: 108, x: 298, y: 420},
    {f: 145, x: 360, y: 420},
    {f: 200, x: 402, y: 650},
    {f: 360, x: 570, y: 440},
    {f: 430, x: 570, y: 520},
    {f: 552, x: 438, y: 265},
    {f: 640, x: 80, y: 230},
    {f: 780, x: 360, y: 330},
    {f: 920, x: 525, y: 525},
    {f: 1015, x: 285, y: 560},
    {f: 1120, x: 575, y: 550},
  ];
  const x = interpolate(frame, points.map((point) => point.f), points.map((point) => point.x), {
    extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.cubic),
  });
  const y = interpolate(frame, points.map((point) => point.f), points.map((point) => point.y), {
    extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.cubic),
  });
  const clickFrames = [145, 200, 372, 430, 640, 800, 922, 1018];
  const click = Math.max(...clickFrames.map((value) => 1 - Math.min(1, Math.abs(frame - value) / 10)));
  const opacity = clampInterpolate(frame, [58, 72, 1140, 1160], [0, 1, 1, 0]);
  return (
    <div className="mvp-cursor" style={{left: x, top: y, opacity}}>
      <span style={{transform: `scale(${1 + click * 1.8})`, opacity: click * 0.8}} />
      <svg viewBox="0 0 34 40"><path d="M3 2 L29 24 L18 26 L23 37 L16 40 L11 28 L3 35 Z" /></svg>
    </div>
  );
};

const SceneCaption = ({frame}: {frame: number}) => {
  const captions = [
    {from: 72, to: 175, index: '01', title: '从图片直接创建材质节点', body: '拖出连线，选择“创建材质”'},
    {from: 175, to: 315, index: '02', title: 'AI 生成无缝 PBR 材质', body: 'Base Color · Normal · Roughness'},
    {from: 315, to: 520, index: '03', title: '调参立即反馈到材质球', body: '粗糙度、透光率、法线强度'},
    {from: 520, to: 755, index: '04', title: '连接到 GLB 的具体材质槽', body: 'Shell 槽位获得独立材质绑定'},
    {from: 755, to: 970, index: '05', title: '材质变化，3D 实时同步', body: '旧快照会明确标记为过期'},
    {from: 970, to: 1160, index: '06', title: '更新快照并继续 AI 生图', body: 'Prompt + 最新 3D 参考图'},
  ];
  const current = captions.find((item) => frame >= item.from && frame < item.to);
  if (!current) return null;
  const local = frame - current.from;
  const duration = current.to - current.from;
  const opacity = clampInterpolate(local, [0, 12, duration - 14, duration], [0, 1, 1, 0]);
  return (
    <div className="mvp-caption" style={{opacity, transform: `translateY(${(1 - opacity) * 12}px)`}}>
      <span>{current.index}</span>
      <div><strong>{current.title}</strong><small>{current.body}</small></div>
    </div>
  );
};

const VideoProgress = ({frame}: {frame: number}) => {
  const {durationInFrames} = useVideoConfig();
  return <div className="mvp-video-progress"><i style={{width: `${(frame / durationInFrames) * 100}%`}} /></div>;
};
