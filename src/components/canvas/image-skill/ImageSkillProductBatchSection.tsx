import {
  ChevronDown,
  ChevronRight,
  Image as ImageIcon,
  Download,
  LoaderCircle,
  MoreHorizontal,
  Plus,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { CanvasAssetPreview } from "../nodes/image-preview/CanvasAssetPreview";

export interface ImageSkillProductBatchSummary {
  id: string;
  title: string;
  coverAssetId?: string;
  aspectRatio?: string;
  planCount: number;
  completedCount: number;
  downloadableCount: number;
  referenceCount: number;
  updatedAt: string;
  isActive: boolean;
}

interface ImageSkillProductBatchSectionProps {
  batches: ImageSkillProductBatchSummary[];
  children: ReactNode;
  onSelect: (id: string) => void;
  onCreate: () => void;
  onDownloadAll?: () => void | Promise<void>;
  downloadAllBusy?: boolean;
  onRename?: (id: string, title: string) => void;
  onDelete?: (id: string) => void;
}

function formatUpdatedAt(value: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "\u672a\u77e5\u65f6\u95f4";
  return date.toLocaleString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function BatchCover({ assetId }: { assetId?: string }) {
  return assetId ? (
    <CanvasAssetPreview
      assetId={assetId}
      alt=""
      imageStyle={{ width: "100%", height: "100%", objectFit: "cover" }}
    />
  ) : (
    <ImageIcon size={18} aria-hidden="true" />
  );
}

function BatchMeta({ batch }: { batch: ImageSkillProductBatchSummary }) {
  return (
    <>
      <span className="image-skill-product-batch__cover">
        <BatchCover assetId={batch.coverAssetId} />
      </span>
      <span className="image-skill-product-batch__copy">
        <strong>
          {batch.title}
          {batch.isActive ? <em>{"\u5f53\u524d"}</em> : null}
        </strong>
        <small>
          {batch.referenceCount
            ? `${batch.referenceCount} \u5f20\u53c2\u8003\u56fe`
            : "\u7b49\u5f85\u4e0a\u4f20\u4ea7\u54c1\u56fe"}
          {" \u00b7 "}
          {formatUpdatedAt(batch.updatedAt)}
        </small>
      </span>
      <span className="image-skill-product-batch__facts">
        {batch.aspectRatio ? <i>{batch.aspectRatio}</i> : null}
        <i>
          {batch.planCount ? `${batch.planCount} \u5c4f` : "\u5f85\u751f\u6210"}
        </i>
        {batch.planCount ? (
          <i className="is-complete">{`\u2713 \u5b8c\u6210 ${batch.completedCount}`}</i>
        ) : null}
      </span>
    </>
  );
}

function BatchMenu({
  batch,
  onRename,
  onDelete,
}: {
  batch: ImageSkillProductBatchSummary;
  onRename?: (id: string, title: string) => void;
  onDelete?: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', handlePointerDown);
    return () => window.removeEventListener('pointerdown', handlePointerDown);
  }, [open]);

  return (
    <span ref={menuRef} className="image-skill-product-batch__menu-wrap">
      <button
        type="button"
        className="image-skill-product-batch__menu-trigger"
        aria-label={`产品 ${batch.title} 操作`}
        title="产品操作"
        onClick={(event) => {
          event.stopPropagation();
          setOpen((current) => !current);
        }}
      >
        <MoreHorizontal size={17} aria-hidden="true" />
      </button>
      {open ? (
        <span className="image-skill-product-batch__menu" role="menu">
          <button
            type="button"
            role="menuitem"
            onClick={(event) => {
              event.stopPropagation();
              setOpen(false);
              const nextTitle = window.prompt('输入新的产品名称', batch.title)?.trim();
              if (nextTitle && nextTitle !== batch.title) onRename?.(batch.id, nextTitle);
            }}
          >
            重命名
          </button>
          <button
            type="button"
            role="menuitem"
            className="is-danger"
            onClick={(event) => {
              event.stopPropagation();
              setOpen(false);
              onDelete?.(batch.id);
            }}
          >
            删除产品
          </button>
        </span>
      ) : null}
    </span>
  );
}

export function ImageSkillProductBatchSection({
  batches,
  children,
  onSelect,
  onCreate,
  onDownloadAll,
  downloadAllBusy = false,
  onRename,
  onDelete,
}: ImageSkillProductBatchSectionProps) {
  const [expanded, setExpanded] = useState(true);
  const active = batches.find((batch) => batch.isActive) ?? batches[0];
  const collapsed = batches.filter((batch) => batch.id !== active?.id);
  if (!active) return <>{children}</>;

  return (
    <div className="image-skill-product-batch-section">
      <div className="image-skill-product-batch-section__toolbar">
        <span>
          <strong>{"\u4ea7\u54c1\u6279\u6b21"}</strong>
          <small>{`${batches.length} \u4e2a\u4ea7\u54c1`}</small>
        </span>
        <span className="image-skill-product-batch-section__actions">
          {onDownloadAll ? (
            <button
              type="button"
              className="image-skill-product-batch-section__download"
              onClick={() => void onDownloadAll()}
              disabled={downloadAllBusy || !active.downloadableCount}
              title={active.downloadableCount
                ? `将当前产品的 ${active.downloadableCount} 张图片打包下载`
                : "当前批次暂无可下载图片"}
            >
              {downloadAllBusy ? <LoaderCircle size={15} className="is-spinning" /> : <Download size={15} />}
              {downloadAllBusy ? "正在打包" : "一键下载"}
              {active.downloadableCount ? <small>{active.downloadableCount}</small> : null}
            </button>
          ) : null}
          <button type="button" onClick={onCreate}>
            <Plus size={15} /> {"\u65b0\u5efa\u4ea7\u54c1"}
          </button>
        </span>
      </div>
      <div className="image-skill-product-batch-row">
        <button
          type="button"
          className="image-skill-product-batch image-skill-product-batch--active"
          data-testid="toggle-product-batch"
          aria-expanded={expanded}
          onClick={() => setExpanded((current) => !current)}
        >
          <div className="image-skill-product-batch__line">
            {expanded ? (
              <ChevronDown size={17} aria-hidden="true" />
            ) : (
              <ChevronRight size={17} aria-hidden="true" />
            )}
            <BatchMeta batch={active} />
          </div>
        </button>
        <BatchMenu batch={active} onRename={onRename} onDelete={onDelete} />
      </div>
      {expanded ? (
        <>
          {children}
          {collapsed.length ? (
            <div className="image-skill-product-batch-section__collapsed">
              {collapsed.map((batch) => (
                <div key={batch.id} className="image-skill-product-batch-row">
                  <button
                    type="button"
                    className="image-skill-product-batch image-skill-product-batch--collapsed"
                    onClick={() => onSelect(batch.id)}
                    aria-label={`${"\u5207\u6362\u5230"} ${batch.title}`}
                  >
                    <ChevronRight size={17} aria-hidden="true" />
                    <BatchMeta batch={batch} />
                    <span className="image-skill-product-batch__open-label">
                      {batch.planCount
                        ? "\u5c55\u5f00\u65b9\u6848"
                        : "\u7ee7\u7eed\u914d\u7f6e"}
                    </span>
                  </button>
                  <BatchMenu batch={batch} onRename={onRename} onDelete={onDelete} />
                </div>
              ))}
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
