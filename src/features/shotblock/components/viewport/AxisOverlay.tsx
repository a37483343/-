import { useMemo } from 'react';
import { Line } from '@react-three/drei';
import { sideOfAxis } from '../../lib/continuity';
import { useStore } from '../../state/store';

/**
 * Axis-of-action visualization: dashed line through the two axis subjects,
 * plus a translucent ground tint on the WORKING side — the locked side if
 * set, otherwise the side established by the most recent covering shot.
 */
export function AxisOverlay() {
  const actors = useStore((s) => s.actors);
  const shots = useStore((s) => s.shots);
  const axisAId = useStore((s) => s.axisAId);
  const axisBId = useStore((s) => s.axisBId);
  const lockedSide = useStore((s) => s.lockedSide);
  const enabled = useStore((s) => s.overlays.axis);

  const a = actors.find((x) => x.id === axisAId);
  const b = actors.find((x) => x.id === axisBId);

  const establishedSide = useMemo(() => {
    if (lockedSide !== 0) return lockedSide;
    if (!a || !b) return 0;
    const last = [...shots].reverse().find((s) => s.axisAId === axisAId && s.axisBId === axisBId);
    if (!last) return 0;
    const sa = last.actors.find((x) => x.id === axisAId);
    const sb = last.actors.find((x) => x.id === axisBId);
    if (!sa || !sb) return 0;
    return sideOfAxis(
      { x: sa.x, z: sa.z },
      { x: sb.x, z: sb.z },
      { x: last.camera.x, z: last.camera.z },
    );
  }, [lockedSide, a, b, shots, axisAId, axisBId]);

  if (!enabled || !a || !b) return null;

  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len = Math.hypot(dx, dz) || 1;
  const ux = dx / len;
  const uz = dz / len;
  const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
  const EXT = 7;
  const p1: [number, number, number] = [a.x - ux * EXT, 0.02, a.z - uz * EXT];
  const p2: [number, number, number] = [b.x + ux * EXT, 0.02, b.z + uz * EXT];

  const HALF_W = 5;
  const rotY = Math.atan2(-uz, ux);

  return (
    <group>
      <Line points={[p1, p2]} color="#e8b04b" lineWidth={1.5} dashed dashSize={0.28} gapSize={0.18} transparent opacity={0.7} />
      {establishedSide !== 0 && (
        <mesh
          position={[
            mid.x + uz * establishedSide * (HALF_W / 2),
            0.005,
            mid.z - ux * establishedSide * (HALF_W / 2),
          ]}
          rotation={[-Math.PI / 2, 0, rotY]}
        >
          <planeGeometry args={[EXT * 2 + len, HALF_W]} />
          <meshBasicMaterial color="#4f9e6c" transparent opacity={0.07} depthWrite={false} />
        </mesh>
      )}
    </group>
  );
}
