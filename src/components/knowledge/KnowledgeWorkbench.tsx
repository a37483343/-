import type { ReactNode } from 'react';
import type { KnowledgeSectionId } from '../../knowledge/panel/knowledgePanelModel';

export interface KnowledgePanelSectionItem {
  id: KnowledgeSectionId;
  title: string;
  summary: string;
  badge?: number;
}

interface KnowledgeWorkbenchProps {
  sectionItems: KnowledgePanelSectionItem[];
  activeSection: KnowledgeSectionId;
  activeSectionItem: KnowledgePanelSectionItem;
  onSectionChange: (sectionId: KnowledgeSectionId) => void;
  children: ReactNode;
}

export function KnowledgeWorkbench({
  sectionItems,
  activeSection,
  activeSectionItem,
  onSectionChange,
  children,
}: KnowledgeWorkbenchProps) {
  return (
    <div className="knowledge-workbench">
      <nav className="knowledge-module-nav" aria-label="Knowledge modules">
        {sectionItems.map((item) => (
          <button
            key={item.id}
            type="button"
            className={activeSection === item.id ? 'is-active' : ''}
            onClick={() => onSectionChange(item.id)}
          >
            <span>
              <strong>{item.title}</strong>
              <small>{item.summary}</small>
            </span>
            {item.badge ? <em>{item.badge}</em> : null}
          </button>
        ))}
      </nav>

      <section className="knowledge-module-panel" aria-label={activeSectionItem.title}>
        <div className="knowledge-module-heading">
          <div>
            <strong>{activeSectionItem.title}</strong>
            <span>{activeSectionItem.summary}</span>
          </div>
          {activeSectionItem.badge ? <em>{activeSectionItem.badge}</em> : null}
        </div>

        {children}
      </section>
    </div>
  );
}
