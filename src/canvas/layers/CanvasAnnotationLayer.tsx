import { memo, useCallback, useRef, type PointerEvent, type ReactNode } from 'react';
import {
  annotationGeometryForRect,
  imageAnnotationRectForNode,
  type AnnotationRect,
  type WorldAnnotationGeometry,
} from '../annotations/annotationGeometry';
import type {
  CanvasImageAnnotation,
  CanvasImageAnnotationType,
  CanvasImageMoveScaleOperation,
  CanvasImageMoveScaleState,
  CanvasImageTransformRect,
  CanvasNodeData,
  CanvasPoint,
} from '../../types';

export interface AnnotationDraft {
  nodeId: string;
  type: CanvasImageAnnotationType;
  imageRect?: AnnotationRect;
  start: CanvasPoint;
  end: CanvasPoint;
  color: string;
  strokeWidth: number;
}

export interface MoveScaleDraftPreview {
  nodeId: string;
  imageRect?: AnnotationRect;
  start: CanvasPoint;
  end: CanvasPoint;
}

interface CanvasAnnotationLayerProps {
  nodes: CanvasNodeData[];
  selectedNodeIds: string[];
  registerAnnotationFrameElement?: RegisterAnnotationFrameElement;
  selectedAnnotationId?: string;
  draft?: AnnotationDraft | null;
  moveScaleMode?: boolean;
  moveScaleDraft?: MoveScaleDraftPreview | null;
  activeMoveScale?: {
    nodeId: string;
    edit?: CanvasImageMoveScaleState;
    running?: boolean;
  };
  imageRects?: Record<string, AnnotationRect>;
  pendingAnnotation?: {
    nodeId: string;
    annotation: CanvasImageAnnotation;
    imageRect?: AnnotationRect;
  } | null;
  onSelectAnnotation?: (nodeId: string, annotationId: string) => void;
  onMoveScaleOperationChange?: (operation: CanvasImageMoveScaleOperation) => void;
  onMoveScaleStrengthChange?: (strength: number) => void;
  onClearMoveScale?: () => void;
  onRunMoveScale?: () => void;
}

type RegisterAnnotationFrameElement = (
  nodeId: string,
  element: SVGSVGElement | null,
  previousElement?: SVGSVGElement | null,
) => void;

function localizeGeometry(geometry: WorldAnnotationGeometry): WorldAnnotationGeometry {
  const { imageRect } = geometry;
  return {
    imageRect: {
      x: 0,
      y: 0,
      width: imageRect.width,
      height: imageRect.height,
    },
    start: {
      x: geometry.start.x - imageRect.x,
      y: geometry.start.y - imageRect.y,
    },
    end: {
      x: geometry.end.x - imageRect.x,
      y: geometry.end.y - imageRect.y,
    },
    labelPosition: {
      x: geometry.labelPosition.x - imageRect.x,
      y: geometry.labelPosition.y - imageRect.y,
    },
  };
}

function annotationGeometryForImageRect(annotation: CanvasImageAnnotation, imageRect: AnnotationRect) {
  return localizeGeometry(annotationGeometryForRect(annotation, imageRect));
}

function localDraftPoint(point: CanvasPoint, imageRect: AnnotationRect): CanvasPoint {
  return {
    x: point.x - imageRect.x,
    y: point.y - imageRect.y,
  };
}

function AnnotationFrame({
  nodeId,
  imageRect,
  selectable,
  registerFrameElement,
  children,
}: {
  nodeId: string;
  imageRect: AnnotationRect;
  selectable?: boolean;
  registerFrameElement?: RegisterAnnotationFrameElement;
  children: ReactNode;
}) {
  const frameElementRef = useRef<SVGSVGElement | null>(null);
  const setFrameElement = useCallback((element: SVGSVGElement | null) => {
    registerFrameElement?.(nodeId, element, frameElementRef.current);
    frameElementRef.current = element;
  }, [nodeId, registerFrameElement]);

  return (
    <svg
      ref={setFrameElement}
      className={[
        'canvas-annotation-frame',
        selectable ? 'is-selectable' : '',
      ].filter(Boolean).join(' ')}
      style={{
        left: imageRect.x,
        top: imageRect.y,
        width: imageRect.width,
        height: imageRect.height,
      }}
      viewBox={`0 0 ${Math.max(1, imageRect.width)} ${Math.max(1, imageRect.height)}`}
      focusable="false"
      data-annotation-node-id={nodeId}
    >
      {children}
    </svg>
  );
}

function annotationPath({ start, end }: Pick<WorldAnnotationGeometry, 'start' | 'end'>) {
  return `M ${start.x} ${start.y} L ${end.x} ${end.y}`;
}

function annotationEllipse({ start, end }: Pick<WorldAnnotationGeometry, 'start' | 'end'>) {
  const width = Math.max(1, Math.abs(end.x - start.x));
  const height = Math.max(1, Math.abs(end.y - start.y));
  return {
    cx: Math.min(start.x, end.x) + width / 2,
    cy: Math.min(start.y, end.y) + height / 2,
    rx: width / 2,
    ry: height / 2,
  };
}

function AnnotationLabel({
  annotation,
  geometry,
}: {
  annotation: CanvasImageAnnotation;
  geometry: WorldAnnotationGeometry;
}) {
  if (!annotation.label.trim()) {
    return null;
  }

  return (
    <foreignObject
      x={geometry.labelPosition.x}
      y={geometry.labelPosition.y}
      width={Math.max(120, geometry.imageRect.width * 0.36)}
      height={Math.max(36, geometry.imageRect.height * 0.22)}
      className="canvas-annotation-label-wrap"
    >
      <div className="canvas-annotation-label" style={{ color: annotation.color }}>
        {annotation.label}
      </div>
    </foreignObject>
  );
}

function AnnotationSelectionHandles({ geometry }: { geometry: WorldAnnotationGeometry }) {
  return (
    <>
      <circle className="canvas-annotation-handle" cx={geometry.start.x} cy={geometry.start.y} r="6" />
      <circle className="canvas-annotation-handle" cx={geometry.end.x} cy={geometry.end.y} r="6" />
    </>
  );
}

function AnnotationArrow({
  annotation,
  node,
  imageRect,
  selected,
  pending,
  onSelectAnnotation,
  registerFrameElement,
}: {
  annotation: CanvasImageAnnotation;
  node: CanvasNodeData;
  imageRect: AnnotationRect;
  selected: boolean;
  pending?: boolean;
  onSelectAnnotation?: (nodeId: string, annotationId: string) => void;
  registerFrameElement?: RegisterAnnotationFrameElement;
}) {
  const geometry = annotationGeometryForImageRect(annotation, imageRect);
  const markerId = `annotation-arrow-${annotation.id}`;
  const handleSelect = (event: PointerEvent<SVGPathElement>) => {
    if (!onSelectAnnotation) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    onSelectAnnotation(node.id, annotation.id);
  };
  return (
    <AnnotationFrame
      nodeId={node.id}
      imageRect={imageRect}
      selectable={Boolean(onSelectAnnotation)}
      registerFrameElement={registerFrameElement}
    >
      <g className={[
        'canvas-annotation',
        selected ? 'is-selected' : '',
        pending ? 'is-pending' : '',
      ].filter(Boolean).join(' ')}>
        <defs>
          <marker
            id={markerId}
            markerWidth="16"
            markerHeight="16"
            refX="13"
            refY="8"
            orient="auto"
            markerUnits="strokeWidth"
          >
            <path d="M 0 0 L 16 8 L 0 16 z" fill={annotation.color} />
          </marker>
        </defs>
        <path
          className="canvas-annotation-hitbox"
          d={annotationPath(geometry)}
          strokeWidth={Math.max(18, annotation.strokeWidth + 14)}
          onPointerDown={handleSelect}
        />
        <path
          className="canvas-annotation-arrow"
          d={annotationPath(geometry)}
          stroke={annotation.color}
          strokeWidth={annotation.strokeWidth}
          markerEnd={`url(#${markerId})`}
        />
        <AnnotationLabel annotation={annotation} geometry={geometry} />
        {selected ? <AnnotationSelectionHandles geometry={geometry} /> : null}
      </g>
    </AnnotationFrame>
  );
}

function AnnotationCircle({
  annotation,
  node,
  imageRect,
  selected,
  pending,
  onSelectAnnotation,
  registerFrameElement,
}: {
  annotation: CanvasImageAnnotation;
  node: CanvasNodeData;
  imageRect: AnnotationRect;
  selected: boolean;
  pending?: boolean;
  onSelectAnnotation?: (nodeId: string, annotationId: string) => void;
  registerFrameElement?: RegisterAnnotationFrameElement;
}) {
  const geometry = annotationGeometryForImageRect(annotation, imageRect);
  const ellipse = annotationEllipse(geometry);
  const handleSelect = (event: PointerEvent<SVGEllipseElement>) => {
    if (!onSelectAnnotation) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    onSelectAnnotation(node.id, annotation.id);
  };
  return (
    <AnnotationFrame
      nodeId={node.id}
      imageRect={imageRect}
      selectable={Boolean(onSelectAnnotation)}
      registerFrameElement={registerFrameElement}
    >
      <g className={[
        'canvas-annotation',
        selected ? 'is-selected' : '',
        pending ? 'is-pending' : '',
      ].filter(Boolean).join(' ')}>
        <ellipse
          className="canvas-annotation-hitbox"
          cx={ellipse.cx}
          cy={ellipse.cy}
          rx={ellipse.rx}
          ry={ellipse.ry}
          strokeWidth={Math.max(18, annotation.strokeWidth + 14)}
          onPointerDown={handleSelect}
        />
        <ellipse
          className="canvas-annotation-circle"
          cx={ellipse.cx}
          cy={ellipse.cy}
          rx={ellipse.rx}
          ry={ellipse.ry}
          stroke={annotation.color}
          strokeWidth={annotation.strokeWidth}
        />
        <AnnotationLabel annotation={annotation} geometry={geometry} />
        {selected ? <AnnotationSelectionHandles geometry={geometry} /> : null}
      </g>
    </AnnotationFrame>
  );
}

function DraftArrow({
  draft,
  imageRect,
  registerFrameElement,
}: {
  draft: AnnotationDraft;
  imageRect: AnnotationRect;
  registerFrameElement?: RegisterAnnotationFrameElement;
}) {
  const start = localDraftPoint(draft.start, imageRect);
  const end = localDraftPoint(draft.end, imageRect);
  return (
    <AnnotationFrame nodeId={draft.nodeId} imageRect={imageRect} registerFrameElement={registerFrameElement}>
      <g className="canvas-annotation is-draft">
        <path
          className="canvas-annotation-arrow"
          d={`M ${start.x} ${start.y} L ${end.x} ${end.y}`}
          stroke={draft.color}
          strokeWidth={draft.strokeWidth}
        />
        <circle className="canvas-annotation-handle" cx={start.x} cy={start.y} r="5" />
        <circle className="canvas-annotation-handle" cx={end.x} cy={end.y} r="5" />
        <rect
          className="canvas-annotation-target-frame"
          x={0}
          y={0}
          width={imageRect.width}
          height={imageRect.height}
        />
      </g>
    </AnnotationFrame>
  );
}

function DraftCircle({
  draft,
  imageRect,
  registerFrameElement,
}: {
  draft: AnnotationDraft;
  imageRect: AnnotationRect;
  registerFrameElement?: RegisterAnnotationFrameElement;
}) {
  const start = localDraftPoint(draft.start, imageRect);
  const end = localDraftPoint(draft.end, imageRect);
  const ellipse = annotationEllipse({ start, end });
  return (
    <AnnotationFrame nodeId={draft.nodeId} imageRect={imageRect} registerFrameElement={registerFrameElement}>
      <g className="canvas-annotation is-draft">
        <ellipse
          className="canvas-annotation-circle"
          cx={ellipse.cx}
          cy={ellipse.cy}
          rx={ellipse.rx}
          ry={ellipse.ry}
          stroke={draft.color}
          strokeWidth={draft.strokeWidth}
        />
        <circle className="canvas-annotation-handle" cx={start.x} cy={start.y} r="5" />
        <circle className="canvas-annotation-handle" cx={end.x} cy={end.y} r="5" />
        <rect
          className="canvas-annotation-target-frame"
          x={0}
          y={0}
          width={imageRect.width}
          height={imageRect.height}
        />
      </g>
    </AnnotationFrame>
  );
}

function DraftAnnotation({
  draft,
  imageRect,
  registerFrameElement,
}: {
  draft: AnnotationDraft;
  imageRect: AnnotationRect;
  registerFrameElement?: RegisterAnnotationFrameElement;
}) {
  return draft.type === 'circle-text'
    ? <DraftCircle draft={draft} imageRect={imageRect} registerFrameElement={registerFrameElement} />
    : <DraftArrow draft={draft} imageRect={imageRect} registerFrameElement={registerFrameElement} />;
}

function localMoveScaleRect(rect: CanvasImageTransformRect, imageRect: AnnotationRect) {
  return {
    x: rect.x * imageRect.width,
    y: rect.y * imageRect.height,
    width: rect.width * imageRect.width,
    height: rect.height * imageRect.height,
  };
}

function localDraftRect(draft: MoveScaleDraftPreview, imageRect: AnnotationRect) {
  const start = localDraftPoint(draft.start, imageRect);
  const end = localDraftPoint(draft.end, imageRect);
  const left = Math.min(start.x, end.x);
  const top = Math.min(start.y, end.y);
  return {
    x: left,
    y: top,
    width: Math.max(1, Math.abs(end.x - start.x)),
    height: Math.max(1, Math.abs(end.y - start.y)),
  };
}

function stopMoveScaleToolbarPointer(event: PointerEvent<HTMLElement>) {
  event.preventDefault();
  event.stopPropagation();
}

function MoveScaleFloatingBar({
  targetRect,
  edit,
  running,
  onOperationChange,
  onStrengthChange,
  onClear,
  onRun,
}: {
  targetRect: ReturnType<typeof localMoveScaleRect>;
  edit: CanvasImageMoveScaleState;
  running?: boolean;
  onOperationChange?: (operation: CanvasImageMoveScaleOperation) => void;
  onStrengthChange?: (strength: number) => void;
  onClear?: () => void;
  onRun?: () => void;
}) {
  const x = Math.max(0, targetRect.x + targetRect.width / 2 - 160);
  const y = targetRect.y + targetRect.height + 14;
  return (
    <foreignObject
      x={x}
      y={y}
      width={340}
      height={48}
      className="canvas-move-scale-toolbar-wrap"
    >
      <div
        className="canvas-move-scale-toolbar"
        onPointerDown={stopMoveScaleToolbarPointer}
        onClick={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          className={edit.operation === 'move' ? 'is-active' : undefined}
          title="移动选中对象"
          aria-pressed={edit.operation === 'move'}
          disabled={running}
          onClick={() => onOperationChange?.('move')}
        >
          移动
        </button>
        <button
          type="button"
          className={edit.operation === 'copy' ? 'is-active' : undefined}
          title="复制选中对象"
          aria-pressed={edit.operation === 'copy'}
          disabled={running}
          onClick={() => onOperationChange?.('copy')}
        >
          复制
        </button>
        <button
          type="button"
          title="降低改图强度"
          disabled={running || edit.strength <= 0}
          onClick={() => onStrengthChange?.(edit.strength - 10)}
        >
          -10
        </button>
        <span className="canvas-move-scale-strength" title="改图强度">+{edit.strength}</span>
        <button
          type="button"
          title="提高改图强度"
          disabled={running || edit.strength >= 100}
          onClick={() => onStrengthChange?.(edit.strength + 10)}
        >
          +10
        </button>
        <button
          type="button"
          className="canvas-move-scale-generate"
          disabled={running}
          title="根据移动缩放框生成"
          onClick={onRun}
        >
          {running ? '生成中' : 'GENERATE'}
        </button>
        <button
          type="button"
          className="canvas-move-scale-close"
          title="清除移动缩放框"
          disabled={running}
          onClick={onClear}
        >
          ×
        </button>
      </div>
    </foreignObject>
  );
}

function MoveScaleOverlay({
  nodeId,
  imageRect,
  edit,
  draft,
  running,
  registerFrameElement,
  onOperationChange,
  onStrengthChange,
  onClear,
  onRun,
}: {
  nodeId: string;
  imageRect: AnnotationRect;
  edit?: CanvasImageMoveScaleState;
  draft?: MoveScaleDraftPreview | null;
  running?: boolean;
  registerFrameElement?: RegisterAnnotationFrameElement;
  onOperationChange?: (operation: CanvasImageMoveScaleOperation) => void;
  onStrengthChange?: (strength: number) => void;
  onClear?: () => void;
  onRun?: () => void;
}) {
  const sourceRect = edit?.sourceRect ? localMoveScaleRect(edit.sourceRect, imageRect) : undefined;
  const targetRect = edit?.targetRect ? localMoveScaleRect(edit.targetRect, imageRect) : undefined;
  const draftRect = draft ? localDraftRect(draft, imageRect) : undefined;
  return (
    <AnnotationFrame nodeId={nodeId} imageRect={imageRect} registerFrameElement={registerFrameElement}>
      <g className="canvas-move-scale">
        <rect
          className="canvas-move-scale-image-frame"
          x={0}
          y={0}
          width={imageRect.width}
          height={imageRect.height}
        />
        {sourceRect ? (
          <rect
            className="canvas-move-scale-rect canvas-move-scale-rect--source"
            x={sourceRect.x}
            y={sourceRect.y}
            width={sourceRect.width}
            height={sourceRect.height}
          />
        ) : null}
        {targetRect ? (
          <>
            <rect
              className="canvas-move-scale-rect canvas-move-scale-rect--target"
              x={targetRect.x}
              y={targetRect.y}
              width={targetRect.width}
              height={targetRect.height}
            />
            <line
              className="canvas-move-scale-vector"
              x1={(sourceRect?.x ?? targetRect.x) + (sourceRect?.width ?? targetRect.width) / 2}
              y1={(sourceRect?.y ?? targetRect.y) + (sourceRect?.height ?? targetRect.height) / 2}
              x2={targetRect.x + targetRect.width / 2}
              y2={targetRect.y + targetRect.height / 2}
            />
            {[
              [targetRect.x, targetRect.y],
              [targetRect.x + targetRect.width, targetRect.y],
              [targetRect.x, targetRect.y + targetRect.height],
              [targetRect.x + targetRect.width, targetRect.y + targetRect.height],
            ].map(([cx, cy], index) => (
              <circle
                key={index}
                className="canvas-move-scale-handle"
                cx={cx}
                cy={cy}
                r={6}
              />
            ))}
          </>
        ) : null}
        {draftRect ? (
          <rect
            className="canvas-move-scale-rect canvas-move-scale-rect--draft"
            x={draftRect.x}
            y={draftRect.y}
            width={draftRect.width}
            height={draftRect.height}
          />
        ) : null}
        {!edit?.sourceRect && !draftRect ? (
          <foreignObject x={Math.max(8, imageRect.width / 2 - 150)} y={Math.max(8, imageRect.height / 2 - 22)} width={300} height={44}>
            <div className="canvas-move-scale-hint">框选需要移动/缩放的对象</div>
          </foreignObject>
        ) : null}
        {edit && targetRect ? (
          <MoveScaleFloatingBar
            targetRect={targetRect}
            edit={edit}
            running={running}
            onOperationChange={onOperationChange}
            onStrengthChange={onStrengthChange}
            onClear={onClear}
            onRun={onRun}
          />
        ) : null}
      </g>
    </AnnotationFrame>
  );
}

function AnnotationMark({
  annotation,
  node,
  imageRect,
  selected,
  pending,
  onSelectAnnotation,
  registerFrameElement,
}: {
  annotation: CanvasImageAnnotation;
  node: CanvasNodeData;
  imageRect: AnnotationRect;
  selected: boolean;
  pending?: boolean;
  onSelectAnnotation?: (nodeId: string, annotationId: string) => void;
  registerFrameElement?: RegisterAnnotationFrameElement;
}) {
  return annotation.type === 'circle-text' ? (
    <AnnotationCircle
      annotation={annotation}
      node={node}
      imageRect={imageRect}
      selected={selected}
      pending={pending}
      onSelectAnnotation={onSelectAnnotation}
      registerFrameElement={registerFrameElement}
    />
  ) : (
    <AnnotationArrow
      annotation={annotation}
      node={node}
      imageRect={imageRect}
      selected={selected}
      pending={pending}
      onSelectAnnotation={onSelectAnnotation}
      registerFrameElement={registerFrameElement}
    />
  );
}

export const CanvasAnnotationLayer = memo(function CanvasAnnotationLayer({
  nodes,
  selectedNodeIds,
  registerAnnotationFrameElement,
  selectedAnnotationId,
  draft,
  moveScaleMode = false,
  moveScaleDraft,
  activeMoveScale,
  imageRects,
  pendingAnnotation,
  onSelectAnnotation,
  onMoveScaleOperationChange,
  onMoveScaleStrengthChange,
  onClearMoveScale,
  onRunMoveScale,
}: CanvasAnnotationLayerProps) {
  const selectedNodeSet = new Set(selectedNodeIds);
  const draftNode = draft ? nodes.find((node) => node.id === draft.nodeId) : undefined;
  const pendingNode = pendingAnnotation
    ? nodes.find((node) => node.id === pendingAnnotation.nodeId)
    : undefined;

  const imageRectForNode = (node: CanvasNodeData) => imageRects?.[node.id] ?? imageAnnotationRectForNode(node);
  const draftImageRect = draft && draftNode
    ? draft.imageRect ?? imageRectForNode(draftNode)
    : undefined;
  const pendingImageRect = pendingAnnotation && pendingNode
    ? pendingAnnotation.imageRect ?? imageRectForNode(pendingNode)
    : undefined;

  return (
    <div className="canvas-annotation-layer" aria-hidden={moveScaleMode ? undefined : 'true'}>
      {nodes.map((node) => (
        (node.imageEditState?.annotations ?? []).map((annotation) => (
          <AnnotationMark
            key={annotation.id}
            annotation={annotation}
            node={node}
            imageRect={imageRectForNode(node)}
            selected={selectedNodeSet.has(node.id) && selectedAnnotationId === annotation.id}
            onSelectAnnotation={onSelectAnnotation}
            registerFrameElement={registerAnnotationFrameElement}
          />
        ))
      ))}
      {moveScaleMode ? nodes.map((node) => {
        if (!selectedNodeSet.has(node.id)) {
          return null;
        }
        const imageRect = imageRectForNode(node);
        const activeEdit = activeMoveScale?.nodeId === node.id
          ? activeMoveScale.edit
          : node.imageEditState?.moveScale;
        const activeDraft = moveScaleDraft?.nodeId === node.id ? moveScaleDraft : undefined;
        return (
          <MoveScaleOverlay
            key={`move-scale-${node.id}`}
            nodeId={node.id}
            imageRect={imageRect}
            edit={activeEdit}
            draft={activeDraft}
            running={activeMoveScale?.nodeId === node.id ? activeMoveScale.running : false}
            onOperationChange={onMoveScaleOperationChange}
            onStrengthChange={onMoveScaleStrengthChange}
            onClear={onClearMoveScale}
            onRun={onRunMoveScale}
            registerFrameElement={registerAnnotationFrameElement}
          />
        );
      }) : null}
      {pendingAnnotation && pendingNode && pendingImageRect ? (
        <AnnotationMark
          annotation={pendingAnnotation.annotation}
          node={pendingNode}
          imageRect={pendingImageRect}
          selected={false}
          pending
          onSelectAnnotation={undefined}
          registerFrameElement={registerAnnotationFrameElement}
        />
      ) : null}
      {draft && draftNode && draftImageRect ? (
        <DraftAnnotation
          draft={draft}
          imageRect={draftImageRect}
          registerFrameElement={registerAnnotationFrameElement}
        />
      ) : null}
    </div>
  );
});
