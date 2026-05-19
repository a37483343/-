import { Clipboard, Download, Image, Images, RefreshCw } from 'lucide-react';
import { forwardRef } from 'react';
import { generateGeminiImage } from '../services/llm';
import { useApiStore } from '../store/apiStore';
import { useToastStore } from '../store/toastStore';
import { createWorkflowId, useWorkflowStore } from '../store/workflowStore';
import type { RunLog, ShotRecord } from '../types';

interface OutputPanelProps {
  shots: ShotRecord[];
}

const IMAGE_MODEL = 'gemini-3-pro-image-preview';

function downloadFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function formatTxt(shots: ShotRecord[]) {
  return shots
    .filter((shot) => shot.polishedPrompt)
    .map((shot) => [
      `# ${shot.index}. ${shot.title}`,
      `时长：${shot.duration}`,
      `场景：${shot.scene}`,
      `动作：${shot.action}`,
      `镜头：${shot.camera}`,
      '',
      shot.polishedPrompt,
    ].join('\n'))
    .join('\n\n---\n\n');
}

function formatJson(shots: ShotRecord[]) {
  return JSON.stringify(
    shots.map((shot) => {
      const { imageDataUrl: _imageDataUrl, ...rest } = shot;
      return {
        ...rest,
        image: {
          status: shot.imageStatus ?? 'idle',
          hasPreview: Boolean(_imageDataUrl),
          mimeType: shot.imageMimeType,
          model: shot.imageModel,
          generatedAt: shot.imageGeneratedAt,
          error: shot.imageError,
        },
      };
    }),
    null,
    2,
  );
}

function buildImagePrompt(shot: ShotRecord) {
  return [
    shot.polishedPrompt ?? shot.rawPrompt,
    '',
    'Create a cinematic storyboard still for this shot.',
    'Aspect ratio 16:9, production-grade detail, coherent character identity, clean composition, no text overlay, no watermark.',
  ].join('\n');
}

export const OutputPanel = forwardRef<HTMLElement, OutputPanelProps>(function OutputPanel(
  { shots },
  ref,
) {
  const readyShots = shots.filter((shot) => shot.polishedPrompt);
  const providers = useApiStore((state) => state.providers);
  const activeProviderId = useApiStore((state) => state.activeProviderId);
  const updateShot = useWorkflowStore((state) => state.updateShot);
  const addLog = useWorkflowStore((state) => state.addLog);
  const pushToast = useToastStore((state) => state.pushToast);
  const activeProvider =
    providers.find((provider) => provider.id === activeProviderId) ?? providers[0];
  const canGenerateImage = Boolean(
    activeProvider?.providerType === 'gemini' &&
      activeProvider.apiKey.trim() &&
      activeProvider.baseUrl.trim(),
  );
  const imageDisabledReason = activeProvider?.providerType === 'gemini'
    ? '请先填写 Gemini API Key 和 Base URL'
    : '请先切换到 Gemini Provider';

  function addImageLog(log: Omit<RunLog, 'id' | 'providerName' | 'model' | 'startedAt'> & { startedAt?: string }) {
    addLog({
      id: createWorkflowId('log'),
      providerName: activeProvider?.profileName ?? 'Gemini',
      model: IMAGE_MODEL,
      startedAt: log.startedAt ?? new Date().toISOString(),
      ...log,
    });
  }

  function exportJson() {
    downloadFile('director-shot-prompts.json', formatJson(readyShots), 'application/json;charset=utf-8');
    pushToast({ tone: 'success', title: 'JSON 已导出' });
  }

  function exportTxt() {
    downloadFile('director-shot-prompts.txt', formatTxt(readyShots), 'text/plain;charset=utf-8');
    pushToast({ tone: 'success', title: 'TXT 已导出' });
  }

  async function copyResult(result: string, message = '结果已复制') {
    try {
      await navigator.clipboard.writeText(result);
      pushToast({ tone: 'success', title: message });
    } catch {
      pushToast({ tone: 'error', title: '复制失败', detail: '请手动选择文本复制。' });
    }
  }

  async function generateImageForShot(shot: ShotRecord) {
    if (!activeProvider || !canGenerateImage) {
      pushToast({ tone: 'error', title: '无法生成图片', detail: imageDisabledReason });
      return;
    }

    const startedAt = new Date().toISOString();
    updateShot(shot.id, {
      imageStatus: 'generating',
      imageError: undefined,
      imageModel: IMAGE_MODEL,
    });
    addImageLog({
      nodeId: 'output',
      shotId: shot.id,
      status: 'started',
      message: `开始生成第 ${shot.index} 条镜头图片`,
      startedAt,
    });

    const result = await generateGeminiImage({
      baseUrl: activeProvider.baseUrl,
      apiKey: activeProvider.apiKey,
      model: IMAGE_MODEL,
      prompt: buildImagePrompt(shot),
      aspectRatio: '16:9',
      imageSize: '2K',
    });

    const endedAt = new Date().toISOString();
    if (!result.ok || !result.imageDataUrl) {
      updateShot(shot.id, {
        imageStatus: 'failed',
        imageError: result.error ?? '图片生成失败',
        imageModel: IMAGE_MODEL,
      });
      addImageLog({
        nodeId: 'output',
        shotId: shot.id,
        status: 'failed',
        message: `第 ${shot.index} 条镜头图片生成失败`,
        startedAt,
        endedAt,
        durationMs: Date.parse(endedAt) - Date.parse(startedAt),
        error: result.error,
      });
      pushToast({ tone: 'error', title: '图片生成失败', detail: result.error });
      return;
    }

    updateShot(shot.id, {
      imageStatus: 'success',
      imageDataUrl: result.imageDataUrl,
      imageMimeType: result.mimeType,
      imageModel: IMAGE_MODEL,
      imageGeneratedAt: endedAt,
      imageError: undefined,
    });
    addImageLog({
      nodeId: 'output',
      shotId: shot.id,
      status: 'success',
      message: `第 ${shot.index} 条镜头图片已生成`,
      startedAt,
      endedAt,
      durationMs: Date.parse(endedAt) - Date.parse(startedAt),
    });
    pushToast({ tone: 'success', title: '图片已生成', detail: `第 ${shot.index} 条镜头预览已更新。` });
  }

  async function generateAllImages() {
    if (!canGenerateImage) {
      pushToast({ tone: 'error', title: '无法生成图片', detail: imageDisabledReason });
      return;
    }

    for (const shot of readyShots) {
      await generateImageForShot(shot);
    }
  }

  return (
    <section className="panel output-panel" ref={ref}>
      <div className="panel-header">
        <div>
          <p className="eyebrow">Output</p>
          <h2>镜头提示词与图片预览</h2>
        </div>
        <div className="canvas-actions">
          <button
            className="ghost-button"
            type="button"
            onClick={generateAllImages}
            disabled={readyShots.length === 0 || !canGenerateImage}
            title={canGenerateImage ? '为全部镜头生成图片' : imageDisabledReason}
          >
            <Images size={16} />
            生成全部图片
          </button>
          <button
            className="ghost-button"
            type="button"
            onClick={() => copyResult(formatTxt(readyShots), '全部提示词已复制')}
            disabled={readyShots.length === 0}
          >
            <Clipboard size={16} />
            复制全部
          </button>
          <button className="ghost-button" type="button" onClick={exportJson} disabled={readyShots.length === 0}>
            <Download size={16} />
            JSON
          </button>
          <button className="ghost-button" type="button" onClick={exportTxt} disabled={readyShots.length === 0}>
            <Download size={16} />
            TXT
          </button>
        </div>
      </div>

      {!canGenerateImage ? (
        <p className="config-note">{imageDisabledReason}。文本提示词仍可复制和导出。</p>
      ) : null}

      <div className="result-list">
        {readyShots.length === 0 ? (
          <p className="muted-text">暂无可用提示词。运行流程后会显示在这里。</p>
        ) : null}
        {readyShots.map((shot) => (
          <article className="result-item result-item--with-preview" key={shot.id}>
            <div className="result-item__header">
              <strong>{shot.index}. {shot.title}</strong>
              <div className="item-actions">
                <button
                  className="ghost-button compact-button"
                  type="button"
                  onClick={() => generateImageForShot(shot)}
                  disabled={!canGenerateImage || shot.imageStatus === 'generating'}
                  title={canGenerateImage ? '生成或重新生成图片' : imageDisabledReason}
                >
                  {shot.imageStatus === 'generating' ? <RefreshCw className="is-spinning" size={16} /> : <Image size={16} />}
                  {shot.imageDataUrl ? '重新生成' : '生成图片'}
                </button>
                <button
                  className="icon-button"
                  type="button"
                  title="复制提示词"
                  onClick={() => copyResult(shot.polishedPrompt ?? '')}
                >
                  <Clipboard size={16} />
                </button>
              </div>
            </div>
            <p className="muted-text">{shot.duration} · {shot.camera}</p>
            <div className="result-preview-grid">
              <pre>{shot.polishedPrompt}</pre>
              <div className={`image-preview image-preview--${shot.imageStatus ?? 'idle'}`}>
                {shot.imageDataUrl ? (
                  <img src={shot.imageDataUrl} alt={`${shot.title} 图片预览`} />
                ) : (
                  <div className="image-preview__placeholder">
                    <Image size={30} />
                    <span>
                      {shot.imageStatus === 'generating'
                        ? '正在生成 16:9 2K 图片'
                        : shot.imageStatus === 'failed'
                          ? '图片生成失败'
                          : '等待生成图片'}
                    </span>
                  </div>
                )}
              </div>
            </div>
            {shot.imageError ? <p className="error-text">{shot.imageError}</p> : null}
          </article>
        ))}
      </div>
    </section>
  );
});
