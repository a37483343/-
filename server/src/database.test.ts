import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createBusinessDatabase } from './database.js';

const temporaryDirectories: string[] = [];

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

describe('business database migrations', () => {
  it('creates the commercial task schema idempotently without losing existing rows', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-business-migration-'));
    temporaryDirectories.push(directory);
    const databasePath = path.join(directory, 'business.sqlite');
    const first = createBusinessDatabase(databasePath);
    first.prepare(`INSERT INTO audit_logs (id, action, target_type, target_id, created_at) VALUES (?, ?, ?, ?, ?)`)
      .run('migration-marker', 'migration.test', 'database', 'business', new Date().toISOString());
    const tables = first.prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`).all() as unknown as Array<{ name: string }>;
    expect(tables.map((table) => table.name)).toEqual(expect.arrayContaining([
      'skill_runs',
      'skill_run_items',
      'skill_run_wallet_allocations',
      'user_ai_providers',
    ]));
    const routeColumns = first.prepare(`PRAGMA table_info(admin_ai_routes)`).all() as unknown as Array<{ name: string }>;
    const bindingColumns = first.prepare(`PRAGMA table_info(admin_ai_model_bindings)`).all() as unknown as Array<{ name: string }>;
    const modelColumns = first.prepare(`PRAGMA table_info(ai_models)`).all() as unknown as Array<{ name: string }>;
    expect(routeColumns.map((column) => column.name)).toEqual(expect.arrayContaining([
      'provider_scope', 'backup_provider_scope',
    ]));
    expect(bindingColumns.map((column) => column.name)).toEqual(expect.arrayContaining([
      'provider_scope', 'backup_provider_scope',
    ]));
    expect(modelColumns.map((column) => column.name)).toContain('catalog_visible');
    const permanent = first.prepare(`SELECT price_cents, granted_ai_points FROM products WHERE id = 'ops-pro-monthly'`).get();
    expect(permanent).toEqual({ price_cents: 29_900, granted_ai_points: 500 });
    expect(tables.map((table) => table.name)).not.toContain('upscale_jobs');
    first.prepare(`UPDATE products SET price_cents = 39900, granted_ai_points = 800 WHERE id = 'ops-pro-monthly'`).run();
    first.prepare(`DELETE FROM schema_migrations WHERE id = '20260818-operations-point-product-labels-v2'`).run();
    first.prepare(`UPDATE products SET name = '轻量算力包', description = '适合少量商品图生成。' WHERE id = 'compute-30'`).run();
    first.prepare(`UPDATE products SET name = '标准算力包', description = '适合持续运营和多轮生成。' WHERE id = 'compute-100'`).run();
    first.prepare(`UPDATE products SET name = '高频算力包', description = '适合批量 SKU 与高频内容生产。' WHERE id = 'compute-300'`).run();
    first.close();

    const reopened = createBusinessDatabase(databasePath);
    expect(reopened.prepare(`SELECT COUNT(*) AS count FROM audit_logs WHERE id = 'migration-marker'`).get())
      .toEqual({ count: 1 });
    expect(reopened.prepare(`SELECT COUNT(*) AS count FROM ai_models WHERE id = 'model-local-realesrgan'`).get())
      .toEqual({ count: 0 });
    expect(reopened.prepare(`SELECT price_cents, granted_ai_points FROM products WHERE id = 'ops-pro-monthly'`).get())
      .toEqual({ price_cents: 39_900, granted_ai_points: 800 });
    expect(reopened.prepare(`SELECT id, name, description FROM products WHERE kind = 'compute' ORDER BY sort_order`).all())
      .toEqual([
        { id: 'compute-30', name: '轻量积分包', description: '仅用于运营工作台的平台托管 AI 服务。' },
        { id: 'compute-100', name: '标准积分包', description: '仅用于运营工作台的平台托管 AI 服务，适合持续运营。' },
        { id: 'compute-300', name: '高频积分包', description: '仅用于运营工作台的平台托管 AI 服务，适合批量生产。' },
      ]);
    expect(reopened.prepare(`SELECT COUNT(*) AS count FROM schema_migrations`).get())
      .toEqual({ count: 7 });
    reopened.close();
  });

  it('migrates only existing YMan Nano Banana auto bindings to Chat Image', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-business-yman-migration-'));
    temporaryDirectories.push(directory);
    const databasePath = path.join(directory, 'business.sqlite');
    const database = createBusinessDatabase(databasePath);
    const now = new Date().toISOString();
    database.prepare(`
      INSERT INTO users (id, email, password_hash, role, status, created_at, updated_at)
      VALUES ('admin-yman', 'admin-yman@example.com', 'test', 'admin', 'active', ?, ?)
    `).run(now, now);
    database.prepare(`
      INSERT INTO admin_ai_providers (
        id, admin_user_id, name, protocol, base_url, encrypted_api_key,
        capabilities_json, enabled, timeout_ms, max_concurrency, created_at, updated_at
      ) VALUES (?, 'admin-yman', ?, 'openai-compatible', ?, 'encrypted', '["image"]', 1, 180000, 4, ?, ?)
    `).run('provider-yman', 'YMan', 'https://vip.yman.cc/v1', now, now);
    database.prepare(`
      INSERT INTO admin_ai_providers (
        id, admin_user_id, name, protocol, base_url, encrypted_api_key,
        capabilities_json, enabled, timeout_ms, max_concurrency, created_at, updated_at
      ) VALUES (?, 'admin-yman', ?, 'openai-compatible', ?, 'encrypted', '["image"]', 1, 180000, 4, ?, ?)
    `).run('provider-other', 'Other relay', 'https://relay.example/v1', now, now);
    const insertBinding = database.prepare(`
      INSERT INTO admin_ai_model_bindings (
        admin_user_id, catalog_model_id, provider_id, upstream_model_id,
        request_protocol, enabled, updated_at
      ) VALUES ('admin-yman', ?, ?, ?, 'auto', 1, ?)
    `);
    insertBinding.run('model-nanobanana2', 'provider-yman', 'gemini-3.1-flash-image', now);
    insertBinding.run('model-nanobanana-pro', 'provider-other', 'gemini-3-pro-image', now);
    database.prepare(`DELETE FROM schema_migrations WHERE id = '20260820-yman-nano-banana-chat-image-v1'`).run();
    database.close();

    const reopened = createBusinessDatabase(databasePath);
    expect(reopened.prepare(`
      SELECT catalog_model_id, request_protocol
      FROM admin_ai_model_bindings
      ORDER BY catalog_model_id
    `).all()).toEqual([
      { catalog_model_id: 'model-nanobanana-pro', request_protocol: 'auto' },
      { catalog_model_id: 'model-nanobanana2', request_protocol: 'openai-chat' },
    ]);
    reopened.close();
  });
});
