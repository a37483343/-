import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { PerspectiveCamera } from '@react-three/drei';
import type { PerspectiveCamera as ThreePerspectiveCamera } from 'three';
import { liveLineStatus } from '../../lib/boardChecks';
import { analyzeShot, effectivePose } from '../../lib/camera';
import { isJumpCutRisk } from '../../lib/continuity';
import { aspectRatioOf, getSensor, vFovForAspect } from '../../lib/lens';
import { ANGLE_WORDS } from '../../lib/prompt';
import { useStore } from '../../state/store';
import type { CameraItem } from '../../lib/types';
import { SceneContent } from '../viewport/SceneContent';
import { capturePreviewJpeg, previewGl } from './previewGl';

/** Registers gl/scene/camera so capture pipelines can force a synchronous render. */
function PreviewBridge() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  useEffect(() => {
    previewGl.current = { gl, scene, camera: camera as ThreePerspectiveCamera };
    return () => {
      previewGl.current = null;
    };
  }, [gl, scene, camera]);
  return null;
}

function SyncedCamera({ cam, aspect }: { cam: CameraItem; aspect: number }) {
  const ref = useRef<ThreePerspectiveCamera>(null);
  const sensor = getSensor(cam.sensorId);
  const fov = vFovForAspect(sensor, cam.focal, aspect);

  useFrame(() => {
    const c = ref.current;
    if (!c) return;
    c.position.set(cam.x, cam.y, cam.z);
    c.up.set(0, 1, 0);
    c.lookAt(cam.tx, cam.ty, cam.tz);
    if (cam.roll !== 0) c.rotateZ((-cam.roll * Math.PI) / 180);
  });

  return <PerspectiveCamera ref={ref} makeDefault fov={fov} near={0.05} far={300} />;
}

/** Letterboxed, sensor-true view through the active camera, with a film HUD. */
export function CameraPreview() {
  const cameras = useStore((s) => s.cameras);
  const actors = useStore((s) => s.actors);
  const shots = useStore((s) => s.shots);
  const axisAId = useStore((s) => s.axisAId);
  const axisBId = useStore((s) => s.axisBId);
  const lockedSide = useStore((s) => s.lockedSide);
  const activeCameraId = useStore((s) => s.activeCameraId);
  const setActiveCamera = useStore((s) => s.setActiveCamera);
  const captureShot = useStore((s) => s.captureShot);
  const overlays = useStore((s) => s.overlays);
  const aspectId = useStore((s) => s.scene.aspectId);
  const motionScrub = useStore((s) => s.motionScrub);
  const setMotionScrub = useStore((s) => s.setMotionScrub);
  const previewLarge = useStore((s) => s.previewLarge);
  const setPreviewLarge = useStore((s) => s.setPreviewLarge);

  const live = cameras.find((c) => c.id === activeCameraId) ?? cameras[0];
  const cam = useMemo(
    () => (live ? effectivePose(live, motionScrub) : undefined),
    [live, motionScrub],
  );
  const aspect = aspectRatioOf(aspectId);

  // drop the renderer handle when this preview unmounts
  useEffect(() => () => {
    previewGl.current = null;
  }, []);

  // hidden actors are not rendered, so the HUD must not frame around them
  const visibleActors = useMemo(() => actors.filter((a) => !a.hidden), [actors]);
  const analysis = useMemo(
    () => (cam ? analyzeShot(cam, visibleActors, aspect) : null),
    [cam, visibleActors, aspect],
  );

  const lineStatus = useMemo(() => {
    if (!cam) return { kind: 'none' } as const;
    if (lockedSide !== 0) {
      const a = actors.find((x) => x.id === axisAId);
      const b = actors.find((x) => x.id === axisBId);
      if (!a || !b) return { kind: 'none' } as const;
      const now = liveLineStatus([], { x: cam.x, z: cam.z }, actors, axisAId, axisBId);
      if (now.kind === 'first') {
        if (now.side === 0) return { kind: 'neutral' } as const;
        return now.side === lockedSide
          ? ({ kind: 'ok' } as const)
          : ({ kind: 'cross', prevCode: 'LOCK' } as const);
      }
      return now;
    }
    return liveLineStatus(shots, { x: cam.x, z: cam.z }, actors, axisAId, axisBId);
  }, [cam, shots, actors, axisAId, axisBId, lockedSide]);

  const jumpRisk = useMemo(() => {
    if (!cam || !analysis?.subject) return false;
    const last = shots[shots.length - 1];
    if (!last || last.subjectId !== analysis.subject.id) return false;
    const snap = last.actors.find((a) => a.id === last.subjectId);
    if (!snap) return false;
    return isJumpCutRisk(
      {
        subject: { x: snap.x, z: snap.z },
        camera: { x: last.camera.x, z: last.camera.z },
        shotSize: last.shotSize,
      },
      {
        subject: { x: analysis.subject.x, z: analysis.subject.z },
        camera: { x: cam.x, z: cam.z },
        shotSize: analysis.band.code,
      },
    );
  }, [cam, analysis, shots]);

  if (!live || !cam) {
    return (
      <div className="preview-wrap">
        <p className="inspector-empty">添加机位后可查看取景。</p>
      </div>
    );
  }

  const hasMarks = (live.marks?.length ?? 0) >= 2;

  const handleCapture = () => {
    const dataUrl = capturePreviewJpeg(0.85);
    if (dataUrl) captureShot(dataUrl);
  };

  const lineHud =
    lineStatus.kind === 'cross' ? (
      <span className="hud-pill hud-line cross">⚠ 越轴 vs {lineStatus.prevCode}</span>
    ) : lineStatus.kind === 'neutral' ? (
      <span className="hud-pill hud-line neutral">轴上 · 中性</span>
    ) : lineStatus.kind === 'ok' ? (
      <span className="hud-pill hud-line ok">180° OK</span>
    ) : lineStatus.kind === 'first' ? (
      <span className="hud-pill hud-line neutral">180° 在此确立</span>
    ) : null;

  return (
    <div className={`preview-wrap ${previewLarge ? 'preview-large' : ''}`}>
      <div className="preview-head">
        <span className="preview-title">机位预览</span>
        <select
          className="preview-cam-select"
          value={live.id}
          onChange={(e) => setActiveCamera(e.target.value)}
          aria-label="当前机位"
        >
          {cameras.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <button
          className="icon-btn"
          title={previewLarge ? '缩小预览' : '放大预览'}
          onClick={() => setPreviewLarge(!previewLarge)}
        >
          {previewLarge ? '⊟' : '⊞'}
        </button>
      </div>

      <div className="preview-frame" style={{ aspectRatio: `${aspect}` }}>
        <Canvas gl={{ preserveDrawingBuffer: true }} dpr={[1.5, 2]} shadows>
          <color attach="background" args={['#101117']} />
          <fog attach="fog" args={['#101117', 18, 50]} />
          <PreviewBridge />
          <SyncedCamera cam={cam} aspect={aspect} />
          <SceneContent interactive={false} />
        </Canvas>

        <div className="hud">
          {overlays.thirds && <div className="hud-thirds" />}
          {overlays.safe && (
            <>
              <div className="hud-safe hud-safe-action" />
              <div className="hud-safe hud-safe-title" />
            </>
          )}
          <span className="hud-pill hud-size">
            <b>{analysis?.band.code}</b> {analysis?.band.name}
          </span>
          {lineHud}
          {jumpRisk && <span className="hud-pill hud-jump">30° 跳切风险</span>}
          <span className="hud-pill hud-lens">
            {cam.focal}mm f/{cam.aperture} ·{' '}
            {analysis ? ANGLE_WORDS[analysis.angle].split(' ')[0].replace(',', '') : ''}
          </span>
          <span className="hud-pill hud-dof">
            {analysis?.dof && analysis.depthM
              ? `${analysis.depthM.toFixed(1)}m · dof ${
                  analysis.dof.totalM === Infinity ? '∞' : `${analysis.dof.totalM.toFixed(2)}m`
                }`
              : '无主体'}
          </span>
        </div>
      </div>

      {hasMarks && (
        <div className="motion-scrub" title="沿关键帧路径预览运镜">
          <span className="mark-badge">K1</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.005}
            value={motionScrub}
            onChange={(e) => setMotionScrub(Number(e.target.value))}
            aria-label="运镜路径推杆"
          />
          <span className="mark-badge">{`K${live.marks?.length ?? 2}`}</span>
          <span className="scrub-pct">{Math.round(motionScrub * 100)}%</span>
        </div>
      )}

      <div className="capture-row">
        <button className="btn btn-accent capture-btn" onClick={handleCapture}>
          ⏺ 捕捉镜头
        </button>
      </div>
    </div>
  );
}
