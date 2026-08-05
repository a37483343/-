import { useMemo } from 'react';
import { Html, Line } from '@react-three/drei';
import { Quaternion, Vector3 } from 'three';
import { hFovDeg, vFovDeg, getSensor } from '../../lib/lens';
import { useStore } from '../../state/store';
import type { CameraItem } from '../../lib/types';
import { useGroundDrag } from './useGroundDrag';

interface Props {
  cam: CameraItem;
}

const FRUSTUM_DEPTH = 1.4;
const FORWARD = new Vector3(0, 0, -1);

/** Camera body + true-FOV frustum wireframe + label; draggable on the ground. */
export function CameraGizmo({ cam }: Props) {
  const select = useStore((s) => s.select);
  const setActiveCamera = useStore((s) => s.setActiveCamera);
  const updateCamera = useStore((s) => s.updateCamera);
  const selected = useStore((s) => s.selection?.type === 'camera' && s.selection.id === cam.id);
  const active = useStore((s) => s.activeCameraId === cam.id);
  const showLabels = useStore((s) => s.overlays.labels);

  const drag = useGroundDrag({
    getOrigin: () => ({ x: cam.x, z: cam.z }),
    onMove: (x, z) => updateCamera(cam.id, { x, z }),
    onPick: () => {
      select({ type: 'camera', id: cam.id });
      setActiveCamera(cam.id);
    },
  });

  const { quaternion, frustum } = useMemo(() => {
    const dir = new Vector3(cam.tx - cam.x, cam.ty - cam.y, cam.tz - cam.z).normalize();
    const quat = new Quaternion().setFromUnitVectors(FORWARD, dir);
    const sensor = getSensor(cam.sensorId);
    const hw = Math.tan((hFovDeg(sensor, cam.focal) * Math.PI) / 360) * FRUSTUM_DEPTH;
    const hh = Math.tan((vFovDeg(sensor, cam.focal) * Math.PI) / 360) * FRUSTUM_DEPTH;
    const corners: [number, number, number][] = [
      [-hw, hh, -FRUSTUM_DEPTH],
      [hw, hh, -FRUSTUM_DEPTH],
      [hw, -hh, -FRUSTUM_DEPTH],
      [-hw, -hh, -FRUSTUM_DEPTH],
    ];
    return { quaternion: quat, frustum: corners };
  }, [cam.x, cam.y, cam.z, cam.tx, cam.ty, cam.tz, cam.focal, cam.sensorId]);

  const color = active ? '#e8b04b' : selected ? '#cfc8ba' : '#5a6373';

  const frustumLines: [number, number, number][][] = [
    ...frustum.map((c) => [[0, 0, 0] as [number, number, number], c]),
    [...frustum, frustum[0]],
  ];

  return (
    <group position={[cam.x, cam.y, cam.z]} quaternion={quaternion}>
      <mesh {...drag}>
        <boxGeometry args={[0.24, 0.2, 0.34]} />
        <meshStandardMaterial color={active ? '#54452a' : '#2c313c'} roughness={0.6} />
      </mesh>
      {/* lens barrel */}
      <mesh position={[0, 0, -0.24]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.07, 0.07, 0.14, 16]} />
        <meshStandardMaterial color={color} roughness={0.4} />
      </mesh>
      {frustumLines.map((pts, i) => (
        <Line
          key={i}
          points={pts}
          color={color}
          lineWidth={1}
          transparent
          opacity={active ? 0.85 : 0.4}
        />
      ))}
      {showLabels && (
      <Html position={[0, 0.28, 0]} center distanceFactor={11} zIndexRange={[20, 0]}>
        <div
          style={{
            fontFamily: 'var(--font-display)',
            fontSize: 11,
            fontWeight: 600,
            fontVariantNumeric: 'tabular-nums',
            color: active ? '#e8b04b' : '#8a93a3',
            background: 'rgba(10,11,16,0.72)',
            padding: '1px 7px',
            borderRadius: 16,
            whiteSpace: 'nowrap',
            pointerEvents: 'none',
            letterSpacing: '0.04em',
          }}
        >
          {cam.name} · {cam.focal}mm
        </div>
      </Html>
      )}
    </group>
  );
}
