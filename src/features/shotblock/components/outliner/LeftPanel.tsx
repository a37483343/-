import { useState } from 'react';
import { AssetLibrary } from './AssetLibrary';
import { useStore } from '../../state/store';
import { POSE_LABELS } from '../../lib/pose';
import { PROP_DEFAULTS, PROP_LIBRARY } from '../../state/presets';
import type { PropKind, Selection } from '../../lib/types';

const PROP_ICONS: Partial<Record<PropKind, string>> = {
  cube: '▢',
  cylinder: '◍',
  table: '╥',
  chair: '⑁',
  sofa: '⊓',
  bed: '▭',
  counter: '▬',
  sink: '◍',
  desk: '╓',
  shelf: '▤',
  lamp: '⚲',
  light: '✺',
  door: '◫',
  window: '⊞',
  wall: '▮',
  tree: '♠',
  car: '⊏',
  marker: '◎',
};

const CORE_PROPS: PropKind[] = ['cube', 'table', 'chair', 'sofa', 'counter', 'lamp', 'light', 'wall'];

function OutlinerRow({
  sel,
  name,
  meta,
  active,
  hidden,
}: {
  sel: NonNullable<Selection>;
  name: string;
  meta?: string;
  active?: boolean;
  /** undefined = entity type cannot be hidden (cameras) */
  hidden?: boolean;
}) {
  const select = useStore((s) => s.select);
  const setActiveCamera = useStore((s) => s.setActiveCamera);
  const duplicateEntity = useStore((s) => s.duplicateEntity);
  const removeEntity = useStore((s) => s.removeEntity);
  const updateActor = useStore((s) => s.updateActor);
  const updateProp = useStore((s) => s.updateProp);
  const updateCamera = useStore((s) => s.updateCamera);
  const selected = useStore((s) => s.selection?.type === sel.type && s.selection.id === sel.id);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(name);

  const patchEntity = (patch: { name?: string; hidden?: boolean }) => {
    if (sel.type === 'actor') updateActor(sel.id, patch);
    else if (sel.type === 'prop') updateProp(sel.id, patch);
    else updateCamera(sel.id, patch);
  };

  const commitRename = () => {
    setEditing(false);
    const v = draft.trim();
    if (v && v !== name) patchEntity({ name: v });
  };

  return (
    <div className={`outliner-row ${selected ? 'selected' : ''} ${hidden ? 'is-hidden' : ''}`}>
      {editing ? (
        <input
          className="outliner-rename"
          value={draft}
          autoFocus
          aria-label={`重命名 ${name}`}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commitRename}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commitRename();
            if (e.key === 'Escape') setEditing(false);
          }}
        />
      ) : (
        <button
          className="outliner-name"
          title="双击重命名"
          onClick={() => {
            select(sel);
            if (sel.type === 'camera') setActiveCamera(sel.id);
          }}
          onDoubleClick={() => {
            setDraft(name);
            setEditing(true);
          }}
        >
          {active && <span className="outliner-active">→</span>}
          {name}
          {meta && <span className="outliner-meta">{meta}</span>}
        </button>
      )}
      {hidden !== undefined && (
        <button
          className="icon-btn"
          title={hidden ? '在视口中显示' : '在视口中隐藏'}
          aria-pressed={hidden}
          onClick={() => patchEntity({ hidden: !hidden })}
        >
          {hidden ? '○' : '◉'}
        </button>
      )}
      <button className="icon-btn" title="复制" onClick={() => duplicateEntity(sel)}>
        ⧉
      </button>
      <button className="icon-btn" title="删除" onClick={() => removeEntity(sel)}>
        ✕
      </button>
    </div>
  );
}

export function LeftPanel() {
  const addActor = useStore((s) => s.addActor);
  const addCamera = useStore((s) => s.addCamera);
  const addProp = useStore((s) => s.addProp);
  const actors = useStore((s) => s.actors);
  const props = useStore((s) => s.props);
  const cameras = useStore((s) => s.cameras);
  const activeCameraId = useStore((s) => s.activeCameraId);
  const axisAId = useStore((s) => s.axisAId);
  const axisBId = useStore((s) => s.axisBId);
  const setAxis = useStore((s) => s.setAxis);
  const sideLocked = useStore((s) => s.sideLocked);
  const toggleSideLock = useStore((s) => s.toggleSideLock);
  const reestablishSide = useStore((s) => s.reestablishSide);
  const generateCoverageCams = useStore((s) => s.generateCoverageCams);
  const [moreProps, setMoreProps] = useState(false);

  const propList = moreProps ? PROP_LIBRARY : CORE_PROPS;

  return (
    <aside className="left-panel">
      <h3 className="panel-h">添加</h3>
      <div className="add-row">
        <button className="btn add-main" onClick={addActor}>
          ＋ 角色
        </button>
        <button className="btn add-main" onClick={addCamera}>
          ＋ 机位
        </button>
      </div>
      <div className="add-grid">
        {propList.map((kind) => (
          <button key={kind} className="add-prop" title={PROP_DEFAULTS[kind].label} onClick={() => addProp(kind)}>
            <span>{PROP_ICONS[kind] ?? '▢'}</span>
            {PROP_DEFAULTS[kind].label}
          </button>
        ))}
        <button className="add-prop add-more" onClick={() => setMoreProps(!moreProps)}>
          <span>{moreProps ? '−' : '…'}</span>
          {moreProps ? '收起' : '更多'}
        </button>
      </div>

      <h3 className="panel-h">场景</h3>
      <div className="outliner">
        <p className="outliner-group">角色</p>
        {actors.map((a) => (
          <OutlinerRow
            key={a.id}
            sel={{ type: 'actor', id: a.id }}
            name={a.name}
            meta={a.pose === 'standing' ? '' : POSE_LABELS[a.pose]}
            hidden={a.hidden ?? false}
          />
        ))}
        <p className="outliner-group">道具与布景</p>
        {props.map((p) => (
          <OutlinerRow key={p.id} sel={{ type: 'prop', id: p.id }} name={p.name} hidden={p.hidden ?? false} />
        ))}
        <p className="outliner-group">机位</p>
        {cameras.map((c) => (
          <OutlinerRow
            key={c.id}
            sel={{ type: 'camera', id: c.id }}
            name={c.name}
            meta={`${c.focal}mm`}
            active={c.id === activeCameraId}
          />
        ))}
      </div>

      <h3 className="panel-h">我的模型</h3>
      <AssetLibrary />

      <h3 className="panel-h">轴线 (180°)</h3>
      <div className="axis-tools">
        <select
          value={axisAId ?? ''}
          onChange={(e) => setAxis(e.target.value || null, axisBId)}
          aria-label="轴线主体 A"
        >
          <option value="">主体 A…</option>
          {actors.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
        <select
          value={axisBId ?? ''}
          onChange={(e) => setAxis(axisAId, e.target.value || null)}
          aria-label="轴线主体 B"
        >
          <option value="">主体 B…</option>
          {actors.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
        <div className="axis-btns">
          <button
            className={`chip ${sideLocked ? 'active' : ''}`}
            title="将轴线工作侧锁定到当前机位所在侧"
            onClick={toggleSideLock}
          >
            {sideLocked ? '🔒 已锁定' : '锁定侧'}
          </button>
          <button className="chip" title="以当前机位重新确立工作侧" onClick={reestablishSide}>
            ↻ 重新确立
          </button>
          <button
            className="chip chip-accent"
            title="一键生成标准对话覆盖机位"
            onClick={generateCoverageCams}
            disabled={!axisAId || !axisBId}
          >
            ✚ 覆盖机位
          </button>
        </div>
        {sideLocked && <p className="axis-note">已锁定工作侧 — 越轴机位会收到警告。</p>}
      </div>
    </aside>
  );
}
