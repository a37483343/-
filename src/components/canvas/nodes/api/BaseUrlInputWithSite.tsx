import type { ChangeEvent, PointerEvent } from 'react';

const baseUrlSiteNames: Array<{ domain: string; label: string }> = [
  { domain: 'aii.zhcn-vip-aoke.com', label: 'ZHCN Aoke' },
  { domain: 'ai.zhcn-vip-aoke.com', label: 'ZHCN Aoke' },
  { domain: 'thinkai.tv', label: 'ThinkAI' },
  { domain: 'geeknow.top', label: 'GeekNow' },
  { domain: 'openai.com', label: 'OpenAI' },
  { domain: 'deepseek.com', label: 'DeepSeek' },
  { domain: 'bigmodel.cn', label: 'Zhipu AI' },
  { domain: 'googleapis.com', label: 'Google Gemini' },
  { domain: 'anthropic.com', label: 'Claude' },
  { domain: 'dashscope.aliyuncs.com', label: 'Alibaba Bailian' },
  { domain: 'api-inference.modelscope.cn', label: 'ModelScope' },
  { domain: 'modelscope.cn', label: 'ModelScope' },
  { domain: 'moonshot.cn', label: 'Moonshot Kimi' },
  { domain: 'minimax.io', label: 'MiniMax' },
];

interface BaseUrlInputWithSiteProps {
  value: string;
  placeholder?: string;
  fallbackSiteName?: string;
  onPointerDown: (event: PointerEvent<HTMLElement>) => void;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
}

function hostnameFromBaseUrl(baseUrl: string) {
  const cleanUrl = baseUrl.trim();
  if (!cleanUrl) {
    return '';
  }

  try {
    const url = new URL(cleanUrl.includes('://') ? cleanUrl : `https://${cleanUrl}`);
    return url.hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    return '';
  }
}

function siteNameForBaseUrl(baseUrl: string, fallback = '') {
  const hostname = hostnameFromBaseUrl(baseUrl);
  if (!hostname) {
    return fallback.trim();
  }

  const matched = baseUrlSiteNames.find(({ domain }) => hostname === domain || hostname.endsWith(`.${domain}`));
  return matched?.label ?? fallback.trim() ?? hostname;
}

function baseUrlInputWidth(value: string, placeholder?: string) {
  const length = (value || placeholder || '').length;
  return `${Math.min(Math.max(length + 2, 20), 48)}ch`;
}

export function BaseUrlInputWithSite({
  value,
  placeholder,
  fallbackSiteName,
  onPointerDown,
  onChange,
}: BaseUrlInputWithSiteProps) {
  const siteName = siteNameForBaseUrl(value, fallbackSiteName);

  return (
    <div className="base-url-input-shell" onPointerDown={onPointerDown}>
      <input
        value={value}
        placeholder={placeholder}
        style={{ width: baseUrlInputWidth(value, placeholder) }}
        onChange={onChange}
      />
      {siteName ? (
        <span className="base-url-site-name" title={`Current Base URL site: ${siteName}`}>
          ({siteName})
        </span>
      ) : null}
    </div>
  );
}
