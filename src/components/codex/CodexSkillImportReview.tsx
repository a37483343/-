import { Check, Loader2, ShieldAlert, Upload, X } from 'lucide-react';
import type { CodexSkillImportFile, CodexSkillImportPreview } from '../../services/codexSidecar';

interface CodexSkillImportReviewProps {
  files: CodexSkillImportFile[];
  preview?: CodexSkillImportPreview;
  status: 'previewing' | 'ready' | 'installing' | 'error';
  error?: string;
  onInstall: () => void;
  onClose: () => void;
}

export function CodexSkillImportReview({
  files,
  preview,
  status,
  error,
  onInstall,
  onClose,
}: CodexSkillImportReviewProps) {
  return (
    <section className={`codex-skill-import-review is-${status}`}>
      <header>
        <span><Upload size={14} /> Skill 导入</span>
        <button type="button" title="关闭" onClick={onClose}><X size={13} /></button>
      </header>
      {status === 'previewing' ? (
        <div className="codex-skill-import-review__body">
          <Loader2 className="is-spinning" size={16} />
          <span>正在读取 SKILL.md</span>
        </div>
      ) : null}
      {status === 'error' ? (
        <div className="codex-skill-import-review__body is-error">
          <ShieldAlert size={16} />
          <span>{error || preview?.error || '无法导入 skill'}</span>
        </div>
      ) : null}
      {preview && status !== 'previewing' && status !== 'error' ? (
        <>
          <div className="codex-skill-import-review__body">
            <Check size={16} />
            <span>
              <strong>{preview.name}</strong>
              <small>{preview.description || `${preview.fileCount || files.length} 个文件`}</small>
            </span>
          </div>
          {preview.warnings?.length ? (
            <div className="codex-skill-import-review__warnings">
              {preview.warnings.map((warning) => <small key={warning}>{warning}</small>)}
            </div>
          ) : null}
          <footer>
            <small>{preview.duplicate ? '将覆盖同名导入 skill' : '安装到本机 Codex skills/canvas-imports'}</small>
            <button type="button" disabled={status === 'installing'} onClick={onInstall}>
              {status === 'installing' ? <Loader2 className="is-spinning" size={13} /> : <Upload size={13} />}
              安装并选择
            </button>
          </footer>
        </>
      ) : null}
    </section>
  );
}
