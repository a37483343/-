import { Html } from '@react-three/drei';
import { headHeightY, pelvisY, resolveRig, SEG } from '../../lib/pose';
import { useStore } from '../../state/store';
import type { Actor, PoseRig } from '../../lib/types';
import { useGroundDrag } from './useGroundDrag';

interface Props {
  actor: Actor;
  interactive: boolean;
}

const rad = (d: number) => (d * Math.PI) / 180;

const SKIN = '#d9c6a8';
const PANTS = '#3d4350';

function mat(color: string, roughness = 0.75) {
  return <meshStandardMaterial color={color} roughness={roughness} />;
}

/** Capsule limb hanging from its local origin (the joint pivot) down -Y. */
function Limb({ len, r, color }: { len: number; r: number; color: string }) {
  return (
    <mesh position={[0, -len / 2, 0]} castShadow>
      <capsuleGeometry args={[r, Math.max(len - 2 * r, 0.01), 4, 10]} />
      {mat(color)}
    </mesh>
  );
}

/** One arm: shoulder pivot → upper arm → elbow pivot → forearm. */
function Arm({
  side,
  rig,
  h,
  color,
}: {
  side: 1 | -1;
  rig: PoseRig;
  h: number;
  color: string;
}) {
  const pitch = side === 1 ? rig.rShoulderPitch : rig.lShoulderPitch;
  const spread = side === 1 ? rig.rShoulderSpread : rig.lShoulderSpread;
  const elbow = side === 1 ? rig.rElbow : rig.lElbow;
  const upperLen = h * 0.15;
  return (
    <group
      position={[side * h * 0.105, h * 0.28, 0]}
      rotation={[rad(pitch), 0, side * rad(spread)]}
    >
      <Limb len={upperLen} r={h * 0.028} color={color} />
      <group position={[0, -upperLen, 0]} rotation={[rad(elbow), 0, 0]}>
        <Limb len={h * 0.15} r={h * 0.025} color={SKIN} />
      </group>
    </group>
  );
}

/** One leg: hip pivot → thigh → knee pivot → shin. */
function Leg({ side, rig, h }: { side: 1 | -1; rig: PoseRig; h: number }) {
  const hip = side === 1 ? rig.rHipPitch : rig.lHipPitch;
  const knee = side === 1 ? rig.rKnee : rig.lKnee;
  const thighLen = h * SEG.thigh;
  return (
    <group position={[side * h * 0.055, 0, 0]} rotation={[rad(hip), 0, 0]}>
      <Limb len={thighLen} r={h * 0.042} color={PANTS} />
      <group position={[0, -thighLen, 0]} rotation={[-rad(knee), 0, 0]}>
        <Limb len={h * SEG.shin} r={h * 0.035} color={PANTS} />
      </group>
    </group>
  );
}

/**
 * Articulated mannequin (libtv parity: 关节级姿势控制). Hierarchy pivots:
 * pelvis (recline) → torso (lean/twist) → head (nod/turn) + arms (shoulder/
 * elbow); pelvis → legs (hip/knee). The character faces -Z, so for segments
 * pointing up forward = -rotX, for limbs hanging down forward = +rotX.
 */
function Mannequin({ actor }: { actor: Actor }) {
  const rig = resolveRig(actor);
  const h = actor.height;
  const torsoLen = h * SEG.torso;
  const torsoR = h * 0.095;

  return (
    <group position={[0, pelvisY(rig, h), 0]} rotation={[rad(rig.bodyPitch), 0, 0]}>
      {/* pelvis block */}
      <mesh position={[0, 0.01, 0]} castShadow>
        <boxGeometry args={[h * 0.16, h * 0.09, h * 0.1]} />
        {mat(PANTS)}
      </mesh>

      <group rotation={[-rad(rig.torsoPitch), rad(rig.torsoYaw), 0]}>
        {/* torso */}
        <mesh position={[0, torsoLen / 2, 0]} castShadow>
          <capsuleGeometry args={[torsoR, Math.max(torsoLen - 2 * torsoR, 0.01), 6, 14]} />
          {mat(actor.color, 0.7)}
        </mesh>
        {/* head */}
        <group position={[0, torsoLen, 0]} rotation={[-rad(rig.headPitch), rad(rig.headYaw), 0]}>
          <mesh position={[0, h * 0.035, 0]} castShadow>
            <cylinderGeometry args={[h * 0.035, h * 0.045, h * 0.08, 10]} />
            {mat(SKIN, 0.7)}
          </mesh>
          <mesh position={[0, h * SEG.neckHead, 0]} castShadow>
            <sphereGeometry args={[h * SEG.headR, 18, 14]} />
            {mat(SKIN, 0.6)}
          </mesh>
          {/* nose wedge: head-level facing cue */}
          <mesh
            position={[0, h * SEG.neckHead, -h * SEG.headR - 0.02]}
            rotation={[-Math.PI / 2, 0, 0]}
          >
            <coneGeometry args={[0.035, 0.09, 4]} />
            {mat(actor.color, 0.5)}
          </mesh>
        </group>
        <Arm side={1} rig={rig} h={h} color={actor.color} />
        <Arm side={-1} rig={rig} h={h} color={actor.color} />
      </group>

      <Leg side={1} rig={rig} h={h} />
      <Leg side={-1} rig={rig} h={h} />
    </group>
  );
}

/** Posable mannequin with facing wedge, ground ring and label. */
export function ActorMesh({ actor, interactive }: Props) {
  const select = useStore((s) => s.select);
  const updateActor = useStore((s) => s.updateActor);
  const selected = useStore(
    (s) => s.selection?.type === 'actor' && s.selection.id === actor.id,
  );
  const isAxis = useStore((s) => s.axisAId === actor.id || s.axisBId === actor.id);
  const showLabels = useStore((s) => s.overlays.labels);

  const drag = useGroundDrag({
    getOrigin: () => ({ x: actor.x, z: actor.z }),
    onMove: (x, z) => updateActor(actor.id, { x, z }),
    onRotate: (rotY) => updateActor(actor.id, { rotY }),
    onPick: () => select({ type: 'actor', id: actor.id }),
  });

  const handlers = interactive ? drag : {};
  const labelY = headHeightY(actor) + 0.35;

  return (
    <group position={[actor.x, 0, actor.z]} rotation={[0, actor.rotY, 0]}>
      <group {...handlers}>
        <Mannequin actor={actor} />
        {/* ground-level facing wedge */}
        <mesh position={[0, 0.04, -0.34]} rotation={[-Math.PI / 2, 0, 0]}>
          <coneGeometry args={[0.07, 0.18, 4]} />
          {mat(actor.color, 0.5)}
        </mesh>
      </group>

      {/* ground marker */}
      <mesh position={[0, 0.012, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.3, selected ? 0.37 : 0.33, 40]} />
        <meshBasicMaterial
          color={selected ? '#e8b04b' : isAxis ? '#8a7350' : '#3a4150'}
          transparent
          opacity={selected ? 0.95 : 0.6}
        />
      </mesh>

      {interactive && showLabels && (
        <Html position={[0, labelY, 0]} center distanceFactor={11} occlude={false} zIndexRange={[20, 0]}>
          <div
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: 11,
              fontWeight: 500,
              fontVariantNumeric: 'tabular-nums',
              color: selected ? '#e8b04b' : '#cfc8ba',
              background: 'rgba(10,11,16,0.72)',
              padding: '1px 7px',
              borderRadius: 16,
              whiteSpace: 'nowrap',
              pointerEvents: 'none',
              letterSpacing: '0.04em',
            }}
          >
            {actor.name}
          </div>
        </Html>
      )}
    </group>
  );
}
