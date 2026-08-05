import { Check, CirclePlus, Megaphone, Sparkles, Star, Wrench, X, type LucideIcon } from 'lucide-react';
import { useEffect } from 'react';
import type { SystemAnnouncement } from '../system-announcements/announcements';
import { GlassPanel } from './ui/GlassPanel';

interface SystemAnnouncementModalProps {
  announcement: SystemAnnouncement;
  onDismiss: () => void;
}

const announcementIconMeta: Record<SystemAnnouncement['cards'][number]['icon'], { Icon: LucideIcon; label: string }> = {
  feature: { Icon: CirclePlus, label: '新增' },
  major: { Icon: Star, label: '重点' },
  optimization: { Icon: Sparkles, label: '优化' },
  fix: { Icon: Wrench, label: '修复' },
};

function AnnouncementCardIcon({ icon }: { icon: SystemAnnouncement['cards'][number]['icon'] }) {
  const iconMeta = announcementIconMeta[icon] ?? announcementIconMeta.optimization;
  const CardIcon = iconMeta.Icon;

  return (
    <span className="system-announcement-card-icon" aria-label={iconMeta.label} title={iconMeta.label}>
      <CardIcon size={18} strokeWidth={2.25} />
    </span>
  );
}

function announcementCardDateTime(card: SystemAnnouncement['cards'][number]) {
  return card.publishedTime ? `${card.publishedAt} ${card.publishedTime}` : card.publishedAt;
}

export function SystemAnnouncementModal({ announcement, onDismiss }: SystemAnnouncementModalProps) {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onDismiss();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onDismiss]);

  return (
    <div
      className="system-announcement-modal"
      data-canvas-interactive="true"
      role="dialog"
      aria-modal="true"
      aria-labelledby="system-announcement-title"
      onPointerDown={(event) => {
        event.stopPropagation();
        if (event.target === event.currentTarget) {
          onDismiss();
        }
      }}
      onContextMenu={(event) => event.stopPropagation()}
      onWheel={(event) => event.stopPropagation()}
    >
      <GlassPanel
        className="system-announcement-panel"
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => event.stopPropagation()}
        onContextMenu={(event) => event.stopPropagation()}
      >
        <header className="system-announcement-header">
          <div>
            <span className="system-announcement-kicker">
              <Megaphone size={14} />
              {announcement.displayVersion}
            </span>
            <h2 id="system-announcement-title">{announcement.title}</h2>
            <p className="system-announcement-summary">{announcement.summary}</p>
          </div>
          <button
            className="system-announcement-close"
            type="button"
            title="关闭并标记为已读"
            aria-label="关闭并标记公告为已读"
            onClick={onDismiss}
          >
            <X size={18} />
          </button>
        </header>

        <div className="system-announcement-list">
          {announcement.cards.map((card) => (
            <article
              className={[
                'system-announcement-card',
                `system-announcement-card--${card.tone}`,
                card.emphasis === 'key' ? 'system-announcement-card--priority' : '',
              ].filter(Boolean).join(' ')}
              key={card.id}
            >
              <span className="system-announcement-badge">{card.badge}</span>
              <time className="system-announcement-card-time" dateTime={card.publishedTime ? `${card.publishedAt}T${card.publishedTime}` : card.publishedAt}>
                新增于 {announcementCardDateTime(card)}
              </time>
              <h3>
                <AnnouncementCardIcon icon={card.icon} />
                {card.title}
              </h3>
              <p>{card.description}</p>
              <div className="system-announcement-tags" aria-label={`${card.title} 标签`}>
                {card.tags.map((tag) => (
                  <span key={tag}>{tag}</span>
                ))}
              </div>
            </article>
          ))}
        </div>

        <footer className="system-announcement-footer">
          <span>标记已读后，本版本不再自动弹出；仍可从顶部公告入口再次查看。</span>
          <button
            className="primary-button system-announcement-read-button"
            type="button"
            autoFocus
            onClick={onDismiss}
          >
            <Check size={17} strokeWidth={2.4} />
            标记已读
          </button>
        </footer>
      </GlassPanel>
    </div>
  );
}
