import { Camera, Info, Move3d, Orbit, ScanEye } from 'lucide-react';
import { useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import {
  cameraDirectionLabel,
  multiAngleCameraFromDrag,
  multiAngleCameraFromState,
  multiAngleLensPreviewScale,
  multiAnglePreviewConfidence,
} from '../../../canvas/features/multi-angle';
import type { CanvasMultiAngleState } from '../../../types';
import { MultiAngleCameraRigScene } from './MultiAngleCameraRigScene';

interface MultiAngleCameraStageProps {
  imageUrl?: string;
  imageAlt: string;
  settings: CanvasMultiAngleState;
  loading: boolean;
  disabled: boolean;
  error?: string;
  onChange: (patch: Partial<CanvasMultiAngleState>) => void;
}

interface RigDragSession {
  pointerId: number;
  clientX: number;
  clientY: number;
  yaw: number;
  pitch: number;
}

const confidenceLabels = {
  reference: '参考范围',
  inference: '模型推断',
  unseen: '不可见面补全',
} as const;

export function MultiAngleCameraStage({
  imageUrl,
  imageAlt,
  settings,
  loading,
  disabled,
  error,
  onChange,
}: MultiAngleCameraStageProps) {
  const camera = multiAngleCameraFromState(settings);
  const dragRef = useRef<RigDragSession | undefined>(undefined);
  const [dragging, setDragging] = useState(false);
  const confidence = multiAnglePreviewConfidence(camera);
  const lensStyle = {
    '--multi-angle-preview-scale': multiAngleLensPreviewScale(camera),
    '--multi-angle-preview-roll': `${camera.roll}deg`,
  } as CSSProperties;

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (disabled || event.button !== 0) return;
    dragRef.current = {
      pointerId: event.pointerId,
      clientX: event.clientX,
      clientY: event.clientY,
      yaw: camera.yaw,
      pitch: camera.pitch,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId || disabled) return;
    const next = multiAngleCameraFromDrag(
      { yaw: drag.yaw, pitch: drag.pitch },
      event.clientX - drag.clientX,
      event.clientY - drag.clientY,
    );
    onChange({
      ...(settings.mode === 'single' ? { presetId: 'custom' as const } : {}),
      ...next,
    });
  };

  const endDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId === event.pointerId) {
      dragRef.current = undefined;
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
      setDragging(false);
    }
  };

  return (
    <section className="multi-angle-stage-panel" aria-label="多角度 3D 机位预演">
      <header className="multi-angle-section-heading">
        <div>
          <Camera size={15} />
          <strong>相机预览</strong>
        </div>
        <span className="multi-angle-stage-badge">3D 机位</span>
      </header>

      <div
        className={`multi-angle-stage ${dragging ? 'is-dragging' : ''} ${disabled ? 'is-disabled' : ''}`}
        data-testid="multi-angle-3d-stage"
        data-camera-yaw={Math.round(camera.yaw)}
        data-camera-pitch={Math.round(camera.pitch)}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <MultiAngleCameraRigScene
          imageUrl={imageUrl}
          imageAlt={imageAlt}
          camera={camera}
          settings={settings}
          disabled={disabled}
          onYawSelect={(yaw) => onChange({
            ...(settings.mode === 'single' ? { presetId: 'custom' as const } : {}),
            yaw,
          })}
        />

        {loading || error ? (
          <div className="multi-angle-stage__loading" role="status">
            {loading ? '正在建立 3D 机位…' : error}
          </div>
        ) : null}

        <div className="multi-angle-stage__telemetry">
          <span>Y {Math.round(camera.yaw)}°</span>
          <span>P {Math.round(camera.pitch)}°</span>
          <span>FOV {Math.round(camera.fieldOfView)}°</span>
        </div>

        <div className="multi-angle-stage__direction">
          <Orbit size={14} />
          {cameraDirectionLabel(camera.yaw, camera.pitch)}
        </div>

        <div className="multi-angle-stage__drag-hint">
          <Move3d size={13} />
          拖动画面调整机位
        </div>

        <div className="multi-angle-lens-monitor" style={lensStyle} aria-label="镜头画面预演">
          <header>
            <span><ScanEye size={12} />镜头画面</span>
            <em className={`is-${confidence}`}>{confidenceLabels[confidence]}</em>
          </header>
          <div className="multi-angle-lens-monitor__viewport">
            {imageUrl ? <img className="multi-angle-stage__image" src={imageUrl} alt={`${imageAlt} 镜头构图预演`} draggable={false} /> : null}
            <span className="multi-angle-lens-monitor__crosshair" aria-hidden="true" />
          </div>
        </div>
      </div>

      <p className="multi-angle-stage-note">
        <Info size={13} />
        3D 场景准确表达机位、距离与取景范围；侧面和背面细节仍由图片模型推断。
      </p>
    </section>
  );
}
