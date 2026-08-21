import {
  ChevronDown,
  ChevronRight,
  Image as ImageIcon,
  Download,
  LoaderCircle,
  MoreHorizontal,
  Plus,
  Trash2,
} from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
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
  historyCollapsed?: boolean;
  onSelect: (id: string) => void;
  onCreate: () => void;
  onDownloadAll?: () => void | Promise<void>;
  downloadAllBusy?: boolean;
  onRequestResultCleanup?: () => void;
  resultCleanupDisabled?: boolean;
  onRequestHistoryCleanup?: () => void;
  historyCleanupDisabled?: boolean;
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

export function imageSkillProductBatchHistorySummary(batches: ImageSkillProductBatchSummary[]) {
  const latest = batches[0];
  return {
    count: batches.length,
    latest,
    totalPlanCount: batches.reduce((total, batch) => total + batch.planCount, 0),
    totalCompletedCount: batches.reduce((total, batch) => total + batch.completedCount, 0),
    coverAssetIds: batches.flatMap((batch) => batch.coverAssetId ? [batch.coverAssetId] : []).slice(0, 3),
  };
}

function HistoryCoverStack({ batches }: { batches: ImageSkillProductBatchSummary[] }) {
  const visible = batches.slice(0, 3);
  return (
    <span className="image-skill-product-batch-section__history-covers" aria-hidden="true">
      {visible.length ? visible.map((batch) => (
        <span key={batch.id}>
          <BatchCover assetId={batch.coverAssetId} />
        </span>
      )) : <span><ImageIcon size={16} /></span>}
    </span>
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
  historyCollapsed = false,
  onSelect,
  onCreate,
  onDownloadAll,
  downloadAllBusy = false,
  onRequestResultCleanup,
  resultCleanupDisabled = false,
  onRequestHistoryCleanup,
  historyCleanupDisabled = false,
  onRename,
  onDelete,
}: ImageSkillProductBatchSectionProps) {
  const [expanded, setExpanded] = useState(true);
  const [historyExpanded, setHistoryExpanded] = useState(false);
  const historyListId = useId();
  const active = batches.find((batch) => batch.isActive);
  const collapsed = active
    ? batches.filter((batch) => batch.id !== active.id)
    : batches;
  const historySummary = imageSkillProductBatchHistorySummary(collapsed);
  const historyOpen = historyExpanded && !historyCollapsed;

  useEffect(() => {
    if (historyCollapsed) setHistoryExpanded(false);
  }, [historyCollapsed]);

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
              disabled={downloadAllBusy || !active?.downloadableCount}
              title={active?.downloadableCount
                ? `将当前产品的 ${active.downloadableCount} 张图片打包下载`
                : "当前批次暂无可下载图片"}
            >
              {downloadAllBusy ? <LoaderCircle size={15} className="is-spinning" /> : <Download size={15} />}
              {downloadAllBusy ? "正在打包" : "一键下载"}
              {active?.downloadableCount ? <small>{active.downloadableCount}</small> : null}
            </button>
          ) : null}
          {onRequestResultCleanup ? (
            <button
              type="button"
              className="image-skill-product-batch-section__cleanup"
              onClick={onRequestResultCleanup}
              disabled={resultCleanupDisabled}
              title={resultCleanupDisabled
                ? "当前批次没有可清理的生成结果"
                : "清理当前产品的生成结果"}
            >
              <Trash2 size={15} /> 清理结果
            </button>
          ) : null}
          <button type="button" onClick={onCreate}>
            <Plus size={15} /> {"\u65b0\u5efa\u4ea7\u54c1"}
          </button>
        </span>
      </div>
      {active ? <div className="image-skill-product-batch-row">
        <button
          type="button"
          className="image-skill-product-batch image-skill-product-batch--active"
          data-testid="toggle-product-batch"
          aria-expanded={expanded}
          onClick={() => {
            onSelect(active.id);
            setExpanded((current) => !current);
          }}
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
      </div> : null}
      {!active || expanded ? (
        <>
          {children}
          {historySummary.count ? (
            <div className={`image-skill-product-batch-section__history ${historyOpen ? 'is-expanded' : 'is-collapsed'} ${historyCollapsed ? 'is-locked' : ''}`}>
              <div className="image-skill-product-batch-section__history-bar">
                <button
                  type="button"
                  className="image-skill-product-batch-section__history-summary"
                  aria-expanded={historyOpen}
                  aria-controls={historyListId}
                  title={historyCollapsed ? "生成任务进行中，历史产品已自动收起" : "展开历史产品"}
                  onClick={() => {
                    if (historyCollapsed) return;
                    setHistoryExpanded((current) => !current);
                  }}
                >
                  {historyOpen ? (
                    <ChevronDown size={17} aria-hidden="true" />
                  ) : (
                    <ChevronRight size={17} aria-hidden="true" />
                  )}
                  <HistoryCoverStack batches={collapsed} />
                  <span className="image-skill-product-batch-section__history-copy">
                    <strong>{`历史产品 ${historySummary.count} 个`}</strong>
                    <small>
                      {historySummary.latest
                        ? `最新 ${formatUpdatedAt(historySummary.latest.updatedAt)}`
                        : "暂无历史"}
                      {historySummary.totalPlanCount
                        ? ` · 完成 ${historySummary.totalCompletedCount}/${historySummary.totalPlanCount}`
                        : ""}
                    </small>
                  </span>
                  <span className="image-skill-product-batch-section__history-action">
                    {historyCollapsed ? "生成中已收起" : historyOpen ? "收起历史" : "展开历史"}
                  </span>
                </button>
                {onRequestHistoryCleanup ? (
                  <button
                    type="button"
                    className="image-skill-product-batch-section__history-clear"
                    onClick={onRequestHistoryCleanup}
                    disabled={historyCleanupDisabled || historyCollapsed}
                    title="清空下方历史产品，不影响当前产品"
                  >
                    <Trash2 size={14} /> 清空历史
                  </button>
                ) : null}
              </div>
              {historyOpen ? (
                <div
                  id={historyListId}
                  className="image-skill-product-batch-section__collapsed"
                >
                  {collapsed.map((batch) => (
                    <div key={batch.id} className="image-skill-product-batch-row">
                      <button
                        type="button"
                        className="image-skill-product-batch image-skill-product-batch--collapsed"
                        onClick={() => {
                          onSelect(batch.id);
                          setHistoryExpanded(false);
                        }}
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
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
