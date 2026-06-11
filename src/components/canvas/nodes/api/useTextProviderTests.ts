import { useMemo, useRef, useState } from 'react';
import { callLLM, type LLMMessage, type ProviderConfig } from '../../../../services/llm';
import {
  TEXT_CHAT_TEST_TIMEOUT_MS,
  TEXT_CONNECTION_TEST_TIMEOUT_MS,
} from '../../../../services/llm/timeouts';
import { createWorkflowId } from '../../../../store/workflowStore';
import type { RunLog } from '../../../../types';
import {
  callLLMWithConcurrencyRetry,
  DEFAULT_TEST_PROMPT,
  normalizeTextProviderError,
  textModelWarning,
} from './apiSettingsPanelUtils';
import type { ApiSettingsPanelToast } from './apiSettingsPanelTestTypes';
import type { ChatMessage } from './ChatTestSection';

interface UseTextProviderTestsOptions {
  activeProvider: ProviderConfig;
  setProviderStatus: (id: string, status: ProviderConfig['status'], error?: string) => void;
  addLog: (log: RunLog) => void;
  pushToast: (toast: ApiSettingsPanelToast) => void;
}

export function useTextProviderTests({
  activeProvider,
  setProviderStatus,
  addLog,
  pushToast,
}: UseTextProviderTestsOptions) {
  const [chatInput, setChatInput] = useState(DEFAULT_TEST_PROMPT);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatLoading, setChatLoading] = useState(false);
  const textRequestInFlightRef = useRef<string | null>(null);

  const warning = textModelWarning(activeProvider.model);
  const textProviderStatusMessage = warning || activeProvider.error;
  const textProviderStatusTone: 'error' | undefined = warning || activeProvider.error ? 'error' : undefined;

  const chatHistory = useMemo<LLMMessage[]>(
    () => chatMessages
      .filter((message) => message.tone !== 'error')
      .map((message) => ({ role: message.role, content: message.content })),
    [chatMessages],
  );

  const canChat = Boolean(
    activeProvider.baseUrl.trim() &&
      activeProvider.apiKey.trim() &&
      activeProvider.model.trim() &&
      chatInput.trim() &&
      !chatLoading &&
      activeProvider.status !== 'loading' &&
      !warning,
  );

  function appendChat(message: Omit<ChatMessage, 'id'>) {
    setChatMessages((items) => [...items, { ...message, id: createWorkflowId('chat') }].slice(-10));
  }

  function writeApiLog(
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

  async function callActiveTextProvider(input: Parameters<typeof callLLM>[0]) {
    const providerId = activeProvider.id;
    textRequestInFlightRef.current = providerId;
    try {
      return await callLLMWithConcurrencyRetry(input);
    } finally {
      if (textRequestInFlightRef.current === providerId) {
        textRequestInFlightRef.current = null;
      }
    }
  }

  async function testConnection() {
    if (textRequestInFlightRef.current === activeProvider.id || activeProvider.status === 'loading') {
      pushToast({
        tone: 'info',
        title: '测试仍在进行',
        detail: '请等待当前接口测试完成后再重试。',
      });
      return;
    }

    const startedAt = new Date().toISOString();
    if (warning) {
      setProviderStatus(activeProvider.id, 'error', warning);
      writeApiLog('failed', '文本 API 测试失败：模型类型不匹配', startedAt, warning, startedAt);
      pushToast({ tone: 'error', title: '模型类型不匹配', detail: warning });
      return;
    }

    setProviderStatus(activeProvider.id, 'loading');
    writeApiLog('started', '开始测试文本大模型 API', startedAt);
    const result = await callActiveTextProvider({
      provider: activeProvider.providerType,
      baseUrl: activeProvider.baseUrl,
      apiKey: activeProvider.apiKey,
      model: activeProvider.model,
      messages: [{ role: 'user', content: 'ping' }],
      temperature: 0,
      maxTokens: 16,
      timeoutMs: TEXT_CONNECTION_TEST_TIMEOUT_MS,
    });
    const endedAt = new Date().toISOString();
    const errorMessage = result.ok ? undefined : normalizeTextProviderError(result.error);
    if (!result.ok) {
      result.error = errorMessage;
    }

    setProviderStatus(activeProvider.id, result.ok ? 'success' : 'error', errorMessage);
    writeApiLog(result.ok ? 'success' : 'failed', result.ok ? '文本 API 连接成功' : '文本 API 连接失败', startedAt, result.error, endedAt);
    pushToast({
      tone: result.ok ? 'success' : 'error',
      title: result.ok ? '连接成功' : '连接失败',
      detail: result.ok ? `${activeProvider.profileName} 可以正常调用。` : result.error,
    });
  }

  async function sendChat() {
    const content = chatInput.trim();
    if (!content) {
      return;
    }

    if (textRequestInFlightRef.current === activeProvider.id || activeProvider.status === 'loading') {
      pushToast({
        tone: 'info',
        title: '请求仍在进行',
        detail: '请等待当前文本模型请求完成后再发送。',
      });
      return;
    }

    if (!activeProvider.baseUrl.trim() || !activeProvider.apiKey.trim() || !activeProvider.model.trim()) {
      const message = '请先填写 Base URL、API Key 和 Model。';
      appendChat({ role: 'assistant', content: message, tone: 'error' });
      pushToast({ tone: 'error', title: '无法发送测试消息', detail: message });
      return;
    }

    if (warning) {
      appendChat({ role: 'assistant', content: warning, tone: 'error' });
      setProviderStatus(activeProvider.id, 'error', warning);
      pushToast({ tone: 'error', title: '模型类型不匹配', detail: warning });
      return;
    }

    const startedAt = new Date().toISOString();
    appendChat({ role: 'user', content });
    setChatInput('');
    setChatLoading(true);
    setProviderStatus(activeProvider.id, 'loading');
    writeApiLog('started', '开始临时对话测试', startedAt);

    const result = await callActiveTextProvider({
      provider: activeProvider.providerType,
      baseUrl: activeProvider.baseUrl,
      apiKey: activeProvider.apiKey,
      model: activeProvider.model,
      messages: [...chatHistory, { role: 'user', content }],
      temperature: 0.3,
      maxTokens: 800,
      timeoutMs: TEXT_CHAT_TEST_TIMEOUT_MS,
    });
    const endedAt = new Date().toISOString();
    setChatLoading(false);
    const errorMessage = result.ok ? undefined : normalizeTextProviderError(result.error);
    if (!result.ok) {
      result.error = errorMessage;
    }
    setProviderStatus(activeProvider.id, result.ok ? 'success' : 'error', errorMessage);

    if (result.ok) {
      appendChat({ role: 'assistant', content: result.content || '模型已返回空内容。' });
      writeApiLog('success', '临时对话测试成功', startedAt, undefined, endedAt);
      return;
    }

    appendChat({ role: 'assistant', content: result.error || '调用失败。', tone: 'error' });
    writeApiLog('failed', '临时对话测试失败', startedAt, result.error, endedAt);
  }

  return {
    chatInput,
    setChatInput,
    chatMessages,
    clearChatMessages: () => setChatMessages([]),
    chatLoading,
    canChat,
    textProviderStatusMessage,
    textProviderStatusTone,
    warning,
    testConnection,
    sendChat,
  };
}
