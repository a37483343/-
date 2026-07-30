import type {
  ClipboardEvent as ReactClipboardEvent,
  FormEvent,
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent,
  ReactNode,
  WheelEvent as ReactWheelEvent,
} from 'react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Maximize2, Minimize2, X } from 'lucide-react';
import type { GeneratorTextInputSource } from '../../../../../canvas/generatorInputSources';
import type { CanvasReferenceMentionCandidate } from '../../../../../canvas/referenceMentions';
import type { CanvasNodeData } from '../../../../../types';
import type { ImageAssetRecord } from '../../../../../utils/assetRepository';
import type { CanvasNodePatchHandler } from '../types';
import { GeneratorTextInputPreview } from './GeneratorInputPreviews';

function sameStringList(a?: string[], b?: string[]) {
  if (a === b) {
    return true;
  }
  if (!a || !b || a.length !== b.length) {
    return false;
  }
  return a.every((item, index) => item === b[index]);
}

interface ReferenceMentionOption {
  assetId: string;
  name: string;
  label: string;
  slotLabel: string;
  searchText: string;
}

interface PromptMentionRange {
  start: number;
  end: number;
  query: string;
}

type PromptDisplaySegment =
  | { type: 'text'; text: string }
  | { type: 'mention'; text: string; option: ReferenceMentionOption };

function fileStem(name: string) {
  const dotIndex = name.lastIndexOf('.');
  return dotIndex > 0 ? name.slice(0, dotIndex) : name;
}

function compactMentionLabel(value: string) {
  return value.length > 18 ? `${value.slice(0, 18)}...` : value;
}

function normalizeMentionLabel(name: string, fallback: string) {
  const stem = fileStem(name).trim() || fallback;
  const compact = compactMentionLabel(stem)
    .replace(/\s+/g, '_')
    .replace(/@/g, '')
    .trim();
  return compact || fallback;
}

function createReferenceMentionOptions(assetIds: string[], assetsById: Map<string, ImageAssetRecord>) {
  return assetIds.map((assetId, index) => {
    const asset = assetsById.get(assetId);
    const slotLabel = `图${index + 1}`;
    const fallback = `参考图${index + 1}`;
    const name = asset?.name?.trim() || fallback;
    return {
      assetId,
      name,
      label: slotLabel,
      slotLabel,
      searchText: `${slotLabel} ${normalizeMentionLabel(name, slotLabel)} ${name}`.toLowerCase(),
    };
  });
}

function createReferenceMentionOptionsFromCandidates(
  candidates: CanvasReferenceMentionCandidate[],
  assetsById: Map<string, ImageAssetRecord>,
) {
  return candidates.map((candidate, index) => {
    const asset = assetsById.get(candidate.assetId);
    const slotLabel = candidate.label.trim() || `图${index + 1}`;
    const fallback = candidate.name.trim() || asset?.name?.trim() || `参考图${index + 1}`;
    const name = fallback;
    return {
      assetId: candidate.assetId,
      name,
      label: slotLabel,
      slotLabel,
      searchText: [
        slotLabel,
        normalizeMentionLabel(name, slotLabel),
        name,
        asset?.name,
        candidate.sourceTitle,
        candidate.searchText,
      ].filter(Boolean).join(' ').toLowerCase(),
    };
  });
}

function findPromptMention(value: string, cursor: number): PromptMentionRange | undefined {
  const beforeCursor = value.slice(0, cursor);
  const start = beforeCursor.lastIndexOf('@');
  if (start < 0) {
    return undefined;
  }
  const query = beforeCursor.slice(start + 1);
  if (query.includes('@') || /[\s，。！？、,.;:；：!?]/.test(query)) {
    return undefined;
  }
  return {
    start,
    end: cursor,
    query,
  };
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function mentionAliasesForOption(option: ReferenceMentionOption) {
  const stem = fileStem(option.name).trim();
  return Array.from(new Set([
    option.label,
    option.slotLabel,
    stem,
    compactMentionLabel(stem),
    option.name.trim(),
  ].map((alias) => alias.replace(/@/g, '').trim()).filter(Boolean)));
}

const MENTION_TOKEN_BOUNDARY = String.raw`(?=\s|$|[，。！？、,.;:；：!?])`;

function mentionTokenPattern(alias: string, flags = '') {
  return new RegExp(`@${escapeRegExp(alias)}${MENTION_TOKEN_BOUNDARY}`, flags);
}

function removeMentionTokens(prompt: string, option: ReferenceMentionOption) {
  let nextPrompt = prompt;
  mentionAliasesForOption(option).forEach((alias) => {
    nextPrompt = nextPrompt.replace(mentionTokenPattern(alias, 'g'), '');
  });
  return nextPrompt.replace(/[ \t]{2,}/g, ' ');
}

function normalizePromptMentionTokens(prompt: string, options: ReferenceMentionOption[]) {
  let nextPrompt = prompt;
  options.forEach((option) => {
    mentionAliasesForOption(option).forEach((alias) => {
      if (alias === option.slotLabel) {
        return;
      }
      nextPrompt = nextPrompt.replace(mentionTokenPattern(alias, 'g'), `@${option.slotLabel}`);
    });
  });
  return nextPrompt;
}

function promptMentionPreviewSource(asset?: ImageAssetRecord) {
  return asset?.thumbnailDataUrl ?? asset?.previewDataUrl ?? asset?.dataUrl;
}

function createPromptDisplaySegments(prompt: string, options: ReferenceMentionOption[]): PromptDisplaySegment[] {
  if (!prompt || !options.length) {
    return prompt ? [{ type: 'text', text: prompt }] : [];
  }

  const optionByAlias = new Map<string, ReferenceMentionOption>();
  options.forEach((option) => {
    mentionAliasesForOption(option).forEach((alias) => {
      if (!optionByAlias.has(alias)) {
        optionByAlias.set(alias, option);
      }
    });
  });
  const aliases = Array.from(optionByAlias.keys()).sort((a, b) => b.length - a.length);
  if (!aliases.length) {
    return [{ type: 'text', text: prompt }];
  }

  const mentionPattern = new RegExp(`@(${aliases.map(escapeRegExp).join('|')})${MENTION_TOKEN_BOUNDARY}`, 'g');
  const segments: PromptDisplaySegment[] = [];
  let cursor = 0;

  for (const match of prompt.matchAll(mentionPattern)) {
    const start = match.index ?? 0;
    const text = match[0] ?? '';
    const label = match[1] ?? '';
    const option = optionByAlias.get(label);
    if (!text || !option) {
      continue;
    }
    if (start > cursor) {
      segments.push({ type: 'text', text: prompt.slice(cursor, start) });
    }
    segments.push({ type: 'mention', text, option });
    cursor = start + text.length;
  }

  if (cursor < prompt.length) {
    segments.push({ type: 'text', text: prompt.slice(cursor) });
  }

  return segments.length ? segments : [{ type: 'text', text: prompt }];
}

function mentionTokenFromElement(element: Element) {
  return element instanceof HTMLElement ? element.dataset.mentionToken ?? '' : '';
}

function promptNodeLength(node: Node): number {
  if (node.nodeType === Node.TEXT_NODE) {
    return node.textContent?.length ?? 0;
  }
  if (node instanceof HTMLBRElement) {
    return 1;
  }
  if (!(node instanceof HTMLElement)) {
    return 0;
  }
  const mentionToken = mentionTokenFromElement(node);
  if (mentionToken) {
    return mentionToken.length;
  }
  return Array.from(node.childNodes).reduce((length, child) => length + promptNodeLength(child), 0);
}

function promptOffsetFromDomPoint(root: HTMLElement, container: Node, offset: number) {
  let cursor = 0;
  let found = false;

  function visit(node: Node) {
    if (found) {
      return;
    }
    if (node === container) {
      if (node.nodeType === Node.TEXT_NODE) {
        cursor += Math.min(offset, node.textContent?.length ?? 0);
      } else {
        Array.from(node.childNodes).slice(0, offset).forEach((child) => {
          cursor += promptNodeLength(child);
        });
      }
      found = true;
      return;
    }
    if (node instanceof HTMLElement) {
      const mentionToken = mentionTokenFromElement(node);
      if (mentionToken) {
        if (node.contains(container)) {
          cursor += mentionToken.length;
          found = true;
          return;
        }
        cursor += mentionToken.length;
        return;
      }
    }
    if (node.nodeType === Node.TEXT_NODE || node instanceof HTMLBRElement) {
      cursor += promptNodeLength(node);
      return;
    }
    Array.from(node.childNodes).forEach(visit);
  }

  visit(root);
  return cursor;
}

function getPromptEditorSelectionOffset(root: HTMLElement) {
  const selection = window.getSelection();
  if (!selection?.rangeCount) {
    return serializePromptEditor(root).length;
  }
  const range = selection.getRangeAt(0);
  if (!root.contains(range.endContainer)) {
    return serializePromptEditor(root).length;
  }
  return promptOffsetFromDomPoint(root, range.endContainer, range.endOffset);
}

function setPromptEditorSelectionOffset(root: HTMLElement, offset: number) {
  const selection = window.getSelection();
  if (!selection) {
    return;
  }

  const range = document.createRange();
  let remaining = Math.max(0, offset);

  function setAfter(node: Node) {
    const parent = node.parentNode;
    if (!parent) {
      range.setStart(root, root.childNodes.length);
      return;
    }
    const index = Array.prototype.indexOf.call(parent.childNodes, node);
    range.setStart(parent, index + 1);
  }

  function place(node: Node): boolean {
    if (node.nodeType === Node.TEXT_NODE) {
      const length = node.textContent?.length ?? 0;
      if (remaining <= length) {
        range.setStart(node, remaining);
        return true;
      }
      remaining -= length;
      return false;
    }
    if (node instanceof HTMLBRElement) {
      if (remaining <= 1) {
        setAfter(node);
        return true;
      }
      remaining -= 1;
      return false;
    }
    if (node instanceof HTMLElement) {
      const mentionToken = mentionTokenFromElement(node);
      if (mentionToken) {
        if (remaining <= 0) {
          const parent = node.parentNode;
          const index = parent ? Array.prototype.indexOf.call(parent.childNodes, node) : 0;
          range.setStart(parent ?? root, index);
          return true;
        }
        if (remaining <= mentionToken.length) {
          setAfter(node);
          return true;
        }
        remaining -= mentionToken.length;
        return false;
      }
    }
    return Array.from(node.childNodes).some(place);
  }

  if (!Array.from(root.childNodes).some(place)) {
    range.setStart(root, root.childNodes.length);
  }
  range.collapse(true);
  selection.removeAllRanges();
  selection.addRange(range);
}

function serializePromptEditor(root: HTMLElement) {
  let prompt = '';

  function walk(node: Node) {
    if (node.nodeType === Node.TEXT_NODE) {
      prompt += node.textContent ?? '';
      return;
    }
    if (node instanceof HTMLBRElement) {
      prompt += '\n';
      return;
    }
    if (!(node instanceof HTMLElement)) {
      return;
    }
    const mentionToken = mentionTokenFromElement(node);
    if (mentionToken) {
      prompt += mentionToken;
      return;
    }
    Array.from(node.childNodes).forEach(walk);
  }

  Array.from(root.childNodes).forEach(walk);
  return prompt.replace(/\u00a0/g, ' ');
}

function syncPromptEditorDom(
  root: HTMLElement,
  segments: PromptDisplaySegment[],
  assetsById: Map<string, ImageAssetRecord>,
) {
  const fragment = document.createDocumentFragment();
  segments.forEach((segment) => {
    if (segment.type === 'text') {
      fragment.append(document.createTextNode(segment.text));
      return;
    }

    const mentionElement = document.createElement('span');
    mentionElement.className = 'node-prompt-inline-mention';
    mentionElement.contentEditable = 'false';
    mentionElement.dataset.mentionToken = segment.text;
    mentionElement.dataset.assetId = segment.option.assetId;
    mentionElement.title = segment.option.name;

    const thumbElement = document.createElement('span');
    thumbElement.className = 'node-prompt-inline-mention__thumb';
    thumbElement.setAttribute('aria-hidden', 'true');
    const previewSource = promptMentionPreviewSource(assetsById.get(segment.option.assetId));
    if (previewSource) {
      const imageElement = document.createElement('img');
      imageElement.src = previewSource;
      imageElement.alt = '';
      imageElement.draggable = false;
      thumbElement.append(imageElement);
    } else {
      const placeholderElement = document.createElement('span');
      placeholderElement.className = 'free-image-placeholder';
      thumbElement.append(placeholderElement);
    }

    const labelElement = document.createElement('span');
    labelElement.className = 'node-prompt-inline-mention__label';
    labelElement.textContent = `@${segment.option.label}`;

    mentionElement.append(thumbElement, labelElement);
    fragment.append(mentionElement);
  });
  root.replaceChildren(fragment);
}

export function GeneratorPromptMentionEditor({
  node,
  referenceAssetIds,
  referenceCandidates,
  textInputSources,
  onPatch,
  loadReferenceAsset,
  renderAssetPreview,
  onStopPointerDown,
  promptField = 'prompt',
  placeholder,
  emptyMessage,
  selectedReferencesLabel = '已选择参考图',
}: {
  node: CanvasNodeData;
  referenceAssetIds?: string[];
  referenceCandidates?: CanvasReferenceMentionCandidate[];
  textInputSources?: GeneratorTextInputSource[];
  onPatch: CanvasNodePatchHandler;
  loadReferenceAsset: (assetId: string) => Promise<ImageAssetRecord | undefined>;
  renderAssetPreview: (assetId: string, alt: string) => ReactNode;
  onStopPointerDown: (event: PointerEvent<HTMLElement>) => void;
  promptField?: 'prompt' | 'textOutput';
  placeholder?: string;
  emptyMessage?: string;
  selectedReferencesLabel?: string;
}) {
  const promptEditorRef = useRef<HTMLDivElement | null>(null);
  const pendingSelectionOffsetRef = useRef<number | undefined>(undefined);
  const composingRef = useRef(false);
  const [assetRecordsById, setAssetRecordsById] = useState<Map<string, ImageAssetRecord>>(new Map());
  const [mentionOpen, setMentionOpen] = useState(false);
  const [mentionQuery, setMentionQuery] = useState('');
  const [mentionRange, setMentionRange] = useState<PromptMentionRange | undefined>();
  const [activeMentionIndex, setActiveMentionIndex] = useState(0);
  const [promptFocusMode, setPromptFocusMode] = useState(false);
  const uniqueReferenceAssetIds = useMemo(() => (
    referenceCandidates?.length
      ? Array.from(new Set(referenceCandidates.map((candidate) => candidate.assetId)))
      : Array.from(new Set(referenceAssetIds ?? []))
  ), [referenceAssetIds, referenceCandidates]);
  const referenceAssetKey = uniqueReferenceAssetIds.join('\u0001');
  const referenceOptions = useMemo(
    () => referenceCandidates?.length
      ? createReferenceMentionOptionsFromCandidates(referenceCandidates, assetRecordsById)
      : createReferenceMentionOptions(uniqueReferenceAssetIds, assetRecordsById),
    [assetRecordsById, referenceAssetKey, referenceCandidates],
  );
  const optionByAssetId = useMemo(
    () => new Map(referenceOptions.map((option) => [option.assetId, option])),
    [referenceOptions],
  );
  const selectedAssetIds = useMemo(() => {
    const availableAssetIds = new Set(uniqueReferenceAssetIds);
    return Array.from(new Set(node.referencedAssetIds ?? []))
      .filter((assetId) => availableAssetIds.has(assetId));
  }, [node.referencedAssetIds, referenceAssetKey]);
  const selectedOptions = useMemo(
    () => selectedAssetIds
      .map((assetId) => optionByAssetId.get(assetId))
      .filter(Boolean) as ReferenceMentionOption[],
    [optionByAssetId, selectedAssetIds],
  );
  const promptValue = promptField === 'textOutput' ? node.textOutput ?? '' : node.prompt ?? '';
  const promptDisplaySegments = useMemo(
    () => createPromptDisplaySegments(promptValue, referenceOptions),
    [promptValue, referenceOptions],
  );
  const filteredMentionOptions = useMemo(() => {
    if (!mentionOpen || !referenceOptions.length) {
      return [];
    }
    const query = mentionQuery.trim().toLowerCase();
    return (query
      ? referenceOptions.filter((option) => option.searchText.includes(query))
      : referenceOptions).slice(0, 8);
  }, [mentionOpen, mentionQuery, referenceOptions]);
  const hasConnectedTextInputs = Boolean(textInputSources?.length);
  const promptPlaceholder = placeholder ?? (uniqueReferenceAssetIds.length
    ? hasConnectedTextInputs
      ? '补充画面细节，输入 @ 选择已连接参考图...'
      : '描述你想生成的画面，输入 @ 选择已连接参考图...'
    : hasConnectedTextInputs
      ? '补充画面细节...'
      : '描述你想生成的画面...');

  useEffect(() => {
    if (!promptValue || !selectedOptions.length) {
      return;
    }
    const normalizedPrompt = normalizePromptMentionTokens(promptValue, selectedOptions);
    if (normalizedPrompt !== promptValue) {
      onPatch(node.id, promptField === 'textOutput'
        ? { textOutput: normalizedPrompt }
        : { prompt: normalizedPrompt });
    }
  }, [node.id, onPatch, promptField, promptValue, selectedOptions]);

  useEffect(() => {
    let mounted = true;
    if (!uniqueReferenceAssetIds.length) {
      setAssetRecordsById(new Map());
      return undefined;
    }

    Promise.all(uniqueReferenceAssetIds.map(async (assetId) => {
      const asset = await loadReferenceAsset(assetId).catch(() => undefined);
      return asset ? [assetId, asset] as const : undefined;
    })).then((records) => {
      if (!mounted) {
        return;
      }
      setAssetRecordsById(new Map(records.filter(Boolean) as Array<readonly [string, ImageAssetRecord]>));
    }).catch(() => {
      if (mounted) {
        setAssetRecordsById(new Map());
      }
    });

    return () => {
      mounted = false;
    };
  }, [referenceAssetKey]);

  useEffect(() => {
    setActiveMentionIndex((index) => Math.min(index, Math.max(0, filteredMentionOptions.length - 1)));
  }, [filteredMentionOptions.length]);

  useEffect(() => {
    setPromptFocusMode(false);
  }, [node.id]);

  useLayoutEffect(() => {
    const target = promptEditorRef.current;
    if (!target || composingRef.current) {
      return;
    }
    const pendingOffset = pendingSelectionOffsetRef.current;
    const shouldRestoreSelection = document.activeElement === target;
    const selectionOffset = shouldRestoreSelection
      ? pendingOffset ?? getPromptEditorSelectionOffset(target)
      : undefined;
    syncPromptEditorDom(target, promptDisplaySegments, assetRecordsById);
    pendingSelectionOffsetRef.current = undefined;
    if (selectionOffset !== undefined) {
      setPromptEditorSelectionOffset(target, selectionOffset);
    }
  }, [assetRecordsById, promptDisplaySegments]);

  function updateMentionState(value: string, cursor: number) {
    if (composingRef.current) {
      return;
    }
    const range = findPromptMention(value, cursor);
    setMentionRange(range);
    setMentionQuery(range?.query ?? '');
    setMentionOpen(Boolean(range));
    setActiveMentionIndex(0);
  }

  function selectedAssetIdsForPrompt(value: string) {
    return referenceOptions
      .filter((option) => mentionAliasesForOption(option).some((alias) => mentionTokenPattern(alias).test(value)))
      .map((option) => option.assetId);
  }

  function patchPromptValue(value: string) {
    const patch: Partial<CanvasNodeData> = promptField === 'textOutput'
      ? { textOutput: value }
      : { prompt: value };
    const nextSelectedAssetIds = selectedAssetIdsForPrompt(value);
    const nextReferencedAssetIds = nextSelectedAssetIds.length ? nextSelectedAssetIds : undefined;
    const currentReferencedAssetIds = node.referencedAssetIds?.length ? node.referencedAssetIds : undefined;
    if (!sameStringList(currentReferencedAssetIds, nextReferencedAssetIds)) {
      patch.referencedAssetIds = nextReferencedAssetIds;
    }
    onPatch(node.id, patch);
  }

  function insertMention(option: ReferenceMentionOption) {
    const target = promptEditorRef.current;
    const prompt = target ? serializePromptEditor(target) : promptValue;
    const selectionStart = target ? getPromptEditorSelectionOffset(target) : prompt.length;
    const selectionEnd = selectionStart;
    const liveRange = findPromptMention(prompt, selectionStart);
    const range = liveRange ?? mentionRange;
    const insertStart = range?.start ?? selectionStart;
    const insertEnd = Math.max(range?.end ?? selectionStart, selectionEnd);
    const mention = `@${option.label} `;
    const nextPrompt = `${prompt.slice(0, insertStart)}${mention}${prompt.slice(insertEnd)}`;
    const nextCursor = insertStart + mention.length;
    const nextSelectedAssetIds = Array.from(new Set([...selectedAssetIds, option.assetId]));

    pendingSelectionOffsetRef.current = nextCursor;
    onPatch(node.id, promptField === 'textOutput'
      ? {
          textOutput: nextPrompt,
          referencedAssetIds: nextSelectedAssetIds,
        }
      : {
          prompt: nextPrompt,
          referencedAssetIds: nextSelectedAssetIds,
        });
    setMentionOpen(false);
    setMentionRange(undefined);
    setMentionQuery('');

    window.setTimeout(() => {
      target?.focus();
      if (target) {
        setPromptEditorSelectionOffset(target, nextCursor);
      }
    }, 0);
  }

  function removeSelectedReference(assetId: string) {
    const option = optionByAssetId.get(assetId);
    const nextSelectedAssetIds = selectedAssetIds.filter((item) => item !== assetId);
    const nextPrompt = option ? removeMentionTokens(promptValue, option) : promptValue;
    onPatch(node.id, promptField === 'textOutput'
      ? {
          textOutput: nextPrompt,
          referencedAssetIds: nextSelectedAssetIds.length ? nextSelectedAssetIds : undefined,
        }
      : {
          prompt: nextPrompt,
          referencedAssetIds: nextSelectedAssetIds.length ? nextSelectedAssetIds : undefined,
        });
  }

  function commitPromptEditor(target: HTMLDivElement, nextSelectionOffset = getPromptEditorSelectionOffset(target)) {
    const nextPrompt = serializePromptEditor(target);
    pendingSelectionOffsetRef.current = nextSelectionOffset;
    patchPromptValue(nextPrompt);
    updateMentionState(nextPrompt, nextSelectionOffset);
  }

  function insertTextAtSelection(text: string) {
    const target = promptEditorRef.current;
    if (!target) {
      return;
    }
    target.focus();
    const selection = window.getSelection();
    if (!selection?.rangeCount) {
      return;
    }
    const range = selection.getRangeAt(0);
    if (!target.contains(range.commonAncestorContainer)) {
      return;
    }
    range.deleteContents();
    const textNode = document.createTextNode(text);
    range.insertNode(textNode);
    range.setStart(textNode, text.length);
    range.collapse(true);
    selection.removeAllRanges();
    selection.addRange(range);
    commitPromptEditor(target);
  }

  function handlePromptInput(event: FormEvent<HTMLDivElement>) {
    const target = event.currentTarget;
    if (composingRef.current) {
      pendingSelectionOffsetRef.current = getPromptEditorSelectionOffset(target);
      patchPromptValue(serializePromptEditor(target));
      return;
    }
    commitPromptEditor(target);
  }

  function handlePromptKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (mentionOpen) {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setMentionOpen(false);
        return;
      }
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setActiveMentionIndex((index) => Math.min(index + 1, Math.max(0, filteredMentionOptions.length - 1)));
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        setActiveMentionIndex((index) => Math.max(0, index - 1));
        return;
      }
      if ((event.key === 'Enter' || event.key === 'Tab') && filteredMentionOptions.length) {
        event.preventDefault();
        insertMention(filteredMentionOptions[activeMentionIndex] ?? filteredMentionOptions[0]);
        return;
      }
    }
    if (event.key === 'Escape' && promptFocusMode) {
      event.preventDefault();
      event.stopPropagation();
      setPromptFocusMode(false);
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      insertTextAtSelection('\n');
    }
  }

  function togglePromptFocusMode() {
    const target = promptEditorRef.current;
    const selectionOffset = target && document.activeElement === target
      ? getPromptEditorSelectionOffset(target)
      : undefined;
    setMentionOpen(false);
    setPromptFocusMode((expanded) => !expanded);

    window.requestAnimationFrame(() => {
      target?.focus();
      if (target && selectionOffset !== undefined) {
        setPromptEditorSelectionOffset(target, selectionOffset);
      }
    });
  }

  function handlePromptPaste(event: ReactClipboardEvent<HTMLDivElement>) {
    const plainText = event.clipboardData.getData('text/plain');
    if (!plainText) {
      return;
    }
    event.preventDefault();
    insertTextAtSelection(plainText);
  }

  function handlePromptWheel(event: ReactWheelEvent<HTMLDivElement>) {
    const target = event.currentTarget;
    if (target.scrollHeight <= target.clientHeight) {
      return;
    }

    event.stopPropagation();
  }

  return (
    <>
      {promptFocusMode ? (
        <div className="node-prompt-focus-preview" aria-hidden="true">
          {promptDisplaySegments.map((segment, index) => (
            segment.type === 'mention' ? (
              <span className="node-prompt-inline-mention" key={`${segment.option.assetId}-${index}`}>
                <span className="node-prompt-inline-mention__thumb">
                  {renderAssetPreview(segment.option.assetId, segment.option.name)}
                </span>
                <span className="node-prompt-inline-mention__label">{segment.text}</span>
              </span>
            ) : (
              <span key={`prompt-text-${index}`}>{segment.text}</span>
            )
          ))}
        </div>
      ) : null}
      <div
        className={`node-mention-editor ${mentionOpen ? 'is-mention-open' : ''} ${promptFocusMode ? 'is-prompt-focus-mode' : ''}`.trim()}
        onPointerDown={onStopPointerDown}
      >
      {selectedOptions.length ? (
        <div className="node-mentioned-images" aria-label={selectedReferencesLabel}>
          {selectedOptions.map((option) => (
            <span className="node-mentioned-image" key={option.assetId} title={option.name}>
              <span className="node-mentioned-image__thumb" aria-hidden="true">
                {renderAssetPreview(option.assetId, option.name)}
              </span>
              <span>@{option.label}</span>
              <button
                type="button"
                aria-label={`移除 ${option.label}`}
                onPointerDown={onStopPointerDown}
                onClick={() => removeSelectedReference(option.assetId)}
              >
                <X size={12} />
              </button>
            </span>
          ))}
        </div>
      ) : null}
      <GeneratorTextInputPreview sources={textInputSources} />
      <div className={`node-mention-input-shell ${mentionOpen ? 'is-mention-open' : ''}`.trim()}>
        <button
          className="node-prompt-focus-toggle"
          type="button"
          aria-label={promptFocusMode ? '收起提示词编辑器' : '展开提示词编辑器'}
          aria-expanded={promptFocusMode}
          title={promptFocusMode ? '收起提示词编辑器' : '展开提示词编辑器'}
          onPointerDown={(event) => {
            event.preventDefault();
            onStopPointerDown(event);
          }}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            togglePromptFocusMode();
          }}
        >
          {promptFocusMode ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
        </button>
        <div
          ref={promptEditorRef}
          className={`node-prompt-field node-prompt-field--generator node-rich-prompt-field ${promptValue ? '' : 'is-empty'}`.trim()}
          contentEditable
          suppressContentEditableWarning
          role="textbox"
          aria-label={promptField === 'textOutput' ? '画布文本内容' : '生成提示词'}
          aria-multiline="true"
          data-placeholder={promptPlaceholder}
          onPointerDown={onStopPointerDown}
          onInput={handlePromptInput}
          onKeyDown={handlePromptKeyDown}
          onPaste={handlePromptPaste}
          onWheel={handlePromptWheel}
          onCompositionStart={() => {
            composingRef.current = true;
          }}
          onCompositionEnd={(event) => {
            composingRef.current = false;
            commitPromptEditor(event.currentTarget);
          }}
          onKeyUp={(event) => {
            if (['Enter', 'Tab', 'Escape', 'ArrowDown', 'ArrowUp'].includes(event.key)) {
              return;
            }
            const cursor = getPromptEditorSelectionOffset(event.currentTarget);
            updateMentionState(serializePromptEditor(event.currentTarget), cursor);
          }}
          onClick={(event) => {
            const cursor = getPromptEditorSelectionOffset(event.currentTarget);
            updateMentionState(serializePromptEditor(event.currentTarget), cursor);
          }}
          onFocus={(event) => {
            const cursor = getPromptEditorSelectionOffset(event.currentTarget);
            updateMentionState(serializePromptEditor(event.currentTarget), cursor);
          }}
          onBlur={() => window.setTimeout(() => setMentionOpen(false), 140)}
        />
        {mentionOpen ? (
          <div className="node-mention-menu" role="listbox" aria-label="选择参考图">
            {!uniqueReferenceAssetIds.length ? (
              <p className="node-mention-empty">{emptyMessage ?? '先连接图片节点后再使用 @ 选择参考图'}</p>
            ) : filteredMentionOptions.length ? (
              filteredMentionOptions.map((option, index) => (
                <button
                  className={index === activeMentionIndex ? 'is-active' : ''}
                  key={option.assetId}
                  type="button"
                  role="option"
                  aria-selected={index === activeMentionIndex}
                  onPointerDown={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                  }}
                  onClick={() => insertMention(option)}
                >
                  <span className="node-mention-menu__thumb" aria-hidden="true">
                    {renderAssetPreview(option.assetId, option.name)}
                  </span>
                  <span className="node-mention-menu__copy">
                    <strong>@{option.label}</strong>
                    <small>{option.name}</small>
                  </span>
                </button>
              ))
            ) : (
              <p className="node-mention-empty">没有匹配的参考图</p>
            )}
          </div>
        ) : null}
        </div>
      </div>
    </>
  );
}

