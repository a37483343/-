import { Images, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  CANVAS_ASSET_LIBRARY_CATEGORIES,
  CANVAS_ASSET_LIBRARY_CATEGORY_LABELS,
  deleteCanvasAssetLibraryAsset,
  listCanvasAssetLibraryItems,
  updateCanvasAssetLibraryMetadata,
  type CanvasAssetLibraryCategory,
  type CanvasAssetLibraryItem,
} from '../../utils/canvasAssetLibrary';

interface AssetLibraryDialogProps {
  onClose: () => void;
  onToast: (toast: { tone: 'success' | 'error' | 'info'; title: string; detail?: string }) => void;
  embedded?: boolean;
}

function assetLibraryPreviewSource(item: CanvasAssetLibraryItem) {
  return item.asset.previewDataUrl ?? item.asset.thumbnailDataUrl ?? item.asset.dataUrl;
}

function assetLibraryProjectNames(item: CanvasAssetLibraryItem) {
  return item.references.projects.map((project) => project.name).join('，');
}

export function AssetLibraryDialog({ onClose, onToast, embedded = false }: AssetLibraryDialogProps) {
  const [items, setItems] = useState<CanvasAssetLibraryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<CanvasAssetLibraryCategory | 'all'>('all');
  const [deletingAssetId, setDeletingAssetId] = useState<string>();

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(undefined);
    void listCanvasAssetLibraryItems()
      .then((nextItems) => {
        if (!cancelled) setItems(nextItems);
      })
      .catch((loadError) => {
        if (!cancelled) setError(loadError instanceof Error ? loadError.message : '无法读取本地资产库。');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const filteredItems = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return items.filter((item) => {
      if (categoryFilter !== 'all' && item.metadata.category !== categoryFilter) return false;
      if (!normalizedQuery) return true;
      return [
        item.asset.name,
        item.asset.id,
        item.metadata.source,
        item.metadata.note,
        CANVAS_ASSET_LIBRARY_CATEGORY_LABELS[item.metadata.category],
        assetLibraryProjectNames(item),
      ].some((value) => value?.toLowerCase().includes(normalizedQuery));
    });
  }, [categoryFilter, items, query]);

  function changeCategory(item: CanvasAssetLibraryItem, category: CanvasAssetLibraryCategory) {
    const metadata = updateCanvasAssetLibraryMetadata(item.asset.id, { category });
    setItems((current) => current.map((candidate) => (
      candidate.asset.id === item.asset.id ? { ...candidate, metadata } : candidate
    )));
  }

  async function deleteAsset(item: CanvasAssetLibraryItem) {
    if (item.references.refCount) {
      onToast({ tone: 'info', title: '图片仍在使用', detail: '请先从项目节点里移除引用，再删除资产。' });
      return;
    }
    setDeletingAssetId(item.asset.id);
    try {
      await deleteCanvasAssetLibraryAsset(item.asset.id);
      setItems((current) => current.filter((candidate) => candidate.asset.id !== item.asset.id));
      onToast({ tone: 'success', title: '资产已删除', detail: item.asset.name });
    } catch (deleteError) {
      onToast({
        tone: 'error',
        title: '资产删除失败',
        detail: deleteError instanceof Error ? deleteError.message : '无法删除本地图片资产。',
      });
    } finally {
      setDeletingAssetId(undefined);
    }
  }

  return (
    <div
      className={embedded ? 'asset-library-embedded' : 'asset-library-dialog-backdrop'}
      role={embedded ? undefined : 'presentation'}
      onMouseDown={(event) => {
        if (!embedded && event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="asset-library-dialog"
        role={embedded ? 'region' : 'dialog'}
        aria-modal={embedded ? undefined : true}
        aria-labelledby="asset-library-title"
      >
        <header className="asset-library-dialog-header">
          <div>
            <span className="asset-library-dialog-icon" aria-hidden="true"><Images size={18} /></span>
            <div>
              <h2 id="asset-library-title">资产库</h2>
              <p>{items.length} 个图片资产 / {items.filter((item) => item.references.refCount > 0).length} 个正在使用</p>
            </div>
          </div>
          <button className="project-card-icon-button" type="button" title="关闭资产库" onClick={onClose}><X size={16} /></button>
        </header>
        <div className="asset-library-toolbar">
          <label>
            <span>搜索</span>
            <input value={query} placeholder="名称、ID、分类或项目" onChange={(event) => setQuery(event.target.value)} />
          </label>
          <label>
            <span>分类</span>
            <select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value as CanvasAssetLibraryCategory | 'all')}>
              <option value="all">全部分类</option>
              {CANVAS_ASSET_LIBRARY_CATEGORIES.map((category) => (
                <option key={category} value={category}>{CANVAS_ASSET_LIBRARY_CATEGORY_LABELS[category]}</option>
              ))}
            </select>
          </label>
        </div>
        {error ? <div className="asset-library-state is-error">{error}</div> : null}
        {loading ? <div className="asset-library-state">正在读取资产库...</div> : null}
        {!loading && !error && !filteredItems.length ? <div className="asset-library-state">暂无匹配资产。</div> : null}
        <div className="asset-library-grid">
          {filteredItems.map((item) => (
            <article key={item.asset.id} className="asset-library-card">
              <div className="asset-library-card-preview">
                <img src={assetLibraryPreviewSource(item)} alt={item.asset.name} loading="lazy" draggable={false} />
              </div>
              <div className="asset-library-card-body">
                <strong title={item.asset.name}>{item.asset.name}</strong>
                <small>{item.asset.width && item.asset.height ? `${item.asset.width} × ${item.asset.height}` : item.asset.mimeType}</small>
                <span title={assetLibraryProjectNames(item) || '未被项目引用'}>
                  {item.references.refCount ? `引用 ${item.references.refCount} 个项目` : '未引用'}
                </span>
              </div>
              <div className="asset-library-card-actions">
                <select value={item.metadata.category} onChange={(event) => changeCategory(item, event.target.value as CanvasAssetLibraryCategory)}>
                  {CANVAS_ASSET_LIBRARY_CATEGORIES.map((category) => (
                    <option key={category} value={category}>{CANVAS_ASSET_LIBRARY_CATEGORY_LABELS[category]}</option>
                  ))}
                </select>
                <button
                  className="danger-button compact-button"
                  type="button"
                  disabled={Boolean(item.references.refCount) || deletingAssetId === item.asset.id}
                  title={item.references.refCount ? '该图片仍被项目引用' : '删除资产'}
                  onClick={() => void deleteAsset(item)}
                >
                  <Trash2 size={14} />删除
                </button>
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
