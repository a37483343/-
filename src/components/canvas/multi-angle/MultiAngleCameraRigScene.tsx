import { Grid, Html, Line, PerspectiveCamera } from '@react-three/drei';
import { Canvas } from '@react-three/fiber';
import { Suspense, useLayoutEffect, useMemo, useRef } from 'react';
import { Quaternion, Vector3, type PerspectiveCamera as ThreePerspectiveCamera } from 'three';
import {
  multiAngleRigCameraPosition,
  multiAngleRigMarkerYaws,
  multiAngleRigOrbitPoints,
  multiAngleRigRadius,
  multiAngleRigTarget,
  normalizeRigYaw,
  type MultiAngleCamera,
} from '../../../canvas/features/multi-angle';
import type { CanvasMultiAngleState } from '../../../types';

interface MultiAngleCameraRigSceneProps {
  imageUrl?: string;
  imageAlt: string;
  camera: MultiAngleCamera;
  settings: Pick<CanvasMultiAngleState, 'mode' | 'orbitPreset'>;
  disabled: boolean;
  onYawSelect: (yaw: number) => void;
}

const FORWARD = new Vector3(0, 0, -1);

function ObserverCamera() {
  const cameraRef = useRef<ThreePerspectiveCamera>(null);
  useLayoutEffect(() => {
    cameraRef.current?.lookAt(0, 1.25, 0);
  }, []);
  return <PerspectiveCamera ref={cameraRef} makeDefault position={[4.7, 5.6, 10.8]} fov={36} near={0.1} far={80} />;
}

function SubjectReference({ imageUrl, imageAlt }: Pick<MultiAngleCameraRigSceneProps, 'imageUrl' | 'imageAlt'>) {
  return (
    <group position={[0, 1.6, 0]}>
      <mesh position={[0, 0, -0.045]}>
        <boxGeometry args={[2.86, 3.36, 0.08]} />
        <meshStandardMaterial color="#ffffff" roughness={0.72} metalness={0.08} />
      </mesh>
      <Line points={[[-1.48, -1.74, 0], [1.48, -1.74, 0], [1.48, 1.74, 0], [-1.48, 1.74, 0], [-1.48, -1.74, 0]]} color="#cbd5e1" lineWidth={1.1} transparent opacity={0.8} />
      <Html transform position={[0, 0, 0.012]} distanceFactor={4.25} zIndexRange={[4, 0]} style={{ pointerEvents: 'none' }}>
        <div className="multi-angle-rig-subject">
          {imageUrl ? <img src={imageUrl} alt={imageAlt} draggable={false} /> : <span>REFERENCE</span>}
        </div>
      </Html>
      <mesh position={[0, -1.78, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.95, 48]} />
        <meshBasicMaterial color="#e2e8f0" transparent opacity={0.7} />
      </mesh>
    </group>
  );
}

function RigCamera({ camera }: { camera: MultiAngleCamera }) {
  const position = useMemo(() => multiAngleRigCameraPosition(camera), [camera]);
  const target = useMemo(() => multiAngleRigTarget(), []);
  const { quaternion, frustumCorners } = useMemo(() => {
    const direction = new Vector3(
      target[0] - position[0],
      target[1] - position[1],
      target[2] - position[2],
    ).normalize();
    const q = new Quaternion().setFromUnitVectors(new Vector3(0, 0, -1), direction);
    const aspect = 1.35;
    const tanFov = Math.tan((34 * Math.PI) / 360);
    const z = 1.25;
    const y = z * tanFov;
    const x = y * aspect;
    const corners = [
      new Vector3(-x, y, -z).applyQuaternion(q).toArray(),
      new Vector3(x, y, -z).applyQuaternion(q).toArray(),
      new Vector3(x, -y, -z).applyQuaternion(q).toArray(),
      new Vector3(-x, -y, -z).applyQuaternion(q).toArray(),
    ] as [number, number, number][];
    return { quaternion: q, frustumCorners: corners };
  }, [position, target]);

  const frustumLines = [
    ...frustumCorners.map((corner) => [[0, 0, -0.2] as [number, number, number], corner]),
    [...frustumCorners, frustumCorners[0]],
  ];

  return (
    <group position={position} quaternion={quaternion}>
      <mesh>
        <boxGeometry args={[0.42, 0.3, 0.52]} />
        <meshStandardMaterial color="#242831" roughness={0.46} metalness={0.24} />
      </mesh>
      <mesh position={[0, 0, -0.34]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.12, 0.15, 0.2, 20]} />
        <meshStandardMaterial color="#4a6b5d" roughness={0.32} metalness={0.36} />
      </mesh>
      <mesh position={[0.25, 0.17, 0.02]}>
        <boxGeometry args={[0.12, 0.08, 0.18]} />
        <meshStandardMaterial color="#5e6673" roughness={0.62} />
      </mesh>
      {frustumLines.map((points, index) => (
        <Line key={index} points={points} color="#4a6b5d" lineWidth={1} transparent opacity={0.5} />
      ))}
      <Html position={[0, 0.42, 0]} center distanceFactor={9.5} zIndexRange={[6, 0]} style={{ pointerEvents: 'none' }}>
        <div className="multi-angle-rig-camera-label">当前机位</div>
      </Html>
    </group>
  );
}

function OrbitMarkers({
  camera,
  settings,
  disabled,
  onYawSelect,
}: Pick<MultiAngleCameraRigSceneProps, 'camera' | 'settings' | 'disabled' | 'onYawSelect'>) {
  const markers = useMemo(() => multiAngleRigMarkerYaws(settings), [settings]);
  const radius = multiAngleRigRadius(camera.distance);
  return (
    <group>
      {markers.map((marker) => {
        const angle = (marker.yaw * Math.PI) / 180;
        const active = Math.abs(normalizeRigYaw(camera.yaw - marker.yaw)) < 4;
        return (
          <group key={`${marker.yaw}-${marker.label}`} position={[Math.sin(angle) * radius, 0.075, Math.cos(angle) * radius]}>
            <mesh
              rotation={[-Math.PI / 2, 0, 0]}
              onClick={(event) => {
                event.stopPropagation();
                if (!disabled) onYawSelect(marker.yaw);
              }}
            >
              <ringGeometry args={[active ? 0.12 : 0.08, active ? 0.2 : 0.14, 28]} />
              <meshBasicMaterial color={active ? '#242831' : '#94a3b8'} transparent opacity={active ? 1 : 0.66} />
            </mesh>
            {active ? (
              <mesh position={[0, 0.015, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <circleGeometry args={[0.075, 24]} />
                <meshBasicMaterial color="#242831" />
              </mesh>
            ) : null}
          </group>
        );
      })}
    </group>
  );
}

function RigSceneContent(props: MultiAngleCameraRigSceneProps) {
  const cameraPosition = useMemo(() => multiAngleRigCameraPosition(props.camera), [props.camera]);
  const target = useMemo(() => multiAngleRigTarget(), []);
  const orbitPoints = useMemo(() => multiAngleRigOrbitPoints(props.camera.distance), [props.camera.distance]);
  return (
    <>
      <color attach="background" args={['#f5f6f8']} />
      <fog attach="fog" args={['#f5f6f8', 13, 28]} />
      <ObserverCamera />
      <ambientLight intensity={1.35} />
      <directionalLight position={[5, 8, 6]} intensity={2.1} color="#ffffff" />
      <directionalLight position={[-6, 3, -5]} intensity={0.65} color="#cbd5e1" />
      <Grid position={[0, 0.01, 0]} args={[30, 30]} cellSize={0.5} cellColor="#e2e8f0" sectionSize={2.5} sectionColor="#cbd5e1" fadeDistance={18} infiniteGrid />
      <Suspense fallback={null}>
        <SubjectReference imageUrl={props.imageUrl} imageAlt={props.imageAlt} />
      </Suspense>
      <Line points={orbitPoints} color="#94a3b8" lineWidth={1.2} dashed dashSize={0.18} gapSize={0.1} transparent opacity={0.62} />
      <Line points={[target, cameraPosition]} color="#4a6b5d" lineWidth={1} dashed dashSize={0.13} gapSize={0.09} transparent opacity={0.4} />
      <OrbitMarkers camera={props.camera} settings={props.settings} disabled={props.disabled} onYawSelect={props.onYawSelect} />
      <RigCamera camera={props.camera} />
      <mesh position={target}>
        <sphereGeometry args={[0.07, 18, 12]} />
        <meshBasicMaterial color="#9c7738" />
      </mesh>
    </>
  );
}

export function MultiAngleCameraRigScene(props: MultiAngleCameraRigSceneProps) {
  return (
    <Canvas
      className="multi-angle-rig-canvas"
      dpr={[1, 1.5]}
      frameloop="demand"
      gl={{ antialias: true, alpha: false, powerPreference: 'high-performance' }}
      fallback={<div className="multi-angle-stage__empty">当前设备不支持 WebGL 机位预演。</div>}
    >
      <RigSceneContent {...props} />
    </Canvas>
  );
}
