import { CloudUpload, Loader2, Trash2 } from 'lucide-react';
import { useState, type PointerEvent } from 'react';
import { cleanupVideoMediaUploads } from '../../../../services/videoGeneration';
import type { VideoMediaUploadConfig, VideoProviderConfig } from '../../../../types';

interface VideoMediaUploadSettingsProps {
  provider: VideoProviderConfig;
  showKey: boolean;
  onStopPointerDown: (event: PointerEvent<HTMLElement>) => void;
  onPatch: (patch: Partial<VideoProviderConfig>) => void;
}

const DEFAULT_UPLOAD_CONFIG: VideoMediaUploadConfig = {
  mode: 'none',
  endpoint: '',
  bucket: '',
  region: 'cn-beijing',
  prefix: 'ai-canvas-video',
  forcePathStyle: true,
  delivery: 'presigned-url',
  urlExpiresSeconds: 86400,
  cacheTtlHours: 168,
  accessKey: '',
  secretKey: '',
  sessionToken: '',
};

export function VideoMediaUploadSettings({
  provider,
  showKey,
  onStopPointerDown,
  onPatch,
}: VideoMediaUploadSettingsProps) {
  const upload = { ...DEFAULT_UPLOAD_CONFIG, ...(provider.mediaUpload ?? {}) };
  const [cleanupState, setCleanupState] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [cleanupMessage, setCleanupMessage] = useState('');

  function patchUpload(patch: Partial<VideoMediaUploadConfig>) {
    onPatch({ mediaUpload: { ...upload, ...patch } });
  }

  async function cleanupUploadCache() {
    if (!globalThis.confirm('将删除此上传配置下由本软件创建、且超过缓存期限的远程素材。确定继续吗？')) {
      return;
    }
    setCleanupState('loading');
    setCleanupMessage('');
    try {
      const result = await cleanupVideoMediaUploads(provider, {
        olderThanMs: Math.max(1, Number(upload.cacheTtlHours) || 168) * 60 * 60 * 1000,
      });
      setCleanupState(result.failed.length ? 'error' : 'success');
      setCleanupMessage(result.failed.length
        ? `已清理 ${result.removed.length} 个对象，${result.failed.length} 个对象清理失败。`
        : `已清理 ${result.removed.length} 个过期上传对象。`);
    } catch (error) {
      setCleanupState('error');
      setCleanupMessage(error instanceof Error ? error.message : String(error));
    }
  }

  const storageReady = Boolean(
    upload.endpoint?.trim() &&
    upload.bucket?.trim() &&
    upload.region?.trim() &&
    upload.accessKey?.trim() &&
    upload.secretKey?.trim() &&
    (upload.delivery !== 'public-url' || upload.publicBaseUrl?.trim()),
  );

  return (
    <details className="api-platform-media-upload" onPointerDown={onStopPointerDown}>
      <summary>
        <span className="api-platform-media-upload__icon"><CloudUpload size={16} /></span>
        <span>
          <strong>本地视频与音频上传</strong>
          <small>Ark、Seedance 中转与可灵需要公网素材地址时使用</small>
        </span>
        <span className={upload.mode === 's3-compatible' && storageReady ? 'is-ready' : ''}>
          {upload.mode === 's3-compatible' ? (storageReady ? '已配置' : '待补充') : '未启用'}
        </span>
      </summary>

      <div className="api-platform-media-upload__body">
        <label className="api-platform-current-model span-2">
          <span>上传方式</span>
          <select
            aria-label="本地视频音频上传方式"
            value={upload.mode}
            onChange={(event) => patchUpload({ mode: event.target.value as VideoMediaUploadConfig['mode'] })}
          >
            <option value="none">不上传，仅接受公网 URL</option>
            <option value="s3-compatible">S3 兼容对象存储（TOS / S3 / R2 等）</option>
          </select>
          <small>本地素材先按 SHA-256 缓存，相同文件不会重复上传。</small>
        </label>

        {upload.mode === 's3-compatible' ? (
          <div className="api-platform-media-upload__grid">
            <label className="api-platform-current-model span-2">
              <span>S3 兼容 Endpoint</span>
              <input
                value={upload.endpoint ?? ''}
                placeholder="https://tos-s3-cn-beijing.volces.com"
                spellCheck={false}
                onChange={(event) => patchUpload({ endpoint: event.target.value })}
              />
            </label>
            <label className="api-platform-current-model">
              <span>Bucket</span>
              <input value={upload.bucket ?? ''} placeholder="my-video-bucket" onChange={(event) => patchUpload({ bucket: event.target.value })} />
            </label>
            <label className="api-platform-current-model">
              <span>Region</span>
              <input value={upload.region ?? ''} placeholder="cn-beijing" onChange={(event) => patchUpload({ region: event.target.value })} />
            </label>
            <label className="api-platform-current-model">
              <span>对象前缀</span>
              <input value={upload.prefix ?? ''} placeholder="ai-canvas-video" onChange={(event) => patchUpload({ prefix: event.target.value })} />
            </label>
            <label className="api-platform-current-model">
              <span>素材交付方式</span>
              <select
                aria-label="上传素材交付方式"
                value={upload.delivery ?? 'presigned-url'}
                onChange={(event) => patchUpload({ delivery: event.target.value as NonNullable<VideoMediaUploadConfig['delivery']> })}
              >
                <option value="presigned-url">临时签名 URL（推荐）</option>
                <option value="public-url">固定公网 URL</option>
              </select>
            </label>
            {upload.delivery === 'public-url' ? (
              <label className="api-platform-current-model span-2">
                <span>公网访问前缀</span>
                <input
                  value={upload.publicBaseUrl ?? ''}
                  placeholder="https://cdn.example.com"
                  spellCheck={false}
                  onChange={(event) => patchUpload({ publicBaseUrl: event.target.value })}
                />
              </label>
            ) : (
              <label className="api-platform-current-model">
                <span>签名 URL 有效期（秒）</span>
                <input
                  type="number"
                  min={60}
                  max={604800}
                  step={60}
                  value={upload.urlExpiresSeconds ?? 86400}
                  onChange={(event) => patchUpload({ urlExpiresSeconds: Number(event.target.value) })}
                />
              </label>
            )}
            <label className="api-platform-current-model">
              <span>上传缓存期限（小时）</span>
              <input
                type="number"
                min={1}
                max={8760}
                value={upload.cacheTtlHours ?? 168}
                onChange={(event) => patchUpload({ cacheTtlHours: Number(event.target.value) })}
              />
            </label>
            <label className="api-platform-current-model">
              <span>存储 Access Key</span>
              <input
                type={showKey ? 'text' : 'password'}
                value={upload.accessKey ?? ''}
                placeholder="对象存储 Access Key"
                autoComplete="off"
                onChange={(event) => patchUpload({ accessKey: event.target.value })}
              />
            </label>
            <label className="api-platform-current-model">
              <span>存储 Secret Key</span>
              <input
                type={showKey ? 'text' : 'password'}
                value={upload.secretKey ?? ''}
                placeholder="对象存储 Secret Key"
                autoComplete="off"
                onChange={(event) => patchUpload({ secretKey: event.target.value })}
              />
            </label>
            <label className="api-platform-current-model span-2">
              <span>临时 Session Token（可选）</span>
              <input
                type={showKey ? 'text' : 'password'}
                value={upload.sessionToken ?? ''}
                placeholder="仅使用临时凭证时填写"
                autoComplete="off"
                onChange={(event) => patchUpload({ sessionToken: event.target.value })}
              />
            </label>
            <label className="api-platform-media-upload__check span-2">
              <input
                type="checkbox"
                checked={upload.forcePathStyle !== false}
                onChange={(event) => patchUpload({ forcePathStyle: event.target.checked })}
              />
              <span>使用 Path-style 地址（TOS 与多数 S3 兼容服务推荐）</span>
            </label>

            <div className="api-platform-media-upload__footer span-2">
              <p>
                上传凭证只保存在本机密钥存储，不写入项目文件。临时签名 URL 可用于私有 Bucket。
              </p>
              <button
                type="button"
                className="ghost-button compact-button"
                disabled={!storageReady || cleanupState === 'loading'}
                onClick={cleanupUploadCache}
              >
                {cleanupState === 'loading' ? <Loader2 className="is-spinning" size={14} /> : <Trash2 size={14} />}
                清理过期上传
              </button>
            </div>
            {cleanupMessage ? (
              <p
                className={`api-platform-media-upload__status is-${cleanupState}`}
                role={cleanupState === 'error' ? 'alert' : 'status'}
              >
                {cleanupMessage}
              </p>
            ) : null}
          </div>
        ) : (
          <p className="api-platform-media-upload__note">
            {provider.protocol === 'kling-official-video'
              ? '可灵 API 2.0 的图生/首尾帧输入以及本地视频、音频需要公网 URL；本设置会先上传本地媒体再提交任务。'
              : '文生视频和仅使用本地图片时无需配置。连接本地视频或音频后，节点会明确提示需要公网 URL 或上传配置。'}
          </p>
        )}
      </div>
    </details>
  );
}
