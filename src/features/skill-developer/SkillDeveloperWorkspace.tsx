import {
  ArrowLeft,
  BadgeCheck,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileJson,
  FileText,
  FlaskConical,
  Layers3,
  LoaderCircle,
  PackageCheck,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from "react";
import { MAX_IMAGE_GENERATION_COUNT } from "../../canvas/imageGenerationLimits";
import {
  IMAGE_SKILLS,
  IMAGE_SKILL_PLATFORMS,
  isRetiredSystemImageSkillId,
  normalizeImageSkillPlatform,
  type ImageSkillCategory,
  type ImageSkillDefinition,
} from "../../canvas/imageSkills/imageSkillRegistry";
import {
  createLocalImageSkillDurably,
  createLocalImageSkillOverride,
  createPublishedImageSkillPackage,
  deleteLocalImageSkill,
  getLocalImageSkillRecords,
  hasUnpublishedImageSkillChanges,
  importPublishedImageSkillPackage,
  isImageSkillAuthoringUsingIndexedDb,
  publishLocalImageSkillDurably,
  refreshWebsitePublishedImageSkills,
  saveLocalImageSkillDraftDurably,
  setBundledImageSkillHidden,
  unpublishLocalImageSkill,
  upsertLocalImageSkillFromPublishedDefinitionDurably,
  useLocalImageSkillRecords,
} from "../../canvas/imageSkills/imageSkillAuthoringStore";
import { extractMarkdownImageSkillsFromZip } from "../../canvas/imageSkills/imageSkillMarkdownImport";
import { ImageSkillIcon } from "../../components/canvas/image-skill/ImageSkillLauncher";
import { ToastViewport } from "../../components/ToastViewport";
import { VideoSkillDeveloperWorkspace } from "./VideoSkillDeveloperWorkspace";
import {
  MarkdownRuleImportDialog,
  type MarkdownRuleImportMode,
} from "./MarkdownRuleImportDialog";
import { useToastStore } from "../../store/toastStore";
import {
  createAssetId,
  ensureImageAssetPreview,
  fileToDataUrl,
  getImageAssetThumbnail,
  saveImageAsset,
  withImageDimensions,
} from "../../utils/assetRepository";
import { businessRequest, putBusiness } from "../business/businessApi";
import "../../styles/theme/05b-skill-developer.css";

type SkillSelection =
  | { kind: "local"; id: string }
  | { kind: "website"; id: string }
  | { kind: "bundled"; id: string };
type SkillFilter = "all" | "draft" | "published";
type SaveState = "idle" | "saving" | "saved" | "error";

interface WebsiteImageSkillSummary {
  id: string;
  title: string;
  version: number;
  active: boolean;
  publishedAt: string;
  updatedAt: string;
  definition: ImageSkillDefinition;
}

interface SkillDeveloperWorkspaceProps {
  canOpenOperations: boolean;
  onBack: () => void;
  onOpenOperations: () => void;
  embedded?: boolean;
}

const categoryOptions: Array<{
  value: ImageSkillCategory;
  label: string;
}> = [
  { value: "ecommerce", label: "电商" },
  { value: "social", label: "社媒" },
  { value: "brand", label: "品牌" },
  { value: "creative", label: "创意与处理" },
  { value: "general", label: "通用 Skill" },
];

const iconOptions: Array<{
  value: ImageSkillDefinition["icon"];
  label: string;
}> = [
  { value: "scene", label: "商品场景" },
  { value: "square", label: "规范主图" },
  { value: "cover", label: "社媒封面" },
  { value: "variants", label: "系列变体" },
  { value: "resize", label: "尺寸适配" },
  { value: "detail", label: "详情页" },
  { value: "brand", label: "品牌视觉" },
  { value: "creative", label: "创意生成" },
  { value: "conversation", label: "对话改图" },
  { value: "diagnosis", label: "Prompt 诊断" },
  { value: "skill", label: "通用 Skill" },
];

const aspectRatioOptions: ImageSkillDefinition["defaultAspectRatio"][] = [
  "auto",
  "1:1",
  "2:3",
  "3:4",
  "4:3",
  "16:9",
  "9:16",
];

const imageSizeOptions: ImageSkillDefinition["defaultImageSize"][] = [
  "1K",
  "2K",
  "4K",
];

function formatSkillTime(timestamp?: number) {
  if (!timestamp) return "尚未发布";
  return new Date(timestamp).toLocaleString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatWebsiteSkillTime(timestamp?: string) {
  if (!timestamp) return "随网站提供";
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return "随网站提供";
  return date.toLocaleString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function WebsiteSkillThumbnail({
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
        if (!disposed) {
          setSource(
            asset?.thumbnailDataUrl
            ?? asset?.previewDataUrl
            ?? asset?.dataUrl
            ?? skill.coverImageDataUrl,
          );
        }
      })
      .catch(() => {
        if (!disposed) setSource(skill.coverImageDataUrl);
      });
    return () => {
      disposed = true;
    };
  }, [skill.coverAssetId, skill.coverImageDataUrl, skill.version]);

  return source ? (
    <img
      src={source}
      alt=""
      style={{
        width: "100%",
        height: "100%",
        objectFit: "cover",
        borderRadius: "inherit",
      }}
    />
  ) : (
    <ImageSkillIcon skill={skill} size={size} />
  );
}

function definitionMatchesSearch(
  definition: ImageSkillDefinition,
  query: string,
) {
  if (!query) return true;
  return `${definition.title} ${definition.description} ${definition.categoryLabel}`
    .toLocaleLowerCase()
    .includes(query);
}

function downloadJson(value: unknown, fileName: string) {
  const blob = new Blob([JSON.stringify(value, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function SkillDeveloperWorkspace({
  canOpenOperations,
  onBack,
  onOpenOperations,
  embedded = false,
}: SkillDeveloperWorkspaceProps) {
  const [skillDomain, setSkillDomain] = useState<'image' | 'video'>('image');
  const records = useLocalImageSkillRecords();
  const pushToast = useToastStore((state) => state.pushToast);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);
  const [selection, setSelection] = useState<SkillSelection>(() => {
    const firstEditableRecord = records.find(
      (record) =>
        !record.bundledVisibilityOnly &&
        !isRetiredSystemImageSkillId(record.id),
    );
    return firstEditableRecord
      ? { kind: "local", id: firstEditableRecord.id }
      : { kind: "bundled", id: IMAGE_SKILLS[0].id };
  });
  const [draft, setDraft] = useState<ImageSkillDefinition>();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<SkillFilter>("all");
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [isCreating, setIsCreating] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [isMarkdownImportOpen, setIsMarkdownImportOpen] = useState(false);
  const [markdownImportFile, setMarkdownImportFile] = useState<File>();
  const [isRuleDragActive, setIsRuleDragActive] = useState(false);
  const [lastRuleImport, setLastRuleImport] = useState<{
    skillId: string;
    previousContent: string;
    fileName: string;
  }>();
  const [coverPreview, setCoverPreview] = useState<string>();
  const [isCoverUploading, setIsCoverUploading] = useState(false);
  const [websiteSkillSummaries, setWebsiteSkillSummaries] = useState<WebsiteImageSkillSummary[]>([]);
  const [websiteSyncingId, setWebsiteSyncingId] = useState<string>();
  const websiteSkillDefinitions = useMemo(
    () =>
      websiteSkillSummaries.flatMap((skill) =>
        skill.definition ? [skill.definition] : [],
      ),
    [websiteSkillSummaries],
  );

  const selectedRecord =
    selection.kind === "local"
      ? records.find((record) => record.id === selection.id)
      : undefined;
  const selectedWebsiteSummary =
    selection.kind === "website"
      ? websiteSkillSummaries.find((skill) => skill.id === selection.id)
      : undefined;
  const selectedWebsiteDefinition = selectedWebsiteSummary?.definition;
  const selectedWebsiteLocalRecord = selectedWebsiteDefinition
    ? records.find(
        (record) =>
          record.id === selectedWebsiteDefinition.id &&
          !record.bundledVisibilityOnly,
      )
    : undefined;
  const selectedBundledSkill =
    selection.kind === "bundled"
      ? IMAGE_SKILLS.find((skill) => skill.id === selection.id)
      : undefined;
  const selectedBundledOverride = selectedBundledSkill
    ? records.find(
        (record) =>
          record.id === selectedBundledSkill.id &&
          record.overridesBundled &&
          !record.bundledVisibilityOnly,
      )
    : undefined;
  const selectedBundledHidden = Boolean(
    selectedBundledSkill &&
      records.find((record) => record.id === selectedBundledSkill.id)
        ?.hiddenBundled,
  );
  const selectedSyncedWebsiteSkill = selectedRecord?.published
    ? websiteSkillSummaries.find((skill) => skill.id === selectedRecord.published?.id && skill.active)
    : undefined;
  const readOnly = selection.kind !== "local";
  const query = search.trim().toLocaleLowerCase();

  const filteredLocalRecords = useMemo(
    () =>
      records.filter(
        (record) =>
          !record.bundledVisibilityOnly &&
          !isRetiredSystemImageSkillId(record.id) &&
          definitionMatchesSearch(record.draft, query) &&
          (filter === "all" ||
            (filter === "published" && Boolean(record.published)) ||
            (filter === "draft" &&
              (!record.published || hasUnpublishedImageSkillChanges(record)))),
      ),
    [filter, query, records],
  );

  const filteredBundledSkills = useMemo(
    () => IMAGE_SKILLS.filter((skill) => definitionMatchesSearch(skill, query)),
    [query],
  );

  const filteredWebsiteSkills = useMemo(
    () =>
      websiteSkillDefinitions.filter((skill) =>
        definitionMatchesSearch(skill, query),
      ),
    [query, websiteSkillDefinitions],
  );

  useEffect(() => {
    void loadWebsiteSkillSummaries();
  }, []);

  useEffect(() => {
    if (selection.kind === "local") return;
    if (records.some((record) => !record.bundledVisibilityOnly && !isRetiredSystemImageSkillId(record.id))) {
      return;
    }
    const firstWebsite = websiteSkillSummaries.find((skill) => skill.active && skill.definition);
    if (firstWebsite && selection.kind === "bundled") {
      setSelection({ kind: "website", id: firstWebsite.id });
    }
  }, [records, selection.kind, websiteSkillSummaries]);

  useEffect(() => {
    const definition =
      selection.kind === "local"
        ? getLocalImageSkillRecords().find(
            (record) => record.id === selection.id,
          )?.draft
        : selection.kind === "website"
          ? websiteSkillDefinitions.find((skill) => skill.id === selection.id)
          : IMAGE_SKILLS.find((skill) => skill.id === selection.id);
    setDraft(definition ? { ...definition } : undefined);
    setSaveState("idle");
    setLastRuleImport(undefined);
  }, [selection.id, selection.kind, websiteSkillDefinitions]);

  useEffect(() => {
    let disposed = false;
    void resolveCoverSource(draft).then((source) => {
      if (!disposed) setCoverPreview(source);
    });
    return () => {
      disposed = true;
    };
  }, [draft?.coverAssetId, draft?.coverImageDataUrl]);

  useEffect(() => {
    if (selection.kind !== "local" || !draft) return;
    const record = getLocalImageSkillRecords().find(
      (item) => item.id === selection.id,
    );
    if (!record || JSON.stringify(record.draft) === JSON.stringify(draft))
      return;

    setSaveState("saving");
    const handle = window.setTimeout(() => {
      void saveLocalImageSkillDraftDurably(selection.id, draft).then((saved) => {
        setSaveState(saved ? "saved" : "error");
        if (!saved) {
          pushToast({
            tone: "error",
            title: "Skill 草稿保存失败",
            detail: "本地存储与扩展存储均不可用，请检查浏览器站点存储权限后重试。",
          });
        }
      });
    }, 450);
    return () => window.clearTimeout(handle);
  }, [draft, selection.id, selection.kind]);

  function patchDraft(patch: Partial<ImageSkillDefinition>) {
    if (readOnly) return;
    setDraft((current) => (current ? { ...current, ...patch } : current));
  }

  async function resolveCoverSource(definition?: ImageSkillDefinition) {
    if (!definition) return undefined;
    if (definition.coverImageDataUrl) return definition.coverImageDataUrl;
    if (!definition.coverAssetId) return undefined;
    const asset = await getImageAssetThumbnail(definition.coverAssetId).catch(() => undefined);
    return asset?.thumbnailDataUrl ?? asset?.previewDataUrl ?? asset?.dataUrl ?? definition.coverImageDataUrl;
  }

  async function uploadSkillCover(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || readOnly) return;
    if (!file.type.startsWith("image/")) {
      pushToast({
        tone: "error",
        title: "\u8bf7\u9009\u62e9\u56fe\u7247\u6587\u4ef6",
      });
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      pushToast({
        tone: "error",
        title: "\u5c01\u9762\u56fe\u4e0d\u80fd\u8d85\u8fc7 10 MB",
      });
      return;
    }

    setIsCoverUploading(true);
    try {
      const dataUrl = await fileToDataUrl(file);
      const asset = await ensureImageAssetPreview(
        await withImageDimensions({
          id: createAssetId("skill-cover"),
          name: file.name,
          mimeType: file.type,
          dataUrl,
          createdAt: new Date().toISOString(),
        }),
      );
      await saveImageAsset(asset);
      patchDraft({
        coverAssetId: asset.id,
        coverImageDataUrl:
          asset.thumbnailDataUrl ?? asset.previewDataUrl ?? asset.dataUrl,
      });
      pushToast({
        tone: "success",
        title: "\u5c01\u9762\u56fe\u5df2\u66f4\u65b0",
      });
    } catch (error) {
      pushToast({
        tone: "error",
        title: "\u5c01\u9762\u4e0a\u4f20\u5931\u8d25",
        detail: error instanceof Error ? error.message : undefined,
      });
    } finally {
      setIsCoverUploading(false);
    }
  }

  function removeSkillCover() {
    if (readOnly || !draft?.coverAssetId) return;
    patchDraft({ coverAssetId: undefined, coverImageDataUrl: undefined });
    setCoverPreview(undefined);
  }

  async function createNewSkill(seed: Partial<ImageSkillDefinition> = {}) {
    if (isCreating) return;
    setIsCreating(true);
    try {
      const record = await createLocalImageSkillDurably(seed);
      setSearch("");
      setFilter("all");
      setSelection({ kind: "local", id: record.id });
      pushToast({
        tone: "success",
        title: "已创建 Skill 草稿",
        detail: "内容会自动保存在当前浏览器。",
      });
    } catch (error) {
      pushToast({
        tone: "error",
        title: "新建 Skill 失败",
        detail:
          error instanceof Error
            ? error.message
            : "浏览器存储不可用，请稍后重试。",
      });
    } finally {
      setIsCreating(false);
    }
  }

  function duplicateSelectedSkill() {
    const source = draft ?? selectedBundledSkill;
    if (!source) return;
    void createNewSkill({
      ...source,
      title: `${source.title} 副本`,
      shortTitle: source.shortTitle.slice(0, 12),
      version: 1,
      badge: undefined,
    });
  }

  function editBundledSkill() {
    if (!selectedBundledSkill) return;
    const existing = records.find(
      (record) =>
        record.id === selectedBundledSkill.id && record.overridesBundled,
    );
    if (existing) {
      setSelection({ kind: "local", id: existing.id });
      return;
    }

    const record = createLocalImageSkillOverride(selectedBundledSkill);
    setSelection({ kind: "local", id: record.id });
    pushToast({
      tone: "success",
      title: "已创建系统 Skill 的本地覆盖",
      detail: "修改会保存为草稿，发布后才会替换运营端版本。",
    });
  }

  async function editWebsiteSkill() {
    if (!selectedWebsiteDefinition) return;
    if (selectedWebsiteLocalRecord) {
      setSelection({ kind: "local", id: selectedWebsiteLocalRecord.id });
      return;
    }
    const created = await upsertLocalImageSkillFromPublishedDefinitionDurably(
      selectedWebsiteDefinition,
    );
    if (!created) {
      pushToast({
        tone: "error",
        title: "创建本地草稿失败",
        detail: "无法把网站 Skill 回写到浏览器存储，请稍后重试。",
      });
      return;
    }
    setSelection({ kind: "local", id: created.id });
    pushToast({
      tone: "success",
      title: "已创建本地草稿",
      detail: "现在可以继续修改网站 Skill，再发布并同步覆盖线上版本。",
    });
  }

  function toggleSelectedBundledVisibility() {
    if (!selectedBundledSkill) return;
    const nextHidden = !selectedBundledHidden;
    setBundledImageSkillHidden(selectedBundledSkill, nextHidden);
    pushToast({
      tone: "success",
      title: nextHidden ? "已从运营端隐藏 Skill" : "已恢复到运营端",
      detail: nextHidden
        ? "配置仍保留在系统内置列表，可随时重新开启。"
        : "运营人员现在可以再次使用这个系统内置 Skill。",
    });
  }

  async function saveNow() {
    if (selection.kind !== "local" || !draft) return;
    const saved = await saveLocalImageSkillDraftDurably(selection.id, draft);
    if (!saved) {
      setSaveState("error");
      pushToast({
        tone: "error",
        title: "草稿保存失败",
        detail: "本地存储与扩展存储均不可用，请检查浏览器站点存储权限后重试。",
      });
      return;
    }
    setSaveState("saved");
    pushToast({
      tone: "success",
      title: "草稿已保存",
      detail: isImageSkillAuthoringUsingIndexedDb()
        ? "浏览器本地空间不足，已自动保存到扩展存储。"
        : undefined,
    });
  }

  async function publishNow() {
    if (selection.kind !== "local" || !draft) return;
    const saved = await saveLocalImageSkillDraftDurably(selection.id, draft);
    if (!saved) {
      setSaveState("error");
      pushToast({
        tone: "error",
        title: "发布失败，草稿未写入",
        detail: "本地存储与扩展存储均不可用，当前 Skill 没有被标记为已发布。",
      });
      return;
    }
    const record = await publishLocalImageSkillDurably(selection.id);
    if (!record) {
      setSaveState("error");
      pushToast({
        tone: "error",
        title: "发布失败",
        detail: "发布状态没有成功写入浏览器存储，请释放站点存储后重试。",
      });
      return;
    }
    setDraft({ ...record.draft });
    setSaveState("saved");
    pushToast({
      tone: "success",
      title:
        record.published?.version === 1
          ? "Skill 已发布"
          : `Skill v${record.published?.version} 已发布`,
      detail: isImageSkillAuthoringUsingIndexedDb()
        ? "本地空间不足，已自动切换到扩展存储；运营生图工作台可以直接使用这个版本。"
        : "运营生图工作台现在可以直接使用这个版本。",
    });
  }

  async function loadWebsiteSkillSummaries() {
    try {
      const response = await businessRequest<{ skills: WebsiteImageSkillSummary[] }>('/api/admin/image-skills');
      setWebsiteSkillSummaries(response.skills);
    } catch {
      setWebsiteSkillSummaries([]);
    }
  }

  async function syncWebsiteNow() {
    const published = selectedRecord?.published;
    if (!published) {
      pushToast({
        tone: "info",
        title: "请先发布 Skill",
        detail: "只有已发布到运营工作台的快照才能同步到网站。",
      });
      return;
    }
    if (draftDiffersFromPublished) {
      pushToast({
        tone: "info",
        title: "请先发布新版本",
        detail: "当前草稿还没有发布，先发布后再同步到网站，避免线上仍是旧规则。",
      });
      return;
    }
    setWebsiteSyncingId(published.id);
    try {
      const coverImageDataUrl = await resolveCoverSource(draft ?? published);
      const response = await putBusiness<{ skill: WebsiteImageSkillSummary }>(
        `/api/admin/image-skills/${encodeURIComponent(published.id)}`,
        {
          skill: {
            ...published,
            ...(coverImageDataUrl ? { coverImageDataUrl } : {}),
          } as unknown as Record<string, unknown>,
        },
      );
      setWebsiteSkillSummaries((current) => [
        response.skill,
        ...current.filter((skill) => skill.id !== response.skill.id),
      ]);
      await refreshWebsitePublishedImageSkills();
      pushToast({
        tone: "success",
        title: "已同步到网站与部署包",
        detail: `客户运营工作台将读取“${published.title}” v${published.version}；重新部署后线上会自动导入。`,
      });
    } catch (error) {
      pushToast({
        tone: "error",
        title: "同步到网站失败",
        detail: error instanceof Error ? error.message : "请稍后重试。",
      });
    } finally {
      setWebsiteSyncingId(undefined);
    }
  }

  function unpublishNow() {
    if (selection.kind !== "local" || !selectedRecord?.published) return;
    if (
      !window.confirm(
        `确认下架“${selectedRecord.draft.title}”吗？运营工作台将不再展示这个 Skill。`,
      )
    )
      return;
    unpublishLocalImageSkill(selection.id);
    pushToast({
      tone: "info",
      title: "Skill 已下架",
      detail: "草稿仍保留在开发台。",
    });
  }

  function deleteNow() {
    if (selection.kind !== "local" || !selectedRecord) return;
    const restoringBundled = Boolean(selectedRecord.overridesBundled);
    const confirmation = restoringBundled
      ? `确认恢复“${selectedRecord.draft.title}”的系统默认版本吗？本地草稿和已发布覆盖都会删除。`
      : `确认删除“${selectedRecord.draft.title}”吗？这个操作无法撤销。`;
    if (!window.confirm(confirmation)) return;
    const remaining = records.filter(
      (record) =>
        record.id !== selection.id &&
        !record.bundledVisibilityOnly &&
        !isRetiredSystemImageSkillId(record.id),
    );
    deleteLocalImageSkill(selection.id);
    setSelection(
      restoringBundled
        ? { kind: "bundled", id: selectedRecord.id }
        : remaining[0]
          ? { kind: "local", id: remaining[0].id }
          : { kind: "bundled", id: IMAGE_SKILLS[0].id },
    );
    pushToast({
      tone: "success",
      title: restoringBundled ? "已恢复系统默认版本" : "Skill 草稿已删除",
    });
  }

  function exportPublishedSkills() {
    const skillPackage = createPublishedImageSkillPackage();
    if (!skillPackage.skills.length) {
      pushToast({
        tone: "info",
        title: "还没有本地已发布 Skill",
        detail: "发布后即可导出 Skill 包。",
      });
      return;
    }
    downloadJson(
      skillPackage,
      `canvas-image-skills-${new Date().toISOString().slice(0, 10)}.json`,
    );
    pushToast({
      tone: "success",
      title: "Skill 包已导出",
      detail: `${skillPackage.skills.length} 个已发布 Skill`,
    });
  }

  async function importSkillPackage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    setIsImporting(true);
    try {
      const lowerName = file.name.toLocaleLowerCase();
      if (lowerName.endsWith(".zip")) {
        const result = await extractMarkdownImageSkillsFromZip(
          await file.arrayBuffer(),
        );
        const importedRecords = [];
        for (const skill of result.skills) {
          importedRecords.push(
            await createLocalImageSkillDurably(skill.definition),
          );
        }
        setSearch("");
        setFilter("all");
        setSelection({ kind: "local", id: importedRecords[0].id });
        pushToast({
          tone: "success",
          title: "ZIP Skill 包已识别",
          detail: `${importedRecords.length} 个 Skill 已作为草稿导入${result.skippedMarkdownFiles ? `，跳过 ${result.skippedMarkdownFiles} 个说明文件` : ""}。`,
        });
        return;
      }

      const imported = importPublishedImageSkillPackage(
        JSON.parse(await file.text()),
        new Set(IMAGE_SKILLS.map((skill) => skill.id)),
      );
      setSearch("");
      setFilter("all");
      setSelection({ kind: "local", id: imported[0].id });
      pushToast({
        tone: "success",
        title: "Skill 包已导入",
        detail: `${imported.length} 个 Skill 已发布`,
      });
    } catch (error) {
      pushToast({
        tone: "error",
        title: "Skill 包导入失败",
        detail: error instanceof Error ? error.message : "无法读取这个文件。",
      });
    } finally {
      setIsImporting(false);
    }
  }

  function openMarkdownRuleImport(file?: File) {
    if (readOnly || !draft) return;
    setMarkdownImportFile(file);
    setIsMarkdownImportOpen(true);
  }

  function closeMarkdownRuleImport() {
    setIsMarkdownImportOpen(false);
    setMarkdownImportFile(undefined);
    setIsRuleDragActive(false);
  }

  async function applyMarkdownRule(
    content: string,
    mode: MarkdownRuleImportMode,
    fileName: string,
  ) {
    if (readOnly || !draft) {
      throw new Error("当前 Skill 为只读状态，请先创建本地覆盖。");
    }
    const importedContent = content.trim();
    const previousContent = draft.instruction;
    const nextContent =
      mode === "append" && previousContent.trim()
        ? `${previousContent.trimEnd()}\n\n---\n\n${importedContent}`
        : importedContent;
    patchDraft({ instruction: nextContent });
    setLastRuleImport({
      skillId: draft.id,
      previousContent,
      fileName,
    });
    pushToast({
      tone: "success",
      title: mode === "append" ? "规则内容已追加" : "规则内容已替换",
      detail: `${fileName} 已写入系统生成指令，当前仍为草稿。`,
    });
  }

  function dropMarkdownRule(event: DragEvent<HTMLDivElement>) {
    if (readOnly || !draft) return;
    event.preventDefault();
    setIsRuleDragActive(false);
    const file = event.dataTransfer.files?.[0];
    if (file) openMarkdownRuleImport(file);
  }

  function undoMarkdownRuleImport() {
    if (!draft || lastRuleImport?.skillId !== draft.id) return;
    patchDraft({ instruction: lastRuleImport.previousContent });
    pushToast({
      tone: "info",
      title: "已撤销规则导入",
      detail: `${lastRuleImport.fileName} 带来的修改已恢复。`,
    });
    setLastRuleImport(undefined);
  }

  const checklist = draft
    ? [
        {
          label: "名称和用途清晰",
          ready:
            draft.title.trim().length >= 2 &&
            draft.description.trim().length >= 8,
        },
        {
          label: "生成规则已填写",
          ready: draft.instruction.trim().length >= 20,
        },
        {
          label: "运营输入提示完整",
          ready:
            draft.briefLabel.trim().length >= 2 &&
            draft.briefPlaceholder.trim().length >= 6,
        },
        {
          label: "默认输出参数有效",
          ready: draft.defaultOutput === "none" || draft.defaultCount >= 1,
        },
      ]
    : [];
  const publishReady = checklist.every((item) => item.ready);
  const draftDiffersFromPublished = Boolean(
    draft &&
    selectedRecord?.published &&
    JSON.stringify(draft) !== JSON.stringify(selectedRecord.published),
  );
  const publishDisabled =
    !publishReady ||
    Boolean(selectedRecord?.published && !draftDiffersFromPublished);
  const websiteSyncing = Boolean(selectedRecord?.published && websiteSyncingId === selectedRecord.published.id);
  const localPublishedHasCover = Boolean(
    selectedRecord?.published?.coverAssetId
      || selectedRecord?.published?.coverImageDataUrl,
  );
  const websiteHasPortableCover = Boolean(
    selectedSyncedWebsiteSkill?.definition?.coverImageDataUrl,
  );
  const websiteCoverNeedsSync = localPublishedHasCover && !websiteHasPortableCover;
  const websiteSynced = Boolean(
    selectedRecord?.published &&
    selectedSyncedWebsiteSkill?.version === selectedRecord.published.version &&
    !websiteCoverNeedsSync,
  );
  const websiteSyncDisabled = !selectedRecord?.published || draftDiffersFromPublished || websiteSyncing || websiteSynced;
  const websiteSyncLabel = websiteSyncing
    ? "同步中..."
    : websiteSynced
      ? "已同步网站/部署包"
      : websiteCoverNeedsSync
        ? "补同步封面"
        : selectedSyncedWebsiteSkill
          ? "同步更新到网站/部署包"
          : "同步到网站/部署包";

  // The video view must be selected after all image-Skill hooks run. An early
  // return here used to change the Hook order during the click, so React
  // discarded the view update and the button appeared unresponsive.
  if (skillDomain === 'video') {
    return <VideoSkillDeveloperWorkspace embedded={embedded} onBack={() => setSkillDomain('image')} />;
  }

  return (
    <main
      className={
        "skill-dev-shell" + (embedded ? " skill-dev-shell--embedded" : "")
      }
      data-testid="skill-developer-workspace"
    >
      <input
        ref={importInputRef}
        data-testid="import-skill-package-input"
        type="file"
        accept="application/zip,application/x-zip-compressed,application/json,.zip,.json"
        hidden
        onChange={(event) => void importSkillPackage(event)}
      />
      <header className="skill-dev-header">
        <div className="skill-dev-header__identity">
          <button
            type="button"
            className="skill-dev-icon-button"
            aria-label={embedded ? "返回后台概览" : "返回项目工作台"}
            title={embedded ? "返回后台概览" : "返回项目工作台"}
            onClick={onBack}
          >
            <ArrowLeft size={19} />
          </button>
          <span className="skill-dev-header__mark" aria-hidden="true">
            <FlaskConical size={21} />
          </span>
          <div>
            <h1>{embedded ? "Skill 管理" : "Skill 开发台"}</h1>
            <p>
              {embedded
                ? "管理运营端可见的已发布 Skill、封面和分组"
                : "创建、测试并发布运营可直接使用的生图 Skill"}
            </p>
          </div>
          <span className="skill-dev-local-badge">
            <ShieldCheck size={13} />
            {embedded ? "管理员配置" : "仅本地开发环境"}
          </span>
        </div>
        <div className="skill-dev-header__actions">
          <div className="skill-dev-kind-tabs" role="tablist" aria-label="Skill 类型">
            <button type="button" role="tab" aria-selected className="is-active">图片 Skill</button>
            <button type="button" role="tab" aria-selected={false} onClick={() => setSkillDomain('video')}>视频 Skill</button>
          </div>
          <button
            data-testid="import-skill-package"
            type="button"
            disabled={isImporting}
            aria-busy={isImporting}
            title="导入 ZIP 或已导出的 JSON Skill 包"
            onClick={() => importInputRef.current?.click()}
          >
            {isImporting ? (
              <LoaderCircle className="skill-dev-spin" size={15} />
            ) : (
              <Upload size={15} />
            )}
            {isImporting ? "正在识别" : "导入 Skill 包"}
          </button>
          <button type="button" onClick={exportPublishedSkills}>
            <Download size={15} />
            导出已发布
          </button>
          {!embedded ? (
            <button
              type="button"
              className="skill-dev-test-button"
              disabled={!canOpenOperations}
              title={
                canOpenOperations
                  ? "进入运营生图验证已发布 Skill"
                  : "请先创建或选择一个项目"
              }
              onClick={onOpenOperations}
            >
              <Eye size={15} />
              进入运营测试
            </button>
          ) : null}
        </div>
      </header>

      <div className="skill-dev-layout">
        <aside className="skill-dev-library" aria-label="Skill 列表">
          <div className="skill-dev-library__heading">
            <div>
              <strong>本地 Skill</strong>
              <small>
                {records.filter((record) => !record.bundledVisibilityOnly && !isRetiredSystemImageSkillId(record.id)).length} 个草稿 ·{" "}
                {records.filter((record) => !record.bundledVisibilityOnly && !isRetiredSystemImageSkillId(record.id) && record.published).length} 个已发布
              </small>
            </div>
            <button
              type="button"
              aria-label="新建 Skill"
              aria-busy={isCreating}
              disabled={isCreating}
              title="新建 Skill"
              onClick={() => void createNewSkill()}
            >
              {isCreating ? (
                <LoaderCircle className="skill-dev-spin" size={18} />
              ) : (
                <Plus size={18} />
              )}
            </button>
          </div>
          <label className="skill-dev-search">
            <Search size={15} />
            <input
              aria-label="搜索 Skill"
              value={search}
              placeholder="搜索名称或用途"
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
          <div
            className="skill-dev-filters"
            role="group"
            aria-label="Skill 状态筛选"
          >
            {(
              [
                ["all", "全部"],
                ["draft", "待发布"],
                ["published", "已发布"],
              ] as Array<[SkillFilter, string]>
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                className={filter === value ? "is-active" : ""}
                aria-pressed={filter === value}
                onClick={() => setFilter(value)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="skill-dev-list" data-testid="local-skill-list">
            {filteredLocalRecords.map((record) => {
              const selected =
                selection.kind === "local" && selection.id === record.id;
              const changed = hasUnpublishedImageSkillChanges(record);
              return (
                <button
                  key={record.id}
                  type="button"
                  className={selected ? "is-selected" : ""}
                  onClick={() => setSelection({ kind: "local", id: record.id })}
                >
                  <span className="skill-dev-list__icon">
                    <ImageSkillIcon skill={record.draft} size={17} />
                  </span>
                  <span className="skill-dev-list__copy">
                    <strong>{record.draft.title}</strong>
                    <small>{record.draft.description}</small>
                  </span>
                  <span
                    className={`skill-dev-status ${record.overridesBundled ? "is-override" : record.published && !changed ? "is-published" : "is-draft"}`}
                  >
                    {record.overridesBundled
                      ? record.published
                        ? changed
                          ? "覆盖有修改"
                          : "已覆盖"
                        : "覆盖草稿"
                      : record.published
                        ? changed
                          ? "有修改"
                          : "已发布"
                        : "草稿"}
                  </span>
                </button>
              );
            })}
            {!filteredLocalRecords.length ? (
              <div className="skill-dev-list__empty">
                <FileJson size={22} />
                <strong>没有匹配的本地 Skill</strong>
                <button
                  type="button"
                  disabled={isCreating}
                  onClick={() => void createNewSkill()}
                >
                  新建第一个 Skill
                </button>
              </div>
            ) : null}
          </div>

          <div className="skill-dev-library__subheading">
            <span>网站已发布</span>
            <em>服务端同步 · 可回写本地草稿 · {filteredWebsiteSkills.length} 个</em>
          </div>
          <div className="skill-dev-list skill-dev-list--website">
            {filteredWebsiteSkills.map((skill) => {
              const summary = websiteSkillSummaries.find((item) => item.id === skill.id);
              const localRecord = records.find(
                (record) => record.id === skill.id && !record.bundledVisibilityOnly,
              );
              const selected =
                selection.kind === "website" && selection.id === skill.id;
              return (
                <button
                  key={skill.id}
                  type="button"
                  className={selected ? "is-selected" : ""}
                  onClick={() => setSelection({ kind: "website", id: skill.id })}
                >
                  <span className="skill-dev-list__icon">
                    <WebsiteSkillThumbnail skill={skill} size={17} />
                  </span>
                  <span className="skill-dev-list__copy">
                    <strong>{skill.title}</strong>
                    <small>{skill.description ?? "已同步到网站的 Skill 定义。"}</small>
                  </span>
                  <span className={`skill-dev-status ${summary?.active ? "is-published" : "is-draft"}`}>
                    {localRecord ? "本地可编辑" : summary?.active ? `网站 v${summary.version}` : "网站未启用"}
                  </span>
                </button>
              );
            })}
            {!filteredWebsiteSkills.length ? (
              <div className="skill-dev-list__empty">
                <FileJson size={22} />
                <strong>没有匹配的网站 Skill</strong>
                <small>先在后台把 Skill 同步到网站，或者检查接口返回是否包含 definition。</small>
              </div>
            ) : null}
          </div>

          <div className="skill-dev-library__subheading">
            <span>系统内置</span>
            <em>原版只读 · 可本地覆盖</em>
          </div>
          <div className="skill-dev-list skill-dev-list--bundled">
            {filteredBundledSkills.map((skill) => {
              const override = records.find(
                (record) => record.id === skill.id && record.overridesBundled,
              );
              const hidden = Boolean(override?.hiddenBundled);
              return (
                <button
                  key={skill.id}
                  type="button"
                  className={
                    selection.kind === "bundled" && selection.id === skill.id
                      ? "is-selected"
                      : ""
                  }
                  onClick={() =>
                    setSelection({ kind: "bundled", id: skill.id })
                  }
                >
                  <span className="skill-dev-list__icon">
                    <ImageSkillIcon skill={skill} size={17} />
                  </span>
                  <span className="skill-dev-list__copy">
                    <strong>{skill.title}</strong>
                    <small>{skill.description}</small>
                  </span>
                  <span
                    className={`skill-dev-status ${hidden ? "is-hidden" : override && !override.bundledVisibilityOnly ? "is-override" : "is-system"}`}
                  >
                    {hidden
                      ? "已隐藏"
                      : override && !override.bundledVisibilityOnly
                      ? override.published
                        ? "已覆盖"
                        : "覆盖草稿"
                      : "系统"}
                  </span>
                </button>
              );
            })}
          </div>
        </aside>

        <section className="skill-dev-editor" aria-label="Skill 编辑器">
          {draft ? (
            <>
              <header className="skill-dev-editor__header">
                <div>
                  <span className="skill-dev-editor__eyebrow">
                    {selection.kind === "website"
                      ? "网站已发布 Skill"
                      : readOnly
                        ? "系统内置 Skill"
                        : selectedRecord?.overridesBundled
                          ? `系统覆盖 · ${draft.id}`
                          : `本地 Skill · ${draft.id}`}
                  </span>
                  <h2>{draft.title}</h2>
                  <p>
                    {selection.kind === "website"
                      ? "这是服务端同步过来的已发布 Skill。创建本地草稿后可以修改，再发布并同步覆盖线上版本。"
                      : readOnly
                        ? "系统原版保持只读。创建本地覆盖后可以修改，发布后替换运营端版本。"
                        : selectedRecord?.overridesBundled
                          ? "这是可编辑的本地覆盖。发布后替换运营端版本，恢复系统默认会删除该覆盖。"
                          : "修改会自动保存为草稿，发布前不会影响运营使用中的版本。"}
                  </p>
                </div>
                <div className="skill-dev-editor__meta">
                  {readOnly ? (
                    <span>
                      <ShieldCheck size={13} />
                      {selection.kind === "website" ? "网站已发布" : "系统原版"}
                    </span>
                  ) : (
                    <span aria-live="polite">
                      {saveState === "saving" ? (
                        <Sparkles size={13} />
                      ) : (
                        <Check size={13} />
                      )}
                      {saveState === "saving"
                        ? "保存中"
                        : saveState === "saved"
                          ? "草稿已保存"
                          : saveState === "error"
                            ? "保存失败"
                            : "自动保存"}
                    </span>
                  )}
                  {readOnly ? (
                    <button
                      data-testid="edit-bundled-skill"
                      type="button"
                      onClick={editBundledSkill}
                    >
                      <Pencil size={14} />
                      {selectedBundledOverride
                        ? "编辑本地覆盖"
                        : "创建本地覆盖"}
                    </button>
                  ) : null}
                  <button type="button" onClick={duplicateSelectedSkill}>
                    <Copy size={14} />
                    复制为新 Skill
                  </button>
                </div>
              </header>

              <div className="skill-dev-form">
                <section className="skill-dev-form-section">
                  <div className="skill-dev-form-section__title">
                    <span>1</span>
                    <div>
                      <h3>基础信息</h3>
                      <p>这些内容会直接展示给运营人员。</p>
                    </div>
                  </div>
                  <div className="skill-dev-fields skill-dev-fields--two">
                    <label>
                      <span>Skill 名称</span>
                      <input
                        disabled={readOnly}
                        maxLength={48}
                        value={draft.title}
                        onChange={(event) =>
                          patchDraft({ title: event.target.value })
                        }
                      />
                    </label>
                    <label>
                      <span>短名称</span>
                      <input
                        disabled={readOnly}
                        maxLength={12}
                        value={draft.shortTitle}
                        onChange={(event) =>
                          patchDraft({ shortTitle: event.target.value })
                        }
                      />
                    </label>
                    <label className="skill-dev-field--wide">
                      <span>用途说明</span>
                      <input
                        disabled={readOnly}
                        maxLength={120}
                        value={draft.description}
                        onChange={(event) =>
                          patchDraft({ description: event.target.value })
                        }
                      />
                    </label>
                    <label>
                      <span>分类</span>
                      <select
                        disabled={readOnly}
                        value={draft.category}
                        onChange={(event) => {
                          const category = event.target
                            .value as ImageSkillCategory;
                          patchDraft({
                            category,
                            categoryLabel:
                              categoryOptions.find(
                                (option) => option.value === category,
                              )?.label ?? "创意",
                          });
                        }}
                      >
                        {categoryOptions.map((option) => (
                          <option value={option.value} key={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      <span>图标</span>
                      <select
                        disabled={readOnly}
                        value={draft.icon}
                        onChange={(event) =>
                          patchDraft({
                            icon: event.target
                              .value as ImageSkillDefinition["icon"],
                          })
                        }
                      >
                        {iconOptions.map((option) => (
                          <option value={option.value} key={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="skill-dev-field--wide">
                      <span>分类显示名</span>
                      <input
                        disabled={readOnly}
                        maxLength={16}
                        value={draft.categoryLabel}
                        onChange={(event) =>
                          patchDraft({ categoryLabel: event.target.value })
                        }
                      />
                    </label>
                    <label className="skill-dev-field--wide">
                      <span>角标（可选）</span>
                      <input
                        disabled={readOnly}
                        maxLength={12}
                        value={draft.badge ?? ""}
                        placeholder="例如：推荐、高频、新"
                        onChange={(event) =>
                          patchDraft({ badge: event.target.value || undefined })
                        }
                      />
                    </label>
                  </div>
                  <div className="skill-dev-cover-field">
                    <div className="skill-dev-cover-field__preview">
                      {coverPreview ? (
                        <img
                          src={coverPreview}
                          alt={draft.title + "\u5c01\u9762"}
                        />
                      ) : (
                        <ImageSkillIcon skill={draft} size={22} />
                      )}
                    </div>
                    <div>
                      <strong>Skill 封面</strong>
                      <small>
                        用于运营侧的 Skill 列表与大图预览。以 1:1
                        方形显示，超出部分居中裁切。支持 JPG、PNG、WebP，不超过
                        10 MB。
                      </small>
                      <div className="skill-dev-cover-field__actions">
                        <input
                          ref={coverInputRef}
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={uploadSkillCover}
                        />
                        <button
                          type="button"
                          disabled={readOnly || isCoverUploading}
                          onClick={() => coverInputRef.current?.click()}
                        >
                          {isCoverUploading ? (
                            <LoaderCircle
                              className="skill-dev-spin"
                              size={14}
                            />
                          ) : (
                            <Upload size={14} />
                          )}
                          {coverPreview
                            ? "\u66ff\u6362\u5c01\u9762"
                            : "\u4e0a\u4f20\u5c01\u9762"}
                        </button>
                        {draft.coverAssetId ? (
                          <button
                            type="button"
                            disabled={readOnly}
                            onClick={removeSkillCover}
                          >
                            <Trash2 size={14} />
                            \u79fb\u9664
                          </button>
                        ) : null}
                      </div>
                    </div>
                  </div>
                </section>

                <section className="skill-dev-form-section">
                  <div className="skill-dev-form-section__title">
                    <span>2</span>
                    <div>
                      <h3>生成规则</h3>
                      <p>定义模型必须执行的目标、保留项与禁止项。</p>
                    </div>
                  </div>
                  <div className="skill-dev-rule-field">
                    <div className="skill-dev-rule-field__header">
                      <label htmlFor={`skill-rule-${draft.id}`}>系统生成指令</label>
                      <span className="skill-dev-rule-field__actions">
                        {lastRuleImport?.skillId === draft.id ? (
                          <button
                            type="button"
                            onClick={undoMarkdownRuleImport}
                          >
                            <RotateCcw size={14} />
                            撤销导入
                          </button>
                        ) : null}
                        <button
                          data-testid="import-markdown-rule"
                          type="button"
                          disabled={readOnly}
                          title={
                            readOnly
                              ? "请先创建本地覆盖"
                              : "将 Markdown 文件写入系统生成指令"
                          }
                          onClick={() => openMarkdownRuleImport()}
                        >
                          <FileText size={14} />
                          导入 Markdown
                        </button>
                      </span>
                    </div>
                    <div
                      className={`skill-dev-rule-drop-target${isRuleDragActive ? " is-dragging" : ""}`}
                      onDragEnter={(event) => {
                        if (readOnly || !event.dataTransfer.types.includes("Files"))
                          return;
                        event.preventDefault();
                        setIsRuleDragActive(true);
                      }}
                      onDragOver={(event) => {
                        if (readOnly) return;
                        event.preventDefault();
                        event.dataTransfer.dropEffect = "copy";
                      }}
                      onDragLeave={(event) => {
                        const nextTarget = event.relatedTarget;
                        if (
                          !(nextTarget instanceof Node) ||
                          !event.currentTarget.contains(nextTarget)
                        ) {
                          setIsRuleDragActive(false);
                        }
                      }}
                      onDrop={dropMarkdownRule}
                    >
                      <textarea
                        id={`skill-rule-${draft.id}`}
                        disabled={readOnly}
                        rows={9}
                        value={draft.instruction}
                        onChange={(event) => {
                          setLastRuleImport(undefined);
                          patchDraft({ instruction: event.target.value });
                        }}
                      />
                      {isRuleDragActive ? (
                        <span className="skill-dev-rule-drop-target__overlay">
                          <Upload size={20} />
                          松开后选择替换或追加
                        </span>
                      ) : null}
                    </div>
                    <small>
                      支持输入或拖入 Markdown · 建议明确主体一致性、构图目标和禁止内容
                    </small>
                  </div>
                </section>

                <section className="skill-dev-form-section">
                  <div className="skill-dev-form-section__title">
                    <span>3</span>
                    <div>
                      <h3>运营输入</h3>
                      <p>控制工作台中运营人员看到的任务填写区域。</p>
                    </div>
                  </div>
                  <div className="skill-dev-fields skill-dev-fields--two">
                    <label>
                      <span>输入项名称</span>
                      <input
                        disabled={readOnly}
                        maxLength={24}
                        value={draft.briefLabel}
                        onChange={(event) =>
                          patchDraft({ briefLabel: event.target.value })
                        }
                      />
                    </label>
                    <label>
                      <span>是否推荐参考图</span>
                      <select
                        disabled={readOnly}
                        value={draft.referenceRecommended ? "yes" : "no"}
                        onChange={(event) =>
                          patchDraft({
                            referenceRecommended: event.target.value === "yes",
                          })
                        }
                      >
                        <option value="yes">推荐上传</option>
                        <option value="no">无需强制</option>
                      </select>
                    </label>
                    <label className="skill-dev-field--wide">
                      <span>填写提示</span>
                      <textarea
                        disabled={readOnly}
                        rows={3}
                        maxLength={180}
                        value={draft.briefPlaceholder}
                        onChange={(event) =>
                          patchDraft({ briefPlaceholder: event.target.value })
                        }
                      />
                    </label>
                  </div>
                </section>

                <section className="skill-dev-form-section">
                  <div className="skill-dev-form-section__title">
                    <span>4</span>
                    <div>
                      <h3>默认输出</h3>
                      <p>
                        运营进入 Skill
                        后自动带出的推荐参数，仍可在工作台内调整。
                      </p>
                    </div>
                  </div>
                  <label className="skill-dev-output-mode">
                    <span>默认输出模式</span>
                    <select
                      disabled={readOnly}
                      value={draft.defaultOutput ?? "image"}
                      onChange={(event) =>
                        patchDraft({
                          defaultOutput: event.target
                            .value as ImageSkillDefinition["defaultOutput"],
                        })
                      }
                    >
                      <option value="image">生成图片</option>
                      <option value="none">无（不绑定默认参数）</option>
                    </select>
                  </label>
                  {draft.defaultOutput === "none" ? (
                    <p className="skill-dev-output-none-hint">
                      这个 Skill
                      不预设投放平台或生图规格，运营端会沿用当前任务设置。
                    </p>
                  ) : (
                    <div className="skill-dev-fields skill-dev-fields--three">
                      <label>
                        <span>投放平台</span>
                        <select
                          disabled={readOnly}
                          value={normalizeImageSkillPlatform(draft.defaultPlatform)}
                          onChange={(event) =>
                            patchDraft({ defaultPlatform: event.target.value })
                          }
                        >
                          {IMAGE_SKILL_PLATFORMS.map((option) => (
                            <option value={option.id} key={option.id}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        <span>画面比例</span>
                        <select
                          disabled={readOnly}
                          value={draft.defaultAspectRatio}
                          onChange={(event) =>
                            patchDraft({
                              defaultAspectRatio: event.target
                                .value as ImageSkillDefinition["defaultAspectRatio"],
                            })
                          }
                        >
                          {aspectRatioOptions.map((option) => (
                            <option value={option} key={option}>
                              {option === "auto" ? "自动" : option}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        <span>清晰度</span>
                        <select
                          disabled={readOnly}
                          value={draft.defaultImageSize}
                          onChange={(event) =>
                            patchDraft({
                              defaultImageSize: event.target
                                .value as ImageSkillDefinition["defaultImageSize"],
                            })
                          }
                        >
                          {imageSizeOptions.map((option) => (
                            <option value={option} key={option}>
                              {option}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        <span>生成数量</span>
                        <input
                          type="number"
                          inputMode="numeric"
                          min="1"
                          max={MAX_IMAGE_GENERATION_COUNT}
                          step="1"
                          disabled={readOnly}
                          value={draft.defaultCount}
                          onChange={(event) =>
                            patchDraft({
                              defaultCount: Math.min(
                                MAX_IMAGE_GENERATION_COUNT,
                                Math.max(1, Math.round(Number(event.target.value) || 1)),
                              ),
                            })
                          }
                        />
                      </label>
                    </div>
                  )}
                </section>
              </div>
            </>
          ) : (
            <div className="skill-dev-editor__empty">
              <Layers3 size={28} />
              <h2>选择或创建一个 Skill</h2>
            </div>
          )}
        </section>

        <aside className="skill-dev-publish" aria-label="预览与发布">
          {draft ? (
            <>
              <div className="skill-dev-publish__heading">
                <div>
                  <strong>运营侧预览</strong>
                  <small>用户只会看到发布版本</small>
                </div>
                <Eye size={17} />
              </div>
              <article className="skill-dev-preview-card">
                {coverPreview ? (
                  <img src={coverPreview} alt="" />
                ) : (
                  <span>
                    <ImageSkillIcon skill={draft} size={22} />
                  </span>
                )}
                <div>
                  <strong>{draft.title || "未命名技能"}</strong>
                  <p>{draft.description || "填写 Skill 用途说明"}</p>
                  <small>
                    {draft.categoryLabel}
                    {draft.badge ? ` · ${draft.badge}` : ""}
                  </small>
                </div>
              </article>

              <div className="skill-dev-preview-config">
                <span>
                  <PackageCheck size={15} />
                  默认任务配置
                </span>
                {draft.defaultOutput === "none" ? (
                  <p className="skill-dev-preview-config__none">
                    无默认输出 · 运营端沿用当前任务设置
                  </p>
                ) : (
                  <dl>
                    <div>
                      <dt>平台</dt>
                      <dd>
                        {IMAGE_SKILL_PLATFORMS.find(
                          (option) => option.id === normalizeImageSkillPlatform(draft.defaultPlatform),
                        )?.label ?? '无'}
                      </dd>
                    </div>
                    <div>
                      <dt>输出</dt>
                      <dd>
                        {draft.defaultAspectRatio === "auto" ? "自动" : draft.defaultAspectRatio} · {draft.defaultImageSize} ·{" "}
                        {draft.defaultCount} 张
                      </dd>
                    </div>
                  </dl>
                )}
              </div>

              <div className="skill-dev-checklist">
                <strong>
                  <BadgeCheck size={15} />
                  发布检查
                </strong>
                {checklist.map((item) => (
                  <p className={item.ready ? "is-ready" : ""} key={item.label}>
                    {item.ready ? <CheckCircle2 size={14} /> : <span />}
                    {item.label}
                  </p>
                ))}
              </div>

              <div className="skill-dev-version">
                <div>
                  <span>当前发布版本</span>
                  <strong>
                    {selectedRecord?.published
                      ? `v${selectedRecord.published.version}`
                      : selection.kind === "website"
                        ? `网站 v${draft.version}`
                        : readOnly
                        ? `系统 v${draft.version}`
                        : "未发布"}
                  </strong>
                </div>
                <div>
                  <span>最近发布时间</span>
                  <strong>
                    {selection.kind === "website"
                      ? formatWebsiteSkillTime(selectedWebsiteSummary?.publishedAt ?? selectedWebsiteSummary?.updatedAt)
                      : readOnly
                        ? "随应用提供"
                      : formatSkillTime(selectedRecord?.publishedAt)}
                  </strong>
                </div>
                {!readOnly ? (
                  <div>
                    <span>网站同步状态</span>
                    <strong>
                      {selectedRecord?.published
                        ? websiteSynced
                          ? `已同步 v${selectedRecord.published.version}`
                          : selectedSyncedWebsiteSkill
                            ? `网站仍为 v${selectedSyncedWebsiteSkill.version}`
                            : "未同步网站"
                        : "未发布"}
                    </strong>
                  </div>
                ) : null}
              </div>

              {readOnly ? (
                selection.kind === "website" ? (
                  <>
                    <div className="skill-dev-bundled-visibility">
                      <div>
                        <Eye size={16} />
                        <span>
                          <strong>网站已发布</strong>
                          <small>
                            {selectedWebsiteSummary
                              ? `v${selectedWebsiteSummary.version} · ${formatWebsiteSkillTime(selectedWebsiteSummary.updatedAt)}`
                              : "来自服务端的已发布 Skill"}
                          </small>
                        </span>
                      </div>
                    </div>
                    <button
                      className="skill-dev-primary-action"
                      type="button"
                      onClick={() => void editWebsiteSkill()}
                    >
                      <Pencil size={16} />
                      {selectedWebsiteLocalRecord ? "编辑本地草稿" : "创建本地草稿"}
                    </button>
                    <button
                      className="skill-dev-secondary-action"
                      type="button"
                      onClick={duplicateSelectedSkill}
                    >
                      <Copy size={15} />
                      复制为独立 Skill
                    </button>
                  </>
                ) : (
                  <>
                    <div className="skill-dev-bundled-visibility">
                      <div>
                        {selectedBundledHidden ? (
                          <EyeOff size={16} />
                        ) : (
                          <Eye size={16} />
                        )}
                        <span>
                          <strong>运营端显示</strong>
                          <small>
                            {selectedBundledHidden
                              ? "当前已从运营工作台移除"
                              : "关闭后运营人员将无法看到或使用"}
                          </small>
                        </span>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={!selectedBundledHidden}
                        aria-label={`${selectedBundledHidden ? "恢复" : "从运营端隐藏"} ${draft.title}`}
                        onClick={toggleSelectedBundledVisibility}
                      >
                        <span aria-hidden="true" />
                      </button>
                    </div>
                    <button
                      className="skill-dev-primary-action"
                      data-testid="create-bundled-override"
                      type="button"
                      onClick={editBundledSkill}
                    >
                      <Pencil size={16} />
                      {selectedBundledOverride ? "编辑本地覆盖" : "创建本地覆盖"}
                    </button>
                    <button
                      className="skill-dev-secondary-action"
                      type="button"
                      onClick={duplicateSelectedSkill}
                    >
                      <Copy size={15} />
                      复制为独立 Skill
                    </button>
                  </>
                )
              ) : (
                <>
                  <button
                    className="skill-dev-primary-action"
                    data-testid="publish-local-skill"
                    type="button"
                    disabled={publishDisabled}
                    onClick={publishNow}
                  >
                    <PackageCheck size={16} />
                    {selectedRecord?.published
                      ? draftDiffersFromPublished
                        ? "发布新版本"
                        : "已发布最新版本"
                      : "发布到运营工作台"}
                  </button>
                  <button
                    className="skill-dev-secondary-action"
                    type="button"
                    onClick={saveNow}
                  >
                    <Check size={15} />
                    保存草稿
                  </button>
                  {selectedRecord?.published ? (
                    <button
                      className="skill-dev-secondary-action"
                      type="button"
                      disabled={websiteSyncDisabled}
                      onClick={() => void syncWebsiteNow()}
                      title={
                        draftDiffersFromPublished
                          ? "请先发布新版本，再同步到网站"
                          : websiteSynced
                            ? "网站和部署包已经是当前版本"
                            : "将当前已发布快照同步到网站服务器，并写入部署包 seed"
                      }
                    >
                      {websiteSyncing ? <LoaderCircle className="is-spinning" size={15} /> : <Upload size={15} />}
                      {websiteSyncLabel}
                    </button>
                  ) : null}
                  {selectedRecord?.published ? (
                    <button
                      className="skill-dev-secondary-action"
                      type="button"
                      onClick={unpublishNow}
                    >
                      下架当前版本
                    </button>
                  ) : null}
                  <button
                    className={`skill-dev-delete-action ${selectedRecord?.overridesBundled ? "is-restore" : ""}`}
                    type="button"
                    onClick={deleteNow}
                  >
                    {selectedRecord?.overridesBundled ? (
                      <RotateCcw size={14} />
                    ) : (
                      <Trash2 size={14} />
                    )}
                    {selectedRecord?.overridesBundled
                      ? "恢复系统默认"
                      : "删除本地 Skill"}
                  </button>
                </>
              )}

              <p className="skill-dev-publish__note">
                <ShieldCheck size={14} />
                发布只更新本地运营侧快照；同步到网站/部署包后，客户站会读取服务器 Skill，重新部署会自动导入 seed。
              </p>
            </>
          ) : null}
        </aside>
      </div>
      <MarkdownRuleImportDialog
        open={isMarkdownImportOpen}
        currentContent={draft?.instruction ?? ""}
        initialFile={markdownImportFile}
        onClose={closeMarkdownRuleImport}
        onApply={applyMarkdownRule}
      />
      <ToastViewport />
    </main>
  );
}
