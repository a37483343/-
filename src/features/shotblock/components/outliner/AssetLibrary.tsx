import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BUILTIN_CATEGORIES,
  BUILTIN_MODELS,
  BUILTIN_PREFIX,
  type BuiltinModel,
} from '../../lib/builtinLibrary';
import {
  deleteAsset,
  importGlbFile,
  listAssets,
  loadModel,
  type AssetMeta,
} from '../../lib/modelAssets';
import { useStore } from '../../state/store';

const CC0_SOURCES = [
  { label: 'poly.pizza', url: 'https://poly.pizza' },
  { label: 'Kenney', url: 'https://kenney.nl/assets' },
  { label: 'Quaternius', url: 'https://quaternius.com' },
];

/**
 * "My models" — the no-backend take on libtv's cloud asset library:
 * imported .glb files live in IndexedDB and can be placed into any
 * project. CC0 sources cover the "get more assets" path.
 */
export function AssetLibrary() {
  const addModelProp = useStore((s) => s.addModelProp);
  const [assets, setAssets] = useState<AssetMeta[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback(() => {
    listAssets()
      .then(setAssets)
      .catch(() => setAssets([]));
  }, []);
  useEffect(refresh, [refresh]);

  const handleImport = async (file: File) => {
    setBusy(true);
    setError('');
    try {
      const { meta, size } = await importGlbFile(file);
      addModelProp(meta.id, meta.name, { w: size.x, d: size.z, h: size.y });
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : '导入失败');
    } finally {
      setBusy(false);
    }
  };

  const place = async (assetId: string, name: string) => {
    const model = await loadModel(assetId);
    addModelProp(
      assetId,
      name,
      model ? { w: model.size.x, d: model.size.z, h: model.size.y } : { w: 1, d: 1, h: 1 },
    );
  };

  const builtinRow = (m: BuiltinModel) => (
    <div className="outliner-row" key={m.id}>
      <span className="outliner-name asset-name" title={`${m.sizeKB} KB · CC0 (Kenney)`}>
        {m.label}
        <span className="outliner-meta">{m.sizeKB}KB</span>
      </span>
      <button
        className="icon-btn"
        title="放入场景"
        onClick={() => void place(`${BUILTIN_PREFIX}${m.id}`, m.label)}
      >
        ＋
      </button>
    </div>
  );

  return (
    <div className="asset-lib">
      <details className="builtin-lib">
        <summary>内置模型库（CC0）</summary>
        {BUILTIN_CATEGORIES.map((cat) => (
          <div key={cat}>
            <p className="outliner-group">{cat}</p>
            {BUILTIN_MODELS.filter((m) => m.category === cat).map(builtinRow)}
          </div>
        ))}
      </details>
      <input
        ref={fileRef}
        type="file"
        accept=".glb"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void handleImport(file);
        }}
      />
      <button className="btn add-main" disabled={busy} onClick={() => fileRef.current?.click()}>
        {busy ? '导入中…' : '＋ 导入 .glb 模型'}
      </button>
      {error && (
        <p className="asset-error" role="alert">
          {error}
        </p>
      )}
      {assets.map((a) => (
        <div className="outliner-row" key={a.id}>
          <span className="outliner-name asset-name" title={`${a.sizeKB} KB`}>
            {a.name}
            <span className="outliner-meta">{a.sizeKB > 1024 ? `${(a.sizeKB / 1024).toFixed(1)}MB` : `${a.sizeKB}KB`}</span>
          </span>
          <button className="icon-btn" title="放入场景" onClick={() => void place(a.id, a.name)}>
            ＋
          </button>
          <button
            className="icon-btn"
            title="从资产库删除"
            onClick={() => {
              void deleteAsset(a.id)
                .then(refresh)
                .catch((e) => setError(e instanceof Error ? e.message : '删除失败'));
            }}
          >
            ✕
          </button>
        </div>
      ))}
      <p className="asset-sources">
        CC0 免费模型:{' '}
        {CC0_SOURCES.map((s, i) => (
          <span key={s.url}>
            {i > 0 && ' · '}
            <a href={s.url} target="_blank" rel="noopener noreferrer">
              {s.label}
            </a>
          </span>
        ))}
      </p>
    </div>
  );
}
