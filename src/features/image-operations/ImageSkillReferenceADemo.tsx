import {
  Check,
  ChevronDown,
  ImagePlus,
  LoaderCircle,
  Trash2,
  WandSparkles,
  X,
} from 'lucide-react';
import { useEffect, useState, type CSSProperties } from 'react';
import {
  IMAGE_SKILLS,
  type ImageSkillDefinition,
} from '../../canvas/imageSkills/imageSkillRegistry';
import { ImageSkillCommandPalette } from '../../components/canvas/image-skill/ImageSkillCommandPalette';
import {
  ImageSkillOperationsFooter,
  ImageSkillOperationsHeader,
  ImageSkillOperationsStatusBar,
} from '../../components/canvas/image-skill/ImageSkillOperationsChrome';

const REFERENCE_A_SOURCE = '/demo/reference-a-source.png';
const REFERENCE_A_WIDTH = 1672;

interface Crop {
  x: number;
  y: number;
  width: number;
  height: number;
}

const resultCrops: Crop[] = [
  { x: 641, y: 231, width: 235, height: 148 },
  { x: 890, y: 231, width: 235, height: 148 },
  { x: 1140, y: 231, width: 235, height: 148 },
  { x: 1390, y: 231, width: 235, height: 148 },
  { x: 641, y: 395, width: 235, height: 148 },
  { x: 890, y: 395, width: 235, height: 148 },
  { x: 1140, y: 395, width: 235, height: 148 },
  { x: 1390, y: 395, width: 235, height: 148 },
];

const referenceCrops: Crop[] = [
  { x: 258, y: 419, width: 98, height: 95 },
  { x: 370, y: 419, width: 98, height: 95 },
  { x: 481, y: 419, width: 98, height: 95 },
];

const demoCinematicSkill: ImageSkillDefinition = {
  id: 'cinematic-realism-demo',
  kind: 'image-generate',
  version: 1,
  title: '电影级写实风格 Skill',
  shortTitle: '电影写实',
  description: '电影光影、真实材质与克制的场景叙事',
  category: 'creative',
  categoryLabel: '创意与处理',
  icon: 'creative',
  instruction: '生成具有电影级光影、真实材质与空间层次的写实画面。',
  briefLabel: '画面需求',
  briefPlaceholder: '描述主体、环境与镜头氛围。',
  defaultPlatform: 'none',
  defaultStylePreset: 'none',
  defaultAspectRatio: '16:9',
  defaultImageSize: '2K',
  defaultCount: 8,
  referenceRecommended: true,
  badge: 'DEMO',
};

const demoSkills = [demoCinematicSkill, ...IMAGE_SKILLS];

interface ReferenceCropProps {
  crop: Crop;
  alt: string;
  className?: string;
}

function ReferenceCrop({ crop, alt, className = '' }: ReferenceCropProps) {
  const imageStyle: CSSProperties = {
    width: `${(REFERENCE_A_WIDTH / crop.width) * 100}%`,
    left: `${-(crop.x / crop.width) * 100}%`,
    top: `${-(crop.y / crop.height) * 100}%`,
  };
  return (
    <span
      className={`image-skill-reference-a-demo__crop ${className}`}
      style={{ aspectRatio: `${crop.width} / ${crop.height}` }}
    >
      <img src={REFERENCE_A_SOURCE} alt={alt} draggable={false} style={imageStyle} />
    </span>
  );
}

interface ImageSkillReferenceADemoProps {
  qaMode: boolean;
  onClose: () => void;
  onOpenWorkspace: () => void;
}

export function ImageSkillReferenceADemo({
  qaMode,
  onClose,
  onOpenWorkspace,
}: ImageSkillReferenceADemoProps) {
  const [queueActive, setQueueActive] = useState(true);
  const [skillPaletteOpen, setSkillPaletteOpen] = useState(false);
  const [selectedSkillId, setSelectedSkillId] = useState(demoCinematicSkill.id);
  const [pinnedSkillIds, setPinnedSkillIds] = useState([
    demoCinematicSkill.id,
    'product-scene',
    'conversation-edit',
  ]);
  const selectedSkill = demoSkills.find((skill) => skill.id === selectedSkillId) ?? demoCinematicSkill;

  useEffect(() => {
    function openPalette(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLocaleLowerCase() !== 'k') return;
      event.preventDefault();
      setSkillPaletteOpen(true);
    }
    window.addEventListener('keydown', openPalette);
    return () => window.removeEventListener('keydown', openPalette);
  }, []);

  return (
    <div className="image-skill-workbench image-skill-reference-a-demo" data-testid="image-skill-reference-a-demo">
      <section
        className={`image-skill-workbench__chrome image-skill-workbench__chrome--reference-a image-skill-workbench__chrome--operations-fusion has-progress ${qaMode ? 'has-visual-regression' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="image-skill-workbench-title"
      >
        <ImageSkillOperationsHeader
          skillTitle={selectedSkill.title}
          paletteOpen={skillPaletteOpen}
          taskQueueCount={queueActive ? 2 : 0}
          generating={queueActive}
          canGenerate
          onOpenSkill={() => setSkillPaletteOpen(true)}
          onOpenQueue={() => setQueueActive(true)}
          onOpenHistory={() => undefined}
          onGenerateNext={() => setQueueActive(true)}
          onReturnWorkspace={onOpenWorkspace}
          onClose={onClose}
        />

        <ImageSkillOperationsStatusBar
          inputReady
          hasPromptVariants
          canGenerate
          running={queueActive}
          queuedTaskCount={queueActive ? 1 : 0}
        />

        <div className="image-skill-workbench__body mobile-pane-task">
          <aside className="image-skill-task-panel image-skill-prompt-flow image-skill-reference-a-form" aria-label="Reference A 演示输入">
            <div className="image-skill-reference-a-form__scroll">
              <section className="image-skill-reference-a-section">
                <header className="image-skill-reference-a-heading"><span>1</span><strong>输入需求</strong></header>
                <label className="image-skill-reference-a-brief">
                  <textarea
                    readOnly
                    value="一位宇航员在月球表面行走，背对镜头，远处是地球升起在黑色太空中，电影级光影，超写实。"
                  />
                  <small>47/1000</small>
                </label>
                <div className="image-skill-reference-a-hints">
                  <span>推荐标签：</span><em>宇航员</em><em>月球</em><em>地球</em><em>太空</em><em>电影光影</em><em>写实</em>
                  <b>6/10 <ChevronDown size={12} /></b>
                </div>
              </section>

              <section className="image-skill-reference-a-section image-skill-reference-a-demo__references">
                <header className="image-skill-reference-a-heading"><span>2</span><strong>参考素材</strong></header>
                <div className="image-skill-reference-a-demo__reference-grid">
                  <button type="button" className="image-skill-reference-a-demo__upload">
                    <ImagePlus size={19} /><span>点击或拖拽上传参考图（可选）</span>
                  </button>
                  {referenceCrops.map((crop, index) => (
                    <button type="button" className="image-skill-reference-a-demo__reference" key={`${crop.x}-${crop.y}`}>
                      <ReferenceCrop crop={crop} alt={`演示参考素材 ${index + 1}`} />
                      <span aria-hidden="true"><X size={12} /></span>
                    </button>
                  ))}
                </div>
                <details className="image-skill-reference-a-material-advice"><summary>素材建议 <ChevronDown size={13} /></summary></details>
              </section>

              <section className="image-skill-reference-a-section image-skill-reference-a-prompt-section">
                <header className="image-skill-reference-a-heading"><span>3</span><strong>Prompt 方案</strong><em>智能推荐</em></header>
                <article className="image-skill-reference-a-current-prompt">
                  <button type="button" aria-pressed="true">
                    <span><Check size={12} /></span>
                    <div><strong>方案 A　电影级写实（推荐）</strong><small>突出电影光影与写实细节，适合高质感场景生成</small></div>
                    <em>当前使用</em><ChevronDown size={14} />
                  </button>
                </article>
                <details className="image-skill-reference-a-switch-prompt"><summary>切换方案 <ChevronDown size={14} /></summary></details>
              </section>

              <footer className="image-skill-reference-a-footer">
                <button className="image-skill-generate image-skill-generate--reference-a" type="button" onClick={() => setQueueActive(true)}>
                  <WandSparkles size={18} /> 生成图片
                </button>
                <small>预计消耗 8 张算力点（当前可用 126 张）</small>
              </footer>
            </div>
          </aside>

          <section className="image-skill-results image-skill-reference-a-results" aria-label="Reference A 演示结果">
            <div className="image-skill-reference-a-results__scroll">
              <section className="image-skill-reference-a-current-batch">
                <header><strong>当前批次</strong></header>
                <div className="image-skill-reference-a-current-batch__meta">
                  <div><strong>第 1 批 · 2025-05-19 14:35</strong><span>已完成</span></div>
                  <div><small>共 8 张（4 列 × 2 行）</small><button type="button">批量操作 <ChevronDown size={14} /></button></div>
                </div>
                <div className="image-skill-reference-a-current-batch__grid">
                  {resultCrops.map((crop, index) => (
                    <article className={`image-skill-reference-a-result ${index === 0 ? 'is-selected' : ''}`} key={`${crop.x}-${crop.y}`}>
                      <button type="button" aria-label={`演示结果 ${index + 1}`}>
                        <ReferenceCrop crop={crop} alt={`宇航员演示结果 ${index + 1}`} />
                        {index === 0 ? <span><Check size={12} /> 当前采用</span> : null}
                      </button>
                    </article>
                  ))}
                </div>
              </section>

              <section className="image-skill-reference-a-queue" aria-live="polite">
                <header>
                  <strong>生成队列（{queueActive ? 1 : 0}）</strong>
                  {queueActive ? <button type="button" onClick={() => setQueueActive(false)}><Trash2 size={13} /> 清空队列</button> : null}
                </header>
                {queueActive ? (
                  <>
                    <div><span><LoaderCircle className="is-spinning" size={16} /></span><strong>第 2 批生成中</strong><em>进行中...</em><small>预计剩余 02:18</small></div>
                    <div className="image-skill-reference-a-queue__progress"><span /></div>
                  </>
                ) : <p className="image-skill-reference-a-demo__queue-empty">暂无排队任务，点击“生成图片”重新演示。</p>}
              </section>

              <section className="image-skill-reference-a-history">
                <header><strong>历史批次</strong><button type="button">查看全部历史 ›</button></header>
                <div className="image-skill-reference-a-history__grid">
                  {[3, 2, 1].map((batch, batchIndex) => (
                    <article className={batchIndex === 0 ? 'is-selected' : ''} key={batch}>
                      <header><div><strong>第 {batch} 批</strong><small>2025-05-19 {batchIndex === 0 ? '13:22' : batchIndex === 1 ? '11:08' : '09:41'}</small></div><div><span>共 8 张</span><em>已完成</em></div></header>
                      <button type="button" aria-label={`查看第 ${batch} 批`}>
                        {resultCrops.slice(batchIndex, batchIndex + 4).map((crop, index) => (
                          <ReferenceCrop crop={crop} alt={`历史缩略图 ${index + 1}`} key={`${batch}-${crop.x}`} />
                        ))}
                      </button>
                    </article>
                  ))}
                </div>
              </section>
            </div>
          </section>
        </div>

        <ImageSkillOperationsFooter
          skillTitle={selectedSkill.title}
          imageSize="2K"
          aspectRatio="16:9"
          model="Image 2"
          strength={80}
          count={4}
          onOpenSkill={() => setSkillPaletteOpen(true)}
        />

        <ImageSkillCommandPalette
          open={skillPaletteOpen}
          skills={demoSkills}
          currentSkill={selectedSkill}
          currentCount={selectedSkill.defaultCount}
          currentAspectRatio={selectedSkill.defaultAspectRatio}
          currentImageSize={selectedSkill.defaultImageSize}
          pinnedSkillIds={pinnedSkillIds}
          maxPinnedSkills={5}
          getDraftImpact={(skill) => ({
            brief: skill.id === selectedSkill.id ? '保留当前需求文本' : '保留当前手动输入的需求',
            prompt: skill.id === selectedSkill.id ? '保留当前 Prompt 方案' : '现有方案不迁移，需按新 Skill 重新生成',
            references: '现有 3 张参考图继续保留',
          })}
          onTogglePinned={(skillId) => setPinnedSkillIds((current) => (
            current.includes(skillId)
              ? current.filter((id) => id !== skillId)
              : [...current, skillId].slice(0, 5)
          ))}
          onRestoreDefaultPins={() => setPinnedSkillIds([
            demoCinematicSkill.id,
            'product-scene',
            'conversation-edit',
          ])}
          onApply={(skill) => {
            setSelectedSkillId(skill.id);
            setSkillPaletteOpen(false);
          }}
          onClose={() => setSkillPaletteOpen(false)}
        />

        {qaMode ? (
          <div className="image-skill-reference-a-demo__qa-overlay" aria-hidden="true">
            <span className="qa-gutter">16px gutter</span>
            <span className="qa-columns">36% / 64% columns</span>
            <span className="qa-grid">4×2 result grid</span>
            <span className="qa-rhythm">8px rhythm</span>
          </div>
        ) : null}
      </section>
    </div>
  );
}
