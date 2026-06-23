import type { CSSProperties, PointerEvent } from 'react';
import {
  SEEDANCE_VIDEO_ASPECT_RATIOS,
  SEEDANCE_VIDEO_DURATION_MAX_SECONDS,
  SEEDANCE_VIDEO_DURATION_MIN_SECONDS,
  SEEDANCE_VIDEO_RESOLUTIONS,
  normalizeSeedanceDurationSeconds,
  normalizeSeedanceVideoAspectRatio,
} from '../../../../../services/seedanceVideoSpec';
import type { CanvasNodeData } from '../../../../../types';

type GenerationConfig = NonNullable<CanvasNodeData['generationConfig']>;

interface CanvasSeedanceVideoControlsProps {
  config: GenerationConfig;
  compact?: boolean;
  onPatchConfig: (patch: Partial<GenerationConfig>) => void;
  onStopPointerDown?: (event: PointerEvent<HTMLElement>) => void;
}

export function CanvasSeedanceVideoControls({
  config,
  compact = false,
  onPatchConfig,
  onStopPointerDown,
}: CanvasSeedanceVideoControlsProps) {
  const durationSeconds = normalizeSeedanceDurationSeconds(config.videoDurationSeconds ?? 5);
  const controlClassName = compact
    ? 'generator-seedance-controls generator-seedance-controls--compact'
    : 'generator-seedance-controls';
  const durationProgress = (
    (durationSeconds - SEEDANCE_VIDEO_DURATION_MIN_SECONDS) /
    (SEEDANCE_VIDEO_DURATION_MAX_SECONDS - SEEDANCE_VIDEO_DURATION_MIN_SECONDS)
  ) * 100;
  const selectedAspectRatio = config.videoAspectRatio ?? config.aspectRatio ?? '16:9';
  const selectedResolution = config.videoResolution ?? '720p';
  const selectedReferenceMode = config.videoReferenceMode ?? 'text';

  return (
    <div className={controlClassName}>
      <label
        className="generator-video-field generator-video-field--duration generator-video-select generator-video-select--duration"
        onPointerDown={onStopPointerDown}
      >
        <span className="generator-video-field__header">
          <span className="generator-video-field__label">时长</span>
          <strong className="generator-video-field__value">{durationSeconds}s</strong>
        </span>
        <input
          type="range"
          min={SEEDANCE_VIDEO_DURATION_MIN_SECONDS}
          max={SEEDANCE_VIDEO_DURATION_MAX_SECONDS}
          step={1}
          value={durationSeconds}
          style={{ '--video-range-progress': `${durationProgress}%` } as CSSProperties}
          onChange={(event) => onPatchConfig({ videoDurationSeconds: normalizeSeedanceDurationSeconds(event.target.value) })}
        />
      </label>
      <label className="generator-video-field generator-video-select" onPointerDown={onStopPointerDown}>
        <span className="generator-video-field__label">画幅</span>
        <select
          value={selectedAspectRatio}
          onChange={(event) => {
            const aspect = normalizeSeedanceVideoAspectRatio(event.target.value);
            onPatchConfig({
              videoAspectRatio: aspect,
              aspectRatio: aspect === 'adaptive' ? '16:9' : aspect,
            });
          }}
        >
          {SEEDANCE_VIDEO_ASPECT_RATIOS.map((aspect) => (
            <option key={aspect} value={aspect}>{aspect}</option>
          ))}
        </select>
      </label>
      <label className="generator-video-field generator-video-select" onPointerDown={onStopPointerDown}>
        <span className="generator-video-field__label">清晰度</span>
        <select
          value={selectedResolution}
          onChange={(event) => onPatchConfig({ videoResolution: event.target.value as GenerationConfig['videoResolution'] })}
        >
          {SEEDANCE_VIDEO_RESOLUTIONS.map((resolution) => (
            <option key={resolution} value={resolution}>{resolution}</option>
          ))}
        </select>
      </label>
      <label className="generator-video-field generator-video-select" onPointerDown={onStopPointerDown}>
        <span className="generator-video-field__label">参考</span>
        <select
          value={selectedReferenceMode}
          onChange={(event) => onPatchConfig({ videoReferenceMode: event.target.value as GenerationConfig['videoReferenceMode'] })}
        >
          <option value="text">文生</option>
          <option value="first-last">首尾帧</option>
          <option value="omni-reference">全能参考</option>
        </select>
      </label>
      <div className="generator-video-toggle-grid">
        <label className="generator-video-toggle" onPointerDown={onStopPointerDown}>
          <input
            type="checkbox"
            checked={Boolean(config.videoWatermark)}
            onChange={(event) => onPatchConfig({ videoWatermark: event.target.checked })}
          />
          <span>水印</span>
        </label>
        <label className="generator-video-toggle" onPointerDown={onStopPointerDown}>
          <input
            type="checkbox"
            checked={Boolean(config.videoGenerateAudio)}
            onChange={(event) => onPatchConfig({ videoGenerateAudio: event.target.checked })}
          />
          <span>音频</span>
        </label>
        <label className="generator-video-toggle" onPointerDown={onStopPointerDown}>
          <input
            type="checkbox"
            checked={Boolean(config.videoCameraFixed)}
            onChange={(event) => onPatchConfig({ videoCameraFixed: event.target.checked })}
          />
          <span>固定</span>
        </label>
        <label className="generator-video-toggle" onPointerDown={onStopPointerDown}>
          <input
            type="checkbox"
            checked={Boolean(config.videoEnhancePrompt)}
            onChange={(event) => onPatchConfig({ videoEnhancePrompt: event.target.checked })}
          />
          <span>增强</span>
        </label>
      </div>
    </div>
  );
}
