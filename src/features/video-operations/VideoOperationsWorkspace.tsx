import {
  ArrowLeft,
  Check,
  Clapperboard,
  Copy,
  FileText,
  Image as ImageIcon,
  LoaderCircle,
  Plus,
  Sparkles,
  Upload,
  Video,
  WandSparkles,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { WorkspaceNavigationCallbacks } from '../../app/WorkspaceRoutes';
import { useManagedTextProviderRuntime } from '../../providers';
import { useBusinessAuth } from '../business/BusinessAuthContext';
import { callLLM, type ProviderConfig } from '../../services/llm';
import { useToastStore } from '../../store/toastStore';
import {
  createAssetId,
  fileToDataUrl,
  getImageAsset,
  saveImageAsset,
  type ImageAssetRecord,
} from '../../utils/assetRepository';
import { readStorage, writeStorage } from '../../utils/storage';
import {
  usePublishedVideoSkills,
  type VideoSkillDefinition,
  type VideoSkillMaterialRole,
} from './videoSkillStore';
import {
  buildVideoSkillPlanningSystemPrompt,
  parseVideoSkillPlanResponse,
  sampleReferenceVideoFrames,
} from './videoSkillPlanner';

interface MediaRef { assetId: string; name: string; mimeType: string; }
interface PromptShot { id: string; index: number; title: string; objective: string; prompt: string; }
interface VideoPromptDraft {
  skillId?: string;
  goal: string;
  platform: string;
  aspectRatio: '9:16' | '16:9' | '1:1';
  durationSeconds: number;
  referenceVideo?: MediaRef;
  productImage?: MediaRef;
  styleImage?: MediaRef;
  shots: PromptShot[];
}

interface VideoOperationsWorkspaceProps {
  projectId: string;
  projectName?: string;
  navigation: WorkspaceNavigationCallbacks;
  onOpenAccount: () => void;
}

const KEY = 'canvas-operations-video-prompt-draft-v1:';
const PLATFORM_MANAGED_TEXT_PROVIDER_ID = 'platform-managed-text';
const PLATFORM_MANAGED_TEXT_MODEL_PLACEHOLDER = 'platform-text-default';
const roleMeta: Record<VideoSkillMaterialRole, { label: string; detail: string; accept: string; icon: ReactNode }> = {
  productImage: { label: '商品主图', detail: 'PNG、JPG、WebP', accept: 'image/png,image/jpeg,image/webp', icon: <ImageIcon size={18} /> },
  referenceVideo: { label: '参考视频', detail: 'MP4、MOV、WebM', accept: 'video/*', icon: <Video size={18} /> },
  styleImage: { label: '风格参考', detail: '补充画面氛围，可选', accept: 'image/png,image/jpeg,image/webp', icon: <Sparkles size={18} /> },
};

function key(projectId: string) { return KEY + projectId; }
function emptyDraft(): VideoPromptDraft { return { goal: '', platform: 'TikTok', aspectRatio: '9:16', durationSeconds: 15, shots: [] }; }
function nameWithoutExtension(value?: string) { return value?.replace(/\.[^/.]+$/, '') || '当前商品'; }

function isPromptTextProviderReady(provider: ProviderConfig | undefined) {
  if (!provider?.baseUrl.trim() || !provider.apiKey.trim()) return false;
  if (provider.id !== PLATFORM_MANAGED_TEXT_PROVIDER_ID) return true;
  return provider.status === 'success'
    && provider.model.trim() !== PLATFORM_MANAGED_TEXT_MODEL_PLACEHOLDER;
}

export function VideoOperationsWorkspace({ projectId, projectName, navigation, onOpenAccount }: VideoOperationsWorkspaceProps) {
  const { user } = useBusinessAuth();
  const isAdmin = user?.role === 'admin';
  const skills = usePublishedVideoSkills();
  const { textProviders } = useManagedTextProviderRuntime();
  const pushToast = useToastStore((state) => state.pushToast);
  const [draft, setDraft] = useState<VideoPromptDraft>(() => readStorage(key(projectId), emptyDraft()));
  const [assets, setAssets] = useState<Partial<Record<VideoSkillMaterialRole, ImageAssetRecord>>>({});
  const [planningStage, setPlanningStage] = useState<'idle' | 'sampling' | 'planning'>('idle');
  const selectedSkill = useMemo(() => skills.find((skill) => skill.id === draft.skillId) ?? skills[0], [draft.skillId, skills]);
  const promptProvider = useMemo(() => {
    return textProviders.find((item) => item.id === PLATFORM_MANAGED_TEXT_PROVIDER_ID);
  }, [textProviders]);
  const promptProviderReady = isPromptTextProviderReady(promptProvider);
  const hasRequiredMaterials = Boolean(selectedSkill) && selectedSkill.requiredMaterials.every((role) => Boolean(draft[role]));
  const planning = planningStage !== 'idle';

  useEffect(() => { writeStorage(key(projectId), draft); }, [draft, projectId]);
  useEffect(() => {
    let cancelled = false;
    void Promise.all((Object.keys(roleMeta) as VideoSkillMaterialRole[]).map(async (role) => {
      const item = draft[role];
      return item ? [role, await getImageAsset(item.assetId)] as const : undefined;
    })).then((items) => {
      if (cancelled) return;
      setAssets(Object.fromEntries(items.filter(Boolean).filter((item): item is readonly [VideoSkillMaterialRole, ImageAssetRecord] => Boolean(item?.[1]))) as Partial<Record<VideoSkillMaterialRole, ImageAssetRecord>>);
    });
    return () => { cancelled = true; };
  }, [draft.productImage?.assetId, draft.referenceVideo?.assetId, draft.styleImage?.assetId]);

  const patch = (next: Partial<VideoPromptDraft>) => setDraft((current) => ({ ...current, ...next }));
  const selectSkill = (skill: VideoSkillDefinition) => patch({ skillId: skill.id, platform: skill.platform === 'general' ? draft.platform : skill.platform === 'douyin' ? '抖音' : skill.platform === 'tiktok' ? 'TikTok' : skill.platform, aspectRatio: skill.defaultAspectRatio, durationSeconds: skill.defaultDurationSeconds, shots: [] });
  async function upload(role: VideoSkillMaterialRole, file?: File) {
    if (!file) return;
    const expected = role === 'referenceVideo' ? file.type.startsWith('video/') : file.type.startsWith('image/');
    if (!expected) { pushToast({ tone: 'error', title: '文件类型不匹配', detail: `${roleMeta[role].label}需要${role === 'referenceVideo' ? '视频' : '图片'}文件。` }); return; }
    const asset: ImageAssetRecord = { id: createAssetId(`video-skill-${role}`), name: file.name, mimeType: file.type, dataUrl: await fileToDataUrl(file), createdAt: new Date().toISOString() };
    await saveImageAsset(asset);
    patch({ [role]: { assetId: asset.id, name: asset.name, mimeType: asset.mimeType }, shots: [] } as Partial<VideoPromptDraft>);
    setAssets((current) => ({ ...current, [role]: asset }));
    pushToast({ tone: 'success', title: `${roleMeta[role].label}已加入`, detail: '将用于当前 Video Skill 的提示词方案。' });
  }
  async function createPlan() {
    if (!selectedSkill) return;
    if (!hasRequiredMaterials) { pushToast({ tone: 'error', title: '还缺少必传素材', detail: `请先补充：${selectedSkill.requiredMaterials.filter((role) => !draft[role]).map((role) => roleMeta[role].label).join('、')}。` }); return; }
    if (!promptProviderReady || !promptProvider) {
      pushToast({
        tone: 'error',
        title: isAdmin ? '管理员文字模型暂不可用' : 'AI 服务暂不可用',
        detail: isAdmin ? '请到后台检查管理员专属文字中转和模型绑定。' : '请稍后重试。',
      });
      return;
    }
    if (planning) return;
    try {
      setPlanningStage(draft.referenceVideo ? 'sampling' : 'planning');
      const referenceFrames = assets.referenceVideo
        ? await sampleReferenceVideoFrames(
          assets.referenceVideo,
          selectedSkill.shotPlanning.referenceFrameCount,
        )
        : [];
      setPlanningStage('planning');
      const imageAttachments = [assets.productImage, assets.styleImage]
        .filter((asset): asset is ImageAssetRecord => Boolean(asset?.mimeType.startsWith('image/')))
        .map((asset) => ({ name: asset.name, mimeType: asset.mimeType, dataUrl: asset.dataUrl }));
      const response = await callLLM({
        provider: promptProvider.providerType,
        baseUrl: promptProvider.baseUrl,
        apiKey: promptProvider.apiKey,
        model: promptProvider.model,
        temperature: 0.35,
        maxTokens: 10000,
        timeoutMs: 120000,
        requestId: `video-skill-planner-${projectId}-${Date.now()}`,
        messages: [
          {
            role: 'system',
            content: buildVideoSkillPlanningSystemPrompt(selectedSkill, {
              platform: draft.platform,
              aspectRatio: draft.aspectRatio,
              durationSeconds: draft.durationSeconds,
              goal: draft.goal,
              productName: nameWithoutExtension(draft.productImage?.name),
              hasReferenceVideo: Boolean(draft.referenceVideo),
              referenceFrameCount: referenceFrames.length,
            }),
          },
          ...(imageAttachments.length ? [{
            role: 'user' as const,
            content: `以下 ${imageAttachments.length} 张图片依次为商品主图和可选风格参考。商品图是产品身份与外观约束的唯一依据。`,
            images: imageAttachments,
          }] : []),
          ...(referenceFrames.length ? [{
            role: 'user' as const,
            content: `以下 ${referenceFrames.length} 张图片是从参考视频按时间顺序抽取的关键帧，仅用于分析镜头节奏、场景、动作和转场。`,
            images: referenceFrames,
          }] : []),
          {
            role: 'user',
            content: '请严格执行当前 Video Skill。现在直接输出完整逐镜提示词方案。',
          },
        ],
      });
      if (!response.ok || !response.content?.trim()) {
        throw new Error(response.error || '语言模型没有返回可用的分镜提示词。');
      }
      const shots = parseVideoSkillPlanResponse(response.content)
        .slice(0, selectedSkill.shotPlanning.maxShots) as PromptShot[];
      if (!shots.length) {
        throw new Error('AI 已返回内容，但没有识别出完整的逐镜提示词。请重试，或检查当前 Skill 的执行规则。');
      }
      patch({ shots });
      pushToast({ tone: 'success', title: 'AI 自动分镜已完成', detail: `已根据当前 Skill 和素材生成 ${shots.length} 个镜头提示词。` });
    } catch (error) {
      pushToast({
        tone: 'error',
        title: 'AI 自动分镜失败',
        detail: error instanceof Error ? error.message : '请检查参考视频与语言模型配置后重试。',
      });
    } finally {
      setPlanningStage('idle');
    }
  }
  async function copy(value: string, label: string) {
    try { await navigator.clipboard.writeText(value); pushToast({ tone: 'success', title: `${label}已复制` }); }
    catch { pushToast({ tone: 'error', title: '复制失败', detail: '请检查浏览器剪贴板权限。' }); }
  }
  async function copyAll() { if (!draft.shots.length) return; await copy(draft.shots.map((shot) => `# ${shot.title}\n${shot.prompt}`).join('\n\n---\n\n'), '全部镜头提示词'); }
  const materialRoles = selectedSkill ? Array.from(new Set([...selectedSkill.requiredMaterials, ...selectedSkill.optionalMaterials])) : [];

  return <main className="video-operations-page video-operations-page--prompt-only">
    <header className="video-operations-header"><div className="video-operations-header__brand"><span className="video-operations-header__mark"><Clapperboard size={22} /></span><div><strong>运营视频提示词工作台</strong><small>选择 Video Skill · 整理分镜 · 复制到任意视频模型</small></div><em>{projectName || '当前项目'}</em></div><div className="video-operations-header__actions"><button type="button" className="is-quiet" onClick={onOpenAccount}>积分与额度</button><button type="button" className="is-quiet" onClick={navigation.onOpenImageStudio}><ImageIcon size={16} /> 运营生图</button><button type="button" className="is-canvas" onClick={navigation.onOpenCanvas}><ArrowLeft size={16} /> 返回无限画布</button></div></header>
    <div className="video-operations-layout"><aside className="video-operations-setup" aria-label="视频提示词任务设置"><section><div className="video-operations-section-heading"><span>1</span><div><strong>选择 Video Skill</strong><small>只展示后台已发布的工作流</small></div></div><div className="video-operation-mode-list" role="radiogroup" aria-label="Video Skill 列表">{skills.map((skill) => <button key={skill.id} type="button" role="radio" aria-checked={selectedSkill?.id === skill.id} className={selectedSkill?.id === skill.id ? 'is-active' : ''} onClick={() => selectSkill(skill)}><strong>{skill.title}</strong><span>{skill.description}</span></button>)}</div></section>
      <section><div className="video-operations-section-heading"><span>2</span><div><strong>添加 Skill 素材</strong><small>带 * 的素材为当前 Skill 必传项</small></div></div>{materialRoles.map((role) => <MediaUploadCard key={role} label={`${roleMeta[role].label}${selectedSkill?.requiredMaterials.includes(role) ? ' *' : ''}`} detail={roleMeta[role].detail} asset={assets[role]} accept={roleMeta[role].accept} icon={roleMeta[role].icon} onChange={(file) => void upload(role, file)} />)}</section>
      <section><div className="video-operations-section-heading"><span>3</span><div><strong>补充要求</strong><small>没有特殊要求可直接让 AI 按 Skill 自动识别</small></div></div><label className="video-operations-field"><span>投放平台</span><input value={draft.platform} onChange={(event) => patch({ platform: event.target.value, shots: [] })} placeholder="例如：TikTok、抖音、Amazon" /></label><div className="video-operations-inline-fields"><label className="video-operations-field"><span>画面比例</span><select value={draft.aspectRatio} onChange={(event) => patch({ aspectRatio: event.target.value as VideoPromptDraft['aspectRatio'], shots: [] })}><option value="9:16">9:16 竖版</option><option value="16:9">16:9 横版</option><option value="1:1">1:1 方形</option></select></label><label className="video-operations-field"><span>总时长</span><select value={draft.durationSeconds} onChange={(event) => patch({ durationSeconds: Number(event.target.value), shots: [] })}>{[9,12,15,20,30,45,60].map((value) => <option key={value} value={value}>{value} 秒</option>)}</select></label></div><label className="video-operations-field"><span>推广目标 / 补充要求（可选）</span><textarea value={draft.goal} onChange={(event) => patch({ goal: event.target.value, shots: [] })} placeholder="可留空，AI 会按 Skill 与素材自动生成" rows={3} /></label>{selectedSkill?.clarificationQuestions.length ? <div className="video-operations-clarifications"><strong>AI 将按此 Skill 确认</strong>{selectedSkill.clarificationQuestions.map((question) => <span key={question}><Check size={13}/>{question}</span>)}</div> : null}</section>
      <div className="video-operations-plan-action"><button type="button" className="video-operations-plan-button" onClick={() => void createPlan()} disabled={!selectedSkill || !hasRequiredMaterials || planning}><span className="video-operations-plan-button__icon">{planning ? <LoaderCircle className="is-spinning" size={18}/> : <WandSparkles size={18}/>}</span>{planningStage === 'sampling' ? '正在识别参考视频…' : planningStage === 'planning' ? '正在按 Skill 自动生成…' : draft.shots.length ? '按 Skill 重新自动生成' : '按 Skill 自动识别并生成'}</button></div></aside>
      <section className="video-operations-board video-operations-board--prompts" aria-label="视频镜头提示词方案"><header className="video-operations-board__header"><div><span>镜头提示词方案</span><strong>{planning ? 'AI 正在自动整理' : draft.shots.length ? `${draft.shots.length} 镜 · ${selectedSkill?.title}` : '等待素材'}</strong><small>镜头数量由 Skill 与素材自动决定 · 不调用视频模型</small></div><button type="button" className="is-primary" onClick={() => void copyAll()} disabled={!draft.shots.length || planning}><Copy size={17}/> 一键复制全部</button></header>{!draft.shots.length ? <div className={'video-operations-empty' + (planning ? ' is-planning' : '')}>{planning ? <LoaderCircle className="is-spinning" size={34}/> : <FileText size={34}/>}<strong>{planningStage === 'sampling' ? '正在抽取参考视频关键帧' : planningStage === 'planning' ? 'AI 正在按当前 Skill 规划分镜' : '提示词方案会显示在这里'}</strong><span>{planning ? '无需手工填写分镜，完成后会自动生成逐镜卡片。' : '选择 Video Skill 并补齐必传素材，AI 会自动识别和生成。'}</span></div> : <div className="video-operations-shot-grid">{draft.shots.map((shot, index) => <article className="video-operation-shot is-prompt" key={shot.id}><header><span>{String(shot.index).padStart(2,'0')}</span><div><strong>{shot.title}</strong><small>{shot.objective}</small></div><em>AI 分镜</em></header><label><span>可直接复制到视频模型</span><textarea rows={10} value={shot.prompt} onChange={(event) => patch({ shots: draft.shots.map((item, itemIndex) => itemIndex === index ? { ...item, prompt: event.target.value } : item) })}/></label><footer><button type="button" className="is-generate" onClick={() => void copy(shot.prompt, `第 ${shot.index} 镜提示词`)}><Copy size={15}/> 复制提示词</button></footer></article>)}</div>}</section>
    </div>
  </main>;
}

function MediaUploadCard({ label, detail, asset, accept, icon, onChange }: { label: string; detail: string; asset?: ImageAssetRecord; accept: string; icon: ReactNode; onChange: (file?: File) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  return <div className={'video-operations-media-card' + (asset ? ' has-asset' : '')}>{asset?.mimeType.startsWith('video/') ? <video src={asset.dataUrl} muted preload="metadata"/> : asset ? <img src={asset.dataUrl} alt=""/> : <span className="video-operations-media-card__icon">{icon}</span>}<div><strong>{label}</strong><small>{asset ? asset.name : detail}</small></div><input ref={ref} hidden type="file" accept={accept} onChange={(event) => { onChange(event.target.files?.[0]); event.currentTarget.value = ''; }}/><button type="button" onClick={() => ref.current?.click()} aria-label={`上传${label}`}><Upload size={17}/></button></div>;
}
