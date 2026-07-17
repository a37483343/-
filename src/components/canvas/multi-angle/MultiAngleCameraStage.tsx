import { Camera, Info, Orbit } from 'lucide-react';
import type { CSSProperties } from 'react';
import type { MultiAngleCamera } from '../../../canvas/features/multi-angle';
import { cameraDirectionLabel } from '../../../canvas/features/multi-angle';

interface MultiAngleCameraStageProps {
  imageUrl?: string;
  imageAlt: string;
  camera: MultiAngleCamera;
  loading: boolean;
  error?: string;
}

export function MultiAngleCameraStage({
  imageUrl,
  imageAlt,
  camera,
  loading,
  error,
}: MultiAngleCameraStageProps) {
  const orbitX = 50 + Math.sin((camera.yaw * Math.PI) / 180) * 37;
  const orbitY = 50 - (camera.pitch / 60) * 31;
  const previewScale = Math.min(1.16, Math.max(0.88, 1.05 - (camera.distance - 1) * 0.16));
  const previewStyle = {
    '--multi-angle-preview-scale': previewScale,
    '--multi-angle-preview-roll': `${camera.roll}deg`,
  } as CSSProperties;
  const cameraMarkerStyle = {
    left: `${orbitX}%`,
    top: `${orbitY}%`,
  };

  return (
    <section className="multi-angle-stage-panel" aria-label="多角度相机预览">
      <header className="multi-angle-section-heading">
        <div>
          <Camera size={15} />
          <strong>相机预览</strong>
        </div>
        <span className="multi-angle-stage-badge">2D 参考</span>
      </header>

      <div className="multi-angle-stage" style={previewStyle}>
        {imageUrl ? (
          <img className="multi-angle-stage__image" src={imageUrl} alt={imageAlt} draggable={false} />
        ) : (
          <div className="multi-angle-stage__empty" role="status">
            {loading ? '正在读取图片…' : error ?? '没有可用图片'}
          </div>
        )}
        <div className="multi-angle-stage__grid" aria-hidden="true" />
        <div className="multi-angle-stage__axis multi-angle-stage__axis--horizontal" aria-hidden="true" />
        <div className="multi-angle-stage__axis multi-angle-stage__axis--vertical" aria-hidden="true" />
        <div className="multi-angle-camera-marker" style={cameraMarkerStyle} aria-hidden="true">
          <Camera size={14} />
        </div>
        <div className="multi-angle-stage__telemetry">
          <span>Y {Math.round(camera.yaw)}°</span>
          <span>P {Math.round(camera.pitch)}°</span>
          <span>FOV {Math.round(camera.fieldOfView)}°</span>
        </div>
        <div className="multi-angle-stage__direction">
          <Orbit size={14} />
          {cameraDirectionLabel(camera.yaw, camera.pitch)}
        </div>
      </div>

      <p className="multi-angle-stage-note">
        <Info size={13} />
        这里展示相机方向与构图范围；不可见区域会由图片模型推断补全。
      </p>
    </section>
  );
}
