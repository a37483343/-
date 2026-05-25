import React from 'react';
import {
  AbsoluteFill,
  Audio,
  Easing,
  Img,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';

const scenes = [
  { start: 0, end: 150 },
  { start: 120, end: 330 },
  { start: 300, end: 540 },
  { start: 510, end: 720 },
  { start: 690, end: 900 },
];

const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(max, value));

const fade = (frame: number, start: number, end: number) => {
  const inOpacity = interpolate(frame, [start, start + 18], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });
  const outOpacity = interpolate(frame, [end - 18, end], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.bezier(0.7, 0, 0.84, 0),
  });
  return Math.min(inOpacity, outOpacity);
};

const useSceneProgress = (start: number, end: number) => {
  const frame = useCurrentFrame();
  return clamp((frame - start) / (end - start));
};

const colors = {
  bg: '#03050a',
  panel: 'rgba(7, 12, 20, 0.86)',
  text: '#f8fafc',
  muted: 'rgba(248, 250, 252, 0.68)',
  green: '#5ee0ad',
  blue: '#82a8ff',
  gold: '#f4bb52',
};

const titleStyle: React.CSSProperties = {
  fontFamily: '"Microsoft YaHei UI", "Microsoft YaHei", Arial, sans-serif',
  fontWeight: 900,
  letterSpacing: 0,
  color: colors.text,
};

const easing = Easing.bezier(0.16, 1, 0.3, 1);

const Background: React.FC = () => {
  const frame = useCurrentFrame();
  const drift = frame * 0.55;
  return (
    <AbsoluteFill
      style={{
        background:
          'radial-gradient(circle at 72% 18%, rgba(130,168,255,0.16), transparent 28%), radial-gradient(circle at 18% 74%, rgba(94,224,173,0.13), transparent 28%), linear-gradient(135deg, #02040a 0%, #07111a 42%, #171308 100%)',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          position: 'absolute',
          inset: -120,
          opacity: 0.32,
          backgroundImage:
            'linear-gradient(rgba(130,168,255,0.14) 1px, transparent 1px), linear-gradient(90deg, rgba(94,224,173,0.09) 1px, transparent 1px)',
          backgroundSize: '86px 86px',
          transform: `perspective(980px) rotateX(62deg) translateY(${drift}px) scale(1.28)`,
          transformOrigin: '50% 64%',
        }}
      />
      {Array.from({ length: 44 }).map((_, index) => {
        const x = (index * 179 + frame * (1.3 + (index % 5) * 0.18)) % 2060;
        const y = (index * 97 + Math.sin(frame / 38 + index) * 42) % 1120;
        return (
          <div
            key={index}
            style={{
              position: 'absolute',
              left: x - 70,
              top: y - 20,
              width: 3 + (index % 4),
              height: 3 + (index % 4),
              borderRadius: 999,
              background: index % 3 === 0 ? colors.green : index % 3 === 1 ? colors.blue : colors.gold,
              boxShadow: `0 0 ${10 + (index % 5) * 5}px currentColor`,
              opacity: 0.16 + (index % 5) * 0.045,
            }}
          />
        );
      })}
    </AbsoluteFill>
  );
};

const Pill: React.FC<{ children: React.ReactNode; color: string; delay?: number }> = ({ children, color, delay = 0 }) => {
  const frame = useCurrentFrame();
  const opacity = interpolate(frame, [delay, delay + 18], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing,
  });
  return (
    <div
      style={{
        padding: '10px 18px',
        borderRadius: 24,
        border: `1px solid ${color}70`,
        color,
        background: 'rgba(255,255,255,0.07)',
        fontSize: 22,
        fontWeight: 760,
        fontFamily: titleStyle.fontFamily,
        opacity,
      }}
    >
      {children}
    </div>
  );
};

const NodeCard: React.FC<{
  title: string;
  meta: string;
  color: string;
  x: number;
  y: number;
  delay: number;
  scale?: number;
}> = ({ title, meta, color, x, y, delay, scale = 1 }) => {
  const frame = useCurrentFrame();
  const enter = spring({ frame: frame - delay, fps: 30, config: { damping: 18, stiffness: 110, mass: 0.8 } });
  return (
    <div
      style={{
        position: 'absolute',
        left: x,
        top: y,
        width: 285 * scale,
        height: 148 * scale,
        borderRadius: 20,
        border: '1px solid rgba(255,255,255,0.17)',
        background: colors.panel,
        boxShadow: `0 0 ${28 * scale}px ${color}42, 0 24px 60px rgba(0,0,0,0.45)`,
        transform: `translateY(${(1 - enter) * 36}px) scale(${0.84 + enter * 0.16})`,
        opacity: enter,
        padding: 24 * scale,
      }}
    >
      <div style={{ width: 54 * scale, height: 7 * scale, borderRadius: 8, background: color, marginBottom: 30 * scale }} />
      <div style={{ ...titleStyle, fontSize: 28 * scale }}>{title}</div>
      <div style={{ ...titleStyle, color: colors.muted, fontSize: 19 * scale, fontWeight: 650, marginTop: 10 * scale }}>{meta}</div>
    </div>
  );
};

const Connector: React.FC<{ x1: number; y1: number; x2: number; y2: number; color: string; delay: number }> = ({
  x1,
  y1,
  x2,
  y2,
  color,
  delay,
}) => {
  const frame = useCurrentFrame();
  const progress = interpolate(frame, [delay, delay + 24], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing,
  });
  const pulse = (frame * 0.012 + delay * 0.01) % 1;
  const packetX = x1 + (x2 - x1) * pulse;
  const packetY = y1 + (y2 - y1) * pulse + Math.sin(pulse * Math.PI) * -38;
  return (
    <svg style={{ position: 'absolute', inset: 0, overflow: 'visible', opacity: progress }}>
      <path
        d={`M ${x1} ${y1} C ${x1 + 140} ${y1}, ${x2 - 140} ${y2}, ${x2} ${y2}`}
        fill="none"
        stroke={color}
        strokeWidth="4"
        strokeLinecap="round"
        strokeDasharray={`${progress * 900} 900`}
        filter="drop-shadow(0 0 10px currentColor)"
      />
      <circle cx={packetX} cy={packetY} r="7" fill={color} filter="drop-shadow(0 0 12px currentColor)" />
    </svg>
  );
};

const ScreenshotPlane: React.FC<{
  src: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rotate?: number;
  zoom?: number;
  delay?: number;
}> = ({ src, x, y, w, h, rotate = 0, zoom = 1, delay = 0 }) => {
  const frame = useCurrentFrame();
  const enter = interpolate(frame, [delay, delay + 24], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing,
  });
  return (
    <div
      style={{
        position: 'absolute',
        left: x,
        top: y,
        width: w,
        height: h,
        borderRadius: 34,
        overflow: 'hidden',
        border: '1px solid rgba(255,255,255,0.16)',
        boxShadow: '0 34px 86px rgba(0,0,0,0.56), 0 0 50px rgba(130,168,255,0.14)',
        transform: `perspective(1200px) rotateY(${rotate}deg) translateZ(${enter * 40}px) scale(${0.92 + enter * 0.08})`,
        opacity: enter,
      }}
    >
      <Img
        src={staticFile(src)}
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          transform: `scale(${zoom + frame * 0.00016})`,
          filter: 'saturate(1.04) contrast(1.08)',
        }}
      />
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(120deg, rgba(2,5,10,0.1), rgba(2,5,10,0.45))' }} />
    </div>
  );
};

const Caption: React.FC<{ children: React.ReactNode; start: number; end: number }> = ({ children, start, end }) => {
  const frame = useCurrentFrame();
  const opacity = fade(frame, start, end);
  return (
    <div
      style={{
        position: 'absolute',
        left: 250,
        right: 250,
        bottom: 92,
        padding: '14px 28px',
        borderRadius: 24,
        background: 'rgba(2,6,12,0.72)',
        border: '1px solid rgba(255,255,255,0.16)',
        textAlign: 'center',
        color: colors.text,
        fontFamily: titleStyle.fontFamily,
        fontSize: 31,
        fontWeight: 720,
        lineHeight: 1.35,
        opacity,
      }}
    >
      {children}
    </div>
  );
};

const Opening: React.FC = () => {
  const frame = useCurrentFrame();
  const p = useSceneProgress(scenes[0].start, scenes[0].end);
  const opacity = fade(frame, scenes[0].start, scenes[0].end);
  return (
    <AbsoluteFill style={{ opacity }}>
      <div style={{ position: 'absolute', left: 118, top: 314 }}>
        <div style={{ ...titleStyle, fontSize: 112, lineHeight: 1 }}>AI 节点画布</div>
        <div style={{ ...titleStyle, color: colors.muted, fontSize: 38, fontWeight: 680, marginTop: 28 }}>把创作流程变成可以运行的空间</div>
        <div style={{ display: 'flex', gap: 14, marginTop: 56 }}>
          <Pill color={colors.green} delay={28}>Local project</Pill>
          <Pill color={colors.blue} delay={34}>Typed ports</Pill>
          <Pill color={colors.gold} delay={40}>Reusable assets</Pill>
        </div>
      </div>
      <div style={{ transform: `translateX(${interpolate(p, [0, 1], [160, 0])}px)` }}>
        <NodeCard title="Prompt" meta="创作 brief" color={colors.gold} x={980} y={266} delay={16} />
        <NodeCard title="参考图" meta="image input" color={colors.green} x={930} y={520} delay={26} />
        <NodeCard title="模型调用" meta="provider / model" color={colors.blue} x={1280} y={390} delay={36} scale={1.12} />
        <Connector x1={1265} y1={340} x2={1280} y2={450} color={colors.gold} delay={44} />
        <Connector x1={1215} y1={594} x2={1280} y2={520} color={colors.green} delay={48} />
      </div>
    </AbsoluteFill>
  );
};

const Project: React.FC = () => {
  const frame = useCurrentFrame();
  const opacity = fade(frame, scenes[1].start, scenes[1].end);
  return (
    <AbsoluteFill style={{ opacity }}>
      <ScreenshotPlane src="assets/project-workspace.png" x={770} y={142} w={960} h={620} rotate={-7} zoom={1.06} delay={126} />
      <div style={{ position: 'absolute', left: 124, top: 170 }}>
        <div style={{ ...titleStyle, color: colors.green, fontSize: 24 }}>01</div>
        <div style={{ ...titleStyle, fontSize: 74, marginTop: 30 }}>创建本地项目</div>
        <div style={{ ...titleStyle, color: colors.muted, fontSize: 32, fontWeight: 660, marginTop: 22 }}>画布、资产、历史、知识库都跟随项目保存。</div>
        {['画布状态', '图片资产', '运行历史', '知识库上下文'].map((item, index) => (
          <div
            key={item}
            style={{
              marginTop: index === 0 ? 64 : 16,
              width: 520,
              height: 56,
              borderRadius: 18,
              background: 'rgba(255,255,255,0.07)',
              border: `1px solid ${index % 2 ? colors.blue : colors.green}44`,
              color: colors.text,
              display: 'flex',
              alignItems: 'center',
              paddingLeft: 26,
              fontFamily: titleStyle.fontFamily,
              fontSize: 24,
              fontWeight: 780,
              opacity: interpolate(frame, [146 + index * 10, 168 + index * 10], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }),
              transform: `translateX(${interpolate(frame, [146 + index * 10, 168 + index * 10], [-30, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing })}px)`,
            }}
          >
            {item}
          </div>
        ))}
      </div>
    </AbsoluteFill>
  );
};

const Build: React.FC = () => {
  const frame = useCurrentFrame();
  const opacity = fade(frame, scenes[2].start, scenes[2].end);
  return (
    <AbsoluteFill style={{ opacity }}>
      <ScreenshotPlane src="assets/canvas-overview.png" x={78} y={92} w={1764} h={850} rotate={0} zoom={1.1} delay={302} />
      <div style={{ position: 'absolute', left: 132, top: 164 }}>
        <div style={{ ...titleStyle, fontSize: 56 }}>02  搭建生成流程</div>
        <div style={{ ...titleStyle, color: colors.muted, fontSize: 28, fontWeight: 660, marginTop: 14 }}>Prompt、参考图、模型调用，用连线变成真实数据流。</div>
      </div>
      <NodeCard title="Prompt 节点" meta="text out" color={colors.gold} x={390} y={430} delay={322} />
      <NodeCard title="参考图" meta="image out" color={colors.green} x={390} y={645} delay={340} />
      <NodeCard title="模型调用" meta="image + text" color={colors.blue} x={780} y={540} delay={356} scale={1.12} />
      <NodeCard title="结果" meta="asset output" color={colors.gold} x={1248} y={554} delay={388} />
      <Connector x1={675} y1={504} x2={780} y2={610} color={colors.gold} delay={372} />
      <Connector x1={675} y1={720} x2={780} y2={652} color={colors.green} delay={378} />
      <Connector x1={1100} y1={626} x2={1248} y2={630} color={colors.blue} delay={398} />
      <div style={{ position: 'absolute', left: 588, bottom: 172, display: 'flex', gap: 18 }}>
        <Pill color={colors.gold} delay={420}>写 Prompt</Pill>
        <Pill color={colors.green} delay={430}>拖参考图</Pill>
        <Pill color={colors.blue} delay={440}>连接模型</Pill>
      </div>
    </AbsoluteFill>
  );
};

const RunAndReuse: React.FC = () => {
  const frame = useCurrentFrame();
  const opacity = fade(frame, scenes[3].start, scenes[3].end);
  const progress = interpolate(frame, [545, 655], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing });
  return (
    <AbsoluteFill style={{ opacity }}>
      <ScreenshotPlane src="assets/canvas-context.png" x={100} y={100} w={1720} h={830} rotate={0} zoom={1.08} delay={512} />
      <div style={{ position: 'absolute', left: 144, top: 182 }}>
        <div style={{ ...titleStyle, fontSize: 55 }}>03  配置，然后运行</div>
        <div style={{ ...titleStyle, color: colors.muted, fontSize: 28, fontWeight: 660, marginTop: 14 }}>选择服务、模型、比例和数量，结果自动写回下游。</div>
      </div>
      <div
        style={{
          position: 'absolute',
          right: 210,
          bottom: 198,
          width: 470,
          height: 138,
          borderRadius: 28,
          background: colors.panel,
          border: '1px solid rgba(130,168,255,0.36)',
          boxShadow: '0 0 42px rgba(130,168,255,0.18), 0 26px 60px rgba(0,0,0,0.48)',
          padding: 30,
        }}
      >
        <div style={{ ...titleStyle, fontSize: 27 }}>Canvas runner</div>
        <div style={{ marginTop: 28, height: 12, borderRadius: 8, background: 'rgba(255,255,255,0.13)', overflow: 'hidden' }}>
          <div style={{ width: `${progress * 100}%`, height: '100%', background: `linear-gradient(90deg, ${colors.green}, ${colors.blue})` }} />
        </div>
        <div style={{ ...titleStyle, color: colors.gold, fontSize: 22, position: 'absolute', right: 32, bottom: 23 }}>{Math.round(progress * 100)}%</div>
      </div>
      <div style={{ position: 'absolute', left: 170, bottom: 210, display: 'flex', gap: 16 }}>
        <Pill color={colors.gold} delay={650}>结果节点</Pill>
        <Pill color={colors.green} delay={660}>历史记录</Pill>
        <Pill color={colors.blue} delay={670}>再次引用</Pill>
      </div>
    </AbsoluteFill>
  );
};

const Close: React.FC = () => {
  const frame = useCurrentFrame();
  const opacity = fade(frame, scenes[4].start, scenes[4].end + 18);
  const p = useSceneProgress(scenes[4].start, scenes[4].end);
  return (
    <AbsoluteFill style={{ opacity }}>
      <ScreenshotPlane src="assets/canvas-overview.png" x={70} y={76} w={1780} h={900} rotate={0} zoom={1.18} delay={692} />
      <div style={{ position: 'absolute', inset: 0, background: 'rgba(2,5,10,0.68)' }} />
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: interpolate(p, [0, 1], [430, 375]),
          textAlign: 'center',
        }}
      >
        <div style={{ ...titleStyle, fontSize: 104 }}>AI 节点画布</div>
        <div style={{ ...titleStyle, color: colors.muted, fontSize: 38, fontWeight: 740, marginTop: 26 }}>功能、使用方式、制作过程，一张画布完成</div>
        <div style={{ display: 'flex', justifyContent: 'center', gap: 16, marginTop: 58 }}>
          <Pill color={colors.green} delay={746}>自由画布</Pill>
          <Pill color={colors.blue} delay={756}>节点编排</Pill>
          <Pill color={colors.gold} delay={766}>上下文沉淀</Pill>
        </div>
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 46, textAlign: 'center', color: 'rgba(248,250,252,0.52)', fontSize: 22, fontFamily: titleStyle.fontFamily }}>
        Created with Remotion. HyperFrames-style motion direction.
      </div>
    </AbsoluteFill>
  );
};

const Captions: React.FC = () => (
  <>
    <Caption start={12} end={134}>把灵感、素材、模型调用和结果放回同一张画布。</Caption>
    <Caption start={150} end={296}>创建本地项目，画布、资产、历史和知识库都会独立保存。</Caption>
    <Caption start={318} end={500}>写 Prompt，拖入参考图，连接模型节点；每一条线都是真实数据流。</Caption>
    <Caption start={530} end={680}>配置服务、模型和参数，运行后结果自动写回下游节点。</Caption>
    <Caption start={724} end={872}>从想法到可复用资产，让创作流程真正可视、可运行、可沉淀。</Caption>
  </>
);

export const CanvasPromo30: React.FC = () => (
  <AbsoluteFill style={{ background: colors.bg }}>
    <Background />
    <Opening />
    <Project />
    <Build />
    <RunAndReuse />
    <Close />
    <Captions />
    <Audio src={staticFile('audio/narration-30s.mp3')} volume={1.08} />
    <Audio src={staticFile('audio/bed-30s.wav')} volume={0.17} />
  </AbsoluteFill>
);
