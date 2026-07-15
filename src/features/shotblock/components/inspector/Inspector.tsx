import { useStore } from '../../state/store';
import { ActorPanel, PropPanel } from './ObjectPanel';
import { CameraPanel } from './CameraPanel';
import { ShotPanel } from './ShotPanel';

const TABS = [
  { id: 'object', label: '物体' },
  { id: 'camera', label: '机位' },
  { id: 'shot', label: '镜头' },
] as const;

export function Inspector() {
  const selection = useStore((s) => s.selection);
  const tab = useStore((s) => s.inspectorTab);
  const setTab = useStore((s) => s.setInspectorTab);
  const activeCameraId = useStore((s) => s.activeCameraId);
  const removeSelected = useStore((s) => s.removeSelected);

  return (
    <div className="inspector">
      <div className="insp-tabs" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            className={tab === t.id ? 'active' : ''}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'object' && (
        <>
          {!selection && (
            <p className="inspector-empty">
              在视口或场景列表中选择角色或道具。
              <br />
              <br />
              · 拖拽实体进行走位编排
              <br />
              · 旋转模式可原地转向
              <br />
              · ⏺ 捕捉镜头生成故事板
            </p>
          )}
          {selection?.type === 'actor' && <ActorPanel id={selection.id} />}
          {selection?.type === 'prop' && <PropPanel id={selection.id} />}
          {selection?.type === 'camera' && <p className="inspector-empty">已选中机位 — 请切换到「机位」标签。</p>}
          {selection && selection.type !== 'camera' && (
            <button className="btn btn-danger" style={{ marginTop: 12 }} onClick={removeSelected}>
              删除{selection.type === 'actor' ? '角色' : '道具'}
            </button>
          )}
        </>
      )}

      {tab === 'camera' &&
        (activeCameraId ? (
          <CameraPanel id={activeCameraId} />
        ) : (
          <p className="inspector-empty">请先添加一个机位。</p>
        ))}

      {tab === 'shot' && <ShotPanel />}
    </div>
  );
}
