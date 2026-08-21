import {
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  CircleAlert,
  ClipboardCheck,
  Copy,
  LayoutDashboard,
  ListChecks,
  LoaderCircle,
  RotateCcw,
  Settings2,
  Sparkles,
  WandSparkles,
  Workflow,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useManagedTextProviderRuntime } from '../../providers';
import { useBusinessAuth } from '../business/BusinessAuthContext';
import { callLLM, type ProviderConfig } from '../../services/llm';
import type {
  CanvasNodeData,
  CanvasPromptDiagnosticIssue,
  CanvasPromptDiagnosticSeverity,
  CanvasPromptDiagnosticState,
} from '../../types';

const DEFAULT_CHECKS = [
  '画面逻辑',
  '主体一致性',
  '商品保真',
  '平台适配',
  '镜头可执行',
  '文案安全区',
];

const PLATFORM_MANAGED_TEXT_PROVIDER_ID = 'platform-managed-text';

function textProviderRuntimeModel(provider: ProviderConfig | undefined) {
  return provider?.runtimeModel?.trim() || provider?.model.trim() || '';
}

interface DiagnosticSelectOption {
  id: string;
  label: string;
  group?: string;
}

const PLATFORM_OPTIONS: DiagnosticSelectOption[] = [
  { id: 'xiaohongshu', label: '小红书', group: '国内平台' },
  { id: 'taobao', label: '淘宝 / 天猫', group: '国内平台' },
  { id: 'douyin', label: '抖音商城', group: '国内平台' },
  { id: 'jd', label: '京东', group: '国内平台' },
  { id: 'pinduoduo', label: '拼多多', group: '国内平台' },
  { id: 'wechat-channels', label: '微信视频号', group: '国内平台' },
  { id: 'amazon', label: 'Amazon', group: '海外平台' },
  { id: 'tiktok-shop', label: 'TikTok Shop', group: '海外平台' },
  { id: 'shopify', label: 'Shopify 独立站', group: '海外平台' },
  { id: 'instagram', label: 'Instagram', group: '海外平台' },
  { id: 'facebook-ads', label: 'Facebook / Meta Ads', group: '海外平台' },
  { id: 'shopee', label: 'Shopee', group: '海外平台' },
  { id: 'lazada', label: 'Lazada', group: '海外平台' },
  { id: 'etsy', label: 'Etsy', group: '海外平台' },
];

const NEXT_TASK_OPTIONS = [
  { id: 'product-scene', label: '商品场景图' },
  { id: 'conversation-edit', label: '对话改图' },
  { id: 'social-cover', label: '社媒封面' },
];

function isDiagnosticTextProviderReady(provider: ProviderConfig | undefined) {
  if (!provider?.baseUrl.trim() || !provider.apiKey.trim()) return false;
  if (provider.id !== PLATFORM_MANAGED_TEXT_PROVIDER_ID) return true;
  return provider.status === 'success'
    && Boolean(provider.model.trim())
    && Boolean(textProviderRuntimeModel(provider));
}

interface DiagnosticSelectProps {
  id: string;
  label: string;
  value: string;
  options: DiagnosticSelectOption[];
  onChange: (value: string) => void;
}

function DiagnosticSelect({ id, label, value, options, onChange }: DiagnosticSelectProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const selected = options.find((option) => option.id === value) ?? options[0];
  const groups = useMemo(() => {
    const result = new Map<string, DiagnosticSelectOption[]>();
    options.forEach((option) => {
      const group = option.group ?? '';
      result.set(group, [...(result.get(group) ?? []), option]);
    });
    return [...result.entries()];
  }, [options]);

  useEffect(() => {
    if (!open) return undefined;
    const closeOnPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', closeOnPointerDown);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnPointerDown);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open]);

  return (
    <div className="prompt-diagnostic-select-field">
      <span id={`${id}-label`}>{label}</span>
      <div ref={rootRef} className={`prompt-diagnostic-select ${open ? 'is-open' : ''}`}>
        <button
          id={id}
          className="prompt-diagnostic-select__trigger"
          type="button"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-labelledby={`${id}-label ${id}`}
          onClick={() => setOpen((current) => !current)}
        >
          <span>{selected?.label ?? value}</span>
          <ChevronDown size={14} aria-hidden="true" />
        </button>
        {open ? (
          <div className="prompt-diagnostic-select__menu" role="listbox" aria-labelledby={`${id}-label`}>
            {groups.map(([group, groupOptions]) => (
              <div className="prompt-diagnostic-select__group" key={group || 'default'}>
                {group ? <small>{group}</small> : null}
                {groupOptions.map((option) => {
                  const isSelected = option.id === value;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onClick={() => {
                        onChange(option.id);
                        setOpen(false);
                      }}
                    >
                      <span>{option.label}</span>
                      {isSelected ? <Check size={13} aria-hidden="true" /> : null}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}

interface DiagnosticResult {
  score: number;
  summary: string;
  issues: CanvasPromptDiagnosticIssue[];
  optimizedPrompt: string;
}

interface PromptDiagnosticWorkspaceProps {
  node: CanvasNodeData;
  projectName?: string;
  initialPrompt?: string;
  onOpenImageSkill: (skillId?: string, prompt?: string) => void;
  onOpenWorkspace: () => void;
  onOpenCanvas: () => void;
  onPatchNode: (id: string, patch: Partial<CanvasNodeData>) => void;
  onApplyPrompt: (prompt: string, skillId: string) => void;
}

function normalizeSeverity(value: unknown): CanvasPromptDiagnosticSeverity {
  return value === 'high' || value === 'low' ? value : 'medium';
}

function extractJsonObject(content: string) {
  const fenced = content.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1]?.trim();
  const source = fenced || content.trim();
  const start = source.indexOf('{');
  const end = source.lastIndexOf('}');
  return start >= 0 && end > start ? source.slice(start, end + 1) : source;
}

function parseDiagnosticResult(content: string): DiagnosticResult {
  try {
    const parsed = JSON.parse(extractJsonObject(content)) as Record<string, unknown>;
    const rawIssues = Array.isArray(parsed.issues) ? parsed.issues : [];
    const issues = rawIssues.slice(0, 6).map((item, index) => {
      const issue = item && typeof item === 'object' ? item as Record<string, unknown> : {};
      return {
        id: `diagnostic-issue-${Date.now()}-${index}`,
        severity: normalizeSeverity(issue.severity),
        title: String(issue.title || `问题 ${index + 1}`),
        detail: String(issue.detail || '当前 Prompt 的约束描述不够明确。'),
        suggestion: String(issue.suggestion || '补充清晰、可执行的画面约束。'),
      };
    });
    const scoreValue = Number(parsed.score);
    const optimizedPrompt = String(parsed.optimizedPrompt || parsed.optimized_prompt || '').trim();
    if (!optimizedPrompt) throw new Error('Missing optimized prompt');
    return {
      score: Number.isFinite(scoreValue) ? Math.max(0, Math.min(100, Math.round(scoreValue))) : 75,
      summary: String(parsed.summary || '已完成 Prompt 诊断与优化。'),
      issues,
      optimizedPrompt,
    };
  } catch {
    return {
      score: 70,
      summary: '模型已返回优化内容，但未提供完整结构化评分。',
      issues: [{
        id: `diagnostic-issue-${Date.now()}`,
        severity: 'medium',
        title: '结构化信息不足',
        detail: '本次模型响应未完整区分问题位置与修改动作。',
        suggestion: '可以再次诊断，或直接采用下方模型给出的优化版本。',
      }],
      optimizedPrompt: content.trim(),
    };
  }
}

function stateToResult(state?: CanvasPromptDiagnosticState): DiagnosticResult | undefined {
  if (state?.status !== 'success' || !state.optimizedPrompt) return undefined;
  return {
    score: state.score ?? 75,
    summary: state.issues?.length ? `发现 ${state.issues.length} 项可优化内容。` : 'Prompt 可以直接执行。',
    issues: state.issues ?? [],
    optimizedPrompt: state.optimizedPrompt,
  };
}

export function PromptDiagnosticWorkspace({
  node,
  projectName,
  initialPrompt,
  onOpenImageSkill,
  onOpenWorkspace,
  onOpenCanvas,
  onPatchNode,
  onApplyPrompt,
}: PromptDiagnosticWorkspaceProps) {
  const { user } = useBusinessAuth();
  const isAdmin = user?.role === 'admin';
  const { textProviders } = useManagedTextProviderRuntime();
  const persisted = node.promptDiagnostic;
  const [prompt, setPrompt] = useState(
    initialPrompt?.trim() || persisted?.inputPrompt || node.generationConfig?.imageSkill?.brief || node.prompt || '',
  );
  const [selectedChecks, setSelectedChecks] = useState<string[]>(persisted?.selectedChecks?.length
    ? persisted.selectedChecks
    : DEFAULT_CHECKS);
  const [platform, setPlatform] = useState(persisted?.platform || 'xiaohongshu');
  const [nextTask, setNextTask] = useState(persisted?.nextTask || 'product-scene');
  const [includeOptimizedPrompt, setIncludeOptimizedPrompt] = useState(persisted?.includeOptimizedPrompt ?? true);
  const [status, setStatus] = useState<CanvasPromptDiagnosticState['status']>(persisted?.status === 'running' ? 'idle' : persisted?.status || 'idle');
  const [result, setResult] = useState<DiagnosticResult | undefined>(() => stateToResult(persisted));
  const [error, setError] = useState(persisted?.error);
  const [copied, setCopied] = useState(false);

  const provider = useMemo(() => {
    return textProviders.find((item) => item.id === PLATFORM_MANAGED_TEXT_PROVIDER_ID);
  }, [textProviders]);
  const providerReady = isDiagnosticTextProviderReady(provider);
  const providerRuntimeModel = textProviderRuntimeModel(provider);
  const usesAdminRelay = provider?.profileName.startsWith('管理员专属中转') ?? false;
  const canRun = providerReady && Boolean(prompt.trim()) && selectedChecks.length > 0 && status !== 'running';
  const platformLabel = PLATFORM_OPTIONS.find((item) => item.id === platform)?.label ?? platform;

  function diagnosticState(
    nextStatus: CanvasPromptDiagnosticState['status'],
    patch: Partial<CanvasPromptDiagnosticState> = {},
  ): CanvasPromptDiagnosticState {
    return {
      status: nextStatus,
      inputPrompt: prompt,
      selectedChecks,
      platform,
      nextTask,
      includeOptimizedPrompt,
      updatedAt: new Date().toISOString(),
      ...patch,
    };
  }

  function persistDraft() {
    onPatchNode(node.id, { promptDiagnostic: diagnosticState(status === 'running' ? 'idle' : status) });
  }

  function updatePlatform(nextPlatform: string) {
    setPlatform(nextPlatform);
    const nextStatus = status === 'success' || status === 'running' ? 'idle' : status;
    if (status === 'success') setResult(undefined);
    setStatus(nextStatus);
    onPatchNode(node.id, {
      promptDiagnostic: {
        ...diagnosticState(nextStatus),
        platform: nextPlatform,
      },
    });
  }

  function updateNextTask(nextTaskId: string) {
    setNextTask(nextTaskId);
    const nextStatus = status === 'success' || status === 'running' ? 'idle' : status;
    if (status === 'success') setResult(undefined);
    setStatus(nextStatus);
    onPatchNode(node.id, {
      promptDiagnostic: {
        ...diagnosticState(nextStatus),
        nextTask: nextTaskId,
      },
    });
  }

  function toggleCheck(check: string) {
    const nextChecks = selectedChecks.includes(check)
      ? selectedChecks.filter((item) => item !== check)
      : [...selectedChecks, check];
    setSelectedChecks(nextChecks);
    if (status === 'success') {
      setStatus('idle');
      setResult(undefined);
    }
    onPatchNode(node.id, {
      promptDiagnostic: {
        ...diagnosticState(status === 'running' ? 'idle' : status),
        selectedChecks: nextChecks,
      },
    });
  }

  async function runDiagnostic() {
    if (!canRun || !provider) return;
    const requestId = `prompt-diagnostic:${node.id}:${Date.now()}`;
    setStatus('running');
    setError(undefined);
    setCopied(false);
    onPatchNode(node.id, { promptDiagnostic: diagnosticState('running', { error: undefined }) });

    const request = [
      '请诊断下面这段用于 AI 图片生成的运营 Prompt。',
      `目标平台：${platformLabel}`,
      `诊断范围：${selectedChecks.join('、')}`,
      '',
      '必须只返回一个 JSON 对象，不要使用 Markdown。结构如下：',
      '{"score":82,"summary":"一句话结论","issues":[{"severity":"high|medium|low","title":"问题标题","detail":"问题位置和原因","suggestion":"可执行修改动作"}],"optimizedPrompt":"完整可直接执行的优化 Prompt"}',
      '',
      '评分必须在 0-100 之间。每个问题必须同时说明原因与修改动作，禁止只给泛化建议。',
      includeOptimizedPrompt ? '请输出完整优化 Prompt。' : '仍需输出 optimizedPrompt，但只做必要修改。',
      '',
      '[待诊断 Prompt]',
      prompt.trim(),
    ].join('\n');

    try {
      const response = await callLLM({
        provider: provider.providerType,
        baseUrl: provider.baseUrl,
        apiKey: provider.apiKey,
        model: provider.model,
        messages: [
          {
            role: 'system',
            content: '你是面向电商运营的 Prompt 诊断专家。结论必须具体、可执行，并严格按用户要求返回 JSON。',
          },
          { role: 'user', content: request },
        ],
        temperature: 0.2,
        maxTokens: 3200,
        timeoutMs: 120000,
        requestId,
      });
      if (!response.ok || !response.content?.trim()) {
        throw new Error(response.error || '文本模型没有返回诊断结果。');
      }
      const nextResult = parseDiagnosticResult(response.content);
      const nextState = diagnosticState('success', {
        score: nextResult.score,
        issues: nextResult.issues,
        optimizedPrompt: nextResult.optimizedPrompt,
        rawResponse: response.content,
        error: undefined,
      });
      setResult(nextResult);
      setStatus('success');
      onPatchNode(node.id, {
        textOutput: nextResult.optimizedPrompt,
        promptDiagnostic: nextState,
      });
    } catch (diagnosticError) {
      const message = diagnosticError instanceof Error ? diagnosticError.message : 'Prompt 诊断失败，请重试。';
      setStatus('error');
      setError(message);
      onPatchNode(node.id, { promptDiagnostic: diagnosticState('error', { error: message }) });
    }
  }

  async function copyOptimizedPrompt() {
    if (!result?.optimizedPrompt) return;
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard API unavailable');
      await navigator.clipboard.writeText(result.optimizedPrompt);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  function applyOptimizedPrompt(openTask = false) {
    if (!result?.optimizedPrompt) return;
    onApplyPrompt(result.optimizedPrompt, nextTask);
    if (openTask) onOpenImageSkill(nextTask, result.optimizedPrompt);
  }

  return (
    <section className={`prompt-diagnostic-workspace ${status !== 'idle' ? 'is-results' : ''}`} data-testid="prompt-diagnostic-workspace">
      <header className="prompt-diagnostic-header">
        <div className="prompt-diagnostic-title">
          <span aria-hidden="true"><WandSparkles size={19} /></span>
          <div>
            <strong>运营创作工作台 / Prompt 诊断</strong>
            <small>{projectName ?? node.title} · 任务自动保存</small>
          </div>
        </div>
        <div className="prompt-diagnostic-header-actions">
          <div className="prompt-diagnostic-model" title={providerRuntimeModel || '未配置分析模型'}>
            <Settings2 size={14} />
            <span>分析模型</span>
            <strong>{providerRuntimeModel || '未配置'}</strong>
          </div>
          {isAdmin ? (
            <div className={providerReady ? 'is-ready' : 'is-warning'} role="status">
              {providerReady ? <CheckCircle2 size={14} /> : <CircleAlert size={14} />}
              {providerReady
                ? `${usesAdminRelay ? '管理员专属中转' : '平台共享中转'} · 文本：${providerRuntimeModel || '当前模型'}`
                : '文字模型服务未就绪'}
            </div>
          ) : null}
          <button type="button" onClick={onOpenWorkspace}><LayoutDashboard size={14} />返回首页</button>
          <button className="is-primary" type="button" onClick={onOpenCanvas}><Workflow size={14} />返回无限画布</button>
        </div>
      </header>

      <nav className="prompt-diagnostic-skillbar" aria-label="常用运营 Skill">
        <div><strong>收藏 Skill</strong><small>选择任务后，输入与结果面板会自动切换</small></div>
        <div role="tablist" aria-label="任务类型">
          <button type="button" role="tab" aria-selected="false" onClick={() => onOpenImageSkill('product-scene')}>
            商品场景图
          </button>
          <button type="button" role="tab" aria-selected="false" onClick={() => onOpenImageSkill('conversation-edit')}>
            对话改图
          </button>
          <button className="is-active" type="button" role="tab" aria-selected="true">
            <ClipboardCheck size={14} />Prompt 诊断
          </button>
          <button type="button" onClick={() => onOpenImageSkill()}>全部技能</button>
        </div>
      </nav>

      <div className="prompt-diagnostic-body">
        <aside className="prompt-diagnostic-form">
          <div className="prompt-diagnostic-form-scroll">
            <section>
              <header><strong><span>1</span>原始 Prompt</strong><small>可从当前生图任务带入</small></header>
              <textarea
                data-testid="prompt-diagnostic-input"
                value={prompt}
                placeholder="粘贴需要诊断的生图 Prompt，建议包含主体、场景、构图、光线和平台要求。"
                onChange={(event) => {
                  setPrompt(event.target.value);
                  if (status === 'success') {
                    setStatus('idle');
                    setResult(undefined);
                  }
                }}
                onBlur={persistDraft}
              />
            </section>

            <section>
              <header><strong><span>2</span>诊断范围</strong><small>{selectedChecks.length} 项已选择</small></header>
              <div className="prompt-diagnostic-checks">
                {DEFAULT_CHECKS.map((check) => {
                  const selected = selectedChecks.includes(check);
                  return (
                    <button key={check} className={selected ? 'is-selected' : ''} type="button" aria-pressed={selected} onClick={() => toggleCheck(check)}>
                      <span>{selected ? <Check size={12} /> : null}</span>{check}
                    </button>
                  );
                })}
              </div>
            </section>

            <section>
              <header><strong><span>3</span>应用目标</strong><small>系统已按任务推荐</small></header>
              <div className="prompt-diagnostic-selects">
                <DiagnosticSelect
                  id="prompt-diagnostic-platform"
                  label="目标平台"
                  value={platform}
                  options={PLATFORM_OPTIONS}
                  onChange={updatePlatform}
                />
                <DiagnosticSelect
                  id="prompt-diagnostic-next-task"
                  label="下一步任务"
                  value={nextTask}
                  options={NEXT_TASK_OPTIONS}
                  onChange={updateNextTask}
                />
              </div>
              <label className="prompt-diagnostic-toggle">
                <span><strong>生成可直接执行的优化 Prompt</strong><small>结果可一键带入下一步任务</small></span>
                <input type="checkbox" checked={includeOptimizedPrompt} onChange={(event) => { setIncludeOptimizedPrompt(event.target.checked); if (status === 'success') { setStatus('idle'); setResult(undefined); } }} onBlur={persistDraft} />
              </label>
            </section>
          </div>

          <footer>
            <div className={canRun ? 'is-ready' : 'is-warning'}>
              {canRun ? <CheckCircle2 size={13} /> : <CircleAlert size={13} />}
              <span>{providerReady ? prompt.trim() ? '诊断检查已通过' : '请先输入需要诊断的 Prompt' : '请先配置文本模型服务'}</span>
              <small>预计 20–40 秒</small>
            </div>
            <button data-testid="run-prompt-diagnostic" type="button" disabled={!canRun} onClick={() => void runDiagnostic()}>
              {status === 'running' ? <LoaderCircle className="is-spinning" size={17} /> : <Sparkles size={17} />}
              {status === 'running' ? '正在诊断...' : result ? '重新诊断与优化' : '诊断并优化'}
            </button>
          </footer>
        </aside>

        <main className="prompt-diagnostic-results">
          <header>
            <div><strong>Prompt 诊断结果</strong><span>{status === 'success' && result ? `综合评分 ${result.score}/100 · ${result.issues.length} 项可优化` : '结果会保存在当前项目'}</span></div>
            {result ? <button type="button" onClick={() => void runDiagnostic()}><RotateCcw size={13} />再次诊断</button> : null}
          </header>

          <div className="prompt-diagnostic-results-scroll">
            {status === 'running' ? (
              <div className="prompt-diagnostic-empty" aria-busy="true">
                <span><LoaderCircle className="is-spinning" size={25} /></span>
                <strong>正在分析 Prompt</strong>
                <p>系统会定位问题、解释原因，并生成可直接执行的优化版本。</p>
              </div>
            ) : status === 'error' ? (
              <div className="prompt-diagnostic-empty is-error">
                <span><CircleAlert size={25} /></span>
                <strong>本次诊断未完成</strong>
                <p>{error}</p>
                <button type="button" onClick={() => void runDiagnostic()}>重试诊断</button>
              </div>
            ) : result ? (
              <div className="prompt-diagnostic-report">
                <section className="prompt-diagnostic-summary">
                  <div className="prompt-diagnostic-score" style={{ '--diagnostic-score': `${result.score * 3.6}deg` } as CSSProperties}>
                    <span><strong>{result.score}</strong><small>/ 100</small></span>
                  </div>
                  <div><strong>{result.score >= 85 ? '可以直接执行' : result.score >= 70 ? '优化后执行更稳' : '建议先补充关键信息'}</strong><p>{result.summary}</p></div>
                </section>

                <section className="prompt-diagnostic-issues">
                  <header><strong><ListChecks size={15} />关键问题</strong><small>按影响程度排序</small></header>
                  {result.issues.length ? result.issues.map((issue) => (
                    <article key={issue.id} className={`is-${issue.severity}`}>
                      <span />
                      <div><strong>{issue.title}</strong><p>{issue.detail}</p><small>修改动作：{issue.suggestion}</small></div>
                      <em>{issue.severity === 'high' ? '高影响' : issue.severity === 'low' ? '可选优化' : '建议优化'}</em>
                    </article>
                  )) : <p className="prompt-diagnostic-no-issues"><CheckCircle2 size={14} />没有发现阻塞执行的问题。</p>}
                </section>

                <section className="prompt-diagnostic-compare">
                  <article>
                    <header><strong>原始 Prompt</strong><small>{prompt.trim().length} 字</small></header>
                    <p>{prompt}</p>
                  </article>
                  <article className="is-optimized">
                    <header><strong>优化后 Prompt</strong><small>AI 建议版本</small></header>
                    <p>{result.optimizedPrompt}</p>
                    <footer>
                      <button type="button" onClick={() => void copyOptimizedPrompt()}><Copy size={13} />{copied ? '已复制' : '复制'}</button>
                      <button className="is-primary" type="button" onClick={() => applyOptimizedPrompt(false)}><Check size={13} />采用优化版</button>
                      <button type="button" onClick={() => applyOptimizedPrompt(true)}>创建生图任务<ArrowRight size={13} /></button>
                      <button type="button" onClick={() => { applyOptimizedPrompt(false); onOpenCanvas(); }}><Workflow size={13} />加入无限画布</button>
                    </footer>
                  </article>
                </section>
              </div>
            ) : (
              <div className="prompt-diagnostic-empty">
                <span><ClipboardCheck size={25} /></span>
                <strong>把现有 Prompt 变成可执行任务</strong>
                <p>输入 Prompt 后，系统会给出问题位置、原因、修改动作和优化版本。</p>
                <ul>
                  <li><CheckCircle2 size={13} />检查商品保真和主体一致性</li>
                  <li><CheckCircle2 size={13} />检查平台比例、构图和文案安全区</li>
                  <li><CheckCircle2 size={13} />优化结果可直接创建生图任务</li>
                </ul>
              </div>
            )}
          </div>
        </main>
      </div>
    </section>
  );
}
