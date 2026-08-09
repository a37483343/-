import {
  ChevronDown,
  ChevronRight,
  Image as ImageIcon,
  MoreHorizontal,
  Plus,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { CanvasAssetPreview } from "../nodes/image-preview/CanvasAssetPreview";

export interface ImageSkillProductBatchSummary {
  id: string;
  title: string;
  coverAssetId?: string;
  aspectRatio?: string;
  planCount: number;
  completedCount: number;
  referenceCount: number;
  updatedAt: string;
  isActive: boolean;
}

interface ImageSkillProductBatchSectionProps {
  batches: ImageSkillProductBatchSummary[];
  children: ReactNode;
  onSelect: (id: string) => void;
  onCreate: () => void;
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
      <MoreHorizontal size={17} aria-hidden="true" />
    </>
  );
}

export function ImageSkillProductBatchSection({
  batches,
  children,
  onSelect,
  onCreate,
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
        <button type="button" onClick={onCreate}>
          <Plus size={15} /> {"\u65b0\u5efa\u4ea7\u54c1"}
        </button>
      </div>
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
      {expanded ? (
        <>
          {children}
          {collapsed.length ? (
            <div className="image-skill-product-batch-section__collapsed">
              {collapsed.map((batch) => (
                <button
                  key={batch.id}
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
              ))}
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
