import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  ListPlus,
  LoaderCircle,
  Replace,
  Upload,
  X,
} from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type KeyboardEvent,
} from "react";
import { extractMarkdownRuleContent } from "../../canvas/imageSkills/imageSkillMarkdownImport";

export type MarkdownRuleImportMode = "replace" | "append";

interface MarkdownRuleImportDialogProps {
  open: boolean;
  currentContent: string;
  initialFile?: File;
  onClose: () => void;
  onApply: (
    content: string,
    mode: MarkdownRuleImportMode,
    fileName: string,
  ) => void | Promise<void>;
}

const MAX_MARKDOWN_BYTES = 2 * 1024 * 1024;

function isMarkdownFile(file: File) {
  return (
    file.name.toLocaleLowerCase().endsWith(".md") ||
    file.type === "text/markdown"
  );
}

export function MarkdownRuleImportDialog({
  open,
  currentContent,
  initialFile,
  onClose,
  onApply,
}: MarkdownRuleImportDialogProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const [fileName, setFileName] = useState("");
  const [content, setContent] = useState("");
  const [frontmatterRemoved, setFrontmatterRemoved] = useState(false);
  const [mode, setMode] = useState<MarkdownRuleImportMode>("replace");
  const [error, setError] = useState("");
  const [isReading, setIsReading] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  useEffect(() => {
    if (!open) return;
    const previousActiveElement = document.activeElement as HTMLElement | null;
    const frame = window.requestAnimationFrame(() => closeButtonRef.current?.focus());
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape" && !isApplying) onClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener("keydown", handleKeyDown);
      previousActiveElement?.focus();
    };
  }, [isApplying, onClose, open]);

  useEffect(() => {
    if (open) return;
    setFileName("");
    setContent("");
    setFrontmatterRemoved(false);
    setMode("replace");
    setError("");
    setIsReading(false);
    setIsApplying(false);
    setIsDragging(false);
  }, [open]);

  useEffect(() => {
    if (!open || !initialFile) return;
    void readMarkdownFile(initialFile);
  }, [initialFile, open]);

  async function readMarkdownFile(file: File) {
    setError("");
    setContent("");
    setFrontmatterRemoved(false);
    if (!isMarkdownFile(file)) {
      setError("请选择 .md 格式的 Markdown 文件。");
      return;
    }
    if (file.size > MAX_MARKDOWN_BYTES) {
      setError("Markdown 文件超过 2 MB，请精简后再导入。");
      return;
    }

    setIsReading(true);
    try {
      const extracted = extractMarkdownRuleContent(await file.text());
      if (!extracted.content) {
        throw new Error("文件中没有可写入的规则正文，请检查 Markdown 内容。");
      }
      setFileName(file.name);
      setContent(extracted.content);
      setFrontmatterRemoved(extracted.frontmatterRemoved);
      setMode("replace");
    } catch (readError) {
      setError(
        readError instanceof Error ? readError.message : "无法读取这个文件。",
      );
    } finally {
      setIsReading(false);
    }
  }

  function handleFileInput(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (file) void readMarkdownFile(file);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) void readMarkdownFile(file);
  }

  function handleDropZoneKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    inputRef.current?.click();
  }

  async function applyRuleContent() {
    if (!content || isApplying) return;
    setError("");
    setIsApplying(true);
    try {
      await onApply(content, mode, fileName || "规则.md");
      onClose();
    } catch (applyError) {
      setError(
        applyError instanceof Error
          ? applyError.message
          : "规则写入失败，请稍后重试。",
      );
    } finally {
      setIsApplying(false);
    }
  }

  if (!open) return null;

  const currentCharacterCount = currentContent.trim().length;
  const actionLabel = currentCharacterCount
    ? mode === "replace"
      ? "替换当前规则"
      : "追加到当前规则"
    : "填入当前规则";

  return (
    <div
      className="skill-dev-import-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !isApplying) onClose();
      }}
    >
      <section
        className="skill-dev-import-dialog skill-dev-rule-import-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="markdown-rule-import-title"
        data-testid="markdown-rule-import-dialog"
      >
        <header className="skill-dev-import-dialog__header">
          <div>
            <span>生成规则</span>
            <h2 id="markdown-rule-import-title">导入 Markdown 规则</h2>
            <p>写入当前 Skill 的系统生成指令，不创建新的 Skill。</p>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            aria-label="关闭导入窗口"
            title="关闭"
            disabled={isApplying}
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </header>

        <div className="skill-dev-import-dialog__body">
          <input
            ref={inputRef}
            data-testid="markdown-rule-import-input"
            type="file"
            accept="text/markdown,.md"
            hidden
            onChange={handleFileInput}
          />

          {!content ? (
            <div
              className={`skill-dev-import-dropzone${isDragging ? " is-dragging" : ""}`}
              role="button"
              tabIndex={0}
              aria-label="选择或拖入 Markdown 规则文件"
              onClick={() => inputRef.current?.click()}
              onKeyDown={handleDropZoneKeyDown}
              onDragEnter={(event) => {
                event.preventDefault();
                setIsDragging(true);
              }}
              onDragOver={(event) => event.preventDefault()}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
            >
              {isReading ? (
                <LoaderCircle className="skill-dev-spin" size={28} />
              ) : (
                <Upload size={28} />
              )}
              <strong>{isReading ? "正在读取" : "选择或拖入 .md 文件"}</strong>
              <small>无需 name 或 description 元数据，最大 2 MB</small>
            </div>
          ) : (
            <>
              <div className="skill-dev-import-file">
                <FileText size={19} />
                <div>
                  <strong>{fileName}</strong>
                  <span>
                    <CheckCircle2 size={13} />
                    已读取 {content.length.toLocaleString("zh-CN")} 字
                    {frontmatterRemoved ? " · 已移除头部元数据" : ""}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={isApplying}
                  onClick={() => inputRef.current?.click()}
                >
                  重新选择
                </button>
              </div>

              <fieldset className="skill-dev-rule-import-mode">
                <legend>导入方式</legend>
                <label className={mode === "replace" ? "is-selected" : ""}>
                  <input
                    type="radio"
                    name="markdown-rule-import-mode"
                    value="replace"
                    checked={mode === "replace"}
                    onChange={() => setMode("replace")}
                  />
                  <Replace size={17} />
                  <span>
                    <strong>替换当前规则</strong>
                    <small>使用文件正文完整替换系统生成指令</small>
                  </span>
                </label>
                <label className={mode === "append" ? "is-selected" : ""}>
                  <input
                    type="radio"
                    name="markdown-rule-import-mode"
                    value="append"
                    checked={mode === "append"}
                    onChange={() => setMode("append")}
                  />
                  <ListPlus size={17} />
                  <span>
                    <strong>追加到规则末尾</strong>
                    <small>保留现有内容，并以分隔线追加文件正文</small>
                  </span>
                </label>
              </fieldset>

              <label className="skill-dev-rule-import-preview">
                <span>规则内容预览</span>
                <textarea
                  readOnly
                  rows={9}
                  value={content}
                  aria-label="导入的 Markdown 规则内容预览"
                />
              </label>

              {currentCharacterCount && mode === "replace" ? (
                <div className="skill-dev-import-notice is-warning" role="status">
                  <AlertTriangle size={17} />
                  <div>
                    <strong>当前规则将被替换</strong>
                    <span>
                      现有 {currentCharacterCount.toLocaleString("zh-CN")} 字将被文件正文替换，确认前不会修改草稿。
                    </span>
                  </div>
                </div>
              ) : null}
            </>
          )}

          {error ? (
            <div className="skill-dev-import-notice is-error" role="alert">
              <AlertTriangle size={17} />
              <div>
                <strong>无法导入</strong>
                <span>{error}</span>
              </div>
            </div>
          ) : null}
        </div>

        <footer className="skill-dev-import-dialog__footer">
          <span>只修改系统生成指令，当前 Skill 仍保持草稿状态</span>
          <div>
            <button
              type="button"
              className="skill-dev-secondary-action"
              disabled={isApplying}
              onClick={onClose}
            >
              取消
            </button>
            <button
              data-testid="markdown-rule-import-confirm"
              type="button"
              className="skill-dev-primary-action"
              disabled={!content || isApplying}
              aria-busy={isApplying}
              onClick={() => void applyRuleContent()}
            >
              {isApplying ? (
                <LoaderCircle className="skill-dev-spin" size={15} />
              ) : (
                <CheckCircle2 size={15} />
              )}
              {isApplying ? "正在写入" : actionLabel}
            </button>
          </div>
        </footer>
      </section>
    </div>
  );
}
