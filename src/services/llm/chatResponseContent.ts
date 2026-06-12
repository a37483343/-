type UnknownRecord = Record<string, unknown>;

const MAX_UNWRAP_DEPTH = 5;

function isRecord(value: unknown): value is UnknownRecord {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function nonEmptyText(value: unknown) {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function hasChoiceContent(value: unknown) {
  if (!Array.isArray(value)) {
    return false;
  }
  return value.some((choice) => (
    isRecord(choice) &&
    (isRecord(choice.message) || isRecord(choice.delta) || typeof choice.text === 'string')
  ));
}

function hasOutputContent(value: unknown) {
  if (!Array.isArray(value)) {
    return false;
  }
  return value.some((part) => (
    typeof part === 'string' ||
    (isRecord(part) && (
      typeof part.text === 'string' ||
      typeof part.output_text === 'string' ||
      Array.isArray(part.content)
    ))
  ));
}

function isChatResponseEnvelope(value: unknown): value is UnknownRecord {
  if (!isRecord(value)) {
    return false;
  }

  if (
    hasChoiceContent(value.choices) ||
    hasOutputContent(value.output) ||
    typeof value.output_text === 'string'
  ) {
    return true;
  }

  return ['data', 'result', 'response'].some((key) => {
    const nested = value[key];
    return isRecord(nested) && (
      hasChoiceContent(nested.choices) ||
      hasOutputContent(nested.output) ||
      typeof nested.output_text === 'string'
    );
  });
}

function unwrapSerializedChatResponse(text: string, depth: number) {
  if (depth > MAX_UNWRAP_DEPTH || !/^[\[{]/.test(text.trim())) {
    return text;
  }

  try {
    const parsed = JSON.parse(text) as unknown;
    if (!isChatResponseEnvelope(parsed)) {
      return text;
    }
    return extractChatResponseContent(parsed, depth + 1) ?? text;
  } catch {
    return text;
  }
}

function extractContentValue(value: unknown, depth: number): string | undefined {
  const directText = nonEmptyText(value);
  if (directText) {
    return unwrapSerializedChatResponse(directText, depth + 1);
  }

  if (Array.isArray(value)) {
    const parts = value.flatMap((part) => {
      const text = extractContentValue(part, depth + 1);
      return text ? [text] : [];
    });
    return parts.length ? parts.join('\n').trim() : undefined;
  }

  if (!isRecord(value)) {
    return undefined;
  }

  return nonEmptyText(value.text) ??
    nonEmptyText(value.output_text) ??
    extractContentValue(value.content, depth + 1);
}

function extractChoiceContent(choice: unknown, depth: number) {
  if (!isRecord(choice)) {
    return undefined;
  }

  const message = isRecord(choice.message) ? choice.message : undefined;
  const delta = isRecord(choice.delta) ? choice.delta : undefined;
  return extractContentValue(message?.content, depth + 1) ??
    nonEmptyText(message?.reasoning_content) ??
    extractContentValue(delta?.content, depth + 1) ??
    nonEmptyText(choice.text);
}

export function extractChatResponseContent(
  payload: unknown,
  depth = 0,
): string | undefined {
  if (depth > MAX_UNWRAP_DEPTH) {
    return undefined;
  }

  if (typeof payload === 'string') {
    return unwrapSerializedChatResponse(payload.trim(), depth + 1);
  }

  if (Array.isArray(payload)) {
    return extractContentValue(payload, depth + 1);
  }

  if (!isRecord(payload)) {
    return undefined;
  }

  const choices = Array.isArray(payload.choices) ? payload.choices : [];
  for (const choice of choices) {
    const content = extractChoiceContent(choice, depth + 1);
    if (content) {
      return content;
    }
  }

  const directContent = nonEmptyText(payload.output_text) ??
    nonEmptyText(payload.reply) ??
    extractContentValue(payload.output, depth + 1);
  if (directContent) {
    return directContent;
  }

  for (const key of ['data', 'result', 'response'] as const) {
    const nested: unknown = payload[key];
    if (nested === undefined || nested === payload) {
      continue;
    }
    const content = extractChatResponseContent(nested, depth + 1);
    if (content) {
      return content;
    }
  }

  return undefined;
}

export function normalizeStoredChatResponse(content: string) {
  const trimmed = content.trim();
  if (!trimmed || !/^[\[{]/.test(trimmed)) {
    return content;
  }

  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (!isChatResponseEnvelope(parsed)) {
      return content;
    }
    return extractChatResponseContent(parsed) ?? content;
  } catch {
    return content;
  }
}
