import { useState, type RefObject } from 'react';
import { callLLM, type ProviderConfig } from '../../../../services/llm';
import { TEXT_GENERATION_TIMEOUT_MS } from '../../../../services/llm/timeouts';
import type { CanvasNodeData } from '../../../../types';

interface ToastOptions {
  tone: 'success' | 'error' | 'info';
  title: string;
  detail?: string;
}

interface UseCanvasNodeTextActionsOptions {
  node: CanvasNodeData;
  textConfig: NonNullable<CanvasNodeData['generationConfig']>;
  selectedTextProvider?: ProviderConfig;
  selectedTextModel: string;
  textAreaRef: RefObject<HTMLTextAreaElement | null>;
  textOutputRef: RefObject<HTMLTextAreaElement | null>;
  onPatch: (id: string, patch: Partial<CanvasNodeData>, options?: { persist?: boolean; undo?: boolean }) => void;
  pushToast: (options: ToastOptions) => void;
}

export function useCanvasNodeTextActions({
  node,
  textConfig,
  selectedTextProvider,
  selectedTextModel,
  textAreaRef,
  textOutputRef,
  onPatch,
  pushToast,
}: UseCanvasNodeTextActionsOptions) {
  const [inlineTextLoading, setInlineTextLoading] = useState(false);

  async function runInlineTextNode() {
    const prompt = node.prompt?.trim() ?? '';
    const model = selectedTextModel || selectedTextProvider?.model || '';

    if (!prompt) {
      pushToast({ tone: 'error', title: '请输入文本内容后再调用模型' });
      return;
    }
    if (!selectedTextProvider?.baseUrl.trim() || !selectedTextProvider.apiKey.trim() || !model.trim()) {
      const error = '请先在 API 设置中填写文本模型的 Base URL、API Key 和 Model。';
      onPatch(node.id, { status: 'error', error }, { undo: false });
      pushToast({ tone: 'error', title: '文本模型配置不完整', detail: error });
      return;
    }

    setInlineTextLoading(true);
    onPatch(node.id, {
      status: 'running',
      error: undefined,
      generationConfig: {
        ...textConfig,
        providerId: selectedTextProvider.id,
        model,
        mode: 'text',
      },
    }, { undo: false });

    const result = await callLLM({
      provider: selectedTextProvider.providerType,
      baseUrl: selectedTextProvider.baseUrl,
      apiKey: selectedTextProvider.apiKey,
      model,
      messages: [
        { role: 'system', content: 'You are a concise, reliable text generation assistant.' },
        { role: 'user', content: prompt },
      ],
      temperature: 0.35,
      maxTokens: 2048,
      timeoutMs: TEXT_GENERATION_TIMEOUT_MS,
    });

    setInlineTextLoading(false);
    if (!result.ok || !result.content?.trim()) {
      const error = result.error ?? '文本生成失败';
      onPatch(node.id, { status: 'error', error }, { undo: false });
      pushToast({ tone: 'error', title: '文本生成失败', detail: error });
      return;
    }

    const content = result.content.trim();
    onPatch(node.id, {
      textOutput: content,
      status: 'success',
      error: undefined,
    });
    pushToast({ tone: 'success', title: '文本已生成' });
  }

  async function copyNodeText() {
    const text = node.textOutput || node.prompt || '';
    if (!text.trim()) {
      pushToast({ tone: 'error', title: '没有可复制的文本' });
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      pushToast({ tone: 'success', title: '文本已复制' });
    } catch {
      pushToast({ tone: 'error', title: '复制失败', detail: '请手动选择文本复制。' });
    }
  }

  function focusNodeText() {
    const target = node.type === 'text'
      ? textOutputRef.current ?? textAreaRef.current
      : textAreaRef.current;
    target?.focus();
    target?.select();
  }

  function downloadNodeText() {
    const text = node.textOutput || node.prompt || '';
    if (!text.trim()) {
      pushToast({ tone: 'error', title: '没有可下载的文本' });
      return;
    }
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${node.title || 'text-node'}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return {
    inlineTextLoading,
    runInlineTextNode,
    copyNodeText,
    focusNodeText,
    downloadNodeText,
  };
}
