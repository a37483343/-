import { useStore } from '../../state/store';
import { AnimaticPlayer } from './AnimaticPlayer';
import { SceneChatPanel } from './SceneChatPanel';
import { StoryboardStrip, useBoardMeta } from './StoryboardStrip';
import type { BottomTab } from '../../lib/types';

const TABS: Array<{ id: BottomTab; label: (n: number) => string }> = [
  { id: 'shots', label: (n) => `镜头${n ? ` (${n})` : ''}` },
  { id: 'board', label: () => '故事板' },
  { id: 'animatic', label: () => '动态分镜' },
  { id: 'chat', label: () => '✨ 场景生成' },
];

export function BottomTabs() {
  const tab = useStore((s) => s.bottomTab);
  const setTab = useStore((s) => s.setBottomTab);
  const meta = useBoardMeta();

  return (
    <section className={`board ${tab === 'board' || tab === 'animatic' ? 'board-tall' : ''}`} aria-label="故事板区域">
      <div className="board-head">
        <div className="board-tabs" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={tab === t.id}
              className={tab === t.id ? 'active' : ''}
              onClick={() => setTab(t.id)}
            >
              {t.label(meta.count)}
            </button>
          ))}
        </div>
        <span className="board-meta">
          {meta.count} 个镜头 · {meta.timecode} @24fps
          {meta.flagged > 0 ? ` · ${meta.flagged} 个连续性警告` : ''}
        </span>
      </div>

      <div className="board-content">
        {tab === 'shots' && <StoryboardStrip layout="strip" />}
        {tab === 'board' && <StoryboardStrip layout="grid" />}
        {tab === 'animatic' &&
          (meta.count > 0 ? (
            <AnimaticPlayer embedded />
          ) : (
            <p className="board-empty">请先捕捉镜头 — 动态分镜会按顺序播放它们。</p>
          ))}
        {tab === 'chat' && <SceneChatPanel />}
      </div>
    </section>
  );
}
