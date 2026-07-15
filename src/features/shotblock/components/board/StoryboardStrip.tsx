import { useMemo } from 'react';
import { analyzeBoard } from '../../lib/boardChecks';
import { toTimecode } from '../../lib/ids';
import { useStore } from '../../state/store';
import type { Shot } from '../../lib/types';

export function ShotCard({
  shot,
  warnings,
  wide,
}: {
  shot: Shot;
  warnings: { kind: string; message: string }[];
  wide?: boolean;
}) {
  const updateShot = useStore((s) => s.updateShot);
  const removeShot = useStore((s) => s.removeShot);
  const moveShot = useStore((s) => s.moveShot);
  const selectShot = useStore((s) => s.selectShot);
  const selected = useStore((s) => s.selectedShotId === shot.id);
  const hasLineCross = warnings.some((w) => w.kind === 'line-cross');

  return (
    <article
      className={`shot-card ${hasLineCross ? 'flagged' : ''} ${selected ? 'selected' : ''} ${wide ? 'wide' : ''}`}
      onClick={() => selectShot(shot.id)}
    >
      <div className="shot-thumb">
        {shot.thumbnail ? (
          <img src={shot.thumbnail} alt={`Shot ${shot.code} frame`} />
        ) : (
          <div className="empty-thumb">无画面</div>
        )}
        <span className="shot-code">{shot.code}</span>
        <span className="shot-size-badge">{shot.shotSize}</span>
        {warnings.length > 0 && (
          <div className="shot-warn">
            {warnings.map((w, i) => (
              <span key={i} className={w.kind === 'line-cross' ? 'warn-line' : 'warn-jump'} title={w.message}>
                {w.kind === 'line-cross' ? '⚠ 180°: ' : '◔ 30°: '}
                {w.message}
              </span>
            ))}
          </div>
        )}
      </div>
      <div className="shot-body">
        <div className="shot-row">
          <span>
            {shot.camera.focal}mm · {shot.moveNote || shot.camera.movement}
          </span>
          <div className="shot-tools" onClick={(e) => e.stopPropagation()}>
            <button className="icon-btn" title="左移" onClick={() => moveShot(shot.id, -1)}>
              ◂
            </button>
            <button className="icon-btn" title="右移" onClick={() => moveShot(shot.id, 1)}>
              ▸
            </button>
            <button className="icon-btn" title="删除镜头" onClick={() => removeShot(shot.id)}>
              ✕
            </button>
          </div>
        </div>
        <div className="shot-row" onClick={(e) => e.stopPropagation()}>
          <label htmlFor={`dur-${shot.id}`}>秒</label>
          <input
            id={`dur-${shot.id}`}
            type="number"
            min={0.5}
            max={60}
            step={0.5}
            value={shot.durationSec}
            onChange={(e) => updateShot(shot.id, { durationSec: Number(e.target.value) || 2 })}
          />
          <input
            className="shot-action"
            value={shot.action}
            placeholder="动作 / 节拍…"
            aria-label={`镜头 ${shot.code} 的动作`}
            onChange={(e) => updateShot(shot.id, { action: e.target.value })}
          />
        </div>
      </div>
    </article>
  );
}

export function StoryboardStrip({ layout }: { layout: 'strip' | 'grid' }) {
  const shots = useStore((s) => s.shots);
  const warnings = useMemo(() => analyzeBoard(shots), [shots]);

  if (shots.length === 0) {
    return (
      <p className="board-empty">
        在预览里摆好当前机位的构图，然后点 ⏺ 捕捉镜头 — 镜头会作为分镜格落在这里。
      </p>
    );
  }

  return (
    <div className={layout === 'grid' ? 'board-grid' : 'board-strip'}>
      {shots.map((shot) => (
        <ShotCard key={shot.id} shot={shot} warnings={warnings.get(shot.id) ?? []} wide={layout === 'grid'} />
      ))}
    </div>
  );
}

export function useBoardMeta() {
  const shots = useStore((s) => s.shots);
  const warnings = useMemo(() => analyzeBoard(shots), [shots]);
  const totalSec = shots.reduce((acc, s) => acc + s.durationSec, 0);
  const flagged = [...warnings.values()].flat().length;
  return { count: shots.length, timecode: toTimecode(totalSec), flagged };
}
