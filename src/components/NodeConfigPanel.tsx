import {
  BookOpen,
  ExternalLink,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Loader2,
  MessageSquare,
  PlugZap,
  Plus,
  Send,
  Trash2,
} from 'lucide-react';
import { forwardRef, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { testImageProvider } from '../services/imageGeneration';
import { callLLM } from '../services/llm';
import type { LLMMessage, ProviderType } from '../services/llm';
import { providerTypeLabel, PROVIDER_META, useApiStore } from '../store/apiStore';
import { useToastStore } from '../store/toastStore';
import { createWorkflowId, useWorkflowStore } from '../store/workflowStore';
import type { RunScope } from '../hooks/useTaskQueue';
import type { QueueMode, WorkflowNodeType } from '../types';
import { ModelSelector } from './ModelSelector';
import { StatusLight } from './StatusLight';

interface QueueControls {
  mode: QueueMode;
  start: (scope?: RunScope) => void;
}

interface NodeConfigPanelProps {
  queue: QueueControls;
}

export interface NodeConfigPanelHandle {
  focusNode: (nodeId: WorkflowNodeType) => void;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  tone?: 'normal' | 'error';
}

const quickLinkProviders: ProviderType[] = ['openai-compatible', 'deepseek', 'qwen', 'kimi', 'minimax', 'glm', 'gemini'];
const DEFAULT_TEST_PROMPT = '你好，请用一句话回复连接成功。';
const IMAGE_MODEL_PATTERN = /(image|gpt-image|imagen|dall-e|midjourney|seedream|gimage|flux)/i;

function getTextModelWarning(model: string) {
  if (!IMAGE_MODEL_PATTERN.test(model)) {
    return undefined;
  }

  return '当前选择的是图片生成模型，不适合用临时对话测试。文本大模型测试请换成 gemini-2.5-flash、gemini-2.5-pro、deepseek-chat 或其他聊天模型；图片模型请放在“图片生成 API”里使用。';
}

function SectionTitle({ title, eyebrow }: { title: string; eyebrow: string }) {
  return (
    <div className="panel-heading">
      <p className="eyebrow">{eyebrow}</p>
      <h2>{title}</h2>
    </div>
  );
}

function openExternal(url?: string) {
  const cleanUrl = url?.trim();
  if (cleanUrl) {
    window.open(cleanUrl, '_blank', 'noopener,noreferrer');
  }
}

export const NodeConfigPanel = forwardRef<NodeConfigPanelHandle, NodeConfigPanelProps>(
  function NodeConfigPanel({ queue }, ref) {
    const nodes = useWorkflowStore((state) => state.nodes);
    const selectedNodeId = useWorkflowStore((state) => state.selectedNodeId);
    const director = useWorkflowStore((state) => state.director);
    const modelCall = useWorkflowStore((state) => state.modelCall);
    const shots = useWorkflowStore((state) => state.shots);
    const updateDirector = useWorkflowStore((state) => state.updateDirector);
    const updateModelCall = useWorkflowStore((state) => state.updateModelCall);
    const setNodeStatus = useWorkflowStore((state) => state.setNodeStatus);
    const clearResults = useWorkflowStore((state) => state.clearResults);
    const selectNode = useWorkflowStore((state) => state.selectNode);
    const addLog = useWorkflowStore((state) => state.addLog);
    const imageProviders = useWorkflowStore((state) => state.imageProviders);
    const activeImageProviderId = useWorkflowStore((state) => state.activeImageProviderId);
    const setActiveImageProvider = useWorkflowStore((state) => state.setActiveImageProvider);
    const updateImageProvider = useWorkflowStore((state) => state.updateImageProvider);
    const providers = useApiStore((state) => state.providers);
    const activeProviderId = useApiStore((state) => state.activeProviderId);
    const setActiveProvider = useApiStore((state) => state.setActiveProvider);
    const addProfile = useApiStore((state) => state.addProfile);
    const deleteProfile = useApiStore((state) => state.deleteProfile);
    const updateProvider = useApiStore((state) => state.updateProvider);
    const setProviderStatus = useApiStore((state) => state.setProviderStatus);
    const pushToast = useToastStore((state) => state.pushToast);
    const [showKey, setShowKey] = useState(false);
    const [showImageKey, setShowImageKey] = useState(false);
    const [chatInput, setChatInput] = useState(DEFAULT_TEST_PROMPT);
    const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
    const [chatLoading, setChatLoading] = useState(false);
    const panelRef = useRef<HTMLElement | null>(null);
    const profileNameRef = useRef<HTMLInputElement | null>(null);
    const projectBriefRef = useRef<HTMLTextAreaElement | null>(null);

    const selectedNode = nodes.find((node) => node.id === selectedNodeId) ?? nodes[0];
    const activeProvider = providers.find((provider) => provider.id === activeProviderId) ?? providers[0];
    const activeMeta = PROVIDER_META[activeProvider.providerType];
    const activeOfficialUrl = activeProvider.providerType === 'custom'
      ? activeProvider.officialUrl.trim()
      : activeMeta.officialUrl;
    const activeImageProvider =
      imageProviders.find((provider) => provider.id === activeImageProviderId) ?? imageProviders[0];
    const imageProviderStatus = activeImageProvider.status ?? 'idle';
    const textModelWarning = getTextModelWarning(activeProvider.model);
    const chatCanSend = Boolean(
      activeProvider.baseUrl.trim() &&
        activeProvider.apiKey.trim() &&
        activeProvider.model.trim() &&
        chatInput.trim() &&
        !chatLoading &&
        !textModelWarning,
    );
    const canTestImageProvider = Boolean(
      activeImageProvider.baseUrl.trim() &&
        activeImageProvider.apiKey.trim() &&
        activeImageProvider.model.trim() &&
        imageProviderStatus !== 'loading',
    );
    const chatHistory = useMemo<LLMMessage[]>(
      () => chatMessages
        .filter((message) => message.tone !== 'error')
        .map((message) => ({ role: message.role, content: message.content })),
      [chatMessages],
    );

    useImperativeHandle(ref, () => ({
      focusNode: (nodeId) => {
        selectNode(nodeId);
        panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        window.setTimeout(() => {
          if (nodeId === 'api') {
            profileNameRef.current?.focus();
          }
          if (nodeId === 'script') {
            projectBriefRef.current?.focus();
          }
        }, 80);
      },
    }));

    function appendChat(message: Omit<ChatMessage, 'id'>) {
      setChatMessages((items) => [...items, { ...message, id: createWorkflowId('chat') }].slice(-12));
    }

    function logApiTest(
      status: 'started' | 'success' | 'failed',
      message: string,
      startedAt: string,
      error?: string,
      endedAt?: string,
    ) {
      addLog({
        id: createWorkflowId('log'),
        nodeId: 'api',
        providerName: activeProvider.profileName,
        model: activeProvider.model,
        status,
        message,
        startedAt,
        endedAt,
        durationMs: endedAt ? Date.parse(endedAt) - Date.parse(startedAt) : undefined,
        error,
      });
    }

    function logImageApiTest(
      status: 'started' | 'success' | 'failed',
      message: string,
      startedAt: string,
      error?: string,
      endedAt?: string,
    ) {
      addLog({
        id: createWorkflowId('log'),
        nodeId: 'api',
        providerName: activeImageProvider.label,
        model: activeImageProvider.model,
        status,
        message,
        startedAt,
        endedAt,
        durationMs: endedAt ? Date.parse(endedAt) - Date.parse(startedAt) : undefined,
        error,
      });
    }

    async function testImageConnection() {
      const startedAt = new Date().toISOString();
      if (!activeImageProvider.baseUrl.trim() || !activeImageProvider.apiKey.trim() || !activeImageProvider.model.trim()) {
        const error = '请先填写图片 API 的 Base URL、API Key 和 Model。';
        updateImageProvider(activeImageProvider.id, { status: 'error', error, lastCheckedAt: startedAt });
        pushToast({ tone: 'error', title: '图片 API 配置不完整', detail: error });
        return;
      }

      updateImageProvider(activeImageProvider.id, { status: 'loading', error: undefined });
      logImageApiTest('started', '开始测试图片生成 API，会消耗一次图片生成额度', startedAt);
      const result = await testImageProvider(activeImageProvider);
      const endedAt = new Date().toISOString();
      updateImageProvider(activeImageProvider.id, {
        status: result.ok ? 'success' : 'error',
        error: result.ok ? undefined : result.error,
        lastCheckedAt: endedAt,
        model: result.model ?? activeImageProvider.model,
      });
      logImageApiTest(
        result.ok ? 'success' : 'failed',
        result.ok ? '图片生成 API 测试成功' : '图片生成 API 测试失败',
        startedAt,
        result.error,
        endedAt,
      );
      pushToast({
        tone: result.ok ? 'success' : 'error',
        title: result.ok ? '图片 API 连接成功' : '图片 API 连接失败',
        detail: result.ok ? '测试图片已返回，但不会保存到画布。' : result.error,
      });
    }

    async function testConnection() {
      const startedAt = new Date().toISOString();
      if (textModelWarning) {
        setProviderStatus(activeProvider.id, 'error', textModelWarning);
        setNodeStatus('api', 'failed');
        logApiTest('failed', '文本大模型 API 测试失败：选择了图片生成模型', startedAt, textModelWarning, startedAt);
        pushToast({ tone: 'error', title: '模型类型不匹配', detail: textModelWarning });
        return;
      }

      setNodeStatus('api', 'running');
      setProviderStatus(activeProvider.id, 'loading');
      logApiTest('started', '开始快速测试文本大模型 API 连接', startedAt);
      const result = await callLLM({
        provider: activeProvider.providerType,
        baseUrl: activeProvider.baseUrl,
        apiKey: activeProvider.apiKey,
        model: activeProvider.model,
        messages: [{ role: 'user', content: 'ping' }],
        temperature: 0,
        maxTokens: 16,
        timeoutMs: 15000,
      });
      const endedAt = new Date().toISOString();

      setProviderStatus(
        activeProvider.id,
        result.ok ? 'success' : 'error',
        result.ok ? undefined : result.error,
      );
      setNodeStatus('api', result.ok ? 'success' : 'failed');
      logApiTest(
        result.ok ? 'success' : 'failed',
        result.ok ? '文本大模型 API 快速测试成功' : '文本大模型 API 快速测试失败',
        startedAt,
        result.error,
        endedAt,
      );
      pushToast({
        tone: result.ok ? 'success' : 'error',
        title: result.ok ? '连接成功' : '连接失败',
        detail: result.ok ? `${activeProvider.profileName} 可以正常调用。` : result.error,
      });
    }

    async function sendChatTest() {
      const content = chatInput.trim();
      if (!content) {
        return;
      }

      if (!activeProvider.baseUrl.trim() || !activeProvider.apiKey.trim() || !activeProvider.model.trim()) {
        const missing = '请先填写 Base URL、API Key 和 Model。';
        appendChat({ role: 'assistant', content: missing, tone: 'error' });
        pushToast({ tone: 'error', title: '无法发送测试消息', detail: missing });
        return;
      }

      if (textModelWarning) {
        appendChat({ role: 'assistant', content: textModelWarning, tone: 'error' });
        setProviderStatus(activeProvider.id, 'error', textModelWarning);
        setNodeStatus('api', 'failed');
        pushToast({ tone: 'error', title: '模型类型不匹配', detail: textModelWarning });
        return;
      }

      const startedAt = new Date().toISOString();
      appendChat({ role: 'user', content });
      setChatInput('');
      setChatLoading(true);
      setNodeStatus('api', 'running');
      setProviderStatus(activeProvider.id, 'loading');
      logApiTest('started', '开始临时聊天测试', startedAt);

      const result = await callLLM({
        provider: activeProvider.providerType,
        baseUrl: activeProvider.baseUrl,
        apiKey: activeProvider.apiKey,
        model: activeProvider.model,
        messages: [...chatHistory, { role: 'user', content }],
        temperature: 0.3,
        maxTokens: 800,
        timeoutMs: 45000,
      });
      const endedAt = new Date().toISOString();

      setChatLoading(false);
      setProviderStatus(
        activeProvider.id,
        result.ok ? 'success' : 'error',
        result.ok ? undefined : result.error,
      );
      setNodeStatus('api', result.ok ? 'success' : 'failed');

      if (result.ok) {
        appendChat({ role: 'assistant', content: result.content || '模型已返回空内容。' });
        logApiTest('success', '临时聊天测试成功', startedAt, undefined, endedAt);
        pushToast({ tone: 'success', title: '模型回复成功' });
        return;
      }

      appendChat({ role: 'assistant', content: result.error || '调用失败。', tone: 'error' });
      logApiTest('failed', '临时聊天测试失败', startedAt, result.error, endedAt);
      pushToast({ tone: 'error', title: '模型回复失败', detail: result.error });
    }

    function handleAddProfile() {
      addProfile(activeProvider.providerType);
      pushToast({ tone: 'success', title: '已新增 API Profile' });
    }

    function handleDeleteProfile() {
      const deleted = deleteProfile(activeProvider.id);
      pushToast({
        tone: deleted ? 'success' : 'error',
        title: deleted ? '已删除 API Profile' : '至少保留一个 API Profile',
      });
    }

    function officialUrlForProfile(provider: (typeof providers)[number]) {
      return provider.providerType === 'custom'
        ? provider.officialUrl.trim()
        : PROVIDER_META[provider.providerType].officialUrl;
    }

    function renderProviderLinks() {
      return (
        <div className="api-link-section">
          <div className="panel-header">
            <SectionTitle eyebrow="Official APIs" title="大模型 API 官网" />
          </div>
          <div className="api-link-grid">
            {quickLinkProviders.map((type) => {
              const meta = PROVIDER_META[type];
              const isActive = activeProvider.providerType === type;
              return (
                <button
                  key={type}
                  type="button"
                  className={isActive ? 'api-link-card is-active' : 'api-link-card'}
                  onClick={() => openExternal(meta.officialUrl)}
                >
                  <span>
                    <strong>{meta.label}</strong>
                    <small>{meta.apiLabel}</small>
                    <em>创建 API Key</em>
                  </span>
                  <ExternalLink size={16} />
                </button>
              );
            })}
          </div>
          <div className="action-row">
            <button
              className="ghost-button"
              type="button"
              onClick={() => openExternal(activeOfficialUrl)}
              disabled={!activeOfficialUrl}
              title={activeOfficialUrl ? '打开当前 Provider API 官网' : 'Custom Provider 尚未填写官网链接'}
            >
              <ExternalLink size={16} />
              打开当前 Provider API 官网
            </button>
            {quickLinkProviders.map((type) => {
              const meta = PROVIDER_META[type];
              return meta.docsUrl ? (
                <button
                  key={`${type}-docs`}
                  className="ghost-button compact-button"
                  type="button"
                  onClick={() => openExternal(meta.docsUrl)}
                >
                  <BookOpen size={15} />
                  {meta.label} 文档
                </button>
              ) : null;
            })}
          </div>
        </div>
      );
    }

    function renderTempChat() {
      return (
        <div className="inspector-card temp-chat-card">
          <div className="panel-header">
            <SectionTitle eyebrow="Live Test" title="临时对话测试" />
            <MessageSquare size={18} />
          </div>
          <div className="temp-chat-list">
            {textModelWarning ? <p className="error-text">{textModelWarning}</p> : null}
            {chatMessages.length === 0 ? (
              <p className="muted-text">输入一句话，直接验证当前文本 Provider / Model 是否能真实回复。</p>
            ) : null}
            {chatMessages.map((message) => (
              <article
                key={message.id}
                className={`temp-chat-message temp-chat-message--${message.role} ${message.tone === 'error' ? 'is-error' : ''}`}
              >
                <strong>{message.role === 'user' ? '你' : '模型'}</strong>
                <p>{message.content}</p>
              </article>
            ))}
            {chatLoading ? (
              <article className="temp-chat-message temp-chat-message--assistant">
                <strong>模型</strong>
                <p className="inline-loading"><Loader2 className="is-spinning" size={15} /> 正在请求...</p>
              </article>
            ) : null}
          </div>
          <textarea
            className="temp-chat-input"
            value={chatInput}
            placeholder={DEFAULT_TEST_PROMPT}
            onChange={(event) => setChatInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                void sendChatTest();
              }
            }}
          />
          <div className="action-row">
            <button
              className="primary-button"
              type="button"
              onClick={() => void sendChatTest()}
              disabled={!chatCanSend}
              title={chatCanSend ? '发送测试消息' : '请填写 Base URL、API Key、Model 和消息内容'}
            >
              {chatLoading ? <Loader2 className="is-spinning" size={17} /> : <Send size={17} />}
              发送测试消息
            </button>
            <button className="ghost-button" type="button" onClick={() => setChatMessages([])} disabled={chatLoading}>
              清空对话
            </button>
          </div>
        </div>
      );
    }

    function renderTextApiConfig() {
      return (
        <div className="inspector-card">
          <div className="panel-header">
            <SectionTitle eyebrow="LLM API" title="文本大模型 API" />
            <StatusLight status={activeProvider.status} />
          </div>
          <p className="muted-text">
            这里用于测试聊天/文本大模型连接。第三方中转通常选择 Custom，Base URL 填类似
            {' '}https://td.geeknow.top/v1，再填写可用模型名。
          </p>

          <div className="profile-strip" aria-label="Text LLM API profiles">
            {providers.map((provider) => (
              <span
                key={provider.id}
                className={provider.id === activeProvider.id ? 'api-profile-pill is-active' : 'api-profile-pill'}
              >
                <button
                  type="button"
                  className="tab-button"
                  onClick={() => setActiveProvider(provider.id)}
                >
                  {provider.profileName}
                </button>
                <button
                  type="button"
                  className="api-profile-link"
                  disabled={!officialUrlForProfile(provider)}
                  title={officialUrlForProfile(provider) ? `打开 ${provider.profileName} API Key 页面` : '当前 Provider 没有官网链接'}
                  onClick={() => openExternal(officialUrlForProfile(provider))}
                >
                  <ExternalLink size={12} />
                </button>
              </span>
            ))}
          </div>

          <div className="action-row">
            <button className="ghost-button" type="button" onClick={handleAddProfile}>
              <Plus size={16} />
              新增 Profile
            </button>
            <button className="danger-button" type="button" onClick={handleDeleteProfile}>
              <Trash2 size={16} />
              删除
            </button>
          </div>

          <div className="field-stack">
            <label htmlFor="profileName">Profile 名称</label>
            <input
              id="profileName"
              ref={profileNameRef}
              value={activeProvider.profileName}
              onChange={(event) =>
                updateProvider(activeProvider.id, { profileName: event.target.value })
              }
            />
          </div>

          <div className="field-stack">
            <label htmlFor="providerType">Provider</label>
            <select
              id="providerType"
              value={activeProvider.providerType}
              onChange={(event) =>
                updateProvider(activeProvider.id, {
                  providerType: event.target.value as ProviderType,
                  profileName: PROVIDER_META[event.target.value as ProviderType].label,
                })
              }
            >
              {(Object.keys(PROVIDER_META) as ProviderType[]).map((type) => (
                <option key={type} value={type}>
                  {providerTypeLabel(type)}
                </option>
              ))}
            </select>
          </div>

          <div className="field-stack">
            <label htmlFor="baseUrl">Base URL</label>
            <input
              id="baseUrl"
              value={activeProvider.baseUrl}
              onChange={(event) => updateProvider(activeProvider.id, { baseUrl: event.target.value })}
              placeholder="https://api.example.com/v1"
            />
          </div>

          {activeProvider.providerType === 'custom' ? (
            <div className="field-stack">
              <label htmlFor="officialUrl">API 官网 / API Key 页面</label>
              <input
                id="officialUrl"
                value={activeProvider.officialUrl}
                onChange={(event) => updateProvider(activeProvider.id, { officialUrl: event.target.value })}
                placeholder="https://example.com/api-keys"
              />
            </div>
          ) : null}

          <div className="field-stack">
            <label htmlFor="apiKey">API Key</label>
            <div className="split-control">
              <input
                id="apiKey"
                type={showKey ? 'text' : 'password'}
                value={activeProvider.apiKey}
                onChange={(event) => updateProvider(activeProvider.id, { apiKey: event.target.value })}
                placeholder="sk-..."
              />
              <button
                className="icon-button"
                type="button"
                title={showKey ? '隐藏 API Key' : '显示 API Key'}
                onClick={() => setShowKey((value) => !value)}
              >
                {showKey ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>

          <ModelSelector
            providerId={activeProvider.id}
            model={activeProvider.model}
            modelList={activeProvider.modelList}
          />

          {activeProvider.error ? <p className="error-text">{activeProvider.error}</p> : null}
          {activeProvider.lastCheckedAt ? (
            <p className="muted-text">上次检测：{new Date(activeProvider.lastCheckedAt).toLocaleString()}</p>
          ) : null}

          <div className="action-row">
            <button
              className="primary-button"
              type="button"
              onClick={testConnection}
              disabled={activeProvider.status === 'loading' || chatLoading}
            >
              <PlugZap size={18} />
              {activeProvider.status === 'loading' && !chatLoading ? '测试中...' : '测试接口'}
            </button>
          </div>
        </div>
      );
    }

    function renderImageApiConfig() {
      return (
        <div className="inspector-card">
          <div className="panel-header">
            <SectionTitle eyebrow="Image API" title="图片生成 API" />
            <StatusLight status={imageProviderStatus} />
          </div>
          <div className="field-stack">
            <label htmlFor="imageProviderSelect">服务商</label>
            <select
              id="imageProviderSelect"
              value={activeImageProvider.id}
              onChange={(event) => setActiveImageProvider(event.target.value)}
            >
              {imageProviders.map((provider) => (
                <option key={provider.id} value={provider.id}>{provider.label}</option>
              ))}
            </select>
          </div>
          <p className="muted-text">
            这里仅供画布里的图片生成节点使用。Gemini 支持参考图输入。Base URL 需要填 API 端点，不要填官网首页。
          </p>
          <div className="field-stack">
            <label htmlFor="imageProviderLabel">名称</label>
            <input
              id="imageProviderLabel"
              value={activeImageProvider.label}
              onChange={(event) => updateImageProvider(activeImageProvider.id, { label: event.target.value })}
            />
          </div>
          <div className="field-stack">
            <label htmlFor="imageProviderBaseUrl">Base URL</label>
            <input
              id="imageProviderBaseUrl"
              value={activeImageProvider.baseUrl}
              onChange={(event) => updateImageProvider(activeImageProvider.id, { baseUrl: event.target.value })}
              placeholder="https://generativelanguage.googleapis.com/v1beta"
            />
          </div>
          <div className="field-stack">
            <label htmlFor="imageProviderKey">API Key</label>
            <div className="split-control">
              <input
                id="imageProviderKey"
                type={showImageKey ? 'text' : 'password'}
                value={activeImageProvider.apiKey}
                onChange={(event) => updateImageProvider(activeImageProvider.id, { apiKey: event.target.value })}
                placeholder="用于图片生成的 API Key"
              />
              <button
                className="icon-button"
                type="button"
                title={showImageKey ? '隐藏图片 API Key' : '显示图片 API Key'}
                onClick={() => setShowImageKey((value) => !value)}
              >
                {showImageKey ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>
          <div className="field-stack">
            <label htmlFor="imageProviderModel">默认模型</label>
            <input
              id="imageProviderModel"
              value={activeImageProvider.model}
              list="imageProviderModels"
              onChange={(event) => updateImageProvider(activeImageProvider.id, { model: event.target.value })}
              placeholder="gpt-image-2"
            />
            <datalist id="imageProviderModels">
              {activeImageProvider.modelList.map((model) => (
                <option key={model} value={model} />
              ))}
            </datalist>
          </div>
          {imageProviderStatus === 'success' ? (
            <p className="success-text">图片 API 连接成功，测试图片已返回但不会保存到画布。</p>
          ) : null}
          {activeImageProvider.error ? <p className="error-text">{activeImageProvider.error}</p> : null}
          {activeImageProvider.lastCheckedAt ? (
            <p className="muted-text">上次测试：{new Date(activeImageProvider.lastCheckedAt).toLocaleString()}</p>
          ) : null}
          <div className="action-row">
            <button
              className="primary-button"
              type="button"
              onClick={() => void testImageConnection()}
              disabled={!canTestImageProvider}
              title={canTestImageProvider ? '真实生成一张小图测试接口，会消耗一次图片生成额度' : '请先填写图片 API 的 Base URL、API Key 和 Model'}
            >
              {imageProviderStatus === 'loading' ? <Loader2 className="is-spinning" size={17} /> : <ImageIcon size={17} />}
              {imageProviderStatus === 'loading' ? '测试中...' : '测试图片接口'}
            </button>
          </div>
        </div>
      );
    }

    function renderApiConfig() {
      return (
        <>
          {renderTextApiConfig()}
          {renderTempChat()}
          {renderImageApiConfig()}
          {renderProviderLinks()}
        </>
      );
    }

    function renderScriptConfig() {
      return (
        <>
          <SectionTitle eyebrow="Script Node" title="脚本输入" />
          <div className="field-stack">
            <label htmlFor="projectBrief">项目说明</label>
            <textarea
              id="projectBrief"
              ref={projectBriefRef}
              value={director.projectBrief}
              onChange={(event) => updateDirector({ projectBrief: event.target.value })}
            />
          </div>
          <div className="field-stack">
            <label htmlFor="characterProfile">角色设定</label>
            <textarea
              id="characterProfile"
              value={director.characterProfile}
              onChange={(event) => updateDirector({ characterProfile: event.target.value })}
            />
          </div>
          <div className="field-stack">
            <label htmlFor="visualGoal">分镜目标</label>
            <textarea
              id="visualGoal"
              value={director.visualGoal}
              onChange={(event) => updateDirector({ visualGoal: event.target.value })}
            />
          </div>
          <div className="field-stack">
            <label htmlFor="styleGuide">视觉风格</label>
            <textarea
              id="styleGuide"
              value={director.styleGuide}
              onChange={(event) => updateDirector({ styleGuide: event.target.value })}
            />
          </div>
        </>
      );
    }

    function renderSplitConfig() {
      return (
        <>
          <SectionTitle eyebrow="Shot Split Node" title="镜头拆分" />
          <div className="field-grid">
            <div className="field-stack">
              <label htmlFor="shotCount">镜头数量</label>
              <input
                id="shotCount"
                type="number"
                min={1}
                max={12}
                value={director.shotCount}
                onChange={(event) => updateDirector({ shotCount: Number(event.target.value) })}
              />
            </div>
            <div className="field-stack">
              <label htmlFor="language">输出语言</label>
              <input
                id="language"
                value={director.language}
                onChange={(event) => updateDirector({ language: event.target.value })}
              />
            </div>
          </div>
          <div className="config-note">
            运行完整流程时，LLM 会先返回镜头 JSON，再进入提示词润色节点。
          </div>
          <button
            className="primary-button"
            type="button"
            onClick={() => queue.start('all')}
            disabled={queue.mode === 'running' || queue.mode === 'paused'}
          >
            生成镜头并润色
          </button>
        </>
      );
    }

    function renderPolishConfig() {
      return (
        <>
          <SectionTitle eyebrow="Prompt Polish Node" title="提示词润色" />
          <div className="field-grid">
            <div className="field-stack">
              <label htmlFor="concurrency">并发数</label>
              <input
                id="concurrency"
                type="number"
                min={1}
                max={4}
                value={modelCall.concurrency}
                onChange={(event) =>
                  updateModelCall({ concurrency: Math.max(1, Number(event.target.value)) })
                }
              />
            </div>
            <div className="field-stack">
              <label htmlFor="retries">失败重试</label>
              <input
                id="retries"
                type="number"
                min={0}
                max={3}
                value={modelCall.retries}
                onChange={(event) =>
                  updateModelCall({ retries: Math.max(0, Number(event.target.value)) })
                }
              />
            </div>
          </div>
          <div className="run-control-grid">
            <button
              className="ghost-button"
              type="button"
              onClick={() => queue.start('selected')}
              disabled={queue.mode === 'running' || queue.mode === 'paused'}
            >
              只润色选中镜头
            </button>
            <button
              className="ghost-button"
              type="button"
              onClick={() => queue.start('failed')}
              disabled={queue.mode === 'running' || queue.mode === 'paused'}
            >
              重跑失败镜头
            </button>
          </div>
        </>
      );
    }

    function renderOutputConfig() {
      const ready = shots.filter((shot) => shot.polishedPrompt).length;
      return (
        <>
          <SectionTitle eyebrow="Output Node" title="结果输出" />
          <div className="output-summary-card">
            <strong>{ready}</strong>
            <span>条视频提示词可用</span>
          </div>
          <button className="danger-button" type="button" onClick={clearResults} disabled={!shots.length}>
            清空结果
          </button>
          <div className="disabled-stack">
            <button className="ghost-button" type="button" disabled>生成音频</button>
            <button className="ghost-button" type="button" disabled>合成成片</button>
            <button className="ghost-button" type="button" disabled>打开文件夹</button>
          </div>
          <p className="muted-text">
            多媒体生成属于下一阶段。本轮已有图片生成节点，视频、音频和成片合成仍保持占位。
          </p>
        </>
      );
    }

    return (
      <aside className="panel config-panel" ref={panelRef}>
        <div className="selected-node-card">
          <span>当前节点</span>
          <strong>{selectedNode.title}</strong>
        </div>
        {selectedNodeId === 'api' ? renderApiConfig() : null}
        {selectedNodeId === 'script' ? renderScriptConfig() : null}
        {selectedNodeId === 'split' ? renderSplitConfig() : null}
        {selectedNodeId === 'polish' ? renderPolishConfig() : null}
        {selectedNodeId === 'output' ? renderOutputConfig() : null}
      </aside>
    );
  },
);
