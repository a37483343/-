import { Check, CheckCircle2, Clapperboard, Eye, FileVideo, Layers3, Pencil, Plus, Save, ScanSearch, Send, Sparkles, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { ToastViewport } from '../../components/ToastViewport';
import { useToastStore } from '../../store/toastStore';
import {
  BUNDLED_VIDEO_SKILLS,
  createLocalVideoSkill,
  createLocalVideoSkillOverride,
  deleteLocalVideoSkill,
  getLocalVideoSkillRecords,
  publishLocalVideoSkill,
  saveLocalVideoSkillDraft,
  unpublishLocalVideoSkill,
  useLocalVideoSkillRecords,
  type VideoSkillDefinition,
  type VideoSkillMaterialRole,
} from '../video-operations/videoSkillStore';
import '../../styles/theme/05b-skill-developer.css';

type Selection = { kind: 'local'; id: string } | { kind: 'bundled'; id: string };
const roles: Array<{ id: VideoSkillMaterialRole; label: string }> = [
  { id: 'productImage', label: '商品主图' },
  { id: 'referenceVideo', label: '参考视频' },
  { id: 'styleImage', label: '风格参考' },
];
const clone = <T,>(value: T) => JSON.parse(JSON.stringify(value)) as T;

export function VideoSkillDeveloperWorkspace({ embedded = false, onBack }: { embedded?: boolean; onBack: () => void }) {
  const records = useLocalVideoSkillRecords();
  const pushToast = useToastStore((state) => state.pushToast);
  const [filter, setFilter] = useState<'all' | 'draft' | 'published'>('all');
  const [selection, setSelection] = useState<Selection>(() => records[0] ? { kind: 'local', id: records[0].id } : { kind: 'bundled', id: BUNDLED_VIDEO_SKILLS[0].id });
  const [draft, setDraft] = useState<VideoSkillDefinition>();
  const record = selection.kind === 'local' ? records.find((item) => item.id === selection.id) : undefined;
  const bundled = selection.kind === 'bundled' ? BUNDLED_VIDEO_SKILLS.find((item) => item.id === selection.id) : undefined;
  const readOnly = selection.kind === 'bundled';
  const visibleRecords = useMemo(() => records.filter((item) => filter === 'all' || filter === 'published' ? Boolean(item.published) : !item.published || JSON.stringify(item.draft) !== JSON.stringify(item.published)), [filter, records]);

  useEffect(() => {
    const source = selection.kind === 'local'
      ? getLocalVideoSkillRecords().find((item) => item.id === selection.id)?.draft
      : BUNDLED_VIDEO_SKILLS.find((item) => item.id === selection.id);
    setDraft(source ? clone(source) : undefined);
  }, [selection]);

  useEffect(() => {
    if (!draft || readOnly || !record || JSON.stringify(record.draft) === JSON.stringify(draft)) return;
    const timeout = window.setTimeout(() => saveLocalVideoSkillDraft(record.id, draft), 350);
    return () => window.clearTimeout(timeout);
  }, [draft, readOnly, record]);

  const patch = (next: Partial<VideoSkillDefinition>) => !readOnly && setDraft((current) => current ? { ...current, ...next } : current);
  const selectSystemSkill = (skill: VideoSkillDefinition) => {
    const override = records.find((item) => item.id === skill.id && item.overridesBundled);
    setSelection(override ? { kind: 'local', id: override.id } : { kind: 'bundled', id: skill.id });
  };
  const create = () => {
    const next = createLocalVideoSkill();
    setSelection({ kind: 'local', id: next.id });
    pushToast({ tone: 'success', title: '视频 Skill 草稿已创建' });
  };
  const createOverride = () => {
    if (!bundled) return;
    const next = createLocalVideoSkillOverride(bundled);
    setSelection({ kind: 'local', id: next.id });
    pushToast({ tone: 'success', title: '已创建可编辑版本', detail: '发布后将自动覆盖运营端的系统预设。' });
  };
  const publish = () => {
    if (!record || !draft) return;
    saveLocalVideoSkillDraft(record.id, draft);
    const next = publishLocalVideoSkill(record.id);
    if (next) pushToast({ tone: 'success', title: `视频 Skill v${next.published?.version} 已发布`, detail: '运营视频工作台已同步这个版本。' });
  };
  const remove = () => {
    if (!record || !window.confirm(`确认删除“${record.draft.title}”的本地版本吗？`)) return;
    const restoresSystem = record.overridesBundled;
    deleteLocalVideoSkill(record.id);
    setSelection({ kind: 'bundled', id: BUNDLED_VIDEO_SKILLS[0].id });
    pushToast({ tone: 'info', title: restoresSystem ? '已恢复系统默认 Video Skill' : '视频 Skill 草稿已删除' });
  };
  const toggleRole = (role: VideoSkillMaterialRole, bucket: 'requiredMaterials' | 'optionalMaterials') => {
    if (!draft || readOnly) return;
    const other = bucket === 'requiredMaterials' ? 'optionalMaterials' : 'requiredMaterials';
    patch({ [bucket]: draft[bucket].includes(role) ? draft[bucket].filter((item) => item !== role) : [...draft[bucket], role], [other]: draft[other].filter((item) => item !== role) } as Partial<VideoSkillDefinition>);
  };
  const ready = Boolean(draft && draft.title.trim().length >= 2 && draft.description.trim().length >= 8 && draft.instruction.trim().length >= 20 && draft.requiredMaterials.length && draft.shotPlanning.mode === 'ai-auto');

  return <main className={'skill-dev-shell skill-dev-shell--video' + (embedded ? ' skill-dev-shell--embedded' : '')} data-testid="video-skill-developer-workspace">
    <header className="skill-dev-header">
      <div className="skill-dev-header__identity"><button type="button" className="skill-dev-icon-button" onClick={onBack} aria-label="返回图片 Skill"><Clapperboard size={19} /></button><span className="skill-dev-header__mark"><FileVideo size={21} /></span><div><h1>视频 Skill 管理</h1><p>为运营视频配置素材、追问和分镜提示词；不调用视频模型。</p></div><span className="skill-dev-local-badge">只输出提示词</span></div>
      <div className="skill-dev-header__actions"><button type="button" onClick={create}><Plus size={15} /> 新建视频 Skill</button></div>
    </header>
    <div className="skill-dev-layout skill-dev-layout--video">
      <aside className="skill-dev-library">
        <div className="skill-dev-library__heading"><div><strong>本地 Video Skill</strong><small>{records.length} 个配置 · {records.filter((item) => item.published).length} 个已发布</small></div><button type="button" onClick={create} aria-label="新建视频 Skill"><Plus size={18} /></button></div>
        <div className="skill-dev-filters">{(['all', 'draft', 'published'] as const).map((item) => <button key={item} type="button" className={filter === item ? 'is-active' : ''} onClick={() => setFilter(item)}>{item === 'all' ? '全部' : item === 'draft' ? '待发布' : '已发布'}</button>)}</div>
        <div className="skill-dev-list">{visibleRecords.map((item) => <button key={item.id} type="button" className={selection.kind === 'local' && selection.id === item.id ? 'is-selected' : ''} onClick={() => setSelection({ kind: 'local', id: item.id })}><span className="skill-dev-list__icon"><Clapperboard size={17} /></span><span className="skill-dev-list__copy"><strong>{item.draft.title}</strong><small>{item.draft.description}</small></span><span className={'skill-dev-status ' + (item.published ? 'is-published' : 'is-draft')}>{item.overridesBundled ? '系统覆盖' : item.published ? '已发布' : '草稿'}</span></button>)}</div>
        <div className="skill-dev-library__subheading"><span>系统内置</span><em>可编辑并发布</em></div>
        <div className="skill-dev-list skill-dev-list--bundled">{BUNDLED_VIDEO_SKILLS.map((skill) => { const override = records.find((item) => item.id === skill.id && item.overridesBundled); return <button key={skill.id} type="button" className={selection.id === skill.id ? 'is-selected' : ''} onClick={() => selectSystemSkill(skill)}><span className="skill-dev-list__icon"><FileVideo size={17} /></span><span className="skill-dev-list__copy"><strong>{skill.title}</strong><small>{skill.description}</small></span><span className={'skill-dev-status ' + (override ? 'is-published' : 'is-system')}>{override ? '已配置' : '可编辑'}</span></button>; })}</div>
      </aside>
      <section className="skill-dev-editor">
        {draft ? <><header className="skill-dev-editor__header"><div><span className="skill-dev-editor__eyebrow">{readOnly ? '系统 Video Skill · 可创建编辑版本' : record?.overridesBundled ? '系统 Video Skill 的本地覆盖版本' : `本地 Video Skill · ${draft.id}`}</span><h2>{draft.title}</h2><p>{readOnly ? '系统模板保持可追溯。创建编辑版本后才允许修改，发布后运营端优先使用该版本。' : '编辑内容自动保存为草稿；发布后才对运营视频端生效。'}</p></div><div className="skill-dev-editor__meta">{readOnly ? <button type="button" onClick={createOverride}><Pencil size={14} /> 创建可编辑版本</button> : <button type="button" onClick={() => draft && record && saveLocalVideoSkillDraft(record.id, draft)}><Save size={14} /> 保存草稿</button>}</div></header>
          <div className="skill-dev-form">
            <section className="skill-dev-form-section"><div className="skill-dev-form-section__title"><span>1</span><div><h3>基础信息</h3><p>运营人员在视频提示词工作台看到的名称和用途。</p></div></div><div className="skill-dev-fields skill-dev-fields--two"><label><span>Skill 名称</span><input disabled={readOnly} value={draft.title} onChange={(event) => patch({ title: event.target.value })} /></label><label><span>短名称</span><input disabled={readOnly} value={draft.shortTitle} onChange={(event) => patch({ shortTitle: event.target.value })} /></label><label className="skill-dev-field--wide"><span>用途说明</span><input disabled={readOnly} value={draft.description} onChange={(event) => patch({ description: event.target.value })} /></label></div></section>
            <section className="skill-dev-form-section"><div className="skill-dev-form-section__title"><span>2</span><div><h3>素材与追问</h3><p>只对 Skill 缺失的内容发问；已有素材不重复识别。</p></div></div><div className="skill-dev-video-materials"><strong>必传素材</strong>{roles.map((role) => <button type="button" key={'required-' + role.id} disabled={readOnly} className={draft.requiredMaterials.includes(role.id) ? 'is-active' : ''} onClick={() => toggleRole(role.id, 'requiredMaterials')}>{draft.requiredMaterials.includes(role.id) ? <Check size={14} /> : <span />}{role.label}</button>)}<strong>可选素材</strong>{roles.map((role) => <button type="button" key={'optional-' + role.id} disabled={readOnly} className={draft.optionalMaterials.includes(role.id) ? 'is-active' : ''} onClick={() => toggleRole(role.id, 'optionalMaterials')}>{draft.optionalMaterials.includes(role.id) ? <Check size={14} /> : <span />}{role.label}</button>)}</div><label className="skill-dev-rule-field"><span>需要确认的信息（每行一个）</span><textarea disabled={readOnly} rows={4} value={draft.clarificationQuestions.join('\n')} onChange={(event) => patch({ clarificationQuestions: event.target.value.split('\n').map((item) => item.trim()).filter(Boolean) })} /></label></section>
            <section className="skill-dev-form-section"><div className="skill-dev-form-section__title"><span>3</span><div><h3>提示词执行规则</h3><p>运营视频端会把它作为当前 Skill 的唯一执行准则。</p></div></div><label className="skill-dev-rule-field"><span>Skill 系统指令</span><textarea disabled={readOnly} rows={9} value={draft.instruction} onChange={(event) => patch({ instruction: event.target.value })} /></label></section>
            <section className="skill-dev-form-section"><div className="skill-dev-form-section__title"><span>4</span><div><h3>AI 自动分镜</h3><p>后台只定义 Skill 规则；每次任务由 AI 根据参考视频和商品素材自动识别、自动生成。</p></div></div><div className="skill-dev-auto-storyboard"><div className="skill-dev-auto-storyboard__icon"><ScanSearch size={22} /></div><div className="skill-dev-auto-storyboard__copy"><strong><Sparkles size={15} /> 已启用素材自适应拆解</strong><p>运营端上传参考视频后，系统按时间抽取关键帧，结合当前 Skill 判断镜头数量、镜头标题、运营目的和完整视频提示词。后台无需手工填写或维护固定分镜。</p><ul><li>参考视频：识别节奏、场景、景别、动作和转场</li><li>商品素材：约束主体外观、颜色、材质与标识一致</li><li>Skill 规则：作为 AI 规划的唯一执行准则</li></ul></div><div className="skill-dev-auto-storyboard__status"><CheckCircle2 size={15} /> 自动生成</div></div><details className="skill-dev-auto-storyboard__advanced"><summary>高级限制</summary><div><label><span>最多分镜数</span><select disabled={readOnly} value={draft.shotPlanning.maxShots} onChange={(event) => patch({ shotPlanning: { ...draft.shotPlanning, maxShots: Number(event.target.value) } })}>{[6,8,10,12].map((value) => <option key={value} value={value}>{value} 镜</option>)}</select></label><label><span>参考视频采样</span><select disabled={readOnly} value={draft.shotPlanning.referenceFrameCount} onChange={(event) => patch({ shotPlanning: { ...draft.shotPlanning, referenceFrameCount: Number(event.target.value) } })}>{[4,6,8,10].map((value) => <option key={value} value={value}>{value} 张关键帧</option>)}</select></label></div><small>这些参数只限制 AI 的分析范围，不是固定的分镜模板。</small></details></section>
          </div></> : <div className="skill-dev-editor__empty"><Layers3 size={28} /><h2>选择或创建一个视频 Skill</h2></div>}
      </section>
      <aside className="skill-dev-publish skill-dev-publish--video">
        {draft && <><div className="skill-dev-publish__heading"><div><strong>运营端预览</strong><small>{readOnly ? '系统模板尚未创建编辑版本' : record?.published ? '当前已有已发布版本' : '草稿尚未发布'}</small></div><Eye size={17} /></div><article className="skill-dev-preview-card"><span><Clapperboard size={22} /></span><div><strong>{draft.title}</strong><p>{draft.description}</p><small>AI 自动识别分镜 · 只输出提示词</small></div></article><div className="skill-dev-checklist"><strong><CheckCircle2 size={15} /> 发布检查</strong><p className={draft.title.trim().length >= 2 && draft.description.trim().length >= 8 ? 'is-ready' : ''}>{draft.title.trim().length >= 2 && draft.description.trim().length >= 8 ? <Check size={14} /> : <span />}名称和用途清晰</p><p className={draft.requiredMaterials.length ? 'is-ready' : ''}>{draft.requiredMaterials.length ? <Check size={14} /> : <span />}至少一个必传素材</p><p className={draft.instruction.trim().length >= 20 ? 'is-ready' : ''}>{draft.instruction.trim().length >= 20 ? <Check size={14} /> : <span />}执行规则已填写</p><p className={draft.shotPlanning.mode === 'ai-auto' ? 'is-ready' : ''}>{draft.shotPlanning.mode === 'ai-auto' ? <Check size={14} /> : <span />}AI 自动分镜已启用</p></div>{readOnly ? <div className="skill-dev-publish__actions skill-dev-publish__actions--system"><button className="skill-dev-primary-action" type="button" onClick={createOverride}><Pencil size={15} /> 创建可编辑版本</button><p>创建后，你可修改系统预设并发布；系统原版会保留，随时可恢复。</p></div> : record && <div className="skill-dev-publish__actions"><button className="skill-dev-primary-action" type="button" disabled={!ready} onClick={publish}><Send size={15} /> {record.published ? '发布新版本' : '发布到运营端'}</button>{record.published && <button type="button" onClick={() => { unpublishLocalVideoSkill(record.id); pushToast({ tone: 'info', title: '已下架当前发布版本' }); }}>下架</button>}<div className="skill-dev-danger-zone"><span>{record.overridesBundled ? '恢复系统默认' : '删除草稿'}</span><small>{record.overridesBundled ? '删除本地覆盖后，运营端将恢复系统原版。' : '此操作会移除本地草稿。'}</small><button type="button" className="is-danger" onClick={remove}><Trash2 size={14} /> {record.overridesBundled ? '恢复系统默认' : '删除草稿'}</button></div></div>}</>}
      </aside>
    </div><ToastViewport />
  </main>;
}
