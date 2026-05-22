export function estimateTokens(value: string) {
  if (!value.trim()) {
    return 0;
  }

  let ascii = 0;
  let cjk = 0;
  let nonAscii = 0;

  for (const char of value) {
    if (/\s/.test(char)) {
      continue;
    }
    if (/[\u3400-\u9fff\uf900-\ufaff]/u.test(char)) {
      cjk += 1;
    } else if (char.charCodeAt(0) < 128) {
      ascii += 1;
    } else {
      nonAscii += 1;
    }
  }

  return Math.max(1, Math.ceil(ascii / 4 + cjk * 0.9 + nonAscii * 0.75));
}

export function clampTextToTokenBudget(value: string, budget: number, suffix = '\n...') {
  const cleanBudget = Math.max(0, Math.floor(budget));
  const originalTokens = estimateTokens(value);

  if (originalTokens <= cleanBudget) {
    return {
      text: value,
      tokens: originalTokens,
      truncated: false,
    };
  }

  if (cleanBudget <= 0) {
    return {
      text: '',
      tokens: 0,
      truncated: value.length > 0,
    };
  }

  let low = 0;
  let high = value.length;
  let best = '';

  while (low <= high) {
    const middle = Math.floor((low + high) / 2);
    const candidate = `${value.slice(0, middle).trimEnd()}${suffix}`;
    const candidateTokens = estimateTokens(candidate);

    if (candidateTokens <= cleanBudget) {
      best = candidate;
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }

  const text = best || value.slice(0, Math.max(1, cleanBudget)).trimEnd();

  return {
    text,
    tokens: estimateTokens(text),
    truncated: true,
  };
}
