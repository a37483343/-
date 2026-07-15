import { Canvas } from '@react-three/fiber';
import { Grid, MapControls, OrbitControls, OrthographicCamera, PerspectiveCamera } from '@react-three/drei';
import { useStore } from '../../state/store';
import { AxisOverlay } from './AxisOverlay';
import { CameraGizmo } from './CameraGizmo';
import { SceneContent } from './SceneContent';
import { Eyelines, MotionPaths } from './SceneOverlays';

/** Main 3D workspace: orbit/top navigation, draggable entities, overlays. */
export function Viewport() {
  const cameras = useStore((s) => s.cameras);
  const isDragging = useStore((s) => s.isDragging);
  const select = useStore((s) => s.select);
  const viewMode = useStore((s) => s.viewMode);
  const gizmoMode = useStore((s) => s.gizmoMode);
  const axisA = useStore((s) => s.actors.find((a) => a.id === s.axisAId)?.name);
  const axisB = useStore((s) => s.actors.find((a) => a.id === s.axisBId)?.name);
  const sideLocked = useStore((s) => s.sideLocked);
  const top = viewMode === 'top';

  return (
    <section className="viewport" aria-label="3D 摆台工作区">
      <Canvas shadows onPointerMissed={() => select(null)} dpr={[1, 2]}>
        <color attach="background" args={['#15161c']} />
        {!top && <fog attach="fog" args={['#15161c', 24, 60]} />}
        {top ? (
          <OrthographicCamera makeDefault position={[0, 40, 0]} zoom={62} near={0.1} far={120} />
        ) : (
          <PerspectiveCamera makeDefault position={[7, 6.5, 9]} fov={42} near={0.1} far={200} />
        )}
        <SceneContent interactive />
        <Grid
          position={[0, 0.01, 0]}
          args={[60, 60]}
          cellSize={1}
          cellColor="#2e323d"
          sectionSize={5}
          sectionColor="#3c4252"
          fadeDistance={top ? 80 : 36}
          infiniteGrid
        />
        <AxisOverlay />
        <Eyelines />
        <MotionPaths />
        {cameras.map((c) => (
          <CameraGizmo key={c.id} cam={c} />
        ))}
        {top ? (
          <MapControls makeDefault enabled={!isDragging} enableRotate={false} minZoom={14} maxZoom={220} />
        ) : (
          <OrbitControls
            makeDefault
            enabled={!isDragging}
            maxPolarAngle={Math.PI / 2.05}
            minDistance={2}
            maxDistance={40}
            target={[0, 0.8, 0]}
          />
        )}
      </Canvas>

      {axisA && axisB && (
        <div className="axis-legend">
          <span className="axis-dot" />
          axis: {axisA} ↔ {axisB} · tinted = working side{sideLocked ? ' · LOCKED' : ''}
        </div>
      )}
      <div className="viewport-hint">
        {gizmoMode === 'rotate' ? '拖拽实体旋转' : '拖拽移动'} ·{' '}
        {top ? '平移: 左键 · 缩放: 滚轮' : '环绕: 左键 · 平移: 右键 · 缩放: 滚轮'}
      </div>
    </section>
  );
}
