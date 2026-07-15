import { Line } from '@react-three/drei';
import { pathPoints } from '../../lib/camera';
import { headHeightY } from '../../lib/pose';
import { useStore } from '../../state/store';

/** Eyelines: from each character's head toward their look target (or facing). */
export function Eyelines() {
  const actors = useStore((s) => s.actors);
  const enabled = useStore((s) => s.overlays.eyelines);
  if (!enabled) return null;

  return (
    <group>
      {actors.filter((a) => !a.hidden).map((a) => {
        const fromY = headHeightY(a);
        const target = actors.find((t) => t.id === a.lookTargetId && !t.hidden);
        const to: [number, number, number] = target
          ? [target.x, headHeightY(target), target.z]
          : [a.x - Math.sin(a.rotY) * 2.6, fromY, a.z - Math.cos(a.rotY) * 2.6];
        return (
          <Line
            key={a.id}
            points={[[a.x, fromY, a.z], to]}
            color={a.color}
            lineWidth={1}
            dashed
            dashSize={0.12}
            gapSize={0.08}
            transparent
            opacity={0.65}
          />
        );
      })}
    </group>
  );
}

/** Motion paths: camera A→B marks and character walk marks. */
export function MotionPaths() {
  const cameras = useStore((s) => s.cameras);
  const actors = useStore((s) => s.actors);
  const enabled = useStore((s) => s.overlays.paths);
  if (!enabled) return null;

  return (
    <group>
      {cameras.map((c) =>
        c.marks && c.marks.length >= 2 ? (
          <group key={c.id}>
            <Line
              points={pathPoints(c.marks)}
              color="#5aa7d9"
              lineWidth={1.5}
              dashed
              dashSize={0.15}
              gapSize={0.1}
              transparent
              opacity={0.8}
            />
            {c.marks.map((m, i) => (
              <mesh key={i} position={[m.x, m.y, m.z]}>
                {i === c.marks!.length - 1 ? (
                  <boxGeometry args={[0.09, 0.09, 0.09]} />
                ) : (
                  <sphereGeometry args={[0.05, 10, 8]} />
                )}
                <meshBasicMaterial color="#5aa7d9" />
              </mesh>
            ))}
          </group>
        ) : null,
      )}
      {actors.map((a) =>
        a.walkA && a.walkB ? (
          <group key={a.id}>
            <Line
              points={[
                [a.walkA.x, 0.04, a.walkA.z],
                [a.walkB.x, 0.04, a.walkB.z],
              ]}
              color={a.color}
              lineWidth={1.5}
              dashed
              dashSize={0.18}
              gapSize={0.12}
              transparent
              opacity={0.7}
            />
            <mesh position={[a.walkA.x, 0.03, a.walkA.z]} rotation={[-Math.PI / 2, 0, 0]}>
              <circleGeometry args={[0.12, 16]} />
              <meshBasicMaterial color={a.color} transparent opacity={0.6} />
            </mesh>
            <mesh position={[a.walkB.x, 0.03, a.walkB.z]} rotation={[-Math.PI / 2, 0, 0]}>
              <ringGeometry args={[0.08, 0.14, 16]} />
              <meshBasicMaterial color={a.color} transparent opacity={0.8} />
            </mesh>
          </group>
        ) : null,
      )}
    </group>
  );
}
