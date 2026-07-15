import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { downloadBlob, recordAnimaticWebm } from '../../lib/animaticExport';
import { toTimecode } from '../../lib/ids';
import { useStore } from '../../state/store';

/** Animatic player: full-screen modal, or embedded in the bottom panel. */
export function AnimaticPlayer({ embedded = false }: { embedded?: boolean }) {
  const allShots = useStore((s) => s.shots);
  // shots without a captured frame would render <img src=""> — skip them,
  // matching animaticTimeline and the printable sheet
  const shots = useMemo(() => allShots.filter((s) => s.thumbnail), [allShots]);
  const setPlayerOpen = useStore((s) => s.setPlayerOpen);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [elapsedInShot, setElapsedInShot] = useState(0);
  const [exporting, setExporting] = useState<string | null>(null);
  const raf = useRef(0);
  const last = useRef(0);

  const handleExport = useCallback(async () => {
    setExporting('0%');
    try {
      const blob = await recordAnimaticWebm(useStore.getState().shots, {
        onProgress: (done, total) => setExporting(`${Math.round((done / total) * 100)}%`),
      });
      downloadBlob('shotblock-animatic.webm', blob);
    } catch {
      // recorder unsupported or no captured shots — button simply resets
    } finally {
      setExporting(null);
    }
  }, []);

  // shots can shrink while the player is open — clamp at render time
  const safeIndex = Math.min(index, shots.length - 1);
  const shot = shots[safeIndex];

  const skip = useCallback(
    (dir: 1 | -1) => {
      setIndex((i) => Math.min(Math.max(Math.min(i, shots.length - 1) + dir, 0), shots.length - 1));
      setElapsedInShot(0);
    },
    [shots.length],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPlayerOpen(false);
      if (e.key === ' ') {
        e.preventDefault();
        setPlaying((p) => !p);
      }
      if (e.key === 'ArrowRight') skip(1);
      if (e.key === 'ArrowLeft') skip(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [skip, setPlayerOpen]);

  useEffect(() => {
    last.current = performance.now();
    const tick = (now: number) => {
      const dt = (now - last.current) / 1000;
      last.current = now;
      if (playing && shot) {
        setElapsedInShot((e) => {
          const next = e + dt;
          if (next >= shot.durationSec) {
            if (safeIndex < shots.length - 1) {
              setIndex(safeIndex + 1);
              return 0;
            }
            setPlaying(false);
            return shot.durationSec;
          }
          return next;
        });
      }
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [playing, safeIndex, shot, shots.length]);

  if (!shot) return null;

  const elapsedTotal =
    shots.slice(0, safeIndex).reduce((acc, s) => acc + s.durationSec, 0) + elapsedInShot;
  const totalSec = shots.reduce((acc, s) => acc + s.durationSec, 0);

  return (
    <div
      className={`player ${embedded ? 'player-embedded' : ''}`}
      role={embedded ? 'region' : 'dialog'}
      aria-modal={embedded ? undefined : 'true'}
      aria-label="动态分镜播放器"
    >
      <div className="player-stage">
        <img
          key={`${shot.id}-${safeIndex}`}
          src={shot.thumbnail}
          alt={`Shot ${shot.code}`}
          style={{ ['--shot-duration' as string]: `${shot.durationSec}s` }}
        />
      </div>
      <div className="player-bar">
        <button className="btn" onClick={() => skip(-1)} aria-label="Previous shot">
          ⏮
        </button>
        <button
          className="btn btn-accent"
          autoFocus
          onClick={() => {
            if (!playing && safeIndex === shots.length - 1 && elapsedInShot >= shot.durationSec) {
              setIndex(0);
              setElapsedInShot(0);
            }
            setPlaying(!playing);
          }}
          aria-label={playing ? '暂停' : '播放'}
        >
          {playing ? '⏸' : '▶'}
        </button>
        <button className="btn" onClick={() => skip(1)} aria-label="Next shot">
          ⏭
        </button>
        <span className="player-code">
          {shot.code} · {shot.shotSize} · {shot.camera.focal}mm
        </span>
        <span className="player-action">{shot.action || shot.camera.movement}</span>
        <span className="player-tc">
          {toTimecode(elapsedTotal)} / {toTimecode(totalSec)}
        </span>
        <button
          className="btn"
          disabled={exporting !== null}
          title="将动态分镜录制为 WebM 视频（录制时会实时播放一遍）"
          onClick={handleExport}
        >
          {exporting ? `⏺ ${exporting}` : '⬇ .webm'}
        </button>
        {!embedded && (
          <button className="btn" onClick={() => setPlayerOpen(false)}>
            ✕ 关闭
          </button>
        )}
      </div>
      <div className="player-progress">
        {shots.map((s, i) => (
          <div key={s.id} className="player-seg" style={{ flexGrow: s.durationSec }}>
            <div
              style={{
                width:
                  i < safeIndex
                    ? '100%'
                    : i === safeIndex
                      ? `${(elapsedInShot / s.durationSec) * 100}%`
                      : '0%',
              }}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
