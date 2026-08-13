import type { CSSProperties, PointerEvent } from 'react';
import type { CanvasNodeData, VideoGenerationOperation } from '../../../../../types';
import {
  getVideoModelFamilyDefinition,
  getVideoModelVariantDefinition,
  inferVideoModelFamily,
  videoCapabilitiesForOperation,
} from '../../../../../video/models/videoModelRegistry';
import {
  createDefaultVideoGenerationConfigV2,
  legacyReferenceModeFromVideoOperation,
  normalizeVideoGenerationConfigV2,
} from '../../../../../video/domain/videoGenerationConfig';

type GenerationConfig = NonNullable<CanvasNodeData['generationConfig']>;

interface CanvasVideoModelControlsProps {
  config: GenerationConfig;
  compact?: boolean;
  onPatchConfig: (patch: Partial<GenerationConfig>) => void;
  onStopPointerDown?: (event: PointerEvent<HTMLElement>) => void;
}

const OPERATION_LABELS: Record<VideoGenerationOperation, string> = {
  'text-to-video': '文生视频',
  'image-to-video': '图生视频',
  'first-last-frame': '首尾帧',
  'reference-to-video': '多参考生成',
  'video-edit': '视频编辑',
  'video-extend': '视频续写',
  'video-upscale': '2K 再生成',
  'motion-control': '动作控制',
  'lip-sync': '视频对口型',
  'video-effect': '视频特效',
};

function operationHint(operation: VideoGenerationOperation) {
  if (operation === 'image-to-video') return '连接一张图片作为首帧。';
  if (operation === 'first-last-frame') return '按顺序连接首帧和尾帧图片。';
  if (operation === 'reference-to-video') return '连接参考图片；支持数量由当前模型限制。';
  if (operation === 'video-edit') return '连接一个源视频，根据提示词修改内容。';
  if (operation === 'video-extend') return '连接一个源视频，从结尾继续生成。';
  if (operation === 'video-upscale') return '连接同一 MiniMax H3 服务生成的 768P 视频，将其重新生成到 2K。';
  if (operation === 'motion-control') return '连接一张人物外观图和一个动作参考视频。';
  if (operation === 'lip-sync') return '连接人物视频和驱动音频，系统会自动识别人脸并提交对口型任务。';
  if (operation === 'video-effect') return '连接图片或视频，并选择可灵特效能力。';
  return '只需要提示词；可按模型能力开启高级选项。';
}

export function CanvasVideoModelControls({
  config,
  compact = false,
  onPatchConfig,
  onStopPointerDown,
}: CanvasVideoModelControlsProps) {
  const inferredFamily = config.video?.family ?? inferVideoModelFamily(config.model) ?? 'seedance2';
  const family = getVideoModelFamilyDefinition(inferredFamily);
  const video = normalizeVideoGenerationConfigV2(config.video, config) ??
    createDefaultVideoGenerationConfigV2(inferredFamily, config.model);
  const variant = getVideoModelVariantDefinition(video.family, video.variant);
  if (!family || !variant) return null;
  const availableVariantModels = Array.isArray(video.modelOptions?.available_variants)
    ? video.modelOptions.available_variants
    : undefined;
  const selectableVariants = availableVariantModels?.length
    ? family.variants.filter((candidate) => (
        availableVariantModels.includes(candidate.id) ||
        candidate.modelIds.some((modelId) => availableVariantModels.includes(modelId))
      ))
    : family.variants;

  const controlClassName = compact
    ? 'generator-seedance-controls generator-seedance-controls--compact generator-video-model-controls generator-video-model-controls--compact'
    : 'generator-seedance-controls generator-video-model-controls';
  const capabilities = videoCapabilitiesForOperation(variant, video.operation);
  const durationCapability = capabilities.durations;
  const durationProgress = durationCapability.max === durationCapability.min
    ? 100
    : ((video.durationSeconds - durationCapability.min) / (durationCapability.max - durationCapability.min)) * 100;
  const cameraControlType = typeof video.modelOptions?.camera_control_type === 'string'
    ? video.modelOptions.camera_control_type
    : 'none';
  const cameraControlValue = Number.isFinite(Number(video.modelOptions?.camera_control_value))
    ? Number(video.modelOptions?.camera_control_value)
    : 0;
  const autoDuration = Boolean(video.modelOptions?.auto_duration);
  const personGeneration = typeof video.modelOptions?.person_generation === 'string'
    ? video.modelOptions.person_generation
    : 'allow_adult';
  const taskPriority = Number.isFinite(Number(video.modelOptions?.priority))
    ? Math.max(0, Math.min(9, Math.round(Number(video.modelOptions?.priority))))
    : 0;
  const taskExpiration = Number.isFinite(Number(video.modelOptions?.execution_expires_after))
    ? Math.max(3600, Math.min(259200, Math.round(Number(video.modelOptions?.execution_expires_after))))
    : 172800;
  const supportsNegativePromptForOperation = Boolean(
    capabilities.features.negativePrompt,
  );
  const characterOrientation = video.modelOptions?.character_orientation === 'image' ? 'image' : 'video';
  const faceIndex = Number(video.modelOptions?.face_index ?? 0);
  const soundStartTime = Number(video.modelOptions?.sound_start_time ?? 0);
  const soundEndTime = Number(video.modelOptions?.sound_end_time ?? 3000);
  const soundInsertTime = Number(video.modelOptions?.sound_insert_time ?? 0);
  const soundVolume = Number(video.modelOptions?.sound_volume ?? 1);
  const originalAudioVolume = Number(video.modelOptions?.original_audio_volume ?? 1);

  function patchVideo(patch: Partial<typeof video>) {
    const next = normalizeVideoGenerationConfigV2({ ...video, ...patch }, {
      ...config,
      model: patch.variant ?? video.variant,
    }) ?? video;
    onPatchConfig({
      model: next.variant,
      video: next,
      videoDurationSeconds: next.durationSeconds,
      videoAspectRatio: next.aspectRatio,
      videoResolution: next.resolution,
      videoGenerateAudio: next.generateAudio,
      videoWatermark: next.watermark,
      videoCameraFixed: next.cameraFixed,
      videoEnhancePrompt: next.enhancePrompt,
      videoReferenceMode: legacyReferenceModeFromVideoOperation(next.operation),
      aspectRatio: next.aspectRatio === 'adaptive' ? config.aspectRatio : next.aspectRatio,
    });
  }

  function patchModelOption(key: string, value: boolean | number | string | string[] | undefined) {
    patchVideo({ modelOptions: { ...video.modelOptions, [key]: value } });
  }

  return (
    <fieldset className={controlClassName} aria-label={`${family.label} 视频参数`}>
      <div className="generator-video-model-summary">
        <strong>{family.label}</strong>
        <span>{variant.label}</span>
      </div>

      {selectableVariants.length > 1 ? (
        <label className="generator-video-field generator-video-select" onPointerDown={onStopPointerDown}>
          <span className="generator-video-field__label">模型版本</span>
          <select
            aria-label={`${family.label} 模型版本`}
            value={variant.id}
            onChange={(event) => patchVideo({ variant: event.target.value })}
          >
            {selectableVariants.map((candidate) => (
              <option key={candidate.id} value={candidate.id} disabled={candidate.availability === 'pending'}>
                {candidate.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}

      <label className="generator-video-field generator-video-select generator-video-field--operation generator-video-field--compact-primary" onPointerDown={onStopPointerDown}>
        <span className="generator-video-field__label">生成方式</span>
        <select
          aria-label="视频生成方式"
          value={video.operation}
          onChange={(event) => patchVideo({ operation: event.target.value as VideoGenerationOperation })}
        >
          {variant.operations.map((operation) => (
            <option key={operation} value={operation}>{OPERATION_LABELS[operation]}</option>
          ))}
        </select>
        <small className="generator-video-field__hint">{operationHint(video.operation)}</small>
      </label>

      {capabilities.showDuration ? (
        <label
          className="generator-video-field generator-video-field--duration generator-video-select generator-video-select--duration generator-video-field--compact-primary"
          onPointerDown={onStopPointerDown}
        >
          <span className="generator-video-field__header">
            <span className="generator-video-field__label">时长</span>
            <strong className="generator-video-field__value">{autoDuration ? '智能' : `${video.durationSeconds}s`}</strong>
          </span>
          <input
            aria-label="视频时长"
            type="range"
            min={durationCapability.min}
            max={durationCapability.max}
            step={durationCapability.step}
            value={video.durationSeconds}
            disabled={autoDuration}
            style={{ '--video-range-progress': `${durationProgress}%` } as CSSProperties}
            onChange={(event) => patchVideo({ durationSeconds: Number(event.target.value) })}
          />
        </label>
      ) : null}

      {capabilities.showAspectRatio ? (
        <label className="generator-video-field generator-video-select generator-video-field--aspect generator-video-field--compact-primary" onPointerDown={onStopPointerDown}>
          <span className="generator-video-field__label">画幅</span>
          <select
            aria-label="视频画幅"
            value={video.aspectRatio}
            onChange={(event) => patchVideo({ aspectRatio: event.target.value as typeof video.aspectRatio })}
          >
            {capabilities.aspectRatios.map((aspectRatio) => (
              <option key={aspectRatio} value={aspectRatio}>{aspectRatio}</option>
            ))}
          </select>
        </label>
      ) : null}

      {capabilities.showResolution && capabilities.resolutions.length ? (
        <label className="generator-video-field generator-video-select generator-video-field--resolution generator-video-field--compact-primary" onPointerDown={onStopPointerDown}>
          <span className="generator-video-field__label">清晰度</span>
          <select
            aria-label="视频清晰度"
            value={video.resolution ?? capabilities.resolutions[0]}
            onChange={(event) => patchVideo({ resolution: event.target.value as NonNullable<typeof video.resolution> })}
          >
            {capabilities.resolutions.map((resolution) => (
              <option key={resolution} value={resolution}>{resolution}</option>
            ))}
          </select>
        </label>
      ) : null}

      {variant.qualityModes?.length ? (
        <label className="generator-video-field generator-video-select" onPointerDown={onStopPointerDown}>
          <span className="generator-video-field__label">质量模式</span>
          <select
            aria-label="视频质量模式"
            value={video.qualityMode ?? variant.qualityModes[0]}
            onChange={(event) => patchVideo({ qualityMode: event.target.value as NonNullable<typeof video.qualityMode> })}
          >
            {variant.qualityModes.map((mode) => (
              <option key={mode} value={mode}>{mode === 'standard' ? '标准' : mode === 'pro' ? '高品质' : mode}</option>
            ))}
          </select>
        </label>
      ) : null}

      {supportsNegativePromptForOperation ? (
        <label className="generator-video-field generator-video-select generator-video-field--wide" onPointerDown={onStopPointerDown}>
          <span className="generator-video-field__label">负面提示词</span>
          <input
            aria-label="负面提示词"
            type="text"
            value={video.negativePrompt ?? ''}
            placeholder="不希望出现在视频中的内容"
            onChange={(event) => patchVideo({ negativePrompt: event.target.value })}
          />
        </label>
      ) : null}

      {capabilities.features.presetVoices ? (
        <label className="generator-video-field generator-video-select generator-video-field--wide" onPointerDown={onStopPointerDown}>
          <span className="generator-video-field__label">预设声音（最多 3 个）</span>
          <input
            aria-label="Grok 预设声音 ID"
            type="text"
            value={Array.isArray(video.modelOptions?.preset_voice_ids) ? video.modelOptions.preset_voice_ids.join(', ') : ''}
            placeholder="例如 eve，多个用逗号分隔"
            onChange={(event) => patchModelOption('preset_voice_ids', event.target.value
              .split(/[,，]/)
              .map((item) => item.trim())
              .filter(Boolean)
              .slice(0, 3))}
          />
        </label>
      ) : null}

      {capabilities.features.personGeneration ? (
        <label className="generator-video-field generator-video-select" onPointerDown={onStopPointerDown}>
          <span className="generator-video-field__label">人物生成</span>
          <select
            aria-label="VEO 人物生成策略"
            value={personGeneration}
            onChange={(event) => patchModelOption('person_generation', event.target.value)}
          >
            <option value="allow_adult">允许成年人</option>
            <option value="dont_allow">不生成人物</option>
          </select>
        </label>
      ) : null}

      {capabilities.features.seed ? (
        <label className="generator-video-field generator-video-select" onPointerDown={onStopPointerDown}>
          <span className="generator-video-field__label">随机种子</span>
          <input
            aria-label={`${family.label} 随机种子`}
            type="number"
            step={1}
            value={video.seed ?? ''}
            placeholder="留空则自动随机"
            onChange={(event) => patchVideo({
              seed: event.target.value === '' ? undefined : Number(event.target.value),
            })}
          />
        </label>
      ) : null}

      {capabilities.features.cameraControl ? (
        <div className="generator-video-camera-control generator-video-field--wide">
          <label className="generator-video-field generator-video-select" onPointerDown={onStopPointerDown}>
            <span className="generator-video-field__label">运镜控制</span>
            <select
              aria-label="可灵运镜类型"
              value={cameraControlType}
              onChange={(event) => patchModelOption('camera_control_type', event.target.value)}
            >
              <option value="none">关闭</option>
              <option value="horizontal">水平移动</option>
              <option value="vertical">垂直移动</option>
              <option value="pan">水平摇镜</option>
              <option value="tilt">垂直摇镜</option>
              <option value="roll">旋转</option>
              <option value="zoom">变焦</option>
            </select>
          </label>
          {cameraControlType !== 'none' ? (
            <label className="generator-video-field generator-video-field--duration" onPointerDown={onStopPointerDown}>
              <span className="generator-video-field__header">
                <span className="generator-video-field__label">运镜强度</span>
                <strong className="generator-video-field__value">{cameraControlValue}</strong>
              </span>
              <input
                aria-label="可灵运镜强度"
                type="range"
                min={-10}
                max={10}
                step={1}
                value={cameraControlValue}
                onChange={(event) => patchModelOption('camera_control_value', Number(event.target.value))}
              />
            </label>
          ) : null}
        </div>
      ) : null}

      {video.operation === 'motion-control' ? (
        <label className="generator-video-field generator-video-select generator-video-field--wide" onPointerDown={onStopPointerDown}>
          <span className="generator-video-field__label">角色朝向跟随</span>
          <select
            aria-label="可灵动作控制角色朝向"
            value={characterOrientation}
            onChange={(event) => patchModelOption('character_orientation', event.target.value)}
          >
            <option value="video">跟随动作视频</option>
            <option value="image">保持参考图片朝向</option>
          </select>
        </label>
      ) : null}

      {video.operation === 'lip-sync' ? (
        <div className="generator-video-camera-control generator-video-field--wide">
          <label className="generator-video-field generator-video-select" onPointerDown={onStopPointerDown}>
            <span className="generator-video-field__label">人脸索引（从 0 开始）</span>
            <input
              aria-label="可灵对口型人脸序号"
              type="number"
              min={0}
              step={1}
              value={faceIndex}
              onChange={(event) => patchModelOption('face_index', Number(event.target.value))}
            />
          </label>
          <label className="generator-video-field generator-video-select" onPointerDown={onStopPointerDown}>
            <span className="generator-video-field__label">音频裁剪开始（毫秒）</span>
            <input
              aria-label="可灵对口型音频开始时间"
              type="number"
              min={0}
              max={58000}
              step={100}
              value={soundStartTime}
              onChange={(event) => patchModelOption('sound_start_time', Number(event.target.value))}
            />
          </label>
          <label className="generator-video-field generator-video-select" onPointerDown={onStopPointerDown}>
            <span className="generator-video-field__label">音频裁剪结束（毫秒）</span>
            <input
              aria-label="可灵对口型音频结束时间"
              type="number"
              min={soundStartTime + 2000}
              max={60000}
              step={100}
              value={soundEndTime}
              onChange={(event) => patchModelOption('sound_end_time', Number(event.target.value))}
            />
          </label>
          <label className="generator-video-field generator-video-select" onPointerDown={onStopPointerDown}>
            <span className="generator-video-field__label">插入视频位置（毫秒）</span>
            <input
              aria-label="可灵对口型插入时间"
              type="number"
              min={0}
              max={60000 - (soundEndTime - soundStartTime)}
              step={100}
              value={soundInsertTime}
              onChange={(event) => patchModelOption('sound_insert_time', Number(event.target.value))}
            />
          </label>
          <label className="generator-video-field generator-video-select" onPointerDown={onStopPointerDown}>
            <span className="generator-video-field__label">驱动音量</span>
            <input
              aria-label="可灵对口型驱动音量"
              type="number"
              min={0}
              max={2}
              step={0.1}
              value={soundVolume}
              onChange={(event) => patchModelOption('sound_volume', Number(event.target.value))}
            />
          </label>
          <label className="generator-video-field generator-video-select" onPointerDown={onStopPointerDown}>
            <span className="generator-video-field__label">原视频音量</span>
            <input
              aria-label="可灵对口型原视频音量"
              type="number"
              min={0}
              max={2}
              step={0.1}
              value={originalAudioVolume}
              onChange={(event) => patchModelOption('original_audio_volume', Number(event.target.value))}
            />
          </label>
        </div>
      ) : null}

      <div className="generator-video-toggle-grid">
        {capabilities.features.generatedAudio ? (
          <label className="generator-video-toggle" onPointerDown={onStopPointerDown}>
            <input type="checkbox" checked={Boolean(video.generateAudio)} onChange={(event) => patchVideo({ generateAudio: event.target.checked })} />
            <span>{video.operation === 'motion-control' ? '保留参考视频原声' : '生成音频'}</span>
          </label>
        ) : null}
        {capabilities.features.watermark ? (
          <label className="generator-video-toggle" onPointerDown={onStopPointerDown}>
            <input type="checkbox" checked={Boolean(video.watermark)} onChange={(event) => patchVideo({ watermark: event.target.checked })} />
            <span>水印</span>
          </label>
        ) : null}
        {capabilities.features.cameraFixed ? (
          <label className="generator-video-toggle" onPointerDown={onStopPointerDown}>
            <input type="checkbox" checked={Boolean(video.cameraFixed)} onChange={(event) => patchVideo({ cameraFixed: event.target.checked })} />
            <span>固定镜头</span>
          </label>
        ) : null}
        {capabilities.features.promptEnhancement ? (
          <label className="generator-video-toggle" onPointerDown={onStopPointerDown}>
            <input type="checkbox" checked={Boolean(video.enhancePrompt)} onChange={(event) => patchVideo({ enhancePrompt: event.target.checked })} />
            <span>提示词增强</span>
          </label>
        ) : null}
        {capabilities.features.contextInterpretation ? (
          <label className="generator-video-toggle" onPointerDown={onStopPointerDown}>
            <input
              type="checkbox"
              checked={Boolean(video.modelOptions?.context_ir)}
              onChange={(event) => patchModelOption('context_ir', event.target.checked)}
            />
            <span>H3 Context-IR</span>
          </label>
        ) : null}
        {capabilities.features.autoDuration ? (
          <label className="generator-video-toggle" onPointerDown={onStopPointerDown}>
            <input
              type="checkbox"
              checked={autoDuration}
              onChange={(event) => patchModelOption('auto_duration', event.target.checked)}
            />
            <span>智能时长</span>
          </label>
        ) : null}
        {capabilities.features.returnLastFrame ? (
          <label className="generator-video-toggle" onPointerDown={onStopPointerDown}>
            <input
              type="checkbox"
              checked={Boolean(video.modelOptions?.return_last_frame)}
              onChange={(event) => patchModelOption('return_last_frame', event.target.checked)}
            />
            <span>返回尾帧</span>
          </label>
        ) : null}
        {capabilities.features.multiShot ? (
          <label className="generator-video-toggle" onPointerDown={onStopPointerDown}>
            <input
              type="checkbox"
              checked={Boolean(video.modelOptions?.multi_shot)}
              onChange={(event) => patchModelOption('multi_shot', event.target.checked)}
            />
            <span>多镜头</span>
          </label>
        ) : null}
        {capabilities.features.originalAudio ? (
          <label className="generator-video-toggle" onPointerDown={onStopPointerDown}>
            <input
              type="checkbox"
              checked={video.modelOptions?.keep_original_sound !== false}
              onChange={(event) => patchModelOption('keep_original_sound', event.target.checked)}
            />
            <span>保留原视频声音</span>
          </label>
        ) : null}
        {capabilities.features.webSearch && video.operation === 'text-to-video' ? (
          <label className="generator-video-toggle" onPointerDown={onStopPointerDown}>
            <input type="checkbox" checked={Boolean(video.webSearch)} onChange={(event) => patchVideo({ webSearch: event.target.checked })} />
            <span>联网搜索</span>
          </label>
        ) : null}
      </div>

      <details className="generator-video-advanced-section">
        <summary>高级设置与能力限制</summary>
        <div className="generator-video-advanced-section__body">
          {capabilities.features.taskPriority || capabilities.features.taskExpiration ? (
            <div className="generator-video-camera-control generator-video-field--wide">
              {capabilities.features.taskPriority ? (
                <label className="generator-video-field generator-video-field--duration" onPointerDown={onStopPointerDown}>
                  <span className="generator-video-field__header">
                    <span className="generator-video-field__label">任务优先级</span>
                    <strong className="generator-video-field__value">{taskPriority}</strong>
                  </span>
                  <input
                    aria-label="Seedance 任务优先级"
                    type="range"
                    min={0}
                    max={9}
                    step={1}
                    value={taskPriority}
                    onChange={(event) => patchModelOption('priority', Number(event.target.value))}
                  />
                </label>
              ) : null}
              {capabilities.features.taskExpiration ? (
                <label className="generator-video-field generator-video-select" onPointerDown={onStopPointerDown}>
                  <span className="generator-video-field__label">任务过期（秒）</span>
                  <input
                    aria-label="Seedance 任务过期时间"
                    type="number"
                    min={3600}
                    max={259200}
                    step={60}
                    value={taskExpiration}
                    onChange={(event) => patchModelOption('execution_expires_after', Number(event.target.value))}
                  />
                </label>
              ) : null}
            </div>
          ) : null}

          {video.family === 'veo3' ? (
            <p className="generator-video-capability-note">VEO 3.1 会自动生成音频，官方接口没有独立音频开关。</p>
          ) : null}
          {video.family === 'veo3' && video.operation === 'reference-to-video' ? (
            <p className="generator-video-capability-note">多参考仅支持 VEO 3.1 主版，固定为 720p / 16:9，最多 3 张参考图。</p>
          ) : null}
          {video.family === 'veo3' && video.operation === 'video-extend' ? (
            <p className="generator-video-capability-note">续写固定增加 7 秒，只支持同一 VEO 服务生成的 720p 源视频；上传或第三方视频不可续写。</p>
          ) : null}
          {video.family === 'minimax-h3' ? (
            <p className="generator-video-capability-note">MiniMax H3 支持 4-15 秒、768P/2K，以及图片、视频、音频混合参考；Context-IR 会先解析多模态素材，再提交正式生成任务。</p>
          ) : null}
          {video.family === 'seedance2' && variant.availability === 'pending' ? (
            <p className="generator-video-capability-note">{variant.availabilityNote}</p>
          ) : null}
          {video.family === 'grok' ? (
            <p className="generator-video-capability-note">Grok 默认生成音轨；参考生成最多 7 张图片且最高 720p，视频编辑保持原时长和画幅。</p>
          ) : null}
          {video.family === 'kling' && video.operation === 'video-edit' ? (
            <p className="generator-video-capability-note">Kling O3 编辑模式使用一个源视频，可附加参考图，并可选择是否保留原视频声音。</p>
          ) : null}
          {video.family === 'minimax-h3' && video.operation === 'video-upscale' ? (
            <p className="generator-video-capability-note">2K 再生成仅接受当前账号在 7 天内成功生成的 H3 768P 任务，并复用原任务 ID。</p>
          ) : null}
          {video.family === 'gemini-omni' ? (
            <p className="generator-video-capability-note">Gemini Omni Flash 使用 Interactions API 并自动生成音轨。当前预览版不支持音频参考、多视频、视频延长、首尾帧插值或独立负面词。</p>
          ) : null}
          {video.family === 'gemini-omni' && video.operation === 'video-edit' ? (
            <p className="generator-video-capability-note">编辑 Omni 生成的视频时会复用 previous interaction ID；编辑上传视频时会将源视频作为单独输入提交。</p>
          ) : null}
          {video.operation === 'motion-control' ? (
            <p className="generator-video-capability-note">外观图支持 JPG/PNG，动作视频支持 MP4/MOV；跟随图片朝向时视频最长 10 秒，跟随动作视频朝向时最长 30 秒。</p>
          ) : null}
          {video.operation === 'lip-sync' ? (
            <p className="generator-video-capability-note">当前官方接口仅支持单人对口型。默认选择识别到的第 1 张脸；源视频与音频需为 2–60 秒，裁剪片段至少 2 秒，并与人脸可见区间重叠至少 2 秒。</p>
          ) : null}

          <p className="generator-video-capability-note" aria-live="polite">
            {capabilities.mediaLimits.images ? `图片最多 ${capabilities.mediaLimits.images} 张` : '无需图片'}
            {capabilities.mediaLimits.videos ? ` · 视频最多 ${capabilities.mediaLimits.videos} 个` : ''}
            {capabilities.mediaLimits.audios ? ` · 音频最多 ${capabilities.mediaLimits.audios} 个` : ''}
          </p>
        </div>
      </details>
    </fieldset>
  );
}
