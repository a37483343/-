import { ArrowDown, ArrowUp, Check, Copy, Eye, EyeOff, Image as ImageIcon, Lock, Pencil, Trash2, Unlock, Upload, X } from 'lucide-react';
import { useEffect, useState, type CSSProperties } from 'react';
import type { CanvasImageEditLayer, CanvasImageEditLayerBlendMode } from '../../../types';
import type { ImageAssetRecord } from '../../../utils/assetRepository';

export type ImageLayerMoveDirection = 'up' | 'down';

const blendModeOptions: Array<{ value: CanvasImageEditLayerBlendMode; label: string }> = [
  { value: 'normal', label: '正常' },
  { value: 'multiply', label: '正片叠底' },
  { value: 'screen', label: '滤色' },
  { value: 'overlay', label: '叠加' },
  { value: 'soft-light', label: '柔光' },
  { value: 'darken', label: '变暗' },
  { value: 'lighten', label: '变亮' },
];

interface ImageLayerPanelProps {
  layers: CanvasImageEditLayer[];
  activeLayerId?: string;
  assetById: Map<string, ImageAssetRecord>;
  onSelectLayer: (layerId: string) => void;
  onToggleLayer: (layerId: string) => void;
  onToggleLayerLock: (layerId: string) => void;
  onOpacityChange: (layerId: string, opacity: number, options?: { recordHistory?: boolean }) => void;
  onBlendModeChange: (layerId: string, blendMode: CanvasImageEditLayerBlendMode) => void;
  onBeginLayerAdjustment: () => void;
  onEndLayerAdjustment: () => void;
  onRenameLayer: (layerId: string, name: string) => void;
  onDuplicateLayer: (layerId: string) => void;
  onMoveLayer: (layerId: string, direction: ImageLayerMoveDirection) => void;
  onRemoveLayer: (layerId: string) => void;
  onUploadLayer: () => void;
}

function layerThumbnail(asset?: ImageAssetRecord) {
  return asset?.thumbnailDataUrl ?? asset?.previewDataUrl ?? asset?.dataUrl;
}

function layerDimensions(asset?: ImageAssetRecord) {
  if (!asset?.width || !asset.height) {
    return '';
  }
  return `${asset.width} × ${asset.height}`;
}

function duplicateName(name: string) {
  return `${name.replace(/\s+副本(?:\s+\d+)?$/, '')} 副本`;
}

function rangeProgressStyle(value: number, min: number, max: number): CSSProperties {
  const progress = ((value - min) / (max - min)) * 100;
  return { '--range-progress': `${Math.min(100, Math.max(0, progress))}%` } as CSSProperties;
}

export function ImageLayerPanel({
  layers,
  activeLayerId,
  assetById,
  onSelectLayer,
  onToggleLayer,
  onToggleLayerLock,
  onOpacityChange,
  onBlendModeChange,
  onBeginLayerAdjustment,
  onEndLayerAdjustment,
  onRenameLayer,
  onDuplicateLayer,
  onMoveLayer,
  onRemoveLayer,
  onUploadLayer,
}: ImageLayerPanelProps) {
  const [editingLayerId, setEditingLayerId] = useState<string>();
  const [draftName, setDraftName] = useState('');

  useEffect(() => {
    if (editingLayerId && !layers.some((layer) => layer.id === editingLayerId)) {
      setEditingLayerId(undefined);
      setDraftName('');
    }
  }, [editingLayerId, layers]);

  function beginRename(layer: CanvasImageEditLayer) {
    setEditingLayerId(layer.id);
    setDraftName(layer.name);
  }

  function commitRename(layerId: string) {
    const cleanName = draftName.trim();
    if (cleanName) {
      onRenameLayer(layerId, cleanName);
    }
    setEditingLayerId(undefined);
    setDraftName('');
  }

  function cancelRename() {
    setEditingLayerId(undefined);
    setDraftName('');
  }

  const displayLayers = [...layers].reverse();

  return (
    <aside className="image-edit-layer-panel" aria-label="图片精修图层">
      <header className="image-edit-panel-header">
        <div>
          <span>图层</span>
          <strong>{layers.length}</strong>
        </div>
        <button type="button" title="上传新图层" onClick={onUploadLayer}>
          <Upload size={15} />
        </button>
      </header>

      <button className="image-edit-upload-layer" type="button" onClick={onUploadLayer}>
        <Upload size={14} />
        <span>上传新图层</span>
      </button>

      <div className="image-edit-layer-list">
        {displayLayers.map((layer) => {
          const asset = assetById.get(layer.assetId);
          const thumbnail = layerThumbnail(asset);
          const active = layer.id === activeLayerId;
          const layerIndex = layers.findIndex((candidate) => candidate.id === layer.id);
          const upperLayer = layers[layerIndex + 1];
          const lowerLayer = layers[layerIndex - 1];
          const canMoveUp = !layer.locked && layerIndex < layers.length - 1 && !upperLayer?.locked;
          const canMoveDown = !layer.locked && layerIndex > 0 && !lowerLayer?.locked;
          const moveUpTitle = layer.locked
            ? '锁定图层不能调整层级'
            : canMoveUp
              ? '移到更上层（更靠前）'
              : upperLayer?.locked
                ? '上方图层已锁定，不能交换层级'
                : '已在最上层';
          const moveDownTitle = layer.locked
            ? '锁定图层不能调整层级'
            : canMoveDown
              ? '移到更下层（更靠后）'
              : lowerLayer?.locked
                ? '下方是锁定原图，不能移到原图下面'
                : '已在最下层';
          const isEditing = editingLayerId === layer.id;

          return (
            <article
              key={layer.id}
              className={`image-edit-layer ${active ? 'is-active' : ''} ${layer.visible ? '' : 'is-hidden'}`.trim()}
              onClick={() => onSelectLayer(layer.id)}
            >
              <div className="image-edit-layer__tools">
                <button
                  className={`image-edit-layer__visibility ${layer.visible ? 'is-visible' : 'is-hidden'}`}
                  type="button"
                  title={layer.visible ? '隐藏图层' : '显示图层'}
                  aria-label={layer.visible ? '隐藏图层' : '显示图层'}
                  aria-pressed={layer.visible}
                  onClick={(event) => {
                    event.stopPropagation();
                    onToggleLayer(layer.id);
                  }}
                >
                  {layer.visible ? <Eye size={15} /> : <EyeOff size={15} />}
                </button>
                <button
                  type="button"
                  title={moveUpTitle}
                  aria-label={moveUpTitle}
                  disabled={!canMoveUp}
                  onClick={(event) => {
                    event.stopPropagation();
                    onMoveLayer(layer.id, 'up');
                  }}
                >
                  <ArrowUp size={13} />
                </button>
                <button
                  type="button"
                  title={moveDownTitle}
                  aria-label={moveDownTitle}
                  disabled={!canMoveDown}
                  onClick={(event) => {
                    event.stopPropagation();
                    onMoveLayer(layer.id, 'down');
                  }}
                >
                  <ArrowDown size={13} />
                </button>
              </div>

              <div className="image-edit-layer__thumb">
                {thumbnail ? <img src={thumbnail} alt="" /> : <ImageIcon size={18} />}
              </div>

              <div className="image-edit-layer__body">
                <div className="image-edit-layer__name-row">
                  {isEditing ? (
                    <input
                      className="image-edit-layer__name-input"
                      value={draftName}
                      autoFocus
                      onClick={(event) => event.stopPropagation()}
                      onFocus={(event) => event.currentTarget.select()}
                      onChange={(event) => setDraftName(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault();
                          commitRename(layer.id);
                        }
                        if (event.key === 'Escape') {
                          event.preventDefault();
                          cancelRename();
                        }
                      }}
                      onBlur={() => commitRename(layer.id)}
                    />
                  ) : (
                    <span title={layer.name}>{layer.name}</span>
                  )}

                  <div className="image-edit-layer__actions">
                    {isEditing ? (
                      <>
                        <button
                          type="button"
                          title="确认名称"
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={(event) => {
                            event.stopPropagation();
                            commitRename(layer.id);
                          }}
                        >
                          <Check size={13} />
                        </button>
                        <button
                          type="button"
                          title="取消重命名"
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={(event) => {
                            event.stopPropagation();
                            cancelRename();
                          }}
                        >
                          <X size={13} />
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          title="重命名图层"
                          onClick={(event) => {
                            event.stopPropagation();
                            beginRename(layer);
                          }}
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          type="button"
                          title={`复制为 ${duplicateName(layer.name)}`}
                          onClick={(event) => {
                            event.stopPropagation();
                            onDuplicateLayer(layer.id);
                          }}
                        >
                          <Copy size={13} />
                        </button>
                        <button
                          type="button"
                          title={layer.locked ? '解锁图层' : '锁定图层'}
                          aria-label={layer.locked ? '解锁图层' : '锁定图层'}
                          className={`image-edit-layer__lock ${layer.locked ? 'is-locked' : ''}`}
                          onClick={(event) => {
                            event.stopPropagation();
                            onToggleLayerLock(layer.id);
                          }}
                        >
                          {layer.locked ? <Lock size={13} /> : <Unlock size={13} />}
                        </button>
                        <button
                          type="button"
                          title="删除图层引用"
                          disabled={layers.length <= 1 || layer.locked}
                          onClick={(event) => {
                            event.stopPropagation();
                            onRemoveLayer(layer.id);
                          }}
                        >
                          <Trash2 size={13} />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div className="image-edit-layer__meta">
                  <small>{layerDimensions(asset) || '加载中'}</small>
                  {!layer.visible ? <em className="is-hidden">隐藏</em> : null}
                  {layer.locked ? <em>锁定</em> : null}
                </div>

              </div>

              <div className="image-edit-layer__controls">
                <label className="image-edit-layer__opacity">
                  <span>透明度</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(layer.opacity * 100)}
                    style={rangeProgressStyle(Math.round(layer.opacity * 100), 0, 100)}
                    onClick={(event) => event.stopPropagation()}
                    onPointerDown={(event) => {
                      event.stopPropagation();
                      onBeginLayerAdjustment();
                    }}
                    onPointerUp={onEndLayerAdjustment}
                    onPointerCancel={onEndLayerAdjustment}
                    onBlur={onEndLayerAdjustment}
                    onKeyDown={onBeginLayerAdjustment}
                    onKeyUp={onEndLayerAdjustment}
                    onChange={(event) => onOpacityChange(layer.id, Number(event.target.value) / 100, { recordHistory: false })}
                  />
                  <strong>{Math.round(layer.opacity * 100)}%</strong>
                </label>
                <label className="image-edit-layer__blend">
                  <span>混合</span>
                  <select
                    value={layer.blendMode ?? 'normal'}
                    onClick={(event) => event.stopPropagation()}
                    onChange={(event) => onBlendModeChange(layer.id, event.target.value as CanvasImageEditLayerBlendMode)}
                  >
                    {blendModeOptions.map((option) => (
                      <option key={option.value} value={option.value}>{option.label}</option>
                    ))}
                  </select>
                </label>
              </div>
            </article>
          );
        })}
      </div>

      <p className="image-edit-layer-hint">顶部为画面前景；↑/↓ 调整前后层级，锁定原图不参与排序。</p>
    </aside>
  );
}
