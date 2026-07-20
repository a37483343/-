import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BringToFront,
  Check,
  ChevronDown,
  Download,
  Eye,
  EyeOff,
  FileJson,
  FileType2,
  Group,
  Image as ImageIcon,
  Layers3,
  Loader2,
  Lock,
  Play,
  Redo2,
  SendToBack,
  Trash2,
  Undo2,
  Ungroup,
  Unlock,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import {
  alignSelectedSmartLayers,
  groupSelectedSmartLayers,
  moveSelectedSmartLayers,
  moveSelectedSmartLayersInStack,
  patchSelectedSmartLayerTransforms,
  patchSmartLayer,
  removeSelectedSmartLayers,
  selectSmartLayers,
  ungroupSelectedSmartLayers,
  type SmartLayerAlignment,
} from '../../../canvas/features/smart-layer/domain/smartLayerActions';
import { patchSmartLayerText, smartLayerStateFromDocument } from '../../../canvas/features/smart-layer/domain/smartLayerDocument';
import type { SmartLayerDocument, SmartLayerDocumentLayer, SmartLayerText } from '../../../canvas/features/smart-layer/domain/smartLayerTypes';
import { saveSmartLayerComposition } from '../../../canvas/features/smart-layer/services/smartLayerCompositor';
import {
  downloadSmartLayerPortableProject,
  downloadSmartLayerPsd,
  downloadSmartLayerRaster,
} from '../../../canvas/features/smart-layer/services/smartLayerExport';
import { abortCanvasNodeRun } from '../../../canvas/runtime';
import { useToastStore } from '../../../store/toastStore';
import type { CanvasNodeData } from '../../../types';
import { getImageAsset, type ImageAssetRecord } from '../../../utils/assetRepository';
import { getSmartLayerDocument, saveSmartLayerDocument } from '../../../utils/smartLayerDocumentRepository';

interface SmartLayerWorkspaceProps {
  node: CanvasNodeData;
  onClose: () => void;
  onRunNode: (node: CanvasNodeData) => void;
  onPatchNode: (id: string, patch: Partial<CanvasNodeData>, options?: { persist?: boolean; undo?: boolean }) => void;
}

interface LayerDragState {
  pointerId: number;
  startX: number;
  startY: number;
  source: SmartLayerDocument;
}

const HISTORY_LIMIT = 80;
const SMART_LAYER_STALE_JOB_MS = 20_000;

function parsedTimestamp(value?: string) {
  const timestamp = value ? Date.parse(value) : Number.NaN;
  return Number.isFinite(timestamp) ? timestamp : undefined;
}

function isEditableLayer(layer: SmartLayerDocumentLayer) {
  return layer.type === 'text' || layer.type === 'object';
}

function layerAssetId(layer: SmartLayerDocumentLayer) {
  return layer.type === 'background' || layer.type === 'object' ? layer.assetId : undefined;
}

function selectedTextLayer(document?: SmartLayerDocument) {
  if (document?.selectedLayerIds?.length !== 1) return undefined;
  const layer = document.layers.find((candidate) => candidate.id === document.selectedLayerIds?.[0]);
  return layer?.type === 'text' ? layer : undefined;
}

function textLayerStyle(layer: SmartLayerText, stageScale: number): CSSProperties {
  return {
    left: `${(layer.bounds.x + layer.transform.x) * 100}%`,
    top: `${(layer.bounds.y + layer.transform.y) * 100}%`,
    width: `${layer.bounds.width * 100}%`,
    height: `${layer.bounds.height * 100}%`,
    opacity: layer.opacity,
    color: layer.style.color,
    fontFamily: layer.style.fontFamily,
    fontSize: `${Math.max(8, layer.style.fontSize * stageScale)}px`,
    fontWeight: layer.style.fontWeight,
    fontStyle: layer.style.fontStyle,
    lineHeight: layer.style.lineHeight,
    letterSpacing: `${layer.style.letterSpacing * stageScale}px`,
    textAlign: layer.style.textAlign,
    transform: `rotate(${layer.transform.rotation}deg) scale(${layer.transform.scaleX * (layer.transform.flipX ? -1 : 1)}, ${layer.transform.scaleY * (layer.transform.flipY ? -1 : 1)})`,
  };
}

function objectLayerStyle(layer: Extract<SmartLayerDocumentLayer, { type: 'object' }>): CSSProperties {
  return {
    left: `${(layer.originalBounds.x + layer.transform.x) * 100}%`,
    top: `${(layer.originalBounds.y + layer.transform.y) * 100}%`,
    width: `${layer.originalBounds.width * 100}%`,
    height: `${layer.originalBounds.height * 100}%`,
    opacity: layer.opacity,
    transform: `rotate(${layer.transform.rotation}deg) scale(${layer.transform.scaleX * (layer.transform.flipX ? -1 : 1)}, ${layer.transform.scaleY * (layer.transform.flipY ? -1 : 1)})`,
  };
}

export function SmartLayerWorkspace({ node, onClose, onRunNode, onPatchNode }: SmartLayerWorkspaceProps) {
  const pushToast = useToastStore((state) => state.pushToast);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<LayerDragState | null>(null);
  const documentRef = useRef<SmartLayerDocument | undefined>(undefined);
  const nodeStateRef = useRef(node.smartLayerState);
  const exportMenuRef = useRef<HTMLDetailsElement | null>(null);
  const [layerDocument, setLayerDocument] = useState<SmartLayerDocument>();
  const [history, setHistory] = useState<SmartLayerDocument[]>([]);
  const [redoHistory, setRedoHistory] = useState<SmartLayerDocument[]>([]);
  const [assetById, setAssetById] = useState<Map<string, ImageAssetRecord>>(() => new Map());
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string>();
  const [savingOutput, setSavingOutput] = useState(false);
  const [exporting, setExporting] = useState<'png' | 'jpeg' | 'psd' | 'project'>();
  const [editingTextId, setEditingTextId] = useState<string>();
  const [stageScale, setStageScale] = useState(1);
  const [clockMs, setClockMs] = useState(() => Date.now());
  const running = node.status === 'running' || node.status === 'generating';
  const activeText = selectedTextLayer(layerDocument);

  useEffect(() => {
    if (!running) return undefined;
    setClockMs(Date.now());
    const timer = window.setInterval(() => setClockMs(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, [running]);

  useEffect(() => {
    documentRef.current = layerDocument;
  }, [layerDocument]);

  useEffect(() => {
    nodeStateRef.current = node.smartLayerState;
  }, [node.smartLayerState]);

  useEffect(() => {
    const documentId = node.smartLayerState?.documentId;
    if (!documentId) {
      setLayerDocument(undefined);
      setLoading(running);
      setLoadError(running ? undefined : node.error);
      return;
    }
    let cancelled = false;
    setLoading(true);
    void getSmartLayerDocument(documentId)
      .then((loaded) => {
        if (cancelled) return;
        if (!loaded) throw new Error('智能分层文档不存在，请重新运行节点。');
        setLayerDocument(loaded);
        setHistory([]);
        setRedoHistory([]);
        setLoadError(undefined);
      })
      .catch((error) => {
        if (!cancelled) setLoadError(error instanceof Error ? error.message : '智能分层文档加载失败。');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [node.error, node.smartLayerState?.documentId, running]);

  useEffect(() => {
    if (!layerDocument) return;
    let cancelled = false;
    const assetIds = Array.from(new Set(layerDocument.layers.map(layerAssetId).filter(Boolean) as string[]));
    void Promise.all(assetIds.map((assetId) => getImageAsset(assetId)))
      .then((assets) => {
        if (cancelled) return;
        setAssetById(new Map(assets.filter(Boolean).map((asset) => [asset!.id, asset!])));
      })
      .catch((error) => {
        if (!cancelled) setLoadError(error instanceof Error ? error.message : '智能分层图层资产加载失败。');
      });
    return () => {
      cancelled = true;
    };
  }, [layerDocument?.id, layerDocument?.revision]);

  useEffect(() => {
    if (!layerDocument) return;
    const timer = window.setTimeout(() => {
      void saveSmartLayerDocument(layerDocument).then(() => {
        const currentState = nodeStateRef.current;
        const nextState = smartLayerStateFromDocument(layerDocument, currentState);
        nodeStateRef.current = nextState;
        if (JSON.stringify(nextState) !== JSON.stringify(currentState)) {
          onPatchNode(node.id, { smartLayerState: nextState }, { undo: false });
        }
      }).catch((error) => {
        pushToast({ tone: 'error', title: '分层文档自动保存失败', detail: error instanceof Error ? error.message : undefined });
      });
    }, 280);
    return () => window.clearTimeout(timer);
  }, [layerDocument, node.id, onPatchNode, pushToast]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || !layerDocument) return undefined;
    const update = () => setStageScale(stage.getBoundingClientRect().width / layerDocument.width);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(stage);
    return () => observer.disconnect();
  }, [layerDocument]);

  const commit = useCallback((next: SmartLayerDocument, recordHistory = true) => {
    const current = documentRef.current;
    if (next === current) return;
    if (recordHistory && current) {
      setHistory((items) => [...items, current].slice(-HISTORY_LIMIT));
      setRedoHistory([]);
    }
    documentRef.current = next;
    setLayerDocument(next);
  }, []);

  const undo = useCallback(() => {
    const current = documentRef.current;
    const previous = history.at(-1);
    if (!current || !previous) return;
    setHistory((items) => items.slice(0, -1));
    setRedoHistory((items) => [...items, current].slice(-HISTORY_LIMIT));
    documentRef.current = previous;
    setLayerDocument(previous);
  }, [history]);

  const redo = useCallback(() => {
    const current = documentRef.current;
    const next = redoHistory.at(-1);
    if (!current || !next) return;
    setRedoHistory((items) => items.slice(0, -1));
    setHistory((items) => [...items, current].slice(-HISTORY_LIMIT));
    documentRef.current = next;
    setLayerDocument(next);
  }, [redoHistory]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const editingInput = target?.matches('input, textarea, select, [contenteditable="true"]');
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        event.shiftKey ? redo() : undo();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        redo();
        return;
      }
      if (editingInput || !documentRef.current) return;
      if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault();
        commit(removeSelectedSmartLayers(documentRef.current));
      }
      const step = event.shiftKey ? 0.01 : 0.002;
      const delta = event.key === 'ArrowLeft' ? [-step, 0]
        : event.key === 'ArrowRight' ? [step, 0]
        : event.key === 'ArrowUp' ? [0, -step]
        : event.key === 'ArrowDown' ? [0, step]
        : undefined;
      if (delta) {
        event.preventDefault();
        commit(moveSelectedSmartLayers(documentRef.current, delta[0], delta[1]));
      }
      if (event.key === 'Escape') {
        if (editingTextId) setEditingTextId(undefined);
        else onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [commit, editingTextId, onClose, redo, undo]);

  function selectLayer(layerId: string, additive: boolean) {
    if (!layerDocument) return;
    const current = layerDocument.selectedLayerIds ?? [];
    const next = additive
      ? current.includes(layerId) ? current.filter((id) => id !== layerId) : [...current, layerId]
      : [layerId];
    commit(selectSmartLayers(layerDocument, next), false);
  }

  function beginLayerDrag(event: ReactPointerEvent<HTMLElement>, layer: SmartLayerDocumentLayer) {
    if (!layerDocument || layer.locked || !isEditableLayer(layer) || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const alreadySelected = layerDocument.selectedLayerIds?.includes(layer.id);
    const selected = alreadySelected
      ? layerDocument
      : selectSmartLayers(layerDocument, event.shiftKey ? [...(layerDocument.selectedLayerIds ?? []), layer.id] : [layer.id]);
    commit(selected, false);
    setHistory((items) => [...items, selected].slice(-HISTORY_LIMIT));
    setRedoHistory([]);
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, source: selected };
  }

  function moveLayerDrag(event: ReactPointerEvent<HTMLElement>) {
    const drag = dragRef.current;
    const rect = stageRef.current?.getBoundingClientRect();
    if (!drag || drag.pointerId !== event.pointerId || !rect) return;
    event.preventDefault();
    commit(moveSelectedSmartLayers(drag.source, (event.clientX - drag.startX) / rect.width, (event.clientY - drag.startY) / rect.height), false);
  }

  function finishLayerDrag(event: ReactPointerEvent<HTMLElement>) {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  }

  function patchActiveText(patch: Partial<Pick<SmartLayerText, 'text' | 'style' | 'transform'>>) {
    if (!layerDocument || !activeText) return;
    commit(patchSmartLayerText(layerDocument, activeText.id, patch));
  }

  function alignSelected(alignment: SmartLayerAlignment) {
    if (layerDocument) commit(alignSelectedSmartLayers(layerDocument, alignment));
  }

  async function saveOutput() {
    if (!layerDocument || savingOutput) return;
    setSavingOutput(true);
    try {
      const asset = await saveSmartLayerComposition(layerDocument, node.title || '智能分层');
      const nextDocument = { ...layerDocument, previewAssetId: asset.id, revision: layerDocument.revision + 1, updatedAt: new Date().toISOString() };
      await saveSmartLayerDocument(nextDocument);
      commit(nextDocument, false);
      onPatchNode(node.id, {
        assetId: asset.id,
        outputAssetIds: Array.from(new Set([asset.id, ...(node.outputAssetIds ?? [])])),
        smartLayerState: smartLayerStateFromDocument(nextDocument, node.smartLayerState),
        status: 'success',
        error: undefined,
      }, { undo: true });
      setAssetById((current) => new Map(current).set(asset.id, asset));
      pushToast({ tone: 'success', title: '已生成分层合成图', detail: '新图片已设为节点输出。' });
    } catch (error) {
      pushToast({ tone: 'error', title: '合成分层图片失败', detail: error instanceof Error ? error.message : undefined });
    } finally {
      setSavingOutput(false);
    }
  }

  async function exportDocument(format: 'png' | 'jpeg' | 'psd' | 'project') {
    if (!layerDocument || exporting) return;
    setExporting(format);
    try {
      if (format === 'png' || format === 'jpeg') {
        await downloadSmartLayerRaster(layerDocument, node.title || '智能分层', format);
      } else if (format === 'psd') {
        await downloadSmartLayerPsd(layerDocument, node.title || '智能分层');
      } else {
        await downloadSmartLayerPortableProject(layerDocument, node.title || '智能分层');
      }
      if (exportMenuRef.current) exportMenuRef.current.open = false;
      pushToast({
        tone: 'success',
        title: format === 'psd' ? 'PSD 已导出' : format === 'project' ? '分层工程已导出' : '图片已导出',
        detail: format === 'psd' ? '背景、主体、文字和图层组已写入独立 Photoshop 图层。' : undefined,
      });
    } catch (error) {
      pushToast({ tone: 'error', title: '导出失败', detail: error instanceof Error ? error.message : undefined });
    } finally {
      setExporting(undefined);
    }
  }

  const background = useMemo(() => layerDocument?.layers.find((layer) => layer.type === 'background'), [layerDocument]);
  const warnings = layerDocument?.analysis?.warnings ?? [];
  const selectedCount = layerDocument?.selectedLayerIds?.length ?? 0;
  const selectedLayers = layerDocument?.layers.filter((layer) => layerDocument.selectedLayerIds?.includes(layer.id)) ?? [];
  const canUngroup = selectedLayers.some((layer) => layer.type === 'group');
  const primarySelectedLayer = selectedLayers[0]?.type === 'group'
    ? layerDocument?.layers.find((layer) => selectedLayers[0].type === 'group' && selectedLayers[0].childLayerIds.includes(layer.id))
    : selectedLayers[0];
  const activeJob = node.smartLayerState?.job;
  const jobStartedAt = parsedTimestamp(activeJob?.startedAt);
  const jobHeartbeatAt = parsedTimestamp(activeJob?.updatedAt) ?? jobStartedAt;
  const elapsedMs = running && jobStartedAt ? Math.max(0, clockMs - jobStartedAt) : 0;
  const jobStalled = Boolean(running && jobHeartbeatAt && clockMs - jobHeartbeatAt > SMART_LAYER_STALE_JOB_MS);
  const displayedProgress = Math.min(1, Math.max(0, activeJob?.progress ?? (running ? 0.05 : 0.02)));
  const displayedPercent = Math.round(displayedProgress * 100);

  return (
    <div className="smart-layer-workspace" data-testid="smart-layer-workspace" role="dialog" aria-modal="true" aria-labelledby="smart-layer-workspace-title" onPointerDown={(event) => event.stopPropagation()}>
      <div className="smart-layer-workspace__chrome">
        <header className="smart-layer-workspace__header">
          <div className="smart-layer-title">
            <span><Layers3 size={18} /></span>
            <div><strong id="smart-layer-workspace-title">智能分层编辑</strong><small>文字图层 · 主体图层 · 干净背景</small></div>
          </div>
          <div className="smart-layer-header-actions">
            <button type="button" title="撤销" aria-label="撤销" disabled={!history.length} onClick={undo}><Undo2 size={16} /></button>
            <button type="button" title="重做" aria-label="重做" disabled={!redoHistory.length} onClick={redo}><Redo2 size={16} /></button>
            <details ref={exportMenuRef} className="smart-layer-export-menu">
              <summary aria-label="打开导出菜单">{exporting ? <Loader2 className="is-spinning" size={15} /> : <Download size={15} />}{exporting ? '导出中' : '导出'}<ChevronDown size={14} /></summary>
              <div className="smart-layer-export-menu__popover" role="menu">
                <button type="button" role="menuitem" disabled={!layerDocument || Boolean(exporting)} onClick={() => void exportDocument('png')}><ImageIcon size={16} /><span><strong>PNG 图片</strong><small>透明与高清合成输出</small></span></button>
                <button type="button" role="menuitem" disabled={!layerDocument || Boolean(exporting)} onClick={() => void exportDocument('jpeg')}><ImageIcon size={16} /><span><strong>JPEG 图片</strong><small>适合分享和发布</small></span></button>
                <button type="button" role="menuitem" disabled={!layerDocument || Boolean(exporting)} onClick={() => void exportDocument('psd')}><FileType2 size={16} /><span><strong>Photoshop PSD</strong><small>保留背景、主体、文字与图层组</small></span></button>
                <button type="button" role="menuitem" disabled={!layerDocument || Boolean(exporting)} onClick={() => void exportDocument('project')}><FileJson size={16} /><span><strong>分层工程 JSON</strong><small>包含文档及全部图像资产</small></span></button>
              </div>
            </details>
            <button className="is-primary" type="button" disabled={!layerDocument || savingOutput} onClick={() => void saveOutput()}>{savingOutput ? <Loader2 className="is-spinning" size={15} /> : <Check size={15} />}设为节点输出</button>
            <button type="button" title="关闭" aria-label="关闭智能分层编辑器" onClick={onClose}><X size={18} /></button>
          </div>
        </header>

        {activeText ? (
          <div className="smart-layer-context-toolbar" role="toolbar" aria-label="文字样式">
            <label><span>文字</span><input value={activeText.text} onChange={(event) => patchActiveText({ text: event.target.value })} /></label>
            <label><span>字体</span><select value={activeText.style.fontFamily} onChange={(event) => patchActiveText({ style: { ...activeText.style, fontFamily: event.target.value } })}><option value="sans-serif">无衬线</option><option value="serif">衬线</option><option value="Microsoft YaHei">微软雅黑</option><option value="SimHei">黑体</option><option value="Arial">Arial</option></select></label>
            <label className="is-compact"><span>字号</span><input type="number" min={6} max={512} value={Math.round(activeText.style.fontSize)} onChange={(event) => patchActiveText({ style: { ...activeText.style, fontSize: Math.max(6, Number(event.target.value) || 6) } })} /></label>
            <label className="is-compact"><span>行距</span><input type="number" min={0.8} max={3} step={0.05} value={activeText.style.lineHeight.toFixed(2)} onChange={(event) => patchActiveText({ style: { ...activeText.style, lineHeight: Math.min(3, Math.max(0.8, Number(event.target.value) || 1.2)) } })} /></label>
            <label className="is-compact"><span>字距</span><input type="number" min={-20} max={100} step={0.5} value={activeText.style.letterSpacing} onChange={(event) => patchActiveText({ style: { ...activeText.style, letterSpacing: Math.min(100, Math.max(-20, Number(event.target.value) || 0)) } })} /></label>
            <label className="is-color"><span>颜色</span><input type="color" value={activeText.style.color} onChange={(event) => patchActiveText({ style: { ...activeText.style, color: event.target.value } })} /></label>
            <div className="smart-layer-segmented" aria-label="文字对齐">
              <button type="button" className={activeText.style.textAlign === 'left' ? 'is-active' : ''} title="左对齐" onClick={() => patchActiveText({ style: { ...activeText.style, textAlign: 'left' } })}><AlignLeft size={15} /></button>
              <button type="button" className={activeText.style.textAlign === 'center' ? 'is-active' : ''} title="居中" onClick={() => patchActiveText({ style: { ...activeText.style, textAlign: 'center' } })}><AlignCenter size={15} /></button>
              <button type="button" className={activeText.style.textAlign === 'right' ? 'is-active' : ''} title="右对齐" onClick={() => patchActiveText({ style: { ...activeText.style, textAlign: 'right' } })}><AlignRight size={15} /></button>
            </div>
          </div>
        ) : (
          <div className="smart-layer-context-toolbar smart-layer-context-toolbar--selection" role="toolbar" aria-label="图层对齐">
            <span>{selectedCount ? `已选择 ${selectedCount} 个图层` : '选择图层后可移动、对齐和编辑'}</span>
            <button type="button" disabled={selectedCount < 2} onClick={() => alignSelected('left')}>左对齐</button>
            <button type="button" disabled={selectedCount < 2} onClick={() => alignSelected('horizontal-center')}>水平居中</button>
            <button type="button" disabled={selectedCount < 2} onClick={() => alignSelected('right')}>右对齐</button>
            <button type="button" disabled={selectedCount < 2} onClick={() => alignSelected('top')}>顶对齐</button>
            <button type="button" disabled={selectedCount < 2} onClick={() => alignSelected('vertical-center')}>垂直居中</button>
            <button type="button" disabled={selectedCount < 2} onClick={() => alignSelected('bottom')}>底对齐</button>
            <span className="smart-layer-toolbar-divider" aria-hidden="true" />
            <button type="button" disabled={selectedCount < 2} onClick={() => layerDocument && commit(groupSelectedSmartLayers(layerDocument))}><Group size={15} />组合</button>
            <button type="button" disabled={!canUngroup} onClick={() => layerDocument && commit(ungroupSelectedSmartLayers(layerDocument))}><Ungroup size={15} />解组</button>
          </div>
        )}

        <div className="smart-layer-workspace__body">
          <aside className="smart-layer-panel smart-layer-panel--layers">
            <header><strong>图层</strong><span>{layerDocument?.layers.length ?? 0}</span></header>
            <div className="smart-layer-layer-list">
              {[...(layerDocument?.layers ?? [])].reverse().map((layer) => {
                const selected = layerDocument?.selectedLayerIds?.includes(layer.id);
                return (
                  <div key={layer.id} className={`smart-layer-layer-row ${selected ? 'is-selected' : ''}`}>
                    <button type="button" className="smart-layer-layer-select" disabled={layer.type === 'background'} onClick={(event) => selectLayer(layer.id, event.shiftKey)}><span>{layer.name}</span><small>{layer.type === 'text' ? '文字' : layer.type === 'object' ? '对象' : layer.type === 'background' ? '背景' : '组'}</small></button>
                    <button type="button" title={layer.visible ? '隐藏' : '显示'} aria-label={layer.visible ? `隐藏 ${layer.name}` : `显示 ${layer.name}`} onClick={() => layerDocument && commit(patchSmartLayer(layerDocument, layer.id, { visible: !layer.visible }))}>{layer.visible ? <Eye size={14} /> : <EyeOff size={14} />}</button>
                    <button type="button" title={layer.locked ? '解锁' : '锁定'} aria-label={layer.locked ? `解锁 ${layer.name}` : `锁定 ${layer.name}`} disabled={layer.type === 'background'} onClick={() => layerDocument && commit(patchSmartLayer(layerDocument, layer.id, { locked: !layer.locked }))}>{layer.locked ? <Lock size={14} /> : <Unlock size={14} />}</button>
                  </div>
                );
              })}
            </div>
            {warnings.length ? <div className="smart-layer-warning" role="status"><strong>需要检查</strong>{warnings.map((warning) => <p key={warning}>{warning}</p>)}</div> : null}
          </aside>

          <main className="smart-layer-stage-shell">
            {loading || running ? (
              jobStalled ? (
                <div className="smart-layer-progress is-error is-stalled" role="alert">
                  <AlertTriangle size={28} />
                  <strong>任务响应已中断</strong>
                  <p>超过 20 秒没有收到执行心跳，可能是页面刷新、网络中断或 Provider 请求失去响应。</p>
                  <div className="smart-layer-progress-actions">
                    <button type="button" className="is-primary" onClick={() => onRunNode(node)}><Play size={15} />重新运行</button>
                    <button type="button" onClick={() => abortCanvasNodeRun(node.id)}>取消任务</button>
                  </div>
                </div>
              ) : (
                <div className="smart-layer-progress" aria-live="polite" aria-busy="true">
                  <Loader2 className="smart-layer-progress-spinner is-spinning" aria-label="智能分层处理中" size={30} />
                  <strong>{activeJob?.message || (running ? '正在执行智能分层…' : '正在加载分层文档…')}</strong>
                  <div className="smart-layer-progress-track" role="progressbar" aria-label="智能分层进度" aria-valuemin={0} aria-valuemax={100} aria-valuenow={displayedPercent}>
                    <i style={{ transform: `scaleX(${displayedProgress})` }} />
                  </div>
                  <div className="smart-layer-progress-meta"><span>{displayedPercent}%</span>{elapsedMs ? <span>已用时 {Math.floor(elapsedMs / 60_000) ? `${Math.floor(elapsedMs / 60_000)}分` : ''}{Math.floor((elapsedMs % 60_000) / 1000)}秒</span> : null}</div>
                  {elapsedMs >= 10_000 ? <p>视觉模型仍在处理图片，进度会持续更新；如网络异常，界面会自动提供重新运行。</p> : null}
                  <button type="button" onClick={() => abortCanvasNodeRun(node.id)}>取消任务</button>
                </div>
              )
            ) : loadError || !layerDocument ? (
              <div className="smart-layer-progress is-error" role="alert"><strong>{loadError || '尚未生成分层文档'}</strong><button type="button" onClick={() => onRunNode(node)}><Play size={15} />重新运行</button></div>
            ) : (
              <div className="smart-layer-stage-viewport">
                <div ref={stageRef} className="smart-layer-stage" style={{ aspectRatio: `${layerDocument.width} / ${layerDocument.height}` }} onPointerDown={() => commit(selectSmartLayers(layerDocument, []), false)}>
                  {background?.type === 'background' && assetById.get(background.assetId) ? <img className="smart-layer-stage-background" src={assetById.get(background.assetId)!.dataUrl} alt="智能分层背景" draggable={false} /> : null}
                  {layerDocument.layers.map((layer) => {
                    if (!layer.visible || layer.type === 'background' || layer.type === 'group') return null;
                    const selected = layerDocument.selectedLayerIds?.includes(layer.id);
                    if (layer.type === 'object') {
                      const asset = assetById.get(layer.assetId);
                      return asset ? <button key={layer.id} type="button" className={`smart-layer-stage-layer smart-layer-object-layer ${selected ? 'is-selected' : ''}`} style={objectLayerStyle(layer)} aria-label={`选择对象图层 ${layer.name}`} onPointerDown={(event) => beginLayerDrag(event, layer)} onPointerMove={moveLayerDrag} onPointerUp={finishLayerDrag} onPointerCancel={finishLayerDrag}><img src={asset.dataUrl} alt={layer.name} draggable={false} /></button> : null;
                    }
                    const editing = editingTextId === layer.id;
                    return (
                      <div key={layer.id} className={`smart-layer-stage-layer smart-layer-text-layer ${selected ? 'is-selected' : ''} ${editing ? 'is-editing' : ''}`} style={textLayerStyle(layer, stageScale)} onPointerDown={(event) => beginLayerDrag(event, layer)} onPointerMove={moveLayerDrag} onPointerUp={finishLayerDrag} onPointerCancel={finishLayerDrag} onDoubleClick={(event) => { event.stopPropagation(); selectLayer(layer.id, false); setEditingTextId(layer.id); }}>
                        {editing ? <textarea autoFocus aria-label={`编辑 ${layer.name}`} value={layer.text} onPointerDown={(event) => event.stopPropagation()} onChange={(event) => patchActiveText({ text: event.target.value })} onBlur={() => setEditingTextId(undefined)} /> : <span>{layer.text}</span>}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </main>

          <aside className="smart-layer-panel smart-layer-panel--properties">
            <header><strong>属性</strong><span>{selectedCount || '—'}</span></header>
            {layerDocument && selectedCount ? (
              <div className="smart-layer-property-list">
                <label><span>水平缩放</span><input type="number" min={0.05} max={8} step={0.05} value={(primarySelectedLayer?.transform.scaleX ?? 1).toFixed(2)} onChange={(event) => commit(patchSelectedSmartLayerTransforms(layerDocument, (transform) => ({ ...transform, scaleX: Math.max(0.05, Number(event.target.value) || 1) })))} /></label>
                <label><span>垂直缩放</span><input type="number" min={0.05} max={8} step={0.05} value={(primarySelectedLayer?.transform.scaleY ?? 1).toFixed(2)} onChange={(event) => commit(patchSelectedSmartLayerTransforms(layerDocument, (transform) => ({ ...transform, scaleY: Math.max(0.05, Number(event.target.value) || 1) })))} /></label>
                <label><span>旋转</span><input type="number" min={-180} max={180} step={1} value={Math.round(primarySelectedLayer?.transform.rotation ?? 0)} onChange={(event) => commit(patchSelectedSmartLayerTransforms(layerDocument, (transform) => ({ ...transform, rotation: Number(event.target.value) || 0 })))} /></label>
                <div className="smart-layer-property-section">
                  <span>图层顺序</span>
                  <div className="smart-layer-property-button-grid">
                    <button type="button" title="上移一层" aria-label="上移一层" onClick={() => commit(moveSelectedSmartLayersInStack(layerDocument, 'forward'))}><ArrowUp size={15} />上移</button>
                    <button type="button" title="下移一层" aria-label="下移一层" onClick={() => commit(moveSelectedSmartLayersInStack(layerDocument, 'backward'))}><ArrowDown size={15} />下移</button>
                    <button type="button" title="置于顶层" aria-label="置于顶层" onClick={() => commit(moveSelectedSmartLayersInStack(layerDocument, 'front'))}><BringToFront size={15} />置顶</button>
                    <button type="button" title="置于底层" aria-label="置于底层" onClick={() => commit(moveSelectedSmartLayersInStack(layerDocument, 'back'))}><SendToBack size={15} />置底</button>
                  </div>
                </div>
                <div className="smart-layer-property-button-grid">
                  <button type="button" disabled={selectedCount < 2} onClick={() => commit(groupSelectedSmartLayers(layerDocument))}><Group size={15} />组合</button>
                  <button type="button" disabled={!canUngroup} onClick={() => commit(ungroupSelectedSmartLayers(layerDocument))}><Ungroup size={15} />解组</button>
                </div>
                <button className="is-danger" type="button" onClick={() => commit(removeSelectedSmartLayers(layerDocument))}><Trash2 size={15} />删除选中图层</button>
              </div>
            ) : <p className="smart-layer-empty-note">点击文字或对象图层查看属性。Shift 点击可以多选。</p>}
            <div className="smart-layer-shortcuts"><strong>快捷键</strong><span>Ctrl+Z / Ctrl+Y</span><span>方向键移动</span><span>Shift+方向键快速移动</span><span>Delete 删除</span></div>
          </aside>
        </div>

        <footer className="smart-layer-workspace__footer"><span><Layers3 size={14} />文档版本 {layerDocument?.revision ?? 0}</span><span>{layerDocument ? `${layerDocument.width} × ${layerDocument.height}` : '等待分层文档'}</span><button type="button" disabled={!layerDocument || Boolean(exporting)} onClick={() => void exportDocument('project')}><Download size={14} />下载完整工程</button></footer>
      </div>
    </div>
  );
}
