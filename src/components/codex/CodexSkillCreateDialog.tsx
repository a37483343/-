import { AlertTriangle, Check, FileText, Loader2, Sparkles, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type {
  CodexSkillCreateInput,
  CodexSkillCreatePreview,
  CodexSkillCreateResult,
} from '../../services/codexSidecar';

interface CodexSkillCreateDialogProps {
  open: boolean;
  initialInput?: CodexSkillCreateInput;
  onClose: () => void;
  onPreview: (input: CodexSkillCreateInput) => Promise<CodexSkillCreatePreview>;
  onCreate: (input: CodexSkillCreateInput) => Promise<CodexSkillCreateResult>;
}

type CreateStatus = 'idle' | 'previewing' | 'creating' | 'done' | 'error';

const DEFAULT_INSTRUCTIONS = [
  'Use this skill when the task matches the description above.',
  '',
  'Workflow:',
  '- Clarify any missing inputs before taking irreversible actions.',
  '- Prefer existing project patterns and local files over generic assumptions.',
  '- Validate the result before responding.',
].join('\n');

function cleanSingleLine(value: string) {
  return value.replace(/\s+/g, ' ').trim();
}

function normalizeInput(name: string, description: string, instructions: string): CodexSkillCreateInput {
  return {
    name: cleanSingleLine(name),
    description: cleanSingleLine(description),
    instructions: instructions.replace(/\r\n/g, '\n').trim(),
  };
}

function previewSkillMarkdown(input: CodexSkillCreateInput) {
  return [
    '---',
    `name: ${JSON.stringify(input.name || 'my-skill')}`,
    `description: ${JSON.stringify(input.description || 'Describe when this skill should be used.')}`,
    'metadata:',
    '  created_by: "ai-canvas"',
    '---',
    '',
    `# ${input.name || 'my-skill'}`,
    '',
    '## Purpose',
    '',
    input.description || 'Describe when this skill should be used.',
    '',
    '## Instructions',
    '',
    input.instructions || DEFAULT_INSTRUCTIONS,
  ].join('\n');
}

function resultMessage(status: CreateStatus, error?: string, preview?: CodexSkillCreatePreview) {
  if (status === 'done') {
    return '已创建并设为主 Skill';
  }
  if (error) {
    return error;
  }
  if (preview?.destination) {
    return preview.duplicate ? `同名目录已存在，将保存为 ${preview.slug}` : `将保存为 ${preview.slug}`;
  }
  return '保存到本机 Codex skills/canvas-created';
}

export function CodexSkillCreateDialog({
  open,
  initialInput,
  onClose,
  onPreview,
  onCreate,
}: CodexSkillCreateDialogProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [instructions, setInstructions] = useState(DEFAULT_INSTRUCTIONS);
  const [status, setStatus] = useState<CreateStatus>('idle');
  const [error, setError] = useState<string | undefined>();
  const [preview, setPreview] = useState<CodexSkillCreatePreview | undefined>();
  const nameRef = useRef<HTMLInputElement | null>(null);
  const creatingRef = useRef(false);

  const input = useMemo(
    () => normalizeInput(name, description, instructions),
    [description, instructions, name],
  );
  const markdownPreview = useMemo(() => previewSkillMarkdown(input), [input]);
  const canCreate = Boolean(input.name && input.description && input.instructions) && status !== 'creating';

  useEffect(() => {
    if (!open) {
      return;
    }
    setName(initialInput?.name ?? '');
    setDescription(initialInput?.description ?? '');
    setInstructions(initialInput?.instructions ?? DEFAULT_INSTRUCTIONS);
    setStatus('idle');
    setError(undefined);
    setPreview(undefined);
    window.setTimeout(() => nameRef.current?.focus(), 0);
  }, [initialInput, open]);

  useEffect(() => {
    creatingRef.current = status === 'creating';
  }, [status]);

  useEffect(() => {
    if (!open || !input.name || !input.description || !input.instructions) {
      return undefined;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (creatingRef.current) {
        return;
      }
      setStatus('previewing');
      void onPreview(input)
        .then((nextPreview) => {
          if (cancelled) return;
          setPreview(nextPreview);
          setStatus('idle');
          setError(nextPreview.ok ? undefined : nextPreview.error);
        })
        .catch((previewError) => {
          if (cancelled) return;
          setStatus('error');
          setError(previewError instanceof Error ? previewError.message : '预览 Skill 失败');
        });
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [input, onPreview, open]);

  useEffect(() => {
    if (!open) {
      return undefined;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && status !== 'creating') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, open, status]);

  async function handleSubmit() {
    if (!input.name) {
      setError('请输入 Skill 名称');
      return;
    }
    if (!input.description) {
      setError('请输入 Skill 描述');
      return;
    }
    if (!input.instructions) {
      setError('请输入 Skill 执行说明');
      return;
    }
    setStatus('creating');
    setError(undefined);
    try {
      const result = await onCreate(input);
      if (!result.ok) {
        throw new Error(result.error || '创建 Skill 失败');
      }
      setPreview(result);
      setStatus('done');
      window.setTimeout(onClose, 700);
    } catch (createError) {
      setStatus('error');
      setError(createError instanceof Error ? createError.message : '创建 Skill 失败');
    }
  }

  if (!open || typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <div
      className="codex-skill-create-overlay"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget && status !== 'creating') {
          onClose();
        }
      }}
    >
      <section className="codex-skill-create-dialog" onPointerDown={(event) => event.stopPropagation()}>
        <header>
          <span>
            <Sparkles size={15} />
            <strong>新建 Skill</strong>
          </span>
          <button type="button" disabled={status === 'creating'} onClick={onClose}>
            <X size={14} />
          </button>
        </header>

        <div className="codex-skill-create-body">
          <div className="codex-skill-create-form">
            <label>
              <span>名称</span>
              <input
                ref={nameRef}
                value={name}
                placeholder="例如：brand-research"
                onChange={(event) => setName(event.target.value)}
              />
            </label>
            <label>
              <span>描述</span>
              <input
                value={description}
                placeholder="什么时候应该使用这个 skill"
                onChange={(event) => setDescription(event.target.value)}
              />
            </label>
            <label>
              <span>执行说明</span>
              <textarea
                value={instructions}
                rows={9}
                placeholder="写清楚 Codex 使用这个 skill 时应该遵循的流程、规则和输出要求"
                onChange={(event) => setInstructions(event.target.value)}
              />
            </label>
          </div>

          <aside className="codex-skill-create-preview">
            <div>
              <span><FileText size={13} /> SKILL.md</span>
              {status === 'previewing' ? <Loader2 className="is-spinning" size={12} /> : null}
            </div>
            <pre>{markdownPreview}</pre>
          </aside>
        </div>

        <footer>
          <small className={status === 'error' ? 'is-error' : status === 'done' ? 'is-done' : ''}>
            {status === 'error' ? <AlertTriangle size={12} /> : status === 'done' ? <Check size={12} /> : null}
            {resultMessage(status, error, preview)}
          </small>
          <div>
            <button type="button" disabled={status === 'creating'} onClick={onClose}>取消</button>
            <button type="button" disabled={!canCreate} onClick={() => void handleSubmit()}>
              {status === 'creating' ? <Loader2 className="is-spinning" size={13} /> : <Sparkles size={13} />}
              创建并选中
            </button>
          </div>
        </footer>
      </section>
    </div>,
    document.body,
  );
}
