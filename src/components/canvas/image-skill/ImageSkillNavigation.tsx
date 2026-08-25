import {
  ChevronRight,
  ChevronDown,
  Clapperboard,
  Clock3,
  ExternalLink,
  Grid2X2,
  Info,
  LoaderCircle,
  Minus,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Star,
  X,
  ZoomIn,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type {
  ImageSkillCategory,
  ImageSkillDefinition,
} from "../../../canvas/imageSkills/imageSkillRegistry";
import {
  getImageAsset,
  getImageAssetThumbnail,
} from "../../../utils/assetRepository";
import { ImageSkillIcon } from "./ImageSkillLauncher";

type SkillView = "all" | "pinned" | "recent";
type SkillGroupId = "pinned" | "creation" | "refinement" | "recent";
type GalleryCategory = "all" | ImageSkillCategory;

interface SkillGroup {
  id: SkillGroupId;
  skills: ImageSkillDefinition[];
}

interface ImageSkillNavigationProps {
  skills: ImageSkillDefinition[];
  selectedSkill: ImageSkillDefinition;
  freeSelected: boolean;
  pinnedSkillIds: string[];
  recentSkillIds: string[];
  maxPinnedSkills: number;
  onSelectFree: () => void;
  onSelectSkill: (skill: ImageSkillDefinition) => void;
  onTogglePinned: (skillId: string) => void;
  onOpenVideoOperations?: () => void;
}

const groupedSkillLabels: Record<SkillGroupId, string> = {
  pinned: "\u6536\u85cf",
  creation: "\u5546\u54c1\u51fa\u56fe",
  refinement: "\u4fee\u6539\u4e0e\u4f18\u5316",
  recent: "\u6700\u8fd1\u4f7f\u7528",
};

const galleryCategoryLabels: Record<GalleryCategory, string> = {
  all: "全部",
  ecommerce: "商品主图",
  social: "社媒封面",
  brand: "品牌系列",
  creative: "海报创意",
  general: "通用",
};

const galleryCategories: GalleryCategory[] = [
  "all",
  "ecommerce",
  "social",
  "creative",
  "brand",
];

function searchableText(skill: ImageSkillDefinition) {
  return `${skill.title} ${skill.shortTitle} ${skill.description} ${skill.categoryLabel}`.toLocaleLowerCase();
}

function isRefinementSkill(skill: ImageSkillDefinition) {
  return (
    skill.kind === "prompt-diagnosis" ||
    ["conversation-edit", "prompt-diagnosis", "size-adapt"].includes(skill.id)
  );
}

function ImageSkillCover({
  skill,
  size,
}: {
  skill: ImageSkillDefinition;
  size: number;
}) {
  const [source, setSource] = useState<string>();

  useEffect(() => {
    let disposed = false;
    setSource(undefined);
    if (!skill.coverAssetId) {
      setSource(skill.coverImageDataUrl);
      return () => {
        disposed = true;
      };
    }

    void getImageAssetThumbnail(skill.coverAssetId)
      .then((asset) => {
        if (!disposed)
          setSource(
            asset?.thumbnailDataUrl
            ?? asset?.previewDataUrl
            ?? asset?.dataUrl
            ?? skill.coverImageDataUrl,
          );
      })
      .catch(() => {
        if (!disposed) setSource(skill.coverImageDataUrl);
      });
    return () => {
      disposed = true;
    };
  }, [skill.coverAssetId, skill.coverImageDataUrl, skill.version]);

  return source ? (
    <img src={source} alt="" data-cover-source={source} />
  ) : (
    <ImageSkillIcon skill={skill} size={size} />
  );
}

function SkillCoverPreviewDialog({
  preview,
  onClose,
}: {
  preview: {
    title: string;
    assetId?: string;
    source?: string;
    thumbnailSource?: string;
  };
  onClose: () => void;
}) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);
  const [source, setSource] = useState(preview.thumbnailSource);
  const [isLoadingOriginal, setIsLoadingOriginal] = useState(true);
  const [originalUnavailable, setOriginalUnavailable] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [position, setPosition] = useState({ x: 0, y: 0 });

  const resetView = () => {
    setZoom(1);
    setPosition({ x: 0, y: 0 });
  };

  const changeZoom = (delta: number) => {
    setZoom((current) => {
      const next = Math.min(3, Math.max(1, Math.round((current + delta) * 100) / 100));
      if (next === 1) setPosition({ x: 0, y: 0 });
      return next;
    });
  };

  useEffect(() => {
    closeButtonRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    let disposed = false;
    setSource(preview.source ?? preview.thumbnailSource);
    setIsLoadingOriginal(Boolean(preview.assetId));
    setOriginalUnavailable(!preview.assetId && !preview.source);
    resetView();

    if (!preview.assetId) {
      return () => {
        disposed = true;
      };
    }

    void getImageAsset(preview.assetId)
      .then((asset) => {
        if (disposed) return;
        const original = asset?.dataUrl ?? asset?.previewDataUrl ?? asset?.thumbnailDataUrl;
        if (original) setSource(original);
        else setOriginalUnavailable(true);
        setIsLoadingOriginal(false);
      })
      .catch(() => {
        if (disposed) return;
        setOriginalUnavailable(true);
        setIsLoadingOriginal(false);
      });

    return () => {
      disposed = true;
    };
  }, [preview.assetId, preview.source, preview.thumbnailSource]);

  return createPortal(
    <div
      className="image-skill-cover-preview-dialog__backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="image-skill-cover-preview-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="image-skill-cover-preview-title"
      >
        <header>
          <strong id="image-skill-cover-preview-title">
            {preview.title + " \u00b7 \u5c01\u9762"}
          </strong>
          <button
            ref={closeButtonRef}
            type="button"
            aria-label="\u5173\u95ed\u5c01\u9762\u9884\u89c8"
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </header>
        <div className="image-skill-cover-preview-dialog__toolbar">
          <span aria-live="polite">
            {isLoadingOriginal
              ? "\u6b63\u5728\u8bfb\u53d6\u539f\u56fe\u2026"
              : originalUnavailable
                ? "\u539f\u56fe\u4e0d\u53ef\u7528\uff0c\u663e\u793a\u9884\u89c8\u56fe"
                : `\u539f\u56fe \u00b7 ${Math.round(zoom * 100)}%`}
          </span>
          <div>
            <button type="button" aria-label="\u7f29\u5c0f\u5c01\u9762" disabled={zoom <= 1} onClick={() => changeZoom(-0.25)}>
              <Minus size={15} />
            </button>
            <button type="button" aria-label="\u653e\u5927\u5c01\u9762" disabled={zoom >= 3} onClick={() => changeZoom(0.25)}>
              <Plus size={15} />
            </button>
            <button type="button" aria-label="\u91cd\u7f6e\u5c01\u9762\u89c6\u56fe" disabled={zoom === 1 && position.x === 0 && position.y === 0} onClick={resetView}>
              <RotateCcw size={14} />
            </button>
            <button
              type="button"
              aria-label="\u5728\u65b0\u7a97\u53e3\u6253\u5f00\u539f\u56fe"
              disabled={!source}
              onClick={() => {
                if (source) window.open(source, "_blank", "noopener,noreferrer");
              }}
            >
              <ExternalLink size={14} />
            </button>
          </div>
        </div>
        <div
          className={
            "image-skill-cover-preview-dialog__viewer" +
            (zoom > 1 ? " is-zoomed" : "")
          }
          onWheel={(event) => {
            event.preventDefault();
            changeZoom(event.deltaY < 0 ? 0.25 : -0.25);
          }}
          onPointerDown={(event) => {
            if (zoom <= 1) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            dragRef.current = {
              pointerId: event.pointerId,
              startX: event.clientX,
              startY: event.clientY,
              originX: position.x,
              originY: position.y,
            };
          }}
          onPointerMove={(event) => {
            const drag = dragRef.current;
            if (!drag || drag.pointerId !== event.pointerId) return;
            setPosition({
              x: drag.originX + event.clientX - drag.startX,
              y: drag.originY + event.clientY - drag.startY,
            });
          }}
          onPointerUp={(event) => {
            if (dragRef.current?.pointerId === event.pointerId) dragRef.current = null;
          }}
          onPointerCancel={() => {
            dragRef.current = null;
          }}
        >
          {source ? (
            <img
              src={source}
              alt={preview.title + "\u5c01\u9762\u5927\u56fe\u9884\u89c8"}
              style={{
                transform: `translate3d(${position.x}px, ${position.y}px, 0) scale(${zoom})`,
              }}
            />
          ) : (
            <span className="image-skill-cover-preview-dialog__loading">
              <LoaderCircle size={22} /> \u6b63\u5728\u8bfb\u53d6\u5c01\u9762\u2026
            </span>
          )}
        </div>
        <small>
          {"\u6eda\u8f6e\u53ef\u7f29\u653e\uff0c\u653e\u5927\u540e\u53ef\u62d6\u52a8\u67e5\u770b\u7ec6\u8282"}
        </small>
      </section>
    </div>,
    document.body,
  );
}

export function ImageSkillNavigation({
  skills,
  selectedSkill,
  freeSelected,
  pinnedSkillIds,
  recentSkillIds,
  maxPinnedSkills,
  onSelectFree,
  onSelectSkill,
  onTogglePinned,
  onOpenVideoOperations,
}: ImageSkillNavigationProps) {
  const [view, setView] = useState<SkillView>("all");
  const [query, setQuery] = useState("");
  const [galleryCategory, setGalleryCategory] = useState<GalleryCategory>("all");
  const [coverPreview, setCoverPreview] = useState<{
    title: string;
    assetId?: string;
    source?: string;
    thumbnailSource?: string;
  }>();
  const lastCoverTriggerRef = useRef<HTMLButtonElement>(null);
  const [expandedGroups, setExpandedGroups] = useState<
    Record<SkillGroupId, boolean>
  >({
    pinned: true,
    creation: true,
    refinement: false,
    recent: true,
  });

  const filteredSkills = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    const recentOrder = new Map(recentSkillIds.map((id, index) => [id, index]));
    return skills
      .filter(
        (skill) =>
          (view !== "pinned" || pinnedSkillIds.includes(skill.id)) &&
          (view !== "recent" || recentOrder.has(skill.id)) &&
          (galleryCategory === "all" || skill.category === galleryCategory) &&
          (!normalizedQuery || searchableText(skill).includes(normalizedQuery)),
      )
      .sort((first, second) => {
        if (view === "recent") {
          return (
            (recentOrder.get(first.id) ?? 99) -
            (recentOrder.get(second.id) ?? 99)
          );
        }
        return first.title.localeCompare(second.title, "zh-CN");
      });
  }, [galleryCategory, pinnedSkillIds, query, recentSkillIds, skills, view]);

  const groupedSkills = useMemo<SkillGroup[]>(() => {
    const pinned = filteredSkills.filter((skill) =>
      pinnedSkillIds.includes(skill.id),
    );
    const pinOrder = new Map(pinnedSkillIds.map((id, index) => [id, index]));
    pinned.sort(
      (first, second) =>
        (pinOrder.get(second.id) ?? -1) - (pinOrder.get(first.id) ?? -1),
    );
    if (view === "pinned") {
      return [{ id: "pinned" as const, skills: pinned }];
    }
    if (view === "recent") {
      return [{ id: "recent" as const, skills: filteredSkills }];
    }

    const unpinned = filteredSkills.filter(
      (skill) => !pinnedSkillIds.includes(skill.id),
    );
    return [
      { id: "pinned" as const, skills: pinned },
      {
        id: "creation" as const,
        skills: unpinned.filter((skill) => !isRefinementSkill(skill)),
      },
      { id: "refinement" as const, skills: unpinned.filter(isRefinementSkill) },
    ];
  }, [filteredSkills, pinnedSkillIds, view]);

  const showIdeaEntry =
    view === "all" &&
    (!query.trim() ||
      "\u65e0 \u81ea\u7531\u751f\u56fe \u53ea\u6709\u60f3\u6cd5 \u63d0\u793a\u8bcd".includes(
        query.trim(),
      ));

  useEffect(() => {
    if (view !== "all") return;
    const selectedGroup: SkillGroupId = pinnedSkillIds.includes(
      selectedSkill.id,
    )
      ? "pinned"
      : isRefinementSkill(selectedSkill)
        ? "refinement"
        : "creation";
    setExpandedGroups((current) =>
      current[selectedGroup] ? current : { ...current, [selectedGroup]: true },
    );
  }, [pinnedSkillIds, selectedSkill, view]);

  function renderIdeaEntry() {
    return (
      <button
        type="button"
        className={
          "image-skill-navigation__idea-entry" +
          (freeSelected ? " is-selected" : "")
        }
        aria-pressed={freeSelected}
        onClick={() => {
          setView("all");
          onSelectFree();
        }}
      >
        <span className="image-skill-navigation__idea-entry-icon">
          <Sparkles size={18} />
        </span>
        <span className="image-skill-navigation__idea-entry-copy">
          <small>{"\u53ea\u6709\u60f3\u6cd5\uff1f"}</small>
          <strong>{"\u81ea\u7531\u751f\u56fe"}</strong>
          <em>
            {
              "\u8f93\u5165\u63d0\u793a\u8bcd\uff0c\u53ef\u9009\u53c2\u8003\u56fe\u5e76\u53d1\u751f\u6210"
            }
          </em>
        </span>
        <ChevronRight size={16} aria-hidden="true" />
      </button>
    );
  }

  function renderOperationsSwitcher() {
    return (
      <section className="image-skill-navigation__operations" aria-label="运营工作台">
        <div className="image-skill-navigation__operations-label">
          <span>运营工作台</span>
          <small>选择创作方式</small>
        </div>
        <div className="image-skill-navigation__operations-actions">
          <button
            type="button"
            className="is-current"
            aria-current="page"
            onClick={() => setView('all')}
          >
            <Sparkles size={17} aria-hidden="true" />
            <span><strong>生图创作</strong><small>商品图与视觉方案</small></span>
          </button>
          <button
            type="button"
            className="is-video"
            onClick={onOpenVideoOperations}
            disabled={!onOpenVideoOperations}
          >
            <Clapperboard size={17} aria-hidden="true" />
            <span><strong>视频制作</strong><small>复刻与宣传短片</small></span>
            <ChevronRight size={15} aria-hidden="true" />
          </button>
        </div>
      </section>
    );
  }

  function renderSkill(skill: ImageSkillDefinition, featured = false) {
    const selected = skill.id === selectedSkill.id;
    const pinned = pinnedSkillIds.includes(skill.id);
    const pinDisabled = !pinned && pinnedSkillIds.length >= maxPinnedSkills;
    const hasCoverPreview = Boolean(skill.coverAssetId || skill.coverImageDataUrl);
    return (
      <article
        key={skill.id}
        className={
          (selected ? "is-selected " : "") + (featured ? "is-featured" : "")
        }
      >
        <div className="image-skill-navigation__select">
          <button
            type="button"
            className="image-skill-navigation__cover-trigger"
            aria-label={`\u67e5\u770b${skill.title}\u5c01\u9762`}
            title={hasCoverPreview ? "\u67e5\u770b\u5c01\u9762" : undefined}
            onClick={(event) => {
              if (!hasCoverPreview) {
                onSelectSkill(skill);
                return;
              }
              const thumbnailSource =
                event.currentTarget.querySelector<HTMLImageElement>("img")
                  ?.dataset.coverSource;
              lastCoverTriggerRef.current = event.currentTarget;
              setCoverPreview({
                title: skill.title,
                ...(skill.coverAssetId ? { assetId: skill.coverAssetId } : {}),
                ...(skill.coverImageDataUrl ? { source: skill.coverImageDataUrl } : {}),
                thumbnailSource,
              });
            }}
          >
            <ImageSkillCover skill={skill} size={featured ? 22 : 16} />
          </button>
          <button
            type="button"
            className="image-skill-navigation__select-copy"
            aria-current={selected ? "true" : undefined}
            onClick={() => onSelectSkill(skill)}
          >
            {featured ? <em>{"\u6536\u85cf Skill"}</em> : null}
            <strong>{skill.title}</strong>
            <small>{skill.description}</small>
          </button>
        </div>
        <button
          type="button"
          className={
            "image-skill-navigation__favorite" + (pinned ? " is-favorited" : "")
          }
          title={
            pinned
              ? "\u53d6\u6d88\u6536\u85cf"
              : pinDisabled
                ? `\u6700\u591a\u6536\u85cf ${maxPinnedSkills} \u4e2a Skill`
                : "\u6536\u85cf"
          }
          aria-label={
            pinned
              ? `\u53d6\u6d88\u6536\u85cf ${skill.title}`
              : `\u6536\u85cf ${skill.title}`
          }
          aria-pressed={pinned}
          disabled={pinDisabled}
          onClick={() => onTogglePinned(skill.id)}
        >
          <Star size={16} fill={pinned ? "currentColor" : "none"} />
        </button>
      </article>
    );
  }

  function renderGalleryCard(skill: ImageSkillDefinition) {
    const selected = skill.id === selectedSkill.id && !freeSelected;
    const pinned = pinnedSkillIds.includes(skill.id);
    const pinDisabled = !pinned && pinnedSkillIds.length >= maxPinnedSkills;
    const coverAssetId = skill.coverAssetId;
    const hasCoverPreview = Boolean(skill.coverAssetId || skill.coverImageDataUrl);

    return (
      <article
        key={skill.id}
        className={
          "image-skill-navigation__gallery-card" +
          (selected ? " is-selected" : "")
        }
        onClick={() => onSelectSkill(skill)}
      >
        <div
          className={
            "image-skill-navigation__gallery-cover" +
            ` is-${skill.category}`
          }
        >
          <button
            type="button"
            className="image-skill-navigation__gallery-cover-trigger"
            aria-label={`选择${skill.title}`}
            title="选择 Skill"
            onClick={(event) => {
              event.stopPropagation();
              onSelectSkill(skill);
            }}
          >
            <ImageSkillCover skill={skill} size={28} />
          </button>
          {hasCoverPreview ? (
            <button
              type="button"
              className="image-skill-navigation__gallery-preview"
              aria-label={`查看${skill.title}成果预览`}
              title="查看大图"
              onClick={(event) => {
                event.stopPropagation();
                const thumbnailSource =
                  event.currentTarget.parentElement?.querySelector<HTMLImageElement>("img")
                    ?.dataset.coverSource;
                lastCoverTriggerRef.current = event.currentTarget;
                setCoverPreview({
                  title: skill.title,
                  ...(coverAssetId ? { assetId: coverAssetId } : {}),
                  ...(skill.coverImageDataUrl ? { source: skill.coverImageDataUrl } : {}),
                  thumbnailSource,
                });
              }}
            >
              <ZoomIn size={15} aria-hidden="true" />
            </button>
          ) : null}
          <span className="image-skill-navigation__gallery-badge">
            {skill.badge ?? galleryCategoryLabels[skill.category]}
          </span>
        </div>
        <div className="image-skill-navigation__gallery-copy">
          <button
            type="button"
            className="image-skill-navigation__gallery-select-copy"
            aria-current={selected ? "true" : undefined}
            onClick={(event) => {
              event.stopPropagation();
              onSelectSkill(skill);
            }}
          >
            <strong>{skill.title}</strong>
            <small>{skill.description}</small>
          </button>
          <div className="image-skill-navigation__gallery-meta">
            <span>{galleryCategoryLabels[skill.category]}</span>
            <span>{skill.defaultCount} 张</span>
          </div>
        </div>
        <button
          type="button"
          className={
            "image-skill-navigation__gallery-favorite" +
            (pinned ? " is-favorited" : "")
          }
          title={
            pinned
              ? "取消收藏"
              : pinDisabled
                ? `最多收藏 ${maxPinnedSkills} 个 Skill`
                : "收藏"
          }
          aria-label={
            pinned ? `取消收藏 ${skill.title}` : `收藏 ${skill.title}`
          }
          aria-pressed={pinned}
          disabled={pinDisabled}
          onClick={(event) => {
            event.stopPropagation();
            onTogglePinned(skill.id);
          }}
        >
          <Star size={14} fill={pinned ? "currentColor" : "none"} />
        </button>
      </article>
    );
  }

  function renderGallery() {
    return (
      <>
        <div className="image-skill-navigation__gallery-selection" aria-live="polite">
          <div>
            <small>当前选择</small>
            <strong>{freeSelected ? "自由生图" : selectedSkill.title}</strong>
            <span>
              {freeSelected
                ? "输入提示词并生成自定义画面"
                : selectedSkill.description}
            </span>
          </div>
          <div className="image-skill-navigation__gallery-selection-meta">
            <span>{freeSelected ? "通用" : galleryCategoryLabels[selectedSkill.category]}</span>
            <strong>{freeSelected ? "1 张" : `${selectedSkill.defaultCount} 张`}</strong>
          </div>
        </div>
        <div className="image-skill-navigation__gallery-grid">
          {showIdeaEntry ? (
            <div className="image-skill-navigation__gallery-free">
              {renderIdeaEntry()}
            </div>
          ) : null}
          {filteredSkills.map(renderGalleryCard)}
        </div>
        {!filteredSkills.length ? (
          <div className="image-skill-navigation__empty">没有符合条件的 Skill</div>
        ) : null}
      </>
    );
  }

  function closeCoverPreview() {
    setCoverPreview(undefined);
    window.requestAnimationFrame(() => lastCoverTriggerRef.current?.focus());
  }

  return (
    <>
      <aside className="image-skill-navigation" aria-label="运营 Skills">
        <header>
          <div>
            <Sparkles size={17} />
            <strong>{"\u8fd0\u8425 Skills"}</strong>
          </div>
          <div className="image-skill-navigation__header-actions">
            <span>
              {skills.length} {"\u4e2a\u53ef\u7528"}
            </span>
          </div>
        </header>

        <label className="image-skill-navigation__search">
          <Search size={15} aria-hidden="true" />
          <input
            type="search"
            value={query}
            placeholder="搜索 Skill"
            aria-label="搜索 Skill"
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>

        {renderOperationsSwitcher()}

        <div
          className="image-skill-navigation__views"
          role="tablist"
          aria-label="Skill 视图"
        >
          {(
            [
              ["all", "\u5168\u90e8", Grid2X2],
              ["pinned", "\u6536\u85cf", Star],
              ["recent", "\u6700\u8fd1", Clock3],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={view === id}
              className={view === id ? "is-active" : ""}
              onClick={() => setView(id)}
            >
              <Icon size={13} /> {label}
            </button>
          ))}
        </div>

        <div
          className="image-skill-navigation__gallery-filters"
          role="tablist"
          aria-label="成果类型"
        >
          {galleryCategories.map((category) => (
            <button
              key={category}
              type="button"
              role="tab"
              aria-selected={galleryCategory === category}
              className={galleryCategory === category ? "is-active" : ""}
              onClick={() => setGalleryCategory(category)}
            >
              {galleryCategoryLabels[category]}
            </button>
          ))}
        </div>

        <div className="image-skill-navigation__list" aria-label="Skill 列表">
          {renderGallery()}
        </div>

        <div className="image-skill-navigation__tip">
          <Info size={16} />
          <p>
            {
              "\u4e0a\u4f20\u5546\u54c1\u56fe\u540e\uff0cAI \u4f1a\u8bc6\u522b\u4e3b\u4f53\u3001\u5305\u88c5\u4e0e\u98ce\u683c\uff0c\u5e76\u4e3b\u52a8\u8be2\u95ee\u7f3a\u5931\u4fe1\u606f\u3002"
            }
          </p>
        </div>
      </aside>
      {coverPreview ? (
        <SkillCoverPreviewDialog
          preview={coverPreview}
          onClose={closeCoverPreview}
        />
      ) : null}
    </>
  );
}
