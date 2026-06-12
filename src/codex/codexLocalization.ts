const exactCodexRuntimeTranslations = new Map<string, string>([
  [
    'Codex runtime recovered. The next run will use the current local Codex account or API settings.',
    'Codex 运行时已恢复。下一次运行会使用当前本机 Codex 账号或 API 设置。',
  ],
  ['Codex Sidecar detection timed out.', 'Codex 连接器检测超时。'],
  ['Unknown Codex Sidecar error', '未知 Codex 连接器错误'],
  ['Codex Sidecar error', 'Codex 连接器错误'],
  ['Codex recovery failed.', 'Codex 恢复失败。'],
  ['Codex session failed to start.', 'Codex 会话启动失败。'],
  ['Codex turn failed to start.', 'Codex 回合启动失败。'],
  ['Codex Sidecar health check failed.', 'Codex 连接器健康检查失败。'],
  ['Codex stream interrupted; retrying.', 'Codex 流连接已中断，正在重试。'],
  ['Codex request context', 'Codex 请求上下文'],
  ['Tool started', '工具已启动'],
  ['Tool finished', '工具已完成'],
  ['Codex log', 'Codex 日志'],
  ['Codex activity', 'Codex 活动'],
  ['Codex image artifact', 'Codex 图片结果'],
  ['Codex CLI is not available.', 'Codex CLI 不可用。'],
  [
    'Selected Codex skill was removed locally. The list has been refreshed; choose another skill.',
    '选中的 Codex 技能已从本机移除。列表已刷新，请重新选择。',
  ],
]);

const codexRuntimePatterns: Array<{
  pattern: RegExp;
  translate: (match: RegExpMatchArray) => string;
}> = [
  {
    pattern: /^Codex CLI is not available: npm\/npx was not found, so @openai\/codex cannot be launched\. Install Node\.js\/npm or set a working Codex CLI command in advanced settings\.$/i,
    translate: () => 'Codex CLI 不可用：没有找到 npm/npx，无法启动 @openai/codex。请安装 Node.js/npm，或在高级设置里填写可用的 Codex CLI 命令。',
  },
  {
    pattern: /^Codex CLI is not available: npm was not found, so @openai\/codex cannot be launched\. Install Node\.js\/npm or set a working Codex CLI command in advanced settings\.$/i,
    translate: () => 'Codex CLI 不可用：没有找到 npm，无法启动 @openai/codex。请安装 Node.js/npm，或在高级设置里填写可用的 Codex CLI 命令。',
  },
  {
    pattern: /^Codex CLI was not found on PATH\. Install the Codex CLI or set its full path in advanced settings\.$/i,
    translate: () => '没有在 PATH 中找到 Codex CLI。请安装 Codex CLI，或在高级设置里填写完整路径。',
  },
  {
    pattern: /Codex Desktop app was found in WindowsApps|packaged executable cannot be launched as a CLI/i,
    translate: () => '检测到 WindowsApps 里的 Codex 桌面版，但它的包内可执行文件不能作为 CLI 从连接器启动。请安装独立 Codex CLI，或安装 Node.js/npm 让连接器通过 npx 启动 @openai/codex。',
  },
  {
    pattern: /^Windows denied access when starting the Codex CLI\. Set a Codex CLI path outside WindowsApps in advanced settings\.$/i,
    translate: () => 'Windows 拒绝启动 Codex CLI。请在高级设置里使用 WindowsApps 之外的 Codex CLI 路径。',
  },
  {
    pattern: /^Cannot configure Codex Sidecar: (.+)$/i,
    translate: (match) => `无法配置 Codex 连接器：${localizeCodexRuntimeText(match[1])}`,
  },
  {
    pattern: /^Cannot reach Codex Sidecar at (.+?)\. Retrying in (\d+)s\.$/i,
    translate: (match) => `无法连接到 Codex 连接器 ${match[1]}，将在 ${match[2]} 秒后重试。`,
  },
  {
    pattern: /^Please configure the selected image provider Base URL, API Key, and model\.$/i,
    translate: () => '请先配置当前图片供应商的 Base URL、API Key 和模型。',
  },
  {
    pattern: /^No image provider models are available\. Configure a Gemini or OpenAI image provider first\.$/i,
    translate: () => '暂无可用图片模型。请先配置 Gemini 或 OpenAI 图片供应商。',
  },
  {
    pattern: /^Please configure OpenAI Image Provider Base URL and API Key\.$/i,
    translate: () => '请先配置 OpenAI 图片供应商的 Base URL 和 API Key。',
  },
  {
    pattern: /^OpenAI Image Provider is not configured$/i,
    translate: () => 'OpenAI 图片供应商未配置',
  },
];

export function localizeCodexRuntimeLine(value: string) {
  const text = value.trim();
  if (!text) {
    return value;
  }
  const exact = exactCodexRuntimeTranslations.get(text);
  if (exact) {
    return exact;
  }
  for (const item of codexRuntimePatterns) {
    const match = text.match(item.pattern);
    if (match) {
      return item.translate(match);
    }
  }
  return value;
}

export function localizeCodexRuntimeText(value: unknown) {
  const text = String(value ?? '');
  if (!text.trim()) {
    return '';
  }
  return text
    .split(/\r?\n/)
    .map((line) => localizeCodexRuntimeLine(line))
    .join('\n');
}

export function isCodexRequestContextText(value: string) {
  const text = value.trim();
  return text === 'Codex request context' || text === 'Codex 请求上下文';
}
