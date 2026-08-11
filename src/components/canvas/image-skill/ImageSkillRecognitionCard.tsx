import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CircleHelp,
  Image as ImageIcon,
  Send,
  Sparkles,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { isImageSkillPlanningStartRequest } from '../../../canvas/imageSkills/imageSkillConversationFlow';
import type { CanvasImageSkillConversationMessage } from '../../../types';
import { CanvasAssetPreview } from '../nodes/image-preview/CanvasAssetPreview';

interface ImageSkillRecognitionCardProps {
  message: CanvasImageSkillConversationMessage;
  previewAssetId?: string;
  active: boolean;
  disabled: boolean;
  onQuickReply: (reply: string) => void;
}

const DEFAULT_VISIBLE_FINDINGS = 3;

export function imageSkillQuickReplyParts(reply: string) {
  const labeled = reply.trim().match(/^([A-Z])\s*[·|｜:：-]\s*(.+)$/i);
  return labeled
    ? { key: labeled[1].toUpperCase(), text: labeled[2].trim() }
    : { text: reply };
}

export function ImageSkillQuickReplyContent({ reply }: { reply: string }) {
  const parts = imageSkillQuickReplyParts(reply);
  return (
    <>
      {parts.key ? <span className="image-skill-quick-reply__key">{parts.key}</span> : null}
      <span className="image-skill-quick-reply__text">{parts.text}</span>
    </>
  );
}

function missingInformationLabel(message: CanvasImageSkillConversationMessage) {
  if (message.missingFields?.length) {
    return message.missingFields.join('、');
  }
  return message.content;
}

export function ImageSkillRecognitionCard({
  message,
  previewAssetId,
  active,
  disabled,
  onQuickReply,
}: ImageSkillRecognitionCardProps) {
  const [collapsed, setCollapsed] = useState(!active);
  const [showAllFindings, setShowAllFindings] = useState(false);
  const [customReply, setCustomReply] = useState('');
  const findings = message.findings ?? [];
  const quickReplies = active ? (message.quickReplies ?? []) : [];
  const planningOnlyAction = quickReplies.length === 1
    && isImageSkillPlanningStartRequest(quickReplies[0]);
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
                    : `还需要确认${message.missingFields?.length ? ` ${message.missingFields.length} 项` : '信息'}`}
                </strong>
              </header>
              <p>{planningOnlyAction ? '识别结果已保留，可直接进入策划阶段。' : missingLabel}</p>
              {quickReplies.length ? (
                <div className="image-skill-recognition-card__quick-replies" role="group" aria-label="快捷回答">
                  {quickReplies.map((reply) => (
                    <button
                      type="button"
                      className={[
                        isImageSkillPlanningStartRequest(reply) ? 'is-primary' : '',
                        imageSkillQuickReplyParts(reply).key ? 'is-labeled' : '',
                      ].filter(Boolean).join(' ') || undefined}
                      key={reply}
                      disabled={disabled}
                      onClick={() => onQuickReply(reply)}
                    >
                      {isImageSkillPlanningStartRequest(reply) ? <Sparkles size={13} aria-hidden="true" /> : null}
                      <ImageSkillQuickReplyContent reply={reply} />
                    </button>
                  ))}
                </div>
              ) : null}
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
          ) : quickReplies.length ? (
            <div className="image-skill-recognition-card__quick-replies" role="group" aria-label="快捷回答">
              {quickReplies.map((reply) => (
                <button
                  type="button"
                  className={[
                    isImageSkillPlanningStartRequest(reply) ? 'is-primary' : '',
                    imageSkillQuickReplyParts(reply).key ? 'is-labeled' : '',
                  ].filter(Boolean).join(' ') || undefined}
                  key={reply}
                  disabled={disabled}
                  onClick={() => onQuickReply(reply)}
                >
                  {isImageSkillPlanningStartRequest(reply) ? <Sparkles size={13} aria-hidden="true" /> : null}
                  <ImageSkillQuickReplyContent reply={reply} />
                </button>
              ))}
            </div>
          ) : null}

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
