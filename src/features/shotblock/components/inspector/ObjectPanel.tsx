import { useStore } from '../../state/store';
import { clampRig, JOINT_DEFS, POSE_KEYS, POSE_LABELS, resolveRig } from '../../lib/pose';
import type { Actor } from '../../lib/types';

const deg = (rad: number) => Math.round((rad * 180) / Math.PI);
const rad = (d: number) => (d * Math.PI) / 180;

const JOINT_GROUPS = ['身体', '头部', '左臂', '右臂', '左腿', '右腿'] as const;

/** Per-joint sliders over the resolved rig (libtv parity: 关节级控制). */
function JointEditor({ actor, onChange }: { actor: Actor; onChange: (rig: Actor['rig']) => void }) {
  const rig = resolveRig(actor);

  return (
    <details className="joints">
      <summary>关节微调</summary>
      {JOINT_GROUPS.map((group) => (
        <fieldset className="joint-group" key={group}>
          <legend>{group}</legend>
          {JOINT_DEFS.filter((j) => j.group === group).map((j) => (
            <div className="field" key={j.key}>
              <label htmlFor={`joint-${j.key}`}>{j.label}</label>
              <input
                id={`joint-${j.key}`}
                type="range"
                min={j.min}
                max={j.max}
                step={1}
                value={Math.round(rig[j.key])}
                onChange={(e) => onChange(clampRig({ ...rig, [j.key]: Number(e.target.value) }))}
              />
              <span className="field-value">{Math.round(rig[j.key])}°</span>
            </div>
          ))}
        </fieldset>
      ))}
      {actor.rig && (
        <button className="chip" onClick={() => onChange(undefined)}>
          ↺ 重置为预设
        </button>
      )}
    </details>
  );
}

export function ActorPanel({ id }: { id: string }) {
  const actor = useStore((s) => s.actors.find((a) => a.id === id));
  const actors = useStore((s) => s.actors);
  const updateActor = useStore((s) => s.updateActor);
  const setAxis = useStore((s) => s.setAxis);
  const axisAId = useStore((s) => s.axisAId);
  const axisBId = useStore((s) => s.axisBId);
  const aimActiveCameraAt = useStore((s) => s.aimActiveCameraAt);
  if (!actor) return null;

  return (
    <>
      <div className="field">
        <label htmlFor="actor-name">名称</label>
        <input id="actor-name" value={actor.name} onChange={(e) => updateActor(id, { name: e.target.value })} />
      </div>
      <div className="field">
        <label>姿势</label>
        <div className="field-row pose-grid">
          {POSE_KEYS.map((p) => (
            <button
              key={p}
              className={`chip ${actor.pose === p ? 'active' : ''}`}
              title={`应用「${POSE_LABELS[p]}」姿势预设`}
              onClick={() => updateActor(id, { pose: p, rig: undefined })}
            >
              {POSE_LABELS[p]}
            </button>
          ))}
        </div>
      </div>
      <JointEditor actor={actor} onChange={(rig) => updateActor(id, { rig })} />
      <div className="field">
        <label htmlFor="actor-height">身高</label>
        <input
          id="actor-height"
          type="range"
          min={0.9}
          max={2.1}
          step={0.01}
          value={actor.height}
          onChange={(e) => updateActor(id, { height: Number(e.target.value) })}
        />
        <span className="field-value">{actor.height.toFixed(2)}m</span>
      </div>
      <div className="field">
        <label htmlFor="actor-facing">朝向</label>
        <input
          id="actor-facing"
          type="range"
          min={-180}
          max={180}
          step={1}
          value={deg(actor.rotY)}
          onChange={(e) => updateActor(id, { rotY: rad(Number(e.target.value)) })}
        />
        <span className="field-value">{deg(actor.rotY)}°</span>
      </div>
      <div className="field">
        <label htmlFor="actor-look">看向</label>
        <select
          id="actor-look"
          value={actor.lookTargetId ?? ''}
          onChange={(e) => updateActor(id, { lookTargetId: e.target.value || undefined })}
        >
          <option value="">— 朝向方向 —</option>
          {actors
            .filter((a) => a.id !== id)
            .map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor="actor-color">颜色</label>
        <input id="actor-color" type="color" value={actor.color} onChange={(e) => updateActor(id, { color: e.target.value })} />
      </div>
      <div className="field">
        <label>走位路径</label>
        <div className="field-row">
          <button
            className={`chip ${actor.walkA ? 'active' : ''}`}
            title="在当前位置标记走位起点"
            onClick={() => updateActor(id, { walkA: { x: actor.x, z: actor.z, rotY: actor.rotY } })}
          >
            ● 起点
          </button>
          <button
            className={`chip ${actor.walkB ? 'active' : ''}`}
            title="在当前位置标记走位终点"
            onClick={() => updateActor(id, { walkB: { x: actor.x, z: actor.z, rotY: actor.rotY } })}
          >
            ■ 终点
          </button>
          {(actor.walkA || actor.walkB) && (
            <button className="chip" onClick={() => updateActor(id, { walkA: undefined, walkB: undefined })}>
              ✕ 清除
            </button>
          )}
        </div>
      </div>
      <div className="field-row" style={{ marginTop: 8 }}>
        <button
          className={`chip ${axisAId === id ? 'active' : ''}`}
          onClick={() => setAxis(id, axisBId === id ? null : axisBId)}
        >
          轴线 A
        </button>
        <button
          className={`chip ${axisBId === id ? 'active' : ''}`}
          onClick={() => setAxis(axisAId === id ? null : axisAId, id)}
        >
          轴线 B
        </button>
        <button className="chip" onClick={() => aimActiveCameraAt(id)}>
          机位对准
        </button>
      </div>
    </>
  );
}

export function PropPanel({ id }: { id: string }) {
  const prop = useStore((s) => s.props.find((p) => p.id === id));
  const updateProp = useStore((s) => s.updateProp);
  if (!prop) return null;

  const dim = (key: 'w' | 'd' | 'h', label: string, max = 8) => (
    <div className="field" key={key}>
      <label htmlFor={`prop-${key}`}>{label}</label>
      <input
        id={`prop-${key}`}
        type="range"
        min={0.05}
        max={max}
        step={0.05}
        value={prop[key]}
        onChange={(e) => updateProp(id, { [key]: Number(e.target.value) })}
      />
      <span className="field-value">{prop[key].toFixed(2)}m</span>
    </div>
  );

  return (
    <>
      <div className="field">
        <label htmlFor="prop-name">名称</label>
        <input id="prop-name" value={prop.name} onChange={(e) => updateProp(id, { name: e.target.value })} />
      </div>
      {dim('w', prop.kind === 'cylinder' ? '直径' : '宽度')}
      {prop.kind !== 'cylinder' && dim('d', '深度')}
      {dim('h', '高度', 4)}
      {prop.kind === 'crowd' &&
        (['rows', 'cols'] as const).map((key) => (
          <div className="field" key={key}>
            <label htmlFor={`prop-${key}`}>{key === 'rows' ? '行数' : '列数'}</label>
            <input
              id={`prop-${key}`}
              type="range"
              min={1}
              max={12}
              step={1}
              value={prop[key] ?? 3}
              onChange={(e) => updateProp(id, { [key]: Number(e.target.value) })}
            />
            <span className="field-value">{prop[key] ?? 3}</span>
          </div>
        ))}
      <div className="field">
        <label htmlFor="prop-rot">旋转</label>
        <input
          id="prop-rot"
          type="range"
          min={-180}
          max={180}
          step={1}
          value={deg(prop.rotY)}
          onChange={(e) => updateProp(id, { rotY: rad(Number(e.target.value)) })}
        />
        <span className="field-value">{deg(prop.rotY)}°</span>
      </div>
      <div className="field">
        <label htmlFor="prop-color">颜色</label>
        <input id="prop-color" type="color" value={prop.color} onChange={(e) => updateProp(id, { color: e.target.value })} />
      </div>
    </>
  );
}
