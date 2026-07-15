import { useMemo, type ReactNode } from 'react';
import { crowdSlots } from '../../lib/crowd';
import { ModelShape } from './ModelShape';
import { useStore } from '../../state/store';
import type { PropItem } from '../../lib/types';
import { useGroundDrag } from './useGroundDrag';

interface Props {
  prop: PropItem;
  interactive: boolean;
}

const mat = (color: string, opts: { rough?: number; opacity?: number; emissive?: string; emissiveIntensity?: number } = {}) => (
  <meshStandardMaterial
    color={color}
    roughness={opts.rough ?? 0.85}
    transparent={opts.opacity !== undefined}
    opacity={opts.opacity}
    emissive={opts.emissive ?? '#000000'}
    emissiveIntensity={opts.emissiveIntensity ?? 0}
  />
);

/** Crowd array: rows×cols simplified mannequins inside the w×d footprint
 *  (libtv parity: 群众阵列 for group scenes). */
function CrowdShape({ prop }: { prop: PropItem }) {
  const { w, d, h, color } = prop;
  const rows = prop.rows ?? 3;
  const cols = prop.cols ?? 3;
  const slots = useMemo(() => crowdSlots(rows, cols, w, d), [rows, cols, w, d]);

  return (
    <group>
      {slots.map((s, i) => {
        const ph = h * s.scale;
        return (
          <group key={i} position={[s.x, 0, s.z]} rotation={[0, s.rotY, 0]}>
            <mesh position={[0, ph * 0.45, 0]} castShadow>
              <capsuleGeometry args={[0.14, ph * 0.62, 4, 8]} />
              {mat(color)}
            </mesh>
            <mesh position={[0, ph * 0.92, 0]} castShadow>
              <sphereGeometry args={[ph * 0.07, 10, 8]} />
              {mat('#b6a98f')}
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

/** Composite primitive geometry per prop kind. */
function PropShape({ prop }: { prop: PropItem }): ReactNode {
  const { kind, w, d, h, color } = prop;
  switch (kind) {
    case 'cylinder':
      return (
        <mesh position={[0, h / 2, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[w / 2, w / 2, h, 24]} />
          {mat(color)}
        </mesh>
      );
    case 'chair':
      return (
        <group>
          <mesh position={[0, h * 0.5, 0]} castShadow>
            <boxGeometry args={[w, h * 0.08, d]} />
            {mat(color)}
          </mesh>
          <mesh position={[0, h * 0.78, -d * 0.46]} castShadow>
            <boxGeometry args={[w, h * 0.6, d * 0.1]} />
            {mat(color)}
          </mesh>
          {([[-1, -1], [1, -1], [-1, 1], [1, 1]] as const).map(([sx, sz], i) => (
            <mesh key={i} position={[sx * w * 0.42, h * 0.25, sz * d * 0.42]}>
              <boxGeometry args={[0.05, h * 0.5, 0.05]} />
              {mat('#3a3631')}
            </mesh>
          ))}
        </group>
      );
    case 'sofa':
      return (
        <group>
          <mesh position={[0, h * 0.3, 0]} castShadow>
            <boxGeometry args={[w, h * 0.6, d]} />
            {mat(color)}
          </mesh>
          <mesh position={[0, h * 0.7, -d * 0.38]} castShadow>
            <boxGeometry args={[w, h * 0.6, d * 0.25]} />
            {mat(color)}
          </mesh>
          {([-1, 1] as const).map((sx, i) => (
            <mesh key={i} position={[sx * (w / 2 - 0.12), h * 0.55, 0]} castShadow>
              <boxGeometry args={[0.24, h * 0.5, d]} />
              {mat(color)}
            </mesh>
          ))}
        </group>
      );
    case 'bed':
      return (
        <group>
          <mesh position={[0, h * 0.5, 0]} castShadow>
            <boxGeometry args={[w, h, d]} />
            {mat(color)}
          </mesh>
          <mesh position={[0, h + 0.06, -d * 0.36]} castShadow>
            <boxGeometry args={[w * 0.8, 0.12, d * 0.18]} />
            {mat('#e8e2d4')}
          </mesh>
        </group>
      );
    case 'table':
    case 'desk':
      return (
        <group>
          <mesh position={[0, h - 0.025, 0]} castShadow>
            <boxGeometry args={[w, 0.05, d]} />
            {mat(color)}
          </mesh>
          {([[-1, -1], [1, -1], [-1, 1], [1, 1]] as const).map(([sx, sz], i) => (
            <mesh key={i} position={[sx * (w / 2 - 0.05), (h - 0.05) / 2, sz * (d / 2 - 0.05)]}>
              <boxGeometry args={[0.06, h - 0.05, 0.06]} />
              {mat('#4a4239')}
            </mesh>
          ))}
        </group>
      );
    case 'sink':
      return (
        <group>
          <mesh position={[0, h / 2, 0]} castShadow>
            <boxGeometry args={[w, h, d]} />
            {mat(color)}
          </mesh>
          <mesh position={[0, h + 0.02, 0]}>
            <boxGeometry args={[w * 0.7, 0.08, d * 0.7]} />
            {mat('#43484f')}
          </mesh>
        </group>
      );
    case 'shelf':
      return (
        <group>
          <mesh position={[0, h / 2, 0]} castShadow>
            <boxGeometry args={[w, h, d]} />
            {mat(color)}
          </mesh>
          {[0.25, 0.5, 0.75].map((k) => (
            <mesh key={k} position={[0, h * k, d * 0.06]}>
              <boxGeometry args={[w * 0.92, 0.03, d * 0.85]} />
              {mat('#3a342c')}
            </mesh>
          ))}
        </group>
      );
    case 'lamp':
      return (
        <group>
          <mesh position={[0, h * 0.45, 0]}>
            <cylinderGeometry args={[0.025, 0.12, h * 0.9, 10]} />
            {mat('#3a3631')}
          </mesh>
          <mesh position={[0, h * 0.95, 0]}>
            <coneGeometry args={[w * 0.55, h * 0.22, 16, 1, true]} />
            {mat(color, { emissive: color, emissiveIntensity: 0.7 })}
          </mesh>
          <pointLight position={[0, h * 0.88, 0]} intensity={2.2} distance={6} decay={1.8} color="#ffd9a0" />
        </group>
      );
    case 'light':
      return (
        <group>
          <mesh position={[0, h, 0]}>
            <sphereGeometry args={[0.12, 14, 12]} />
            {mat(color, { emissive: color, emissiveIntensity: 2 })}
          </mesh>
          <mesh position={[0, h / 2, 0]}>
            <cylinderGeometry args={[0.015, 0.015, h, 6]} />
            {mat('#3a3631')}
          </mesh>
          <pointLight position={[0, h, 0]} intensity={5} distance={11} decay={1.8} color={color} />
        </group>
      );
    case 'wall':
      return (
        <mesh position={[0, h / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[w, h, d]} />
          {mat(color, { rough: 0.95 })}
        </mesh>
      );
    case 'door':
      return (
        <group>
          <mesh position={[0, h / 2, 0]} castShadow>
            <boxGeometry args={[w, h, d]} />
            {mat(color)}
          </mesh>
          <mesh position={[w * 0.32, h * 0.5, d * 0.7]}>
            <sphereGeometry args={[0.04, 10, 8]} />
            {mat('#cfc8ba')}
          </mesh>
        </group>
      );
    case 'window':
      return (
        <group position={[0, 1.0 + h / 2, 0]}>
          <mesh>
            <boxGeometry args={[w, h, Math.max(d, 0.08)]} />
            {mat(color, { opacity: 0.35, rough: 0.2 })}
          </mesh>
          <mesh>
            <boxGeometry args={[w + 0.08, h + 0.08, Math.max(d, 0.08) * 0.6]} />
            {mat('#4a4239')}
          </mesh>
        </group>
      );
    case 'tree':
      return (
        <group>
          <mesh position={[0, h * 0.25, 0]} castShadow>
            <cylinderGeometry args={[0.1, 0.16, h * 0.5, 8]} />
            {mat('#5c4632')}
          </mesh>
          <mesh position={[0, h * 0.68, 0]} castShadow>
            <coneGeometry args={[w * 0.5, h * 0.75, 10]} />
            {mat(color)}
          </mesh>
        </group>
      );
    case 'car':
      return (
        <group>
          <mesh position={[0, h * 0.35, 0]} castShadow>
            <boxGeometry args={[w, h * 0.55, d]} />
            {mat(color, { rough: 0.4 })}
          </mesh>
          <mesh position={[0, h * 0.78, -d * 0.05]} castShadow>
            <boxGeometry args={[w * 0.86, h * 0.45, d * 0.5]} />
            {mat(color, { rough: 0.3 })}
          </mesh>
        </group>
      );
    case 'marker':
      return (
        <mesh position={[0, 0.015, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[w / 2, 28]} />
          <meshBasicMaterial color={color} transparent opacity={0.85} />
        </mesh>
      );
    case 'crowd':
      return <CrowdShape prop={prop} />;
    case 'model':
      return <ModelShape prop={prop} />;
    case 'cube':
    default:
      return (
        <mesh position={[0, h / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[w, h, d]} />
          {mat(color)}
        </mesh>
      );
  }
}

export function PropMesh({ prop, interactive }: Props) {
  const select = useStore((s) => s.select);
  const updateProp = useStore((s) => s.updateProp);
  const selected = useStore((s) => s.selection?.type === 'prop' && s.selection.id === prop.id);

  const drag = useGroundDrag({
    getOrigin: () => ({ x: prop.x, z: prop.z }),
    onMove: (x, z) => updateProp(prop.id, { x, z }),
    onRotate: (rotY) => updateProp(prop.id, { rotY }),
    onPick: () => select({ type: 'prop', id: prop.id }),
  });
  const handlers = interactive ? drag : {};

  const ringR = Math.max(prop.w, prop.d) * 0.62;
  return (
    <group position={[prop.x, 0, prop.z]} rotation={[0, prop.rotY, 0]}>
      <group {...handlers}>
        <PropShape prop={prop} />
      </group>
      {selected && interactive && (
        <mesh position={[0, 0.012, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[ringR, ringR + 0.05, 40]} />
          <meshBasicMaterial color="#e8b04b" transparent opacity={0.9} />
        </mesh>
      )}
    </group>
  );
}
