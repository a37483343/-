import type { ChangeEvent, KeyboardEvent as ReactKeyboardEvent, PointerEvent, ReactNode } from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { GeneratorTextInputSource } from '../../../../../canvas/generatorInputSources';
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

type PromptVisualSegment =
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
  const labelCounts = new Map<string, number>();
  const baseOptions = assetIds.map((assetId, index) => {
    const asset = assetsById.get(assetId);
    const slotLabel = `图${index + 1}`;
    const fallback = `参考图${index + 1}`;
    const name = asset?.name?.trim() || fallback;
    const label = normalizeMentionLabel(name, slotLabel);
    labelCounts.set(label, (labelCounts.get(label) ?? 0) + 1);
    return { assetId, name, label, slotLabel };
  });
  const duplicateIndexes = new Map<string, number>();

  return baseOptions.map((option) => {
    const duplicateCount = labelCounts.get(option.label) ?? 0;
    const duplicateIndex = duplicateCount > 1
      ? (duplicateIndexes.set(option.label, (duplicateIndexes.get(option.label) ?? 0) + 1), duplicateIndexes.get(option.label))
      : undefined;
    const label = duplicateIndex ? `${option.label}_${duplicateIndex}` : option.label;
    return {
      ...option,
      label,
      searchText: `${label} ${option.slotLabel} ${option.name}`.toLowerCase(),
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

function createPromptVisualSegments(prompt: string, options: ReferenceMentionOption[]): PromptVisualSegment[] {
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
  const segments: PromptVisualSegment[] = [];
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

function promptMentionPreviewSource(asset?: ImageAssetRecord) {
  return asset?.thumbnailDataUrl ?? asset?.previewDataUrl ?? asset?.dataUrl;
}


export function GeneratorPromptMentionEditor({
  node,
  referenceAssetIds,
  textInputSources,
  onPatch,
  loadReferenceAsset,
  renderAssetPreview,
  onStopPointerDown,
}: {
  node: CanvasNodeData;
  referenceAssetIds?: string[];
  textInputSources?: GeneratorTextInputSource[];
  onPatch: CanvasNodePatchHandler;
  loadReferenceAsset: (assetId: string) => Promise<ImageAssetRecord | undefined>;
  renderAssetPreview: (assetId: string, alt: string) => ReactNode;
  onStopPointerDown: (event: PointerEvent<HTMLElement>) => void;
}) {
  const promptTextAreaRef = useRef<HTMLTextAreaElement | null>(null);
  const promptVisualLayerRef = useRef<HTMLDivElement | null>(null);
  const [assetRecordsById, setAssetRecordsById] = useState<Map<string, ImageAssetRecord>>(new Map());
  const [mentionOpen, setMentionOpen] = useState(false);
  const [mentionQuery, setMentionQuery] = useState('');
  const [mentionRange, setMentionRange] = useState<PromptMentionRange | undefined>();
  const [activeMentionIndex, setActiveMentionIndex] = useState(0);
  const uniqueReferenceAssetIds = useMemo(
    () => Array.from(new Set(referenceAssetIds ?? [])),
    [referenceAssetIds],
  );
  const referenceAssetKey = uniqueReferenceAssetIds.join('\u0001');
  const referenceOptions = useMemo(
    () => createReferenceMentionOptions(uniqueReferenceAssetIds, assetRecordsById),
    [assetRecordsById, referenceAssetKey],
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
  const promptValue = node.prompt ?? '';
  const promptVisualSegments = useMemo(
    () => createPromptVisualSegments(promptValue, selectedOptions),
    [promptValue, selectedOptions],
  );
  const hasPromptVisualMentions = promptVisualSegments.some((segment) => segment.type === 'mention');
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
  const promptPlaceholder = uniqueReferenceAssetIds.length
    ? hasConnectedTextInputs
      ? '补充画面细节，输入 @ 选择已连接参考图...'
      : '描述你想生成的画面，输入 @ 选择已连接参考图...'
    : hasConnectedTextInputs
      ? '补充画面细节...'
      : '描述你想生成的画面...';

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
    const target = promptTextAreaRef.current;
    if (target) {
      syncPromptVisualScroll(target);
    }
  }, [promptValue, hasPromptVisualMentions]);

  function syncPromptVisualScroll(target: HTMLTextAreaElement) {
    const visualLayer = promptVisualLayerRef.current;
    if (!visualLayer) {
      return;
    }
    visualLayer.scrollTop = target.scrollTop;
    visualLayer.scrollLeft = target.scrollLeft;
  }

  function updateMentionState(target: HTMLTextAreaElement) {
    const range = findPromptMention(target.value, target.selectionStart ?? target.value.length);
    setMentionRange(range);
    setMentionQuery(range?.query ?? '');
    setMentionOpen(Boolean(range));
    setActiveMentionIndex(0);
  }

  function selectedAssetIdsForPrompt(value: string) {
    return selectedAssetIds.filter((assetId) => {
      const option = optionByAssetId.get(assetId);
      return option ? mentionAliasesForOption(option).some((alias) => mentionTokenPattern(alias).test(value)) : false;
    });
  }

  function patchPromptValue(value: string) {
    const patch: Partial<CanvasNodeData> = { prompt: value };
    if (node.referencedAssetIds?.length) {
      const nextSelectedAssetIds = selectedAssetIdsForPrompt(value);
      if (!sameStringList(node.referencedAssetIds, nextSelectedAssetIds)) {
        patch.referencedAssetIds = nextSelectedAssetIds.length ? nextSelectedAssetIds : undefined;
      }
    }
    onPatch(node.id, patch);
  }

  function insertMention(option: ReferenceMentionOption) {
    const target = promptTextAreaRef.current;
    const prompt = target?.value ?? node.prompt ?? '';
    const selectionStart = target?.selectionStart ?? prompt.length;
    const selectionEnd = target?.selectionEnd ?? selectionStart;
    const liveRange = target ? findPromptMention(prompt, selectionStart) : undefined;
    const range = liveRange ?? mentionRange;
    const insertStart = range?.start ?? selectionStart;
    const insertEnd = Math.max(range?.end ?? selectionStart, selectionEnd);
    const mention = `@${option.label} `;
    const nextPrompt = `${prompt.slice(0, insertStart)}${mention}${prompt.slice(insertEnd)}`;
    const nextCursor = insertStart + mention.length;
    const nextSelectedAssetIds = Array.from(new Set([...selectedAssetIds, option.assetId]));

    onPatch(node.id, {
      prompt: nextPrompt,
      referencedAssetIds: nextSelectedAssetIds,
    });
    setMentionOpen(false);
    setMentionRange(undefined);
    setMentionQuery('');

    window.setTimeout(() => {
      target?.focus();
      target?.setSelectionRange(nextCursor, nextCursor);
    }, 0);
  }

  function removeSelectedReference(assetId: string) {
    const option = optionByAssetId.get(assetId);
    const nextSelectedAssetIds = selectedAssetIds.filter((item) => item !== assetId);
    onPatch(node.id, {
      prompt: option ? removeMentionTokens(node.prompt ?? '', option) : node.prompt,
      referencedAssetIds: nextSelectedAssetIds.length ? nextSelectedAssetIds : undefined,
    });
  }

  function handlePromptChange(event: ChangeEvent<HTMLTextAreaElement>) {
    patchPromptValue(event.currentTarget.value);
    updateMentionState(event.currentTarget);
    syncPromptVisualScroll(event.currentTarget);
  }

  function handlePromptKeyDown(event: ReactKeyboardEvent<HTMLTextAreaElement>) {
    if (!mentionOpen) {
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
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
    }
  }

  return (
    <div className={`node-mention-editor ${mentionOpen ? 'is-mention-open' : ''}`.trim()} onPointerDown={onStopPointerDown}>
      {selectedOptions.length ? (
        <div className="node-mentioned-images" aria-label="已选择参考图">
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
      <div className={`node-mention-input-shell ${hasPromptVisualMentions ? 'node-mention-input-shell--visual' : ''} ${mentionOpen ? 'is-mention-open' : ''}`.trim()}>
        {hasPromptVisualMentions ? (
          <div
            ref={promptVisualLayerRef}
            className="node-prompt-visual-layer"
            aria-hidden="true"
          >
            {promptVisualSegments.map((segment, index) => (
              segment.type === 'mention' ? (() => {
                const previewSource = promptMentionPreviewSource(assetRecordsById.get(segment.option.assetId));
                return (
                  <span
                    className="node-prompt-visual-mention"
                    key={`${segment.option.assetId}-${index}`}
                    title={segment.option.name}
                  >
                    <span className="node-prompt-visual-mention__measure">{segment.text}</span>
                    <span
                      className={`node-prompt-visual-mention__thumb ${previewSource ? '' : 'is-loading'}`.trim()}
                      aria-hidden="true"
                    >
                      {previewSource ? (
                        <img src={previewSource} alt="" draggable={false} />
                      ) : (
                        <span className="node-prompt-visual-mention__placeholder" />
                      )}
                    </span>
                  </span>
                );
              })() : (
                <span key={`text-${index}`}>{segment.text}</span>
              )
            ))}
          </div>
        ) : null}
        <textarea
          ref={promptTextAreaRef}
          className={`node-prompt-field node-prompt-field--generator ${hasPromptVisualMentions ? 'node-prompt-field--visual-mentions' : ''}`.trim()}
          value={promptValue}
          placeholder={promptPlaceholder}
          onPointerDown={onStopPointerDown}
          onChange={handlePromptChange}
          onKeyDown={handlePromptKeyDown}
          onScroll={(event) => syncPromptVisualScroll(event.currentTarget)}
          onKeyUp={(event) => {
            if (['Enter', 'Tab', 'Escape', 'ArrowDown', 'ArrowUp'].includes(event.key)) {
              return;
            }
            updateMentionState(event.currentTarget);
          }}
          onClick={(event) => updateMentionState(event.currentTarget)}
          onFocus={(event) => updateMentionState(event.currentTarget)}
          onBlur={() => window.setTimeout(() => setMentionOpen(false), 140)}
        />
        {mentionOpen ? (
          <div className="node-mention-menu" role="listbox" aria-label="选择参考图">
            {!uniqueReferenceAssetIds.length ? (
              <p className="node-mention-empty">先连接图片节点后再使用 @ 选择参考图</p>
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
  );
}

