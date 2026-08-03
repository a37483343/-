const IMAGE_SKILL_BRIEF_LIMIT = 1000;

const preferredLegacyFields = [
  ['asset_name', '素材'],
  ['asset_category', '类型'],
  ['subject', '主体'],
  ['scene', '场景'],
  ['style', '风格'],
  ['lighting', '光线'],
  ['composition', '构图'],
  ['description', '描述'],
  ['prompt', '要求'],
] as const;

export interface ImageSkillBriefMigration {
  brief: string;
  changed: boolean;
  parsedLegacyJson: boolean;
  truncated: boolean;
}

function readableValue(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) {
    return value
      .map((item) => readableValue(item))
      .filter(Boolean)
      .join('、');
  }
  return '';
}

function findLegacyField(value: unknown, field: string, depth = 0): string {
  if (!value || typeof value !== 'object' || depth > 3) return '';
  const source = value as Record<string, unknown>;
  const direct = readableValue(source[field]);
  if (direct) return direct;
  for (const nested of Object.values(source)) {
    const found = findLegacyField(nested, field, depth + 1);
    if (found) return found;
  }
  return '';
}

function summarizeLegacyJson(value: unknown) {
  const seen = new Set<string>();
  return preferredLegacyFields.flatMap(([field, label]) => {
    const content = findLegacyField(value, field);
    if (!content || seen.has(content)) return [];
    seen.add(content);
    return `${label}：${content}`;
  }).join('；');
}

function clampBrief(value: string) {
  if (value.length <= IMAGE_SKILL_BRIEF_LIMIT) {
    return { brief: value, truncated: false };
  }
  return {
    brief: `${value.slice(0, IMAGE_SKILL_BRIEF_LIMIT - 1).trimEnd()}…`,
    truncated: true,
  };
}

export function migrateLegacyImageSkillBrief(value: string): ImageSkillBriefMigration {
  const source = value.trim();
  if (!source) {
    return { brief: '', changed: value !== '', parsedLegacyJson: false, truncated: false };
  }

  const looksLikeJson = source.startsWith('{') || source.startsWith('[');
  if (looksLikeJson) {
    try {
      const summary = summarizeLegacyJson(JSON.parse(source));
      if (summary) {
        const normalized = clampBrief(summary);
        return {
          brief: normalized.brief,
          changed: normalized.brief !== value,
          parsedLegacyJson: true,
          truncated: normalized.truncated,
        };
      }
    } catch {
      // Keep malformed legacy content editable; the length guard below still
      // prevents it from breaking the compact Reference A form.
    }
  }

  const normalized = clampBrief(source);
  return {
    brief: normalized.brief,
    changed: normalized.brief !== value,
    parsedLegacyJson: false,
    truncated: normalized.truncated,
  };
}

export function imageSkillBriefMigrationNotice(migration: ImageSkillBriefMigration) {
  if (!migration.changed) return undefined;
  if (migration.parsedLegacyJson) {
    return migration.truncated
      ? '旧版结构化需求已转换为可读描述，并精简到 1000 字以内。原始内容仍保留在节点 Prompt 中。'
      : '旧版结构化需求已转换为可读描述。原始内容仍保留在节点 Prompt 中。';
  }
  if (migration.truncated) {
    return '历史需求超过 1000 字，已在工作台中生成精简副本；原始内容仍保留在节点 Prompt 中。';
  }
  return '历史需求已整理为当前工作台格式。';
}
