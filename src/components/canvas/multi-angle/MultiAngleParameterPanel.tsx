import { Aperture, LockKeyhole, SlidersHorizontal } from 'lucide-react';
import type { CSSProperties } from 'react';
import type { CanvasMultiAngleLensStyle, CanvasMultiAngleState } from '../../../types';

interface MultiAngleParameterPanelProps {
  settings: CanvasMultiAngleState;
  disabled: boolean;
  onChange: (patch: Partial<CanvasMultiAngleState>) => void;
}

interface CameraRangeProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  valueLabel: string;
  disabled: boolean;
  onChange: (value: number) => void;
}

const lensOptions: Array<{ value: CanvasMultiAngleLensStyle; label: string }> = [
  { value: 'standard', label: '标准' },
  { value: 'wide', label: '广角' },
  { value: 'telephoto', label: '长焦' },
  { value: 'fisheye', label: '鱼眼' },
];

function progressStyle(value: number, min: number, max: number) {
  const progress = ((value - min) / (max - min)) * 100;
  return { '--multi-angle-range-progress': `${Math.max(0, Math.min(100, progress))}%` } as CSSProperties;
}

function CameraRange({
  label,
  value,
  min,
  max,
  step = 1,
  valueLabel,
  disabled,
  onChange,
}: CameraRangeProps) {
  return (
    <label className="multi-angle-range-row">
      <span>{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        style={progressStyle(value, min, max)}
        onChange={(event) => onChange(Number(event.currentTarget.value))}
      />
      <output>{valueLabel}</output>
    </label>
  );
}

export function MultiAngleParameterPanel({ settings, disabled, onChange }: MultiAngleParameterPanelProps) {
  const patchCustomCamera = (patch: Partial<CanvasMultiAngleState>) => onChange({ presetId: 'custom', ...patch });

  return (
    <section className="multi-angle-parameter-panel" aria-label="相机参数">
      <header className="multi-angle-section-heading">
        <div>
          <SlidersHorizontal size={15} />
          <strong>相机参数</strong>
        </div>
        <span>{settings.mode === 'orbit' ? '批量共用' : '实时驱动'}</span>
      </header>

      <div className="multi-angle-range-list">
        <CameraRange label="水平环绕" value={settings.yaw} min={-180} max={180} valueLabel={`${Math.round(settings.yaw)}°`} disabled={disabled || settings.mode === 'orbit'} onChange={(yaw) => patchCustomCamera({ yaw })} />
        <CameraRange label="垂直俯仰" value={settings.pitch} min={-60} max={60} valueLabel={`${Math.round(settings.pitch)}°`} disabled={disabled} onChange={(pitch) => patchCustomCamera({ pitch })} />
        <CameraRange label="相机距离" value={settings.distance} min={0.6} max={2.4} step={0.05} valueLabel={`${settings.distance.toFixed(2)}×`} disabled={disabled} onChange={(distance) => patchCustomCamera({ distance })} />
        <CameraRange label="镜头视场" value={settings.fieldOfView} min={20} max={100} valueLabel={`${Math.round(settings.fieldOfView)}°`} disabled={disabled} onChange={(fieldOfView) => patchCustomCamera({ fieldOfView })} />
        <CameraRange label="画面滚转" value={settings.roll} min={-30} max={30} valueLabel={`${Math.round(settings.roll)}°`} disabled={disabled} onChange={(roll) => patchCustomCamera({ roll })} />
      </div>

      <div className="multi-angle-control-group">
        <div className="multi-angle-control-label">
          <Aperture size={14} />
          镜头风格
        </div>
        <div className="multi-angle-lens-options" role="radiogroup" aria-label="镜头风格">
          {lensOptions.map((option) => (
            <button
              key={option.value}
              type="button"
              className={settings.lensStyle === option.value ? 'is-active' : ''}
              aria-pressed={settings.lensStyle === option.value}
              disabled={disabled}
              onClick={() => onChange({ lensStyle: option.value })}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      <div className="multi-angle-control-group">
        <div className="multi-angle-control-label">
          <LockKeyhole size={14} />
          一致性约束
        </div>
        <div className="multi-angle-preserve-options">
          <label><input type="checkbox" checked={settings.preserveSubject} disabled={disabled} onChange={(event) => onChange({ preserveSubject: event.currentTarget.checked })} />主体与比例</label>
          <label><input type="checkbox" checked={settings.preserveMaterials} disabled={disabled} onChange={(event) => onChange({ preserveMaterials: event.currentTarget.checked })} />材质与颜色</label>
          <label><input type="checkbox" checked={settings.preserveText} disabled={disabled} onChange={(event) => onChange({ preserveText: event.currentTarget.checked })} />Logo 与文字</label>
        </div>
      </div>
    </section>
  );
}
