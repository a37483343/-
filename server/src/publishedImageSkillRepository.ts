import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { BusinessRuleError } from './businessError.js';
import type { BusinessDatabase } from './database.js';

const MAX_SKILL_JSON_LENGTH = 240_000;
const IMAGE_SKILL_ID_PATTERN = /^[a-zA-Z0-9_-]{1,120}$/;
const PUBLISHED_IMAGE_SKILL_SEED_SCHEMA = 'canvas-published-image-skills-seed';

interface PublishedImageSkillRow {
  id: string;
  title: string;
  version: number;
  definition_json: string;
  active: number;
  sort_order: number;
  published_by: string | null;
  published_at: string;
  updated_at: string;
}

export interface WebsiteImageSkillSummary {
  id: string;
  title: string;
  version: number;
  active: boolean;
  publishedBy: string | null;
  publishedAt: string;
  updatedAt: string;
}

export interface AdminWebsiteImageSkill extends WebsiteImageSkillSummary {
  definition: Record<string, unknown>;
}

interface PublishedImageSkillSeedEntry {
  id: string;
  active: boolean;
  sortOrder: number;
  updatedAt?: string;
  definition: Record<string, unknown>;
}

export interface PublishedImageSkillSeedSyncResult {
  seedPath: string;
  total: number;
  active: number;
}

export interface PublishedImageSkillSeedImportResult {
  seedPath: string;
  skipped: boolean;
  total: number;
  created: number;
  updated: number;
  unchanged: number;
  active: number;
  inactive: number;
}

function nowIso() {
  return new Date().toISOString();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function requiredText(value: unknown, field: string, maxLength: number) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new BusinessRuleError(`${field} 不能为空。`);
  }
  return value.trim().slice(0, maxLength);
}

function normalizedVersion(value: unknown) {
  if (!Number.isFinite(value)) return 1;
  return Math.max(1, Math.min(9999, Math.round(value as number)));
}

export function normalizePublishedImageSkillDefinition(
  value: unknown,
  expectedId?: string,
) {
  if (!isRecord(value)) throw new BusinessRuleError('Skill 内容必须是对象。');
  const id = requiredText(value.id, 'Skill ID', 120);
  if (!IMAGE_SKILL_ID_PATTERN.test(id)) {
    throw new BusinessRuleError('Skill ID 只能包含英文、数字、下划线和中划线。');
  }
  if (expectedId && id !== expectedId) {
    throw new BusinessRuleError('路径中的 Skill ID 与内容 ID 不一致。');
  }
  const title = requiredText(value.title, 'Skill 名称', 80);
  requiredText(value.instruction, '生成规则', 80_000);
  const definition = {
    ...value,
    id,
    title,
    version: normalizedVersion(value.version),
  };
  const definitionJson = JSON.stringify(definition);
  if (definitionJson.length > MAX_SKILL_JSON_LENGTH) {
    throw new BusinessRuleError('Skill 内容过大，请精简规则或拆分为多个 Skill。');
  }
  return { id, title, version: definition.version, definition, definitionJson };
}

function rowToSummary(row: PublishedImageSkillRow): WebsiteImageSkillSummary {
  return {
    id: row.id,
    title: row.title,
    version: row.version,
    active: row.active === 1,
    publishedBy: row.published_by,
    publishedAt: row.published_at,
    updatedAt: row.updated_at,
  };
}

function parseDefinition(row: Pick<PublishedImageSkillRow, 'definition_json'>) {
  return JSON.parse(row.definition_json) as Record<string, unknown>;
}

function rowToAdminSkill(row: PublishedImageSkillRow): AdminWebsiteImageSkill {
  return {
    ...rowToSummary(row),
    definition: parseDefinition(row),
  };
}

function integerOrDefault(value: unknown, fallback: number) {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(9999, Math.round(value as number)));
}

function normalizeSeedEntries(value: unknown) {
  const rawSkills = Array.isArray(value)
    ? value
    : isRecord(value) && Array.isArray(value.skills)
      ? value.skills
      : undefined;
  if (!rawSkills) throw new BusinessRuleError('网站 Skill seed 文件格式不正确。');

  return rawSkills.map((item, index): PublishedImageSkillSeedEntry => {
    if (!isRecord(item)) throw new BusinessRuleError(`第 ${index + 1} 个 Skill seed 不是对象。`);
    const definitionValue = isRecord(item.definition) ? item.definition : item;
    const normalized = normalizePublishedImageSkillDefinition(definitionValue);
    return {
      id: normalized.id,
      active: item.active !== false,
      sortOrder: integerOrDefault(item.sortOrder ?? item.sort_order, index),
      ...(typeof item.updatedAt === 'string' ? { updatedAt: item.updatedAt } : {}),
      definition: normalized.definition,
    };
  });
}

export class PublishedImageSkillRepository {
  constructor(private readonly database: BusinessDatabase) {}

  listPublicDefinitions() {
    return (this.database.prepare(`
      SELECT definition_json FROM published_image_skills
      WHERE active = 1
      ORDER BY sort_order ASC, updated_at DESC
    `).all() as unknown as Array<Pick<PublishedImageSkillRow, 'definition_json'>>)
      .map(parseDefinition);
  }

  listAdminSkills() {
    return (this.database.prepare(`
      SELECT * FROM published_image_skills
      ORDER BY active DESC, sort_order ASC, updated_at DESC
    `).all() as unknown as PublishedImageSkillRow[])
      .map(rowToAdminSkill);
  }

  listSeedEntries(): PublishedImageSkillSeedEntry[] {
    return (this.database.prepare(`
      SELECT * FROM published_image_skills
      ORDER BY active DESC, sort_order ASC, updated_at DESC
    `).all() as unknown as PublishedImageSkillRow[])
      .map((row) => ({
        id: row.id,
        active: row.active === 1,
        sortOrder: row.sort_order,
        updatedAt: row.updated_at,
        definition: parseDefinition(row),
      }));
  }

  upsert(definitionValue: unknown, adminUserId: string) {
    const normalized = normalizePublishedImageSkillDefinition(definitionValue);
    const timestamp = nowIso();
    const existing = this.database.prepare(`
      SELECT id, published_at FROM published_image_skills WHERE id = ?
    `).get(normalized.id) as { id: string; published_at: string } | undefined;
    const publishedAt = existing?.published_at ?? timestamp;

    this.database.exec('BEGIN IMMEDIATE');
    try {
      this.database.prepare(`
        INSERT INTO published_image_skills (
          id, title, version, definition_json, active, sort_order,
          published_by, published_at, updated_at
        ) VALUES (?, ?, ?, ?, 1, 0, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          title = excluded.title,
          version = excluded.version,
          definition_json = excluded.definition_json,
          active = 1,
          published_by = excluded.published_by,
          updated_at = excluded.updated_at
      `).run(
        normalized.id,
        normalized.title,
        normalized.version,
        normalized.definitionJson,
        adminUserId,
        publishedAt,
        timestamp,
      );
      this.database.prepare(`
        INSERT INTO audit_logs (id, actor_user_id, action, target_type, target_id, metadata_json, created_at)
        VALUES (?, ?, ?, 'published-image-skill', ?, ?, ?)
      `).run(
        randomUUID(),
        adminUserId,
        existing ? 'image-skill.synced.updated' : 'image-skill.synced.created',
        normalized.id,
        JSON.stringify({ title: normalized.title, version: normalized.version }),
        timestamp,
      );
      this.database.exec('COMMIT');
    } catch (error) {
      this.database.exec('ROLLBACK');
      throw error;
    }

    return {
      ...rowToSummary(this.database.prepare(`
        SELECT * FROM published_image_skills WHERE id = ?
      `).get(normalized.id) as unknown as PublishedImageSkillRow),
      definition: normalized.definition,
    };
  }

  writeSeedFile(seedPath: string): PublishedImageSkillSeedSyncResult {
    if (!seedPath.trim()) {
      throw new BusinessRuleError('未配置网站 Skill seed 文件路径。');
    }
    const entries = this.listSeedEntries();
    const payload = {
      schema: PUBLISHED_IMAGE_SKILL_SEED_SCHEMA,
      version: 1,
      exportedAt: nowIso(),
      skills: entries,
    };
    fs.mkdirSync(path.dirname(seedPath), { recursive: true });
    const temporaryPath = `${seedPath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(temporaryPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
    fs.renameSync(temporaryPath, seedPath);
    return {
      seedPath,
      total: entries.length,
      active: entries.filter((entry) => entry.active).length,
    };
  }

  importSeedFile(seedPath: string, adminUserId: string): PublishedImageSkillSeedImportResult {
    const emptyResult: PublishedImageSkillSeedImportResult = {
      seedPath,
      skipped: true,
      total: 0,
      created: 0,
      updated: 0,
      unchanged: 0,
      active: 0,
      inactive: 0,
    };
    if (!seedPath.trim() || !fs.existsSync(seedPath)) return emptyResult;
    const raw = fs.readFileSync(seedPath, 'utf8').trim();
    if (!raw) return emptyResult;

    const parsed = JSON.parse(raw) as unknown;
    if (isRecord(parsed) && parsed.schema && parsed.schema !== PUBLISHED_IMAGE_SKILL_SEED_SCHEMA) {
      throw new BusinessRuleError('网站 Skill seed 文件 schema 不匹配。');
    }
    const entries = normalizeSeedEntries(parsed);
    const timestamp = nowIso();
    const result: PublishedImageSkillSeedImportResult = {
      seedPath,
      skipped: false,
      total: entries.length,
      created: 0,
      updated: 0,
      unchanged: 0,
      active: entries.filter((entry) => entry.active).length,
      inactive: entries.filter((entry) => !entry.active).length,
    };

    this.database.exec('BEGIN IMMEDIATE');
    try {
      entries.forEach((entry) => {
        const normalized = normalizePublishedImageSkillDefinition(entry.definition, entry.id);
        const definitionJson = JSON.stringify(normalized.definition);
        const active = entry.active ? 1 : 0;
        const existing = this.database.prepare(`
          SELECT * FROM published_image_skills WHERE id = ?
        `).get(normalized.id) as PublishedImageSkillRow | undefined;
        if (existing
          && existing.title === normalized.title
          && existing.version === normalized.version
          && existing.definition_json === definitionJson
          && existing.active === active
          && existing.sort_order === entry.sortOrder) {
          result.unchanged += 1;
          return;
        }
        const publishedAt = existing?.published_at ?? timestamp;
        this.database.prepare(`
          INSERT INTO published_image_skills (
            id, title, version, definition_json, active, sort_order,
            published_by, published_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            title = excluded.title,
            version = excluded.version,
            definition_json = excluded.definition_json,
            active = excluded.active,
            sort_order = excluded.sort_order,
            published_by = excluded.published_by,
            updated_at = excluded.updated_at
        `).run(
          normalized.id,
          normalized.title,
          normalized.version,
          definitionJson,
          active,
          entry.sortOrder,
          adminUserId,
          publishedAt,
          timestamp,
        );
        if (existing) result.updated += 1;
        else result.created += 1;
      });
      this.database.exec('COMMIT');
    } catch (error) {
      this.database.exec('ROLLBACK');
      throw error;
    }

    return result;
  }

  unpublish(id: string, adminUserId: string) {
    if (!IMAGE_SKILL_ID_PATTERN.test(id)) throw new BusinessRuleError('Skill ID 无效。');
    const timestamp = nowIso();
    const result = this.database.prepare(`
      UPDATE published_image_skills
      SET active = 0, published_by = ?, updated_at = ?
      WHERE id = ?
    `).run(adminUserId, timestamp, id);
    if (result.changes < 1) throw new BusinessRuleError('网站上没有找到这个 Skill。');
    this.database.prepare(`
      INSERT INTO audit_logs (id, actor_user_id, action, target_type, target_id, metadata_json, created_at)
      VALUES (?, ?, 'image-skill.synced.unpublished', 'published-image-skill', ?, '{}', ?)
    `).run(randomUUID(), adminUserId, id, timestamp);
    return this.listAdminSkills().find((skill) => skill.id === id);
  }
}
