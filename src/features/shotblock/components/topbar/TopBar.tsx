import { useEffect, useRef, useState } from 'react';
import {
  downloadText,
  openPrintableSheet,
  promptBundleMarkdown,
  shotListJSON,
  storyboardSheetHTML,
} from '../../lib/exporters';
import { ASPECT_PRESETS } from '../../lib/lens';
import { fileToPanoramaDataUrl } from '../../lib/panorama';
import { useStore } from '../../state/store';
import { captureAllCameras } from '../preview/captureAll';
import { exportReferencePack } from '../preview/referencePack';
import type { OverlayFlags } from '../../lib/types';

const OVERLAY_KEYS: Array<{ key: keyof OverlayFlags; label: string }> = [
  { key: 'thirds', label: '三分线' },
  { key: 'safe', label: '安全框' },
  { key: 'axis', label: '180°' },
  { key: 'eyelines', label: '视线' },
  { key: 'paths', label: '路径' },
  { key: 'labels', label: '标签' },
];

function Menu({
  label,
  items,
}: {
  label: string;
  items: Array<{ label: string; onClick: () => void; disabled?: boolean }>;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [open]);

  // WAI-ARIA menu keyboard contract: arrows move focus, Escape closes
  // and restores focus to the trigger, Tab closes.
  const moveFocus = (dir: 1 | -1) => {
    const buttons = Array.from(
      ref.current?.querySelectorAll<HTMLButtonElement>('.menu-pop button:not(:disabled)') ?? [],
    );
    if (!buttons.length) return;
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    buttons[(at + dir + buttons.length) % buttons.length].focus();
  };

  const handleMenuKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      moveFocus(e.key === 'ArrowDown' ? 1 : -1);
    } else if (e.key === 'Escape') {
      setOpen(false);
      triggerRef.current?.focus();
    } else if (e.key === 'Tab') {
      setOpen(false);
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      const buttons = ref.current?.querySelectorAll<HTMLButtonElement>('.menu-pop button:not(:disabled)');
      if (buttons?.length) buttons[e.key === 'Home' ? 0 : buttons.length - 1].focus();
    }
  };

  return (
    <div className="menu" ref={ref} onKeyDown={open ? handleMenuKey : undefined}>
      <button
        ref={triggerRef}
        className="btn"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        onKeyDown={(e) => {
          if (!open && (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            setOpen(true);
            requestAnimationFrame(() => {
              ref.current?.querySelector<HTMLButtonElement>('.menu-pop button:not(:disabled)')?.focus();
            });
          }
        }}
      >
        {label} ▾
      </button>
      {open && (
        <div className="menu-pop" role="menu">
          {items.map((it) => (
            <button
              key={it.label}
              role="menuitem"
              disabled={it.disabled}
              onClick={() => {
                setOpen(false);
                it.onClick();
              }}
            >
              {it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function TopBar() {
  const scene = useStore((s) => s.scene);
  const setScene = useStore((s) => s.setScene);
  const shots = useStore((s) => s.shots);
  const viewMode = useStore((s) => s.viewMode);
  const setViewMode = useStore((s) => s.setViewMode);
  const gizmoMode = useStore((s) => s.gizmoMode);
  const setGizmoMode = useStore((s) => s.setGizmoMode);
  const overlays = useStore((s) => s.overlays);
  const toggleOverlay = useStore((s) => s.toggleOverlay);
  const setPlayerOpen = useStore((s) => s.setPlayerOpen);
  const setExportOpen = useStore((s) => s.setExportOpen);
  const newProject = useStore((s) => s.newProject);
  const loadSample = useStore((s) => s.loadSample);
  const serialize = useStore((s) => s.serialize);
  const loadProject = useStore((s) => s.loadProject);
  const cameraCount = useStore((s) => s.cameras.length);
  const fileRef = useRef<HTMLInputElement>(null);
  const panoRef = useRef<HTMLInputElement>(null);
  const [capturingAll, setCapturingAll] = useState(false);
  const [packing, setPacking] = useState(false);

  const handleCaptureAll = async () => {
    if (capturingAll) return;
    setCapturingAll(true);
    try {
      await captureAllCameras();
    } finally {
      setCapturingAll(false);
    }
  };

  const handleReferencePack = async () => {
    if (packing) return;
    setPacking(true);
    try {
      await exportReferencePack();
    } finally {
      setPacking(false);
    }
  };

  return (
    <header className="topbar">
      <div className="brand">
        <span className="brand-name">SHOTBLOCK</span>
      </div>

      <Menu
        label="文件"
        items={[
          { label: '新建项目', onClick: newProject },
          { label: '载入示例项目', onClick: loadSample },
          {
            label: '导出项目 JSON',
            onClick: () =>
              downloadText(
                `${scene.projectName.replace(/[^\w-]+/g, '_') || 'shotblock'}.json`,
                serialize(),
                'application/json',
              ),
          },
          { label: '导入项目 JSON…', onClick: () => fileRef.current?.click() },
          { label: '设置 720° 全景…', onClick: () => panoRef.current?.click() },
          {
            label: '清除全景',
            disabled: !scene.envPanorama,
            onClick: () => setScene({ envPanorama: '' }),
          },
        ]}
      />
      <Menu
        label="导出"
        items={[
          { label: 'AI 提示词…', onClick: () => setExportOpen(true) },
          {
            label: capturingAll ? '截取中…' : '全机位一键上板',
            disabled: capturingAll || cameraCount === 0,
            onClick: handleCaptureAll,
          },
          {
            label: packing ? '打包中…' : '一致性参考包 (.zip)',
            disabled: packing || cameraCount === 0,
            onClick: handleReferencePack,
          },
          {
            label: '可打印分镜表',
            disabled: shots.length === 0,
            onClick: () =>
              openPrintableSheet(storyboardSheetHTML(shots, scene, scene.targetModel)),
          },
          {
            label: '提示词 .md',
            disabled: shots.length === 0,
            onClick: () =>
              downloadText(
                `shotblock-prompts-${scene.targetModel}.md`,
                promptBundleMarkdown(shots, scene, scene.targetModel),
                'text/markdown',
              ),
          },
          {
            label: '镜头清单 JSON (Agent)',
            disabled: shots.length === 0,
            onClick: () =>
              downloadText(
                'shotblock-shotlist.json',
                shotListJSON(shots, scene, scene.targetModel),
                'application/json',
              ),
          },
        ]}
      />
      <input
        ref={fileRef}
        type="file"
        accept="application/json"
        hidden
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (file) loadProject(await file.text());
          e.target.value = '';
        }}
      />
      <input
        ref={panoRef}
        type="file"
        accept="image/*"
        hidden
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          try {
            setScene({ envPanorama: await fileToPanoramaDataUrl(file) });
          } catch {
            // unreadable image — leave the scene untouched
          }
        }}
      />

      <div className="seg" role="group" aria-label="视图模式">
        <button className={viewMode === '3d' ? 'active' : ''} onClick={() => setViewMode('3d')}>
          3D
        </button>
        <button className={viewMode === 'top' ? 'active' : ''} onClick={() => setViewMode('top')}>
          俯视
        </button>
      </div>
      <div className="seg" role="group" aria-label="操作模式">
        <button className={gizmoMode === 'move' ? 'active' : ''} onClick={() => setGizmoMode('move')}>
          移动
        </button>
        <button className={gizmoMode === 'rotate' ? 'active' : ''} onClick={() => setGizmoMode('rotate')}>
          旋转
        </button>
      </div>

      <select
        value={scene.aspectId}
        onChange={(e) => setScene({ aspectId: e.target.value })}
        aria-label="成片画幅"
        title="成片画幅"
      >
        {ASPECT_PRESETS.map((a) => (
          <option key={a.id} value={a.id}>
            {a.id}
          </option>
        ))}
      </select>

      <div className="overlay-chips adv">
        {OVERLAY_KEYS.map(({ key, label }) => (
          <button
            key={key}
            className={`chip ${overlays[key] ? 'active' : ''}`}
            onClick={() => toggleOverlay(key)}
          >
            {label}
          </button>
        ))}
      </div>

      <span className="spacer" />
      <button className="btn" onClick={() => setPlayerOpen(true)} disabled={shots.length === 0}>
        ▶ 动态分镜
      </button>
      <button className="btn btn-accent" onClick={() => setExportOpen(true)}>
        导出
      </button>
    </header>
  );
}
