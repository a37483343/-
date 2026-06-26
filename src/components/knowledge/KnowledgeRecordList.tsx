import { Trash2 } from 'lucide-react';
import { memo, useCallback, useEffect, useMemo, useRef, useState, type UIEvent } from 'react';
import {
  visibleKnowledgeUserTags as visibleUserTags,
  type KnowledgeRecord,
} from '../../knowledge/panel/knowledgePanelServices';
import {
  categoryLabelFromRecord,
  domainLabelFromRecord,
  knowledgePreview,
  typeLabel,
} from '../../knowledge/panel/knowledgePanelModel';

const VIRTUAL_RECORD_THRESHOLD = 80;
const VIRTUAL_RECORD_DESKTOP_ROW_HEIGHT = 340;
const VIRTUAL_RECORD_COMPACT_ROW_HEIGHT = 420;
const VIRTUAL_RECORD_COMPACT_WIDTH = 560;
const VIRTUAL_RECORD_OVERSCAN = 5;

interface KnowledgeRecordListProps {
  records: KnowledgeRecord[];
  sourceLabelForRecord: (record: KnowledgeRecord) => string | undefined;
  onEditRecord: (record: KnowledgeRecord) => void;
  onDeleteRecord: (record: KnowledgeRecord) => void;
}

interface KnowledgeRecordItemProps {
  record: KnowledgeRecord;
  sourceLabelForRecord: (record: KnowledgeRecord) => string | undefined;
  onEditRecord: (record: KnowledgeRecord) => void;
  onDeleteRecord: (record: KnowledgeRecord) => void;
}

function recordMeta(record: KnowledgeRecord, sourceLabelForRecord: (record: KnowledgeRecord) => string | undefined) {
  return [
    domainLabelFromRecord(record),
    categoryLabelFromRecord(record),
    visibleUserTags(record.tags).join(', ') || '无标签',
    record.metadata?.scope,
    record.metadata?.taskType,
    sourceLabelForRecord(record),
    new Date(record.updatedAt).toLocaleString(),
  ].filter(Boolean).join(' / ');
}

const KnowledgeRecordItem = memo(function KnowledgeRecordItem({
  record,
  sourceLabelForRecord,
  onEditRecord,
  onDeleteRecord,
}: KnowledgeRecordItemProps) {
  return (
    <article className="knowledge-list-item">
      <div>
        <span>{typeLabel(record.type)}</span>
        <strong>{record.title}</strong>
        <small>{recordMeta(record, sourceLabelForRecord)}</small>
      </div>
      <p className="knowledge-list-preview">{knowledgePreview(record)}</p>
      <div className="knowledge-list-actions">
        <button type="button" onClick={() => onEditRecord(record)}>编辑</button>
        <button type="button" onClick={() => onDeleteRecord(record)}>
          <Trash2 size={13} /> 删除
        </button>
      </div>
    </article>
  );
});

export const KnowledgeRecordList = memo(function KnowledgeRecordList({
  records,
  sourceLabelForRecord,
  onEditRecord,
  onDeleteRecord,
}: KnowledgeRecordListProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const scrollFrameRef = useRef<number | null>(null);
  const pendingScrollTopRef = useRef(0);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 });
  const rowHeight = viewportSize.width > 0 && viewportSize.width < VIRTUAL_RECORD_COMPACT_WIDTH
    ? VIRTUAL_RECORD_COMPACT_ROW_HEIGHT
    : VIRTUAL_RECORD_DESKTOP_ROW_HEIGHT;

  const handleScroll = useCallback((event: UIEvent<HTMLDivElement>) => {
    pendingScrollTopRef.current = event.currentTarget.scrollTop;
    if (scrollFrameRef.current !== null) {
      return;
    }
    scrollFrameRef.current = window.requestAnimationFrame(() => {
      scrollFrameRef.current = null;
      setScrollTop(pendingScrollTopRef.current);
    });
  }, []);

  useEffect(() => {
    const node = scrollRef.current;
    if (!node) {
      return;
    }

    const updateViewportSize = () => {
      const nextSize = { width: node.clientWidth, height: node.clientHeight };
      setViewportSize((currentSize) => (
        currentSize.width === nextSize.width && currentSize.height === nextSize.height
          ? currentSize
          : nextSize
      ));
    };

    updateViewportSize();
    if (typeof ResizeObserver !== 'undefined') {
      const resizeObserver = new ResizeObserver(updateViewportSize);
      resizeObserver.observe(node);
      return () => resizeObserver.disconnect();
    }

    window.addEventListener('resize', updateViewportSize);
    return () => window.removeEventListener('resize', updateViewportSize);
  }, []);

  useEffect(() => () => {
    if (scrollFrameRef.current !== null) {
      window.cancelAnimationFrame(scrollFrameRef.current);
    }
  }, []);

  const virtualWindow = useMemo(() => {
    const measuredHeight = viewportSize.height || rowHeight * 2;
    const maxStartIndex = Math.max(records.length - 1, 0);
    const startIndex = Math.min(
      Math.max(0, Math.floor(scrollTop / rowHeight) - VIRTUAL_RECORD_OVERSCAN),
      maxStartIndex,
    );
    const endIndex = Math.min(
      records.length,
      Math.max(
        startIndex + 1,
        Math.ceil((scrollTop + measuredHeight) / rowHeight) + VIRTUAL_RECORD_OVERSCAN,
      ),
    );

    return records.slice(startIndex, endIndex).map((record, offset) => ({
      index: startIndex + offset,
      record,
    }));
  }, [records, rowHeight, scrollTop, viewportSize.height]);

  if (records.length === 0) {
    return (
      <div className="knowledge-module-scroll knowledge-list">
        <p className="muted-text">暂无匹配知识。</p>
      </div>
    );
  }

  if (records.length <= VIRTUAL_RECORD_THRESHOLD) {
    return (
      <div className="knowledge-module-scroll knowledge-list">
        {records.map((record) => (
          <KnowledgeRecordItem
            key={record.id}
            record={record}
            sourceLabelForRecord={sourceLabelForRecord}
            onEditRecord={onEditRecord}
            onDeleteRecord={onDeleteRecord}
          />
        ))}
      </div>
    );
  }

  return (
    <div
      className="knowledge-module-scroll knowledge-list knowledge-list--virtual"
      onScroll={handleScroll}
      ref={scrollRef}
    >
      <div className="knowledge-list-virtual-spacer" style={{ height: records.length * rowHeight }}>
        {virtualWindow.map(({ index, record }) => (
          <div
            className="knowledge-list-virtual-row"
            key={record.id}
            style={{ height: rowHeight, transform: `translate3d(0, ${index * rowHeight}px, 0)` }}
          >
            <KnowledgeRecordItem
              record={record}
              sourceLabelForRecord={sourceLabelForRecord}
              onEditRecord={onEditRecord}
              onDeleteRecord={onDeleteRecord}
            />
          </div>
        ))}
      </div>
    </div>
  );
});
