import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CircleHelp,
  Image as ImageIcon,
  Send,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { isImageSkillPlanningStartRequest } from '../../../canvas/imageSkills/imageSkillConversationFlow';
import {
  createImageSkillQuickReplyGroupsFromValues,
  filterImageSkillQuickReplyGroupsBySkill,
  normalizeImageSkillQuickReplyGroups,
  normalizeImageSkillQuickReplies,
} from '../../../canvas/imageSkills/imageSkillPromptVariants';
import type { ImageSkillDefinition } from '../../../canvas/imageSkills/imageSkillRegistry';
import type { CanvasImageSkillConversationMessage } from '../../../types';
import { CanvasAssetPreview } from '../nodes/image-preview/CanvasAssetPreview';
import { ImageSkillQuickReplyOptions } from './ImageSkillQuickReplyOptions';

interface ImageSkillRecognitionCardProps {
  message: CanvasImageSkillConversationMessage;
  skill: Pick<ImageSkillDefinition, 'instruction' | 'assistantPolicy'>;
  previewAssetId?: string;
  active: boolean;
  disabled: boolean;
  onQuickReply: (reply: string) => void;
}

const DEFAULT_VISIBLE_FINDINGS = 3;

function missingInformationLabel(message: CanvasImageSkillConversationMessage) {
  if (message.missingFields?.length) {
    return message.missingFields.join('、');
  }
  return message.content;
}

export function ImageSkillRecognitionCard({
  message,
  skill,
  previewAssetId,
  active,
  disabled,
  onQuickReply,
}: ImageSkillRecognitionCardProps) {
  const [collapsed, setCollapsed] = useState(!active);
  const [showAllFindings, setShowAllFindings] = useState(false);
  const [customReply, setCustomReply] = useState('');
  const findings = message.findings ?? [];
  const explicitQuickReplyGroups = active
    ? normalizeImageSkillQuickReplyGroups(message.quickReplyGroups ?? [])
    : [];
  const quickReplySource = active ? message.quickReplies ?? [] : [];
  const baseQuickReplyGroups = explicitQuickReplyGroups.length
    ? explicitQuickReplyGroups
    : createImageSkillQuickReplyGroupsFromValues(quickReplySource);
  const baseQuickReplies = active
    ? normalizeImageSkillQuickReplies(quickReplySource)
    : [];
  // Validate persisted/model-authored choices against the active Skill. This
  // only removes unsupported generic branches; it never injects replacements.
  const groundedChoices = filterImageSkillQuickReplyGroupsBySkill(
    baseQuickReplyGroups,
    baseQuickReplies,
    skill,
  );
  const quickReplyGroups = groundedChoices.groups;
  const quickReplies = groundedChoices.quickReplies;
  const actionableReplies = quickReplyGroups.flatMap((group) => (
    group.choices.map((choice) => choice.reply)
  ));
  const activeReplies = actionableReplies.length ? actionableReplies : quickReplies;
  const planningOnlyAction = activeReplies.length === 1
    && isImageSkillPlanningStartRequest(activeReplies[0]);
  const pending = message.status === 'needs-input';
  const missingLabel = missingInformationLabel(message);
  const title = message.imageSummary?.title || (previewAssetId ? '本轮参考素材' : '图片识别结果');
  const subtitle = message.imageSummary?.subtitle || 'AI 已完成素材识别';
  const visibleFindings = showAllFindings
    ? findings
    : findings.slice(0, DEFAULT_VISIBLE_FINDINGS);

  useEffect(() => {
    setCollapsed(!active);
    if (!active) setShowAllFindings(false);
    setCustomReply('');
  }, [active, message.id]);

  function submitCustomReply() {
    const reply = customReply.trim();
    if (!reply || disabled) return;
    setCustomReply('');
    onQuickReply(reply);
  }

  return (
    <section
      className={'image-skill-recognition-card ' + (pending ? 'is-pending' : 'is-ready') + (collapsed ? ' is-collapsed' : '')}
      aria-label="图片识别结果"
    >
      <header className="image-skill-recognition-card__header">
        <div>
          <CheckCircle2 size={18} aria-hidden="true" />
          <strong>图片识别完成</strong>
          <span>{findings.length} 项信息</span>
        </div>
        <button
          type="button"
          aria-expanded={!collapsed}
          onClick={() => setCollapsed((value) => !value)}
        >
          {collapsed ? '展开' : '收起'}
          {collapsed ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
        </button>
      </header>

      {collapsed ? (
        <p className="image-skill-recognition-card__collapsed-summary">
          <strong>{title}</strong>
          <span>{pending && active ? '仍有信息待确认' : active ? subtitle : '识别结果已保留'}</span>
        </p>
      ) : (
        <div className="image-skill-recognition-card__body">
          <div className="image-skill-recognition-card__summary">
            <div className="image-skill-recognition-card__thumbnail">
              {previewAssetId ? (
                <CanvasAssetPreview assetId={previewAssetId} alt={title} renderMode="preview" />
              ) : (
                <ImageIcon size={24} aria-hidden="true" />
              )}
            </div>
            <div>
              <strong>{title}</strong>
              <span>{subtitle}</span>
            </div>
          </div>

          <section className="image-skill-recognition-card__findings">
            <h4>已识别</h4>
            <ul>
              {visibleFindings.map((finding) => <li key={finding}>{finding}</li>)}
            </ul>
          </section>

          {pending ? (
            <section className="image-skill-recognition-card__pending">
              <header>
                {planningOnlyAction
                  ? <CheckCircle2 size={16} aria-hidden="true" />
                  : <CircleHelp size={16} aria-hidden="true" />}
                <strong>
                  {planningOnlyAction
                    ? '信息已确认'
                    : `还差${message.missingFields?.length ? ` ${message.missingFields.length} 项` : '一些'}确认`}
                </strong>
              </header>
              <p>{planningOnlyAction ? '识别结果已保留，可直接进入策划阶段。' : missingLabel}</p>
              <ImageSkillQuickReplyOptions
                groups={quickReplyGroups}
                replies={quickReplies}
                disabled={disabled}
                onQuickReply={onQuickReply}
                variant="recognition"
              />
              {!planningOnlyAction ? (
                <form
                  className="image-skill-recognition-card__custom-reply"
                  onSubmit={(event) => {
                    event.preventDefault();
                    submitCustomReply();
                  }}
                >
                  <input
                    value={customReply}
                    disabled={disabled}
                    maxLength={500}
                    placeholder="其他国家、平台或补充要求"
                    aria-label="填写其他目标国家、平台或补充要求"
                    onChange={(event) => setCustomReply(event.target.value)}
                  />
                  <button
                    type="submit"
                    disabled={disabled || !customReply.trim()}
                    aria-label="提交自定义答案"
                    title="提交自定义答案"
                  >
                    <Send size={15} aria-hidden="true" />
                  </button>
                </form>
              ) : null}
            </section>
          ) : (
            <ImageSkillQuickReplyOptions
              groups={quickReplyGroups}
              replies={quickReplies}
              disabled={disabled}
              onQuickReply={onQuickReply}
              variant="recognition"
            />
          )}

          {findings.length > DEFAULT_VISIBLE_FINDINGS ? (
            <button
              type="button"
              className="image-skill-recognition-card__details-toggle"
              aria-expanded={showAllFindings}
              onClick={() => setShowAllFindings((value) => !value)}
            >
              {showAllFindings ? '收起识别详情' : '查看全部识别详情'}
              {showAllFindings ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
            </button>
          ) : null}
        </div>
      )}
    </section>
  );
}
