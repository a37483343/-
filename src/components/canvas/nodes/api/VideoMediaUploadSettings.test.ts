import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { defaultVideoProviders } from '../../../../store/workflow/workflowVideoProviders';
import type { VideoMediaUploadConfig, VideoProviderConfig } from '../../../../types';
import { VideoMediaUploadSettings } from './VideoMediaUploadSettings';

function providerById(id: string, mediaUpload?: VideoMediaUploadConfig): VideoProviderConfig {
  const provider = defaultVideoProviders.find((item) => item.id === id);
  if (!provider) throw new Error(`Missing test provider: ${id}`);
  return { ...provider, mediaUpload };
}

function renderSettings(provider: VideoProviderConfig, showKey = false) {
  return renderToStaticMarkup(createElement(VideoMediaUploadSettings, {
    provider,
    showKey,
    onStopPointerDown: () => undefined,
    onPatch: () => undefined,
  }));
}

const s3Upload: VideoMediaUploadConfig = {
  mode: 's3-compatible',
  endpoint: 'https://storage.example.com',
  bucket: 'video-bucket',
  region: 'cn-beijing',
  prefix: 'studio-video',
  forcePathStyle: true,
  delivery: 'presigned-url',
  urlExpiresSeconds: 3600,
  cacheTtlHours: 48,
  accessKey: 'upload-access',
  secretKey: 'upload-secret',
  sessionToken: 'upload-session',
};

describe('VideoMediaUploadSettings', () => {
  it.each(['volcengine-seedance', 'kling-official'])('renders the upload section for %s', (providerId) => {
    const markup = renderSettings(providerById(providerId));

    expect(markup).toContain('<details class="api-platform-media-upload"');
    expect(markup).toContain('本地视频与音频上传');
    expect(markup).toContain('不上传，仅接受公网 URL');
    expect(markup).not.toContain('S3 兼容 Endpoint</span><input');
  });

  it('renders the complete S3-compatible credential and presigned URL fields', () => {
    const markup = renderSettings(providerById('volcengine-seedance', s3Upload));

    expect(markup).toContain('S3 兼容 Endpoint');
    expect(markup).toContain('Bucket');
    expect(markup).toContain('Region');
    expect(markup).toContain('对象前缀');
    expect(markup).toContain('签名 URL 有效期（秒）');
    expect(markup).toContain('上传缓存期限（小时）');
    expect(markup).toContain('使用 Path-style 地址');
    expect(markup).toContain('清理过期上传');
    expect(markup.match(/type="password"/g)).toHaveLength(3);
    expect(markup).not.toContain('公网访问前缀');
  });

  it('switches to a public base URL and reveals credentials only when requested', () => {
    const markup = renderSettings(providerById('kling-official', {
      ...s3Upload,
      delivery: 'public-url',
      publicBaseUrl: 'https://cdn.example.com',
    }), true);

    expect(markup).toContain('公网访问前缀');
    expect(markup).toContain('https://cdn.example.com');
    expect(markup).not.toContain('签名 URL 有效期（秒）');
    expect(markup).not.toContain('type="password"');
    expect(markup.match(/type="text"/g)?.length ?? 0).toBeGreaterThanOrEqual(3);
  });
});
