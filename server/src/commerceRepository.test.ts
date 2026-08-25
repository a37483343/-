import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CommerceRepository } from './commerceRepository.js';
import { createBusinessDatabase, type BusinessDatabase } from './database.js';

const databases: BusinessDatabase[] = [];

afterEach(() => {
  databases.splice(0).forEach((database) => database.close());
});

type RuntimeModelResolver = {
  resolveRuntimeModel: (requestedModel: string, endpointPath: string) => {
    model_id: string;
    endpoint_path: string;
  };
};

type PricingAdministrator = {
  updateAiModel: (modelId: string, patch: Record<string, unknown>, adminId: string) => unknown;
};

type CatalogReader = {
  publicAiCatalog: (adminId?: string) => {
    models: Array<{ id: string; enabled: number }>;
    runtime?: {
      models?: Array<{ catalog_model_id?: string; ready?: boolean }>;
    };
  };
};

function runtimeResolver() {
  const database = createBusinessDatabase(':memory:');
  databases.push(database);
  return new CommerceRepository(database) as unknown as RuntimeModelResolver;
}

describe('managed image model pricing routes', () => {
  it('shows disabled model status to administrators without exposing it to customers', () => {
    const database = createBusinessDatabase(':memory:');
    databases.push(database);
    const adminId = randomUUID();
    const timestamp = new Date().toISOString();
    database.prepare(`
      INSERT INTO users (id, email, password_hash, role, status, created_at, updated_at)
      VALUES (?, ?, 'test', 'admin', 'active', ?, ?)
    `).run(adminId, 'catalog-admin@example.com', timestamp, timestamp);
    database.prepare(`UPDATE ai_models SET enabled = 0 WHERE id = 'model-nanobanana2'`).run();
    const repository = new CommerceRepository(database) as unknown as CatalogReader;

    expect(repository.publicAiCatalog().models.some((model) => model.id === 'model-nanobanana2')).toBe(false);
    expect(repository.publicAiCatalog(adminId).models).toContainEqual(expect.objectContaining({
      id: 'model-nanobanana2',
      enabled: 0,
    }));
    expect(repository.publicAiCatalog(adminId).runtime?.models).toContainEqual(expect.objectContaining({
      catalog_model_id: 'model-nanobanana2',
      ready: false,
    }));
  });

  it('replaces legacy internal default IDs with a configured administrator text model', () => {
    const database = createBusinessDatabase(':memory:');
    databases.push(database);
    const adminId = randomUUID();
    const providerId = `admin-text-provider-${randomUUID()}`;
    const timestamp = new Date().toISOString();
    database.prepare(`
      INSERT INTO users (id, email, password_hash, role, status, created_at, updated_at)
      VALUES (?, ?, 'test', 'admin', 'active', ?, ?)
    `).run(adminId, 'text-route-admin@example.com', timestamp, timestamp);
    database.prepare(`
      INSERT INTO admin_ai_providers (
        id, admin_user_id, name, protocol, base_url, encrypted_api_key, capabilities_json,
        enabled, timeout_ms, max_concurrency, created_at, updated_at
      ) VALUES (?, ?, '文本中转', 'openai-compatible', 'https://relay.example.com/v1', 'encrypted-key', '["text"]', 1, 180000, 2, ?, ?)
    `).run(providerId, adminId, timestamp, timestamp);

    const repository = new CommerceRepository(database);
    repository.addAdminAiProviderModel(providerId, {
      modelId: 'relay-text-pro',
      displayName: 'Relay Text Pro',
      capabilities: ['text'],
    }, adminId);
    repository.setAdminAiRoute(adminId, 'text', providerId, true, 'platform-text-default');

    const runtime = (repository as unknown as {
      adminAiRuntimeProvider: (userId: string, capability: 'text', catalogModelId?: string, requestedModel?: string) => { model_id: string } | undefined;
    }).adminAiRuntimeProvider(adminId, 'text', 'model-platform-text', 'platform-text-default');

    expect(runtime).toMatchObject({ model_id: 'relay-text-pro' });
  });
  it('prices a 2K edit through the configured base generation model', () => {
    const model = runtimeResolver().resolveRuntimeModel('gpt-image-2-2k', 'images/edits');

    expect(model).toMatchObject({
      model_id: 'gpt-image-2',
      endpoint_path: 'images/generations',
    });
  });

  it('prices a 4K edit through the same base generation model', () => {
    const model = runtimeResolver().resolveRuntimeModel('gpt-image-2-4k', 'images/edits');

    expect(model).toMatchObject({
      model_id: 'gpt-image-2',
      endpoint_path: 'images/generations',
    });
  });

  it.each(['nano-banana-pro-2k', 'nano-banana-pro-4k'])(
    'prices %s through the same 60-point Nano Banana Pro model',
    (requestedModel) => {
      const model = runtimeResolver().resolveRuntimeModel(requestedModel, 'images/generations') as unknown as {
        model_id: string;
        points_cost: number;
      };

      expect(model).toMatchObject({
        model_id: 'nano-banana-pro',
        points_cost: 60,
      });
    },
  );

  it.each([
    ['gemini-3-pro-image', 'nano-banana-pro'],
    ['gemini-3-pro-image-preview', 'nano-banana-pro'],
    ['gemini-3-pro-image-run', 'nano-banana-pro'],
    ['nano-banana-2', 'nanobanana2'],
  ])('resolves legacy upstream model %s to catalog model %s for pricing', (requestedModel, catalogModelId) => {
    const model = runtimeResolver().resolveRuntimeModel(requestedModel, 'images/edits') as unknown as {
      model_id: string;
    };

    expect(model.model_id).toBe(catalogModelId);
  });

  it.each(['nanobanana2', 'nano-banana-2', 'gemini-3.1-flash-image-preview'])(
    'prices the chat image route for %s through the image catalog row',
    (requestedModel) => {
      const model = runtimeResolver().resolveRuntimeModel(requestedModel, 'chat/completions');

      expect(model).toMatchObject({
        model_id: 'nanobanana2',
        endpoint_path: 'images/generations',
      });
    },
  );

  it('seeds the fixed image price floors and leaves the language model unconfigured', () => {
    const database = createBusinessDatabase(':memory:');
    databases.push(database);

    const models = database.prepare(`
      SELECT id, display_name, model_id, capability, upstream_cost_micros,
             retail_price_fen, minimum_retail_price_fen, points_cost,
             pricing_dimensions_json, enabled
      FROM ai_models
      WHERE id IN ('model-gpt-image-2', 'model-nanobanana2', 'model-nanobanana-pro', 'model-platform-text')
      ORDER BY id
    `).all() as unknown as Array<Record<string, unknown>>;

    expect(models).toEqual(expect.arrayContaining([
      expect.objectContaining({
        id: 'model-gpt-image-2',
        retail_price_fen: 50,
        minimum_retail_price_fen: 50,
        points_cost: 50,
      }),
      expect.objectContaining({
        id: 'model-nanobanana2',
        upstream_cost_micros: 150_000,
        retail_price_fen: 30,
        minimum_retail_price_fen: 30,
        points_cost: 30,
      }),
      expect.objectContaining({
        id: 'model-nanobanana-pro',
        capability: 'image',
        upstream_cost_micros: 300_000,
        retail_price_fen: 60,
        minimum_retail_price_fen: 60,
        points_cost: 60,
        pricing_dimensions_json: '{"resolutions":["2K","4K"],"samePriceAcrossResolutions":true}',
      }),
      expect.objectContaining({
        id: 'model-platform-text',
        display_name: '平台语言模型（待配置）',
        retail_price_fen: 5,
        points_cost: 5,
        enabled: 0,
      }),
    ]));
  });

  it('preserves administrator model pricing when the database is reopened', () => {
    const directory = mkdtempSync(path.join(os.tmpdir(), 'canvas-ai-pricing-'));
    const databasePath = path.join(directory, 'business.sqlite');
    let database = createBusinessDatabase(databasePath);
    const adminId = randomUUID();
    const timestamp = new Date().toISOString();
    database.prepare(`
      INSERT INTO users (id, email, password_hash, role, status, created_at, updated_at)
      VALUES (?, ?, 'test', 'admin', 'active', ?, ?)
    `).run(adminId, 'persistent-pricing-admin@example.com', timestamp, timestamp);
    const repository = new CommerceRepository(database) as unknown as PricingAdministrator;
    repository.updateAiModel('model-nanobanana2', {
      upstreamCostMicros: 720_000,
      retailPriceFen: 199,
      pointsCost: 777,
      pricingDimensions: { resolutions: ['1K', '2K'], customPricing: true },
      enabled: true,
    }, adminId);
    database.close();

    try {
      database = createBusinessDatabase(databasePath);
      const model = database.prepare(`
        SELECT upstream_cost_micros, retail_price_fen, minimum_retail_price_fen, points_cost,
               pricing_dimensions_json, enabled
        FROM ai_models WHERE id = 'model-nanobanana2'
      `).get();
      expect(model).toEqual({
        upstream_cost_micros: 720_000,
        retail_price_fen: 199,
        minimum_retail_price_fen: 30,
        points_cost: 777,
        pricing_dimensions_json: '{"resolutions":["1K","2K"],"customPricing":true}',
        enabled: 1,
      });
    } finally {
      database.close();
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('allows administrators to set prices below the built-in defaults', () => {
    const database = createBusinessDatabase(':memory:');
    databases.push(database);
    const adminId = randomUUID();
    const timestamp = new Date().toISOString();
    database.prepare(`
      INSERT INTO users (id, email, password_hash, role, status, created_at, updated_at)
      VALUES (?, ?, 'test', 'admin', 'active', ?, ?)
    `).run(adminId, 'pricing-admin@example.com', timestamp, timestamp);
    const repository = new CommerceRepository(database) as unknown as PricingAdministrator;

    expect(repository.updateAiModel('model-gpt-image-2', {
      retailPriceFen: 49,
      pointsCost: 1,
    }, adminId)).toMatchObject({
      retail_price_fen: 49,
      points_cost: 1,
    });
    expect(repository.updateAiModel('model-nanobanana-pro', {
      retailPriceFen: 1,
      pointsCost: 0,
    }, adminId)).toMatchObject({
      retail_price_fen: 1,
      points_cost: 0,
    });
  });

  it('routes administrator managed jobs through the personal provider and persists the runtime snapshot', () => {
    const database = createBusinessDatabase(':memory:');
    databases.push(database);
    const adminId = randomUUID();
    const providerId = `admin-provider-${randomUUID()}`;
    const timestamp = new Date().toISOString();
    database.prepare(`
      INSERT INTO users (id, email, password_hash, role, status, created_at, updated_at)
      VALUES (?, ?, 'test', 'admin', 'active', ?, ?)
    `).run(adminId, 'runtime-admin@example.com', timestamp, timestamp);
    database.prepare(`
      INSERT INTO admin_ai_providers (
        id, admin_user_id, name, protocol, base_url, encrypted_api_key, capabilities_json,
        enabled, timeout_ms, max_concurrency, created_at, updated_at
      ) VALUES (?, ?, '我的图片中转', 'openai-compatible', 'https://relay.example.com/v1', 'encrypted-key', '["image"]', 1, 180000, 2, ?, ?)
    `).run(providerId, adminId, timestamp, timestamp);
    database.prepare(`
      INSERT INTO admin_ai_routes (admin_user_id, capability, provider_id, enabled, updated_at)
      VALUES (?, 'image', ?, 1, ?)
    `).run(adminId, providerId, timestamp);

    const repository = new CommerceRepository(database);
    repository.addAdminAiProviderModel(providerId, {
      modelId: 'relay-image-pro',
      displayName: 'Relay Image Pro',
      capabilities: ['image'],
    }, adminId);
    repository.setAdminAiModelBinding(adminId, 'model-gpt-image-2', providerId, 'relay-image-pro');
    repository.adjustPoints(adminId, 500, '管理员计费模拟', adminId);
    const quote = repository.quoteSkillRun({
      userId: adminId,
      referenceKey: `quote:${randomUUID()}`,
      items: [{
        itemKey: 'image-1',
        chargeCategory: 'image_generation',
        providerMode: 'platform',
        requestedModel: 'gpt-image-2',
        endpointPath: 'images/generations',
        units: 1,
      }],
    });
    expect(quote).toMatchObject({ quoted_points: 50 });
    const reservation = repository.reserveManagedJob({
      userId: adminId,
      requestedModel: 'gpt-image-2',
      endpointPath: 'images/generations',
      units: 1,
      referenceKey: `test:${randomUUID()}`,
    });

    expect(reservation.points).toBe(50);
    expect(repository.pointAccount(adminId).wallet.balance).toBe(450);
    expect(reservation.runtimeProvider).toMatchObject({
      id: providerId,
      base_url: 'https://relay.example.com/v1',
      model_id: 'relay-image-pro',
    });
    expect(database.prepare(`
      SELECT runtime_provider_id, runtime_base_url, runtime_encrypted_api_key, runtime_model_id
      FROM ai_jobs WHERE id = ?
    `).get(reservation.jobId)).toEqual({
      runtime_provider_id: providerId,
      runtime_base_url: 'https://relay.example.com/v1',
      runtime_encrypted_api_key: 'encrypted-key',
      runtime_model_id: 'relay-image-pro',
    });

    repository.settleManagedJob(reservation.jobId, false, 'test failure');
    expect(repository.pointAccount(adminId).wallet.balance).toBe(500);
  });

});
