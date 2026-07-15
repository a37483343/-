import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import App from './App';
import { promptBundleMarkdown, shotListJSON } from './lib/exporters';
import {
  activateShotblockStorageScope,
  getShotblockProjectSummary,
  persistShotblockProjectNow,
  useStore,
  type ShotblockProjectSummary,
} from './state/store';
import globalCss from './styles/global.css?inline';
import panelsCss from './styles/panels.css?inline';
import tokensCss from './styles/tokens.css?inline';

export interface ShotblockWorkspaceSnapshot {
  summary: ShotblockProjectSummary;
  promptBundle: string;
  shotListJson: string;
}

interface ShotblockWorkspaceProps {
  scopeId: string;
  onSnapshot: (snapshot: ShotblockWorkspaceSnapshot) => void;
}

const shadowCss = [
  tokensCss.replace(':root', ':host'),
  globalCss.replace("@import './tokens.css';", ''),
  panelsCss,
  `
    :host {
      display: block;
      width: 100%;
      height: 100%;
      min-width: 0;
      min-height: 0;
      overflow: hidden;
      background: var(--bg-0);
      color: var(--text-hi);
      font-family: var(--font-display);
      font-size: var(--text-base);
      line-height: 1.5;
      font-variant-numeric: tabular-nums;
      color-scheme: dark;
    }

    .shotblock-mount {
      width: 100%;
      height: 100%;
      min-width: 0;
      min-height: 0;
      overflow: hidden;
      background: var(--bg-0);
      color: var(--text-hi);
      font-family: var(--font-display);
      -webkit-font-smoothing: antialiased;
    }
  `,
].join('\n');

function createSnapshot(): ShotblockWorkspaceSnapshot {
  const state = useStore.getState();
  return {
    summary: getShotblockProjectSummary(),
    promptBundle: promptBundleMarkdown(state.shots, state.scene, state.scene.targetModel),
    shotListJson: shotListJSON(state.shots, state.scene, state.scene.targetModel),
  };
}

export default function ShotblockWorkspace({ scopeId, onSnapshot }: ShotblockWorkspaceProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const snapshotHandlerRef = useRef(onSnapshot);
  const [mountNode, setMountNode] = useState<HTMLDivElement | null>(null);
  const [ready, setReady] = useState(false);

  snapshotHandlerRef.current = onSnapshot;

  useLayoutEffect(() => {
    activateShotblockStorageScope(scopeId);
    setReady(true);
    return () => {
      persistShotblockProjectNow();
      snapshotHandlerRef.current(createSnapshot());
    };
  }, [scopeId]);

  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) {
      return;
    }
    const root = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    const mount = document.createElement('div');
    style.textContent = shadowCss;
    mount.className = 'shotblock-mount';
    root.replaceChildren(style, mount);
    setMountNode(mount);
    return () => {
      setMountNode(null);
      root.replaceChildren();
    };
  }, []);

  useEffect(() => {
    const flushBeforeUnload = () => persistShotblockProjectNow();
    window.addEventListener('beforeunload', flushBeforeUnload);
    return () => window.removeEventListener('beforeunload', flushBeforeUnload);
  }, []);

  return (
    <div className="shotblock-workspace-host" ref={hostRef}>
      {ready && mountNode ? createPortal(<App />, mountNode) : null}
    </div>
  );
}
