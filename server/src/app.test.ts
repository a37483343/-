import { afterEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { createServer, type Server } from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildBusinessApp } from './app.js';
import { CommerceRepository } from './commerceRepository.js';
import type { BusinessServerConfig } from './config.js';
import { createBusinessDatabase } from './database.js';

const apps: FastifyInstance[] = [];
const upstreamServers: Server[] = [];
const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
  await Promise.all(upstreamServers.splice(0).map((server) => new Promise<void>((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  })));
  await Promise.all(temporaryDirectories.splice(0).map((directory) => fs.promises.rm(directory, { recursive: true, force: true })));
});

function cookieFrom(response: { headers: Record<string, string | string[] | undefined> }) {
  const value = response.headers['set-cookie'];
  const first = Array.isArray(value) ? value[0] : value;
  if (!first) throw new Error('Expected a session cookie.');
  return first.split(';')[0];
}

async function makeApp(config: Partial<BusinessServerConfig> = {}) {
  const database = createBusinessDatabase(':memory:');
  const app = await buildBusinessApp({
    database,
    logger: false,
    config: {
      adminEmail: 'owner@example.com',
      adminPassword: 'AdminPass123!',
      secureCookies: false,
      encryptionSecret: 'test-encryption-secret',
      staticDirectory: 'Z:/missing-canvas-dist',
      customerServiceWechat: 'canvas-support',
      publishedImageSkillsSeedPath: '',
      ...config,
    },
  });
  apps.push(app);
  return { app, database };
}

describe('business API', () => {
  it('downloads authenticated managed image URLs through the server proxy', async () => {
    const imageBytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    const imageServer = createServer((_request, response) => {
      response.writeHead(200, {
        'Content-Type': 'image/png',
        'Content-Length': String(imageBytes.byteLength),
      });
      response.end(imageBytes);
    });
    upstreamServers.push(imageServer);
    await new Promise<void>((resolve) => imageServer.listen(0, '127.0.0.1', resolve));
    const address = imageServer.address();
    if (!address || typeof address === 'string') throw new Error('Mock image server did not bind to a port.');

    const { app } = await makeApp({ localAutoLoginEnabled: true });
    const session = await app.inject({
      method: 'POST',
      url: '/api/auth/local-session',
      headers: { origin: 'http://127.0.0.1:5175' },
    });
    const remoteUrl = `http://127.0.0.1:${address.port}/generated.png?signature=temporary`;
    const response = await app.inject({
      method: 'GET',
      url: `/api/managed/image-proxy?url=${encodeURIComponent(remoteUrl)}`,
      headers: { cookie: cookieFrom(session) },
    });

    expect(response.statusCode, response.body).toBe(200);
    expect(response.headers['content-type']).toContain('image/png');
    expect(response.rawPayload).toEqual(imageBytes);
  }, 15_000);

  it('creates an administrator session automatically for the local workspace only', async () => {
    const { app } = await makeApp({ localAutoLoginEnabled: true });
    const localSession = await app.inject({
      method: 'POST',
      url: '/api/auth/local-session',
      headers: { origin: 'http://127.0.0.1:5175' },
    });
    expect(localSession.statusCode).toBe(200);
    expect(localSession.json().user).toMatchObject({
      email: 'owner@example.com',
      role: 'admin',
    });

    const me = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie: cookieFrom(localSession) },
    });
    expect(me.statusCode).toBe(200);
    expect(me.json().user.role).toBe('admin');
  });

  it('charges administrator points while preserving local workspace access', async () => {
    const { app } = await makeApp({ localAutoLoginEnabled: true });
    const localSession = await app.inject({
      method: 'POST',
      url: '/api/auth/local-session',
      headers: { origin: 'http://127.0.0.1:5175' },
    });
    const cookie = cookieFrom(localSession);

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const usage = await app.inject({
        method: 'POST',
        url: '/api/usage/skill-tasks/consume',
        headers: { cookie },
        payload: {
          taskType: 'image-skill-assistant',
          referenceKey: 'admin-simulation:assistant:1',
        },
      });
      expect(usage.statusCode).toBe(200);
      expect(usage.json()).toMatchObject({ balance: 495, chargedPoints: 5 });
    }

    const summary = await app.inject({
      method: 'GET',
      url: '/api/account/summary',
      headers: { cookie },
    });
    expect(summary.json().aiPoints.wallet.balance).toBe(495);
  });

  it('does not expose local automatic sign-in when it is disabled', async () => {
    const { app } = await makeApp({ localAutoLoginEnabled: false });
    const response = await app.inject({ method: 'POST', url: '/api/auth/local-session' });
    expect(response.statusCode).toBe(404);
  });

  it('keeps administrator personal relays private and supports capability routing', async () => {
    const { app } = await makeApp();
    const adminLogin = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'owner@example.com', password: 'AdminPass123!' },
    });
    const adminCookie = cookieFrom(adminLogin);
    const created = await app.inject({
      method: 'POST',
      url: '/api/admin/ai/personal-providers',
      headers: { cookie: adminCookie },
      payload: {
        name: '管理员图片中转',
        baseUrl: 'http://127.0.0.1:9876/v1',
        apiKey: 'secret-admin-key',
        capabilities: ['image'],
      },
    });
    expect(created.statusCode).toBe(201);
    expect(created.json().provider).not.toHaveProperty('encrypted_api_key');
    expect(created.json().provider.has_api_key).toBe(1);
    const providerId = created.json().provider.id as string;

    const routed = await app.inject({
      method: 'PATCH',
      url: '/api/admin/ai/personal-routes/image',
      headers: { cookie: adminCookie },
      payload: { providerId, upstreamModelId: 'relay-image-pro' },
    });
    expect(routed.statusCode).toBe(200);
    expect(routed.json().routes).toContainEqual(expect.objectContaining({
      capability: 'image', provider_scope: 'admin', provider_id: providerId,
    }));

    const manualModel = await app.inject({
      method: 'POST',
      url: `/api/admin/ai/personal-providers/${providerId}/models`,
      headers: { cookie: adminCookie },
      payload: { modelId: 'relay-image-pro', displayName: 'Relay Image Pro', capabilities: ['image'] },
    });
    expect(manualModel.statusCode).toBe(201);
    const binding = await app.inject({
      method: 'PATCH',
      url: '/api/admin/ai/personal-model-bindings/model-gpt-image-2',
      headers: { cookie: adminCookie },
      payload: { providerId, upstreamModelId: 'relay-image-pro', requestProtocol: 'openai-images' },
    });
    expect(binding.statusCode).toBe(200);

    const config = await app.inject({ method: 'GET', url: '/api/admin/ai/config', headers: { cookie: adminCookie } });
    expect(config.statusCode).toBe(200);
    expect(config.json().personal.providers).toHaveLength(1);
    expect(config.json().personal.routes).toContainEqual(expect.objectContaining({ capability: 'image', provider_id: providerId }));
    expect(config.json().personal.models).toContainEqual(expect.objectContaining({ model_id: 'relay-image-pro', provider_id: providerId }));
    expect(config.json().personal.bindings).toContainEqual(expect.objectContaining({
      catalog_model_id: 'model-gpt-image-2',
      provider_scope: 'admin',
      upstream_model_id: 'relay-image-pro',
      request_protocol: 'openai-images',
    }));

    const catalog = await app.inject({ method: 'GET', url: '/api/ai/catalog', headers: { cookie: adminCookie } });
    expect(catalog.statusCode).toBe(200);
    expect(catalog.json().runtime.image).toMatchObject({
      source: 'admin-personal',
      catalog_model_id: 'model-gpt-image-2',
      catalog_model_key: 'gpt-image-2',
      model_id: 'relay-image-pro',
      upstream_model_id: 'relay-image-pro',
      request_protocol: 'openai-images',
    });
    expect(catalog.json().runtime.models).toContainEqual(expect.objectContaining({
      catalog_model_id: 'model-gpt-image-2',
      model_id: 'gpt-image-2',
      provider_name: '管理员图片中转',
      upstream_model_id: 'relay-image-pro',
      route_source: 'binding',
      request_protocol: 'openai-images',
    }));

    const customer = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { email: 'personal-relay-customer@example.com', password: 'CustomerPass123!' },
    });
    const customerResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/ai/config',
      headers: { cookie: cookieFrom(customer) },
    });
    expect(customerResponse.statusCode).toBe(403);
  }, 30_000);

  it('selects platform shared providers in routes and model bindings', async () => {
    let upstreamModel = '';
    const upstream = createServer((request, response) => {
      let body = '';
      request.setEncoding('utf8');
      request.on('data', (chunk) => { body += chunk; });
      request.on('end', () => {
        upstreamModel = String((JSON.parse(body) as { model?: string }).model ?? '');
        response.writeHead(200, { 'Content-Type': 'application/json' });
        response.end(JSON.stringify({ choices: [{ message: { content: 'shared route ok' } }] }));
      });
    });
    upstreamServers.push(upstream);
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    const address = upstream.address();
    if (!address || typeof address === 'string') throw new Error('Mock shared provider did not bind to a port.');

    const { app } = await makeApp();
    const adminLogin = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'owner@example.com', password: 'AdminPass123!' },
    });
    const adminCookie = cookieFrom(adminLogin);
    const sharedProviderResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/ai/providers',
      headers: { cookie: adminCookie },
      payload: {
        name: '平台共享文字服务商',
        baseUrl: `http://127.0.0.1:${address.port}/v1`,
        apiKey: 'shared-provider-key',
        capabilities: ['text'],
        enabled: true,
      },
    });
    expect(sharedProviderResponse.statusCode, sharedProviderResponse.body).toBe(201);
    const sharedProviderId = sharedProviderResponse.json().provider.id as string;
    const adminProviderResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/ai/personal-providers',
      headers: { cookie: adminCookie },
      payload: {
        name: '管理员备用文字中转',
        baseUrl: `http://127.0.0.1:${address.port}/v1`,
        apiKey: 'admin-backup-key',
        capabilities: ['text'],
        enabled: true,
      },
    });
    const adminProviderId = adminProviderResponse.json().provider.id as string;
    const enabledModel = await app.inject({
      method: 'PATCH',
      url: '/api/admin/ai/models/model-platform-text',
      headers: { cookie: adminCookie },
      payload: { retailPriceFen: 5, pointsCost: 5, enabled: true },
    });
    expect(enabledModel.statusCode, enabledModel.body).toBe(200);

    const routed = await app.inject({
      method: 'PATCH',
      url: '/api/admin/ai/personal-routes/text',
      headers: { cookie: adminCookie },
      payload: {
        providerScope: 'shared',
        providerId: sharedProviderId,
        upstreamModelId: 'shared-text-v2',
        backupProviderScope: 'admin',
        backupProviderId: adminProviderId,
        backupUpstreamModelId: 'admin-text-backup',
      },
    });
    expect(routed.statusCode, routed.body).toBe(200);
    expect(routed.json().routes).toContainEqual(expect.objectContaining({
      capability: 'text',
      provider_scope: 'shared',
      provider_id: sharedProviderId,
      provider_name: '平台共享文字服务商',
      backup_provider_scope: 'admin',
      backup_provider_id: adminProviderId,
      backup_provider_name: '管理员备用文字中转',
    }));

    const generated = await app.inject({
      method: 'POST',
      url: '/api/managed/v1/chat/completions',
      headers: { cookie: adminCookie, 'x-canvas-request-id': 'shared-route:test:1' },
      payload: {
        model: 'platform-text-default',
        messages: [{ role: 'user', content: 'test shared route' }],
      },
    });
    expect(generated.statusCode, generated.body).toBe(200);
    expect(generated.json()).toEqual({ choices: [{ message: { content: 'shared route ok' } }] });
    expect(upstreamModel).toBe('shared-text-v2');
    expect(generated.headers['x-ai-relay-role']).toBe('primary');

    const binding = await app.inject({
      method: 'PATCH',
      url: '/api/admin/ai/personal-model-bindings/model-platform-text',
      headers: { cookie: adminCookie },
      payload: {
        providerScope: 'shared',
        providerId: sharedProviderId,
        upstreamModelId: 'shared-text-binding',
        backupProviderScope: 'admin',
        backupProviderId: adminProviderId,
        backupUpstreamModelId: 'admin-text-backup',
      },
    });
    expect(binding.statusCode, binding.body).toBe(200);
    expect(binding.json().bindings).toContainEqual(expect.objectContaining({
      catalog_model_id: 'model-platform-text',
      provider_scope: 'shared',
      provider_id: sharedProviderId,
      backup_provider_scope: 'admin',
      backup_provider_id: adminProviderId,
    }));

    const config = await app.inject({
      method: 'GET',
      url: '/api/admin/ai/config',
      headers: { cookie: adminCookie },
    });
    expect(config.json().providers).toContainEqual(expect.objectContaining({
      id: sharedProviderId,
      name: '平台共享文字服务商',
    }));
    expect(config.json().personal.bindings).toContainEqual(expect.objectContaining({
      catalog_model_id: 'model-platform-text',
      provider_scope: 'shared',
      provider_name: '平台共享文字服务商',
      backup_provider_scope: 'admin',
      backup_provider_name: '管理员备用文字中转',
    }));
  }, 30_000);

  it('syncs published image skills to the website catalog', async () => {
    const seedDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-skill-seed-'));
    temporaryDirectories.push(seedDirectory);
    const seedPath = path.join(seedDirectory, 'published-image-skills.json');
    const { app } = await makeApp({ publishedImageSkillsSeedPath: seedPath });
    const adminLogin = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'owner@example.com', password: 'AdminPass123!' },
    });
    const adminCookie = cookieFrom(adminLogin);
    const skill = {
      id: 'website-sync-skill',
      version: 1,
      title: '网站同步 Skill',
      shortTitle: '网站同步',
      description: '验证 Skill 可以同步到网站目录。',
      category: 'creative',
      categoryLabel: '创意',
      icon: 'creative',
      instruction: '生成规则必须足够完整，保证服务端可以保存并返回给客户工作台使用。',
      briefLabel: '画面要求',
      briefPlaceholder: '填写本次任务的画面要求。',
      defaultPlatform: 'xiaohongshu',
      defaultStylePreset: 'none',
      defaultAspectRatio: '1:1',
      defaultImageSize: '2K',
      defaultCount: 1,
      defaultOutput: 'image',
      referenceRecommended: true,
      coverImageDataUrl: 'data:image/png;base64,AAAA',
    };

    const blocked = await app.inject({
      method: 'PUT',
      url: `/api/admin/image-skills/${skill.id}`,
      payload: { skill },
    });
    expect(blocked.statusCode).toBe(401);

    const created = await app.inject({
      method: 'PUT',
      url: `/api/admin/image-skills/${skill.id}`,
      headers: { cookie: adminCookie },
      payload: { skill },
    });
    expect(created.statusCode).toBe(200);
    expect(created.json().skill).toMatchObject({ id: skill.id, version: 1, active: true });

    const adminCatalog = await app.inject({
      method: 'GET',
      url: '/api/admin/image-skills',
      headers: { cookie: adminCookie },
    });
    expect(adminCatalog.statusCode).toBe(200);
    expect(adminCatalog.json().skills).toContainEqual(expect.objectContaining({
      id: skill.id,
      definition: expect.objectContaining({
        id: skill.id,
        title: skill.title,
        coverImageDataUrl: skill.coverImageDataUrl,
      }),
    }));

    const publicCatalog = await app.inject({ method: 'GET', url: '/api/operations/image-skills' });
    expect(publicCatalog.statusCode).toBe(200);
    expect(publicCatalog.json().skills).toContainEqual(expect.objectContaining({
      id: skill.id,
      title: skill.title,
      version: 1,
    }));

    const updated = await app.inject({
      method: 'PUT',
      url: `/api/admin/image-skills/${skill.id}`,
      headers: { cookie: adminCookie },
      payload: { skill: { ...skill, version: 2, title: '网站同步 Skill v2' } },
    });
    expect(updated.statusCode).toBe(200);

    const nextCatalog = await app.inject({ method: 'GET', url: '/api/operations/image-skills' });
    const matching = nextCatalog.json().skills.filter((item: { id?: string }) => item.id === skill.id);
    expect(matching).toHaveLength(1);
    expect(matching[0]).toMatchObject({ title: '网站同步 Skill v2', version: 2 });

    const seedPayload = JSON.parse(fs.readFileSync(seedPath, 'utf8')) as {
      schema?: string;
      skills?: Array<{ active?: boolean; definition?: { id?: string; title?: string; version?: number } }>;
    };
    expect(seedPayload.schema).toBe('canvas-published-image-skills-seed');
    expect(seedPayload.skills).toContainEqual(expect.objectContaining({
      active: true,
      definition: expect.objectContaining({
        id: skill.id,
        title: '网站同步 Skill v2',
        version: 2,
      }),
    }));

    const removed = await app.inject({
      method: 'DELETE',
      url: `/api/admin/image-skills/${skill.id}`,
      headers: { cookie: adminCookie },
    });
    expect(removed.statusCode).toBe(200);
    const seedAfterDelete = JSON.parse(fs.readFileSync(seedPath, 'utf8')) as {
      skills?: Array<{ active?: boolean; definition?: { id?: string } }>;
    };
    expect(seedAfterDelete.skills?.find((item) => item.definition?.id === skill.id)?.active).toBe(false);
  });

  it('imports deployable image skill seed into a fresh website database', async () => {
    const seedDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-skill-seed-'));
    temporaryDirectories.push(seedDirectory);
    const seedPath = path.join(seedDirectory, 'published-image-skills.json');
    const skill = {
      id: 'seeded-website-skill',
      version: 3,
      title: '随部署导入 Skill',
      shortTitle: '部署导入',
      description: '验证云服务器新数据库启动后能读取随部署携带的 Skill。',
      category: 'creative',
      categoryLabel: '创意',
      icon: 'creative',
      instruction: '这条生成规则来自部署包 seed，服务启动时必须导入到网站 Skill 表。',
      briefLabel: '画面要求',
      briefPlaceholder: '填写本次任务的画面要求。',
      defaultPlatform: 'xiaohongshu',
      defaultStylePreset: 'none',
      defaultAspectRatio: '1:1',
      defaultImageSize: '2K',
      defaultCount: 1,
      defaultOutput: 'image',
      referenceRecommended: true,
    };
    fs.writeFileSync(seedPath, JSON.stringify({
      schema: 'canvas-published-image-skills-seed',
      version: 1,
      exportedAt: new Date().toISOString(),
      skills: [
        { active: true, sortOrder: 0, definition: skill },
      ],
    }), 'utf8');

    const { app } = await makeApp({ publishedImageSkillsSeedPath: seedPath });
    const publicCatalog = await app.inject({ method: 'GET', url: '/api/operations/image-skills' });
    expect(publicCatalog.statusCode).toBe(200);
    expect(publicCatalog.json().skills).toContainEqual(expect.objectContaining({
      id: skill.id,
      title: skill.title,
      version: 3,
    }));
  });

  it('separates the managed text billing model from the administrator upstream model', async () => {
    let upstreamModel = '';
    const upstream = createServer((request, response) => {
      let body = '';
      request.setEncoding('utf8');
      request.on('data', (chunk) => { body += chunk; });
      request.on('end', () => {
        upstreamModel = String((JSON.parse(body) as { model?: string }).model ?? '');
        response.writeHead(200, { 'Content-Type': 'application/json' });
        response.end(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }));
      });
    });
    upstreamServers.push(upstream);
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    const address = upstream.address();
    if (!address || typeof address === 'string') throw new Error('Mock relay did not bind to a port.');

    const { app } = await makeApp();
    const adminLogin = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'owner@example.com', password: 'AdminPass123!' },
    });
    const adminCookie = cookieFrom(adminLogin);
    const provider = await app.inject({
      method: 'POST',
      url: '/api/admin/ai/personal-providers',
      headers: { cookie: adminCookie },
      payload: {
        name: '管理员文字中转',
        baseUrl: `http://127.0.0.1:${address.port}/v1`,
        apiKey: 'secret-text-key',
        capabilities: ['text'],
      },
    });
    const providerId = provider.json().provider.id as string;
    const enabledModel = await app.inject({
      method: 'PATCH',
      url: '/api/admin/ai/models/model-platform-text',
      headers: { cookie: adminCookie },
      payload: { displayName: '平台语言模型', retailPriceFen: 5, pointsCost: 5, enabled: true },
    });
    expect(enabledModel.statusCode, enabledModel.body).toBe(200);
    expect(enabledModel.json().model.enabled).toBe(1);
    const binding = await app.inject({
      method: 'PATCH',
      url: '/api/admin/ai/personal-model-bindings/model-platform-text',
      headers: { cookie: adminCookie },
      payload: { providerId, upstreamModelId: 'gpt-5-6' },
    });
    expect(binding.statusCode).toBe(200);

    const catalog = await app.inject({ method: 'GET', url: '/api/ai/catalog', headers: { cookie: adminCookie } });
    expect(catalog.json().runtime.text).toMatchObject({
      source: 'admin-personal',
      catalog_model_id: 'model-platform-text',
      catalog_model_key: 'platform-text-default',
      model_id: 'gpt-5-6',
      upstream_model_id: 'gpt-5-6',
    });

    const generated = await app.inject({
      method: 'POST',
      url: '/api/managed/v1/chat/completions',
      headers: { cookie: adminCookie, 'x-canvas-request-id': 'text:model-separation' },
      payload: {
        model: 'platform-text-default',
        messages: [{ role: 'user', content: 'test' }],
      },
    });
    expect(generated.statusCode).toBe(200);
    expect(generated.headers['x-ai-points-charged']).toBe('5');
    expect(upstreamModel).toBe('gpt-5-6');
    const summary = await app.inject({
      method: 'GET',
      url: '/api/account/summary',
      headers: { cookie: adminCookie },
    });
    expect(summary.json().aiPoints.wallet.balance).toBe(495);
  });

  it('fails over an administrator managed job to the backup relay without a second reservation', async () => {
    let primaryCalls = 0;
    let backupCalls = 0;
    const primary = createServer((_request, response) => {
      primaryCalls += 1;
      response.writeHead(503, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ error: 'primary unavailable' }));
    });
    const backup = createServer((_request, response) => {
      backupCalls += 1;
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ data: [{ b64_json: 'backup-image' }] }));
    });
    upstreamServers.push(primary, backup);
    await Promise.all([
      new Promise<void>((resolve) => primary.listen(0, '127.0.0.1', resolve)),
      new Promise<void>((resolve) => backup.listen(0, '127.0.0.1', resolve)),
    ]);
    const primaryAddress = primary.address();
    const backupAddress = backup.address();
    if (!primaryAddress || typeof primaryAddress === 'string' || !backupAddress || typeof backupAddress === 'string') {
      throw new Error('Mock relays did not bind to ports.');
    }
    const { app, database } = await makeApp();
    const adminLogin = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'owner@example.com', password: 'AdminPass123!' },
    });
    const adminCookie = cookieFrom(adminLogin);
    const createProvider = async (name: string, port: number) => app.inject({
      method: 'POST',
      url: '/api/admin/ai/personal-providers',
      headers: { cookie: adminCookie },
      payload: {
        name,
        baseUrl: `http://127.0.0.1:${port}`,
        apiKey: `relay-${port}-key`,
        capabilities: ['image'],
      },
    });
    const primaryProvider = await createProvider('主图片中转', primaryAddress.port);
    const backupProvider = await createProvider('备用图片中转', backupAddress.port);
    const primaryId = primaryProvider.json().provider.id as string;
    const backupId = backupProvider.json().provider.id as string;
    const route = await app.inject({
      method: 'PATCH',
      url: '/api/admin/ai/personal-routes/image',
      headers: { cookie: adminCookie },
      payload: {
        providerId: primaryId,
        upstreamModelId: 'primary-image',
        backupProviderId: backupId,
        backupUpstreamModelId: 'backup-image',
      },
    });
    expect(route.statusCode).toBe(200);
    const generated = await app.inject({
      method: 'POST',
      url: '/api/managed/v1/images/generations',
      headers: { cookie: adminCookie, 'x-canvas-request-id': 'admin-failover:test:1' },
      payload: { model: 'gpt-image-2', prompt: 'failover' },
    });
    expect(generated.statusCode, generated.body).toBe(200);
    expect(generated.json()).toEqual({ data: [{ b64_json: 'backup-image' }] });
    expect(generated.headers['x-ai-relay-role']).toBe('backup');
    expect(generated.headers['x-ai-points-charged']).toBe('50');
    expect(primaryCalls).toBe(1);
    expect(backupCalls).toBe(1);
    const job = database.prepare(`
      SELECT runtime_provider_id, runtime_model_id, runtime_failover_count, runtime_attempts_json, status
      FROM ai_jobs ORDER BY created_at DESC LIMIT 1
    `).get() as Record<string, unknown>;
    expect(job).toMatchObject({
      runtime_provider_id: backupId,
      runtime_model_id: 'backup-image',
      runtime_failover_count: 1,
      status: 'succeeded',
    });
    expect(String(job.runtime_attempts_json)).toContain('HTTP 503');
    const summary = await app.inject({
      method: 'GET',
      url: '/api/account/summary',
      headers: { cookie: adminCookie },
    });
    expect(summary.json().aiPoints.wallet.balance).toBe(450);
  }, 30_000);

  it('registers a customer and exposes public checkout settings', async () => {
    const { app } = await makeApp();
    const config = await app.inject({ method: 'GET', url: '/api/public/config' });
    expect(config.statusCode).toBe(200);
    expect(config.json()).toMatchObject({
      customerServiceWechat: 'canvas-support',
      checkoutMode: 'manual',
      phoneRegistrationAvailable: false,
    });

    const register = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { email: 'buyer@example.com', password: 'BuyerPass123!' },
    });
    expect(register.statusCode).toBe(200);
    expect(register.json().user.role).toBe('customer');

    const me = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie: cookieFrom(register) },
    });
    expect(me.statusCode).toBe(200);
    expect(me.json().user.email).toBe('buyer@example.com');
  }, 30_000);

  it('confirms a permanent license once and grants 500 non-expiring unified AI points', async () => {
    const { app, database } = await makeApp();
    const permanentProduct = database.prepare(`
      SELECT price_cents, granted_ai_points FROM products WHERE id = 'ops-pro-monthly'
    `).get() as { price_cents: number; granted_ai_points: number };
    expect(permanentProduct).toEqual({ price_cents: 29_900, granted_ai_points: 500 });
    const register = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { email: 'member@example.com', password: 'MemberPass123!' },
    });
    const customerCookie = cookieFrom(register);

    const createOrder = await app.inject({
      method: 'POST',
      url: '/api/orders',
      headers: { cookie: customerCookie },
      payload: { productId: 'ops-pro-monthly' },
    });
    expect(createOrder.statusCode).toBe(201);
    const orderId = createOrder.json().order.id as string;

    const adminLogin = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'owner@example.com', password: 'AdminPass123!' },
    });
    const adminCookie = cookieFrom(adminLogin);

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const confirmation = await app.inject({
        method: 'POST',
        url: `/api/admin/orders/${orderId}/confirm`,
        headers: { cookie: adminCookie },
        payload: { note: 'WeChat payment verified' },
      });
      expect(confirmation.statusCode).toBe(200);
      expect(confirmation.json().order.fulfillment_status).toBe('success');
    }

    const summary = await app.inject({
      method: 'GET',
      url: '/api/account/summary',
      headers: { cookie: customerCookie },
    });
    const data = summary.json();
    expect(data.membership.active).toBe(true);
    expect(data.membership.lifetime).toBe(true);
    expect(data.membership.expiresAt).toBeNull();
    expect(data.membership.skillTaskBalance).toBe(0);
    expect(data.wallet.balance).toBe(500);
    expect(data.aiPoints.lots).toContainEqual(expect.objectContaining({
      source_kind: 'membership',
      balance: 500,
      nearest_expiry: null,
    }));
    expect(database.prepare(`
      SELECT initial_amount, remaining_amount, expires_at
      FROM wallet_lots WHERE order_id = ?
    `).get(orderId)).toEqual({ initial_amount: 500, remaining_amount: 500, expires_at: null });
    expect(data.transactions).toHaveLength(1);

    const duplicateOrder = await app.inject({
      method: 'POST',
      url: '/api/orders',
      headers: { cookie: customerCookie },
      payload: { productId: 'ops-pro-monthly' },
    });
    expect(duplicateOrder.statusCode).toBe(400);
    expect(duplicateOrder.json().error).toContain('永久版已经开通');

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const usage = await app.inject({
        method: 'POST',
        url: '/api/usage/skill-tasks/consume',
        headers: { cookie: customerCookie },
        payload: {
          amount: 1,
          taskType: 'prompt-diagnostic',
          referenceKey: 'prompt-diagnostic:test:001',
        },
      });
      expect(usage.statusCode).toBe(200);
      expect(usage.json()).toMatchObject({ balance: 495, chargedPoints: 5 });
    }

    const afterUsage = await app.inject({
      method: 'GET',
      url: '/api/account/summary',
      headers: { cookie: customerCookie },
    });
    expect(afterUsage.json().membership.skillTaskBalance).toBe(0);
    expect(afterUsage.json().aiPoints.wallet.balance).toBe(495);
  });

  it('rejects phone registration when the capability is disabled', async () => {
    const { app } = await makeApp();
    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/code/request',
      payload: { channel: 'phone', purpose: 'register', target: '138 0000 1234' },
    });

    expect(response.statusCode).toBe(403);
    expect(response.json().error).toBe('Phone registration is not available.');
  });

  it('validates product changes, preserves existing order snapshots, and records before/after audit data', async () => {
    const { app, database } = await makeApp();
    const register = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { email: 'product-buyer@example.com', password: 'BuyerPass123!' },
    });
    const customerCookie = cookieFrom(register);
    const existingOrder = await app.inject({
      method: 'POST',
      url: '/api/orders',
      headers: { cookie: customerCookie },
      payload: { productId: 'ops-pro-monthly' },
    });
    expect(existingOrder.statusCode).toBe(201);
    expect(existingOrder.json().order.amount_cents).toBe(29_900);

    const adminLogin = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'owner@example.com', password: 'AdminPass123!' },
    });
    const adminCookie = cookieFrom(adminLogin);

    const zeroPrice = await app.inject({
      method: 'PATCH',
      url: '/api/admin/products/compute-30',
      headers: { cookie: adminCookie },
      payload: { priceCents: 0 },
    });
    expect(zeroPrice.statusCode).toBe(400);
    expect(zeroPrice.json().error).toContain('价格必须大于');

    const zeroPoints = await app.inject({
      method: 'PATCH',
      url: '/api/admin/products/compute-30',
      headers: { cookie: adminCookie },
      payload: { grantedAiPoints: 0 },
    });
    expect(zeroPoints.statusCode).toBe(400);
    expect(zeroPoints.json().error).toContain('到账积分必须大于');

    const legacyField = await app.inject({
      method: 'PATCH',
      url: '/api/admin/products/ops-pro-monthly',
      headers: { cookie: adminCookie },
      payload: { membershipDays: 30 },
    });
    expect(legacyField.statusCode).toBe(400);
    expect(legacyField.json().error).toContain('不支持修改商品字段');

    const update = await app.inject({
      method: 'PATCH',
      url: '/api/admin/products/ops-pro-monthly',
      headers: { cookie: adminCookie },
      payload: { priceCents: 32_900, grantedAiPoints: 700 },
    });
    expect(update.statusCode).toBe(200);
    expect(update.json().product).toMatchObject({
      id: 'ops-pro-monthly',
      priceCents: 32_900,
      membershipDays: 0,
      grantedAiPoints: 700,
    });

    const orders = await app.inject({
      method: 'GET',
      url: '/api/admin/orders',
      headers: { cookie: adminCookie },
    });
    const originalOrder = orders.json().orders.find((order: { id: string }) => order.id === existingOrder.json().order.id);
    expect(originalOrder.amount_cents).toBe(29_900);
    expect(originalOrder).toMatchObject({
      product_name: '运营 Skill Pro 永久版',
      product_kind: 'membership',
      granted_ai_points_snapshot: 500,
      refund_policy_version: 'points-v1',
      checkout_channel: 'manual-transfer',
    });

    const searchedOrders = await app.inject({
      method: 'GET',
      url: `/api/admin/orders?orderNo=${encodeURIComponent(originalOrder.order_no)}`,
      headers: { cookie: adminCookie },
    });
    expect(searchedOrders.statusCode).toBe(200);
    expect(searchedOrders.json().orders).toHaveLength(1);
    expect(searchedOrders.json().orders[0]).toMatchObject({
      id: originalOrder.id,
      order_no: originalOrder.order_no,
    });

    const missingOrders = await app.inject({
      method: 'GET',
      url: '/api/admin/orders?orderNo=ORD-NOT-FOUND',
      headers: { cookie: adminCookie },
    });
    expect(missingOrders.statusCode).toBe(200);
    expect(missingOrders.json().orders).toHaveLength(0);

    database.prepare(`UPDATE orders SET checkout_channel = 'wechat-native' WHERE id = ?`)
      .run(existingOrder.json().order.id);
    const blockedManualConfirmation = await app.inject({
      method: 'POST',
      url: `/api/admin/orders/${existingOrder.json().order.id}/confirm`,
      headers: { cookie: adminCookie },
      payload: { note: 'must be rejected' },
    });
    expect(blockedManualConfirmation.statusCode).toBe(400);
    expect(blockedManualConfirmation.json().error).toContain('只能由支付平台回调');
    database.prepare(`UPDATE orders SET checkout_channel = 'manual-transfer' WHERE id = ?`)
      .run(existingOrder.json().order.id);
    const confirmation = await app.inject({
      method: 'POST',
      url: `/api/admin/orders/${existingOrder.json().order.id}/confirm`,
      headers: { cookie: adminCookie },
      payload: { note: 'manual transfer verified' },
    });
    expect(confirmation.statusCode).toBe(200);
    const customerSummary = await app.inject({
      method: 'GET',
      url: '/api/account/summary',
      headers: { cookie: customerCookie },
    });
    expect(customerSummary.json().aiPoints.wallet.balance).toBe(500);

    const audit = await app.inject({
      method: 'GET',
      url: '/api/admin/products/audit',
      headers: { cookie: adminCookie },
    });
    expect(audit.statusCode).toBe(200);
    expect(audit.json().audits[0]).toMatchObject({
      product_id: 'ops-pro-monthly',
      actor_email: 'owner@example.com',
      before: { priceCents: 29_900, grantedAiPoints: 500 },
      after: { priceCents: 32_900, grantedAiPoints: 700 },
    });
  });

  it('rejects private-network URLs for platform-managed providers', async () => {
    const { app } = await makeApp();
    const admin = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'owner@example.com', password: 'AdminPass123!' },
    });
    const response = await app.inject({
      method: 'PATCH',
      url: '/api/admin/ai/providers/platform-managed',
      headers: { cookie: cookieFrom(admin) },
      payload: { baseUrl: 'https://169.254.169.254/latest' },
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().error).toContain('内部或保留网络');
  });

  it('fully refreshes shared provider models without overwriting pricing for models that remain', async () => {
    let upstreamAuthorization = '';
    let upstreamModels = [
      { id: 'agent5-gpt-image', name: 'Agent 5 GPT Image' },
      { id: 'agent5-veo31', name: 'Agent 5 Veo 31' },
      { id: 'agent5-tts', name: 'Agent 5 TTS' },
    ];
    const upstream = createServer((request, response) => {
      upstreamAuthorization = request.headers.authorization ?? '';
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ data: upstreamModels }));
    });
    upstreamServers.push(upstream);
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    const address = upstream.address();
    if (!address || typeof address === 'string') throw new Error('Mock relay did not bind to a port.');

    const { app, database } = await makeApp();
    const admin = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'owner@example.com', password: 'AdminPass123!' },
    });
    const adminCookie = cookieFrom(admin);
    const created = await app.inject({
      method: 'POST',
      url: '/api/admin/ai/providers',
      headers: { cookie: adminCookie },
      payload: {
        name: '同步模型中转',
        baseUrl: `http://127.0.0.1:${address.port}/v1`,
        apiKey: 'shared-sync-secret',
        capabilities: ['text', 'image', 'video'],
      },
    });
    expect(created.statusCode, created.body).toBe(201);
    const providerId = created.json().provider.id as string;

    const synced = await app.inject({
      method: 'POST',
      url: `/api/admin/ai/providers/${providerId}/models/sync`,
      headers: { cookie: adminCookie },
    });
    expect(synced.statusCode, synced.body).toBe(200);
    expect(upstreamAuthorization).toBe('Bearer shared-sync-secret');
    expect(synced.json().models).toContainEqual(expect.objectContaining({
      provider_id: providerId,
      model_id: 'agent5-gpt-image',
      capability: 'image',
      endpoint_path: 'images/generations',
      billing_unit: 'image',
      retail_price_fen: 0,
      points_cost: 0,
      enabled: 0,
    }));
    expect(synced.json().models).toContainEqual(expect.objectContaining({
      provider_id: providerId,
      model_id: 'agent5-veo31',
      capability: 'video',
      endpoint_path: 'videos/generations',
      billing_unit: 'second',
      enabled: 0,
    }));

    const imageModel = synced.json().models.find((model: { model_id: string }) => model.model_id === 'agent5-gpt-image') as { id: string } | undefined;
    if (!imageModel) throw new Error('Expected synced image model.');
    const priced = await app.inject({
      method: 'PATCH',
      url: `/api/admin/ai/models/${imageModel.id}`,
      headers: { cookie: adminCookie },
      payload: {
        displayName: '已定价图片模型',
        retailPriceFen: 8800,
        pointsCost: 88,
        enabled: true,
      },
    });
    expect(priced.statusCode, priced.body).toBe(200);

    const videoModel = synced.json().models.find((model: { model_id: string }) => model.model_id === 'agent5-veo31') as { id: string } | undefined;
    const obsoleteModel = synced.json().models.find((model: { model_id: string }) => model.model_id === 'agent5-tts') as { id: string } | undefined;
    if (!videoModel || !obsoleteModel) throw new Error('Expected stale models to be present before refresh.');
    const owner = database.prepare(`SELECT id FROM users WHERE email = 'owner@example.com'`).get() as { id: string };
    const timestamp = new Date().toISOString();
    database.prepare(`
      INSERT INTO ai_jobs (id, user_id, model_id, reference_key, status, created_at, updated_at)
      VALUES ('historic-video-job', ?, ?, 'historic-video-job', 'succeeded', ?, ?)
    `).run(owner.id, videoModel.id, timestamp, timestamp);
    upstreamModels = [{ id: 'agent5-gpt-image', name: 'Agent 5 GPT Image' }];

    const syncedAgain = await app.inject({
      method: 'POST',
      url: `/api/admin/ai/providers/${providerId}/models/sync`,
      headers: { cookie: adminCookie },
    });
    expect(syncedAgain.statusCode, syncedAgain.body).toBe(200);
    expect(syncedAgain.json().models).toHaveLength(1);
    expect(syncedAgain.json().models.some((model: { model_id: string }) => model.model_id === 'agent5-veo31')).toBe(false);
    expect(syncedAgain.json().models.some((model: { model_id: string }) => model.model_id === 'agent5-tts')).toBe(false);
    const afterSync = syncedAgain.json().models.find((model: { id: string }) => model.id === imageModel.id);
    expect(afterSync).toMatchObject({
      display_name: '已定价图片模型',
      retail_price_fen: 8800,
      points_cost: 88,
      enabled: 1,
    });
    expect(database.prepare(`SELECT catalog_visible, enabled FROM ai_models WHERE id = ?`).get(videoModel.id))
      .toEqual({ catalog_visible: 0, enabled: 0 });
    expect(database.prepare(`SELECT COUNT(*) AS count FROM ai_models WHERE id = ?`).get(obsoleteModel.id))
      .toEqual({ count: 0 });
  });

  it('uses the shared platform provider for managed generation after a points top-up', async () => {
    let upstreamAuthorization = '';
    let upstreamPath = '';
    const upstream = createServer((request, response) => {
      upstreamAuthorization = request.headers.authorization ?? '';
      upstreamPath = request.url ?? '';
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ data: [{ b64_json: 'test-image' }] }));
    });
    upstreamServers.push(upstream);
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    const address = upstream.address();
    if (!address || typeof address === 'string') throw new Error('Mock relay did not bind to a port.');
    const { app } = await makeApp({ relayBaseUrl: `http://127.0.0.1:${address.port}` });
    const register = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { email: 'compute@example.com', password: 'ComputePass123!' },
    });
    const customerCookie = cookieFrom(register);
    const order = await app.inject({
      method: 'POST',
      url: '/api/orders',
      headers: { cookie: customerCookie },
      payload: { productId: 'compute-100' },
    });

    const adminLogin = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'owner@example.com', password: 'AdminPass123!' },
    });
    const adminCookie = cookieFrom(adminLogin);
    const configuredProvider = await app.inject({
      method: 'PATCH',
      url: '/api/admin/ai/providers/platform-managed',
      headers: { cookie: adminCookie },
      payload: { apiKey: 'shared-platform-secret', enabled: true },
    });
    expect(configuredProvider.statusCode).toBe(200);
    await app.inject({
      method: 'POST',
      url: `/api/admin/orders/${order.json().order.id}/confirm`,
      headers: { cookie: adminCookie },
    });

    const membershipOrder = await app.inject({
      method: 'POST',
      url: '/api/orders',
      headers: { cookie: customerCookie },
      payload: { productId: 'ops-pro-monthly' },
    });
    await app.inject({
      method: 'POST',
      url: `/api/admin/orders/${membershipOrder.json().order.id}/confirm`,
      headers: { cookie: adminCookie },
    });

    const summary = await app.inject({
      method: 'GET',
      url: '/api/account/summary',
      headers: { cookie: customerCookie },
    });
    expect(summary.json().wallet.balance).toBe(10500);
    expect(summary.json()).not.toHaveProperty('relay');

    const generated = await app.inject({
      method: 'POST',
      url: '/api/managed/v1/images/generations',
      headers: { cookie: customerCookie },
      payload: { model: 'gpt-image-2', prompt: 'test prompt' },
    });
    expect(generated.statusCode).toBe(200);
    expect(generated.json()).toEqual({ data: [{ b64_json: 'test-image' }] });
    expect(generated.headers['x-ai-points-charged']).toBe('50');
    expect(upstreamAuthorization).toBe('Bearer shared-platform-secret');
    expect(upstreamPath).toBe('/v1/images/generations');

    const afterGeneration = await app.inject({
      method: 'GET',
      url: '/api/account/summary',
      headers: { cookie: customerCookie },
    });
    expect(afterGeneration.json().aiPoints.wallet.balance).toBe(10450);
    expect(afterGeneration.json().aiPoints.jobs[0]).toMatchObject({
      status: 'succeeded',
      charged_points: 50,
    });
  });

  it('routes Nano Banana chat image requests through the enabled image pricing row', async () => {
    let upstreamPath = '';
    let upstreamModel = '';
    let upstreamBody = '';
    const upstream = createServer((request, response) => {
      upstreamPath = request.url ?? '';
      let body = '';
      request.setEncoding('utf8');
      request.on('data', (chunk) => { body += chunk; });
      request.on('end', () => {
        upstreamBody = body;
        upstreamModel = String((JSON.parse(body) as { model?: string }).model ?? '');
        response.writeHead(200, { 'Content-Type': 'application/json' });
        response.write(JSON.stringify({ choices: [{ message: { content: [{ type: 'image_url', image_url: { url: 'https://cdn.example.test/generated.png' } }] } }] }));
        setTimeout(() => response.end(), 1_500).unref();
      });
    });
    upstreamServers.push(upstream);
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    const address = upstream.address();
    if (!address || typeof address === 'string') throw new Error('Mock relay did not bind to a port.');

    const { app } = await makeApp({
      relayBaseUrl: `http://127.0.0.1:${address.port}`,
      localAutoLoginEnabled: true,
    });
    const session = await app.inject({
      method: 'POST',
      url: '/api/auth/local-session',
      headers: { origin: 'http://127.0.0.1:5175' },
    });
    const cookie = cookieFrom(session);
    const configuredProvider = await app.inject({
      method: 'PATCH',
      url: '/api/admin/ai/providers/platform-managed',
      headers: { cookie },
      payload: { apiKey: 'shared-platform-secret', enabled: true },
    });
    expect(configuredProvider.statusCode).toBe(200);
    const enabledModel = await app.inject({
      method: 'PATCH',
      url: '/api/admin/ai/models/model-nanobanana2',
      headers: { cookie },
      payload: { enabled: true },
    });
    expect(enabledModel.statusCode).toBe(200);

    const startedAt = Date.now();
    const generated = await app.inject({
      method: 'POST',
      url: '/api/managed/v1/chat/completions',
      headers: { cookie, 'x-canvas-request-id': 'image:nanobanana2:chat' },
      payload: {
        model: 'nanobanana2',
        messages: [{
          role: 'user',
          content: [
            { type: 'text', text: 'Create an image.' },
            { type: 'image_url', image_url: { url: 'data:image/png;base64,dGVzdA==' } },
          ],
        }],
        stream: false,
      },
    });

    expect(generated.statusCode, generated.body).toBe(200);
    expect(Date.now() - startedAt).toBeLessThan(1_000);
    expect(generated.headers['x-ai-upstream-response-recovered']).toBe('1');
    expect(generated.headers['x-ai-points-charged']).toBe('30');
    expect(upstreamPath).toBe('/v1/chat/completions');
    expect(upstreamModel).toBe('nanobanana2');
  });

  it('corrects a stale Nano Banana Images/Edit request using an openai-chat binding', async () => {
    let upstreamPath = '';
    let upstreamBody = '';
    const upstream = createServer((request, response) => {
      upstreamPath = request.url ?? '';
      request.setEncoding('utf8');
      request.on('data', (chunk) => { upstreamBody += chunk; });
      request.on('end', () => {
        response.writeHead(200, { 'Content-Type': 'application/json' });
        response.write(JSON.stringify({
          choices: [{ message: { content: '![generated](https://cdn.example.test/nano.png)' } }],
        }));
        setTimeout(() => response.end(), 1_500).unref();
      });
    });
    upstreamServers.push(upstream);
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    const address = upstream.address();
    if (!address || typeof address === 'string') throw new Error('Mock relay did not bind to a port.');

    const { app } = await makeApp();
    const adminLogin = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'owner@example.com', password: 'AdminPass123!' },
    });
    const adminCookie = cookieFrom(adminLogin);
    const provider = await app.inject({
      method: 'POST',
      url: '/api/admin/ai/personal-providers',
      headers: { cookie: adminCookie },
      payload: {
        name: 'YMan Gemini 测试中转',
        baseUrl: `http://127.0.0.1:${address.port}/v1`,
        apiKey: 'nano-secret',
        capabilities: ['image'],
      },
    });
    expect(provider.statusCode).toBe(201);
    const providerId = provider.json().provider.id as string;
    const binding = await app.inject({
      method: 'PATCH',
      url: '/api/admin/ai/personal-model-bindings/model-nanobanana2',
      headers: { cookie: adminCookie },
      payload: {
        providerId,
        upstreamModelId: 'gemini-3.1-flash-image',
        requestProtocol: 'openai-chat',
      },
    });
    expect(binding.statusCode).toBe(200);
    const enabledModel = await app.inject({
      method: 'PATCH',
      url: '/api/admin/ai/models/model-nanobanana2',
      headers: { cookie: adminCookie },
      payload: { enabled: true },
    });
    expect(enabledModel.statusCode, enabledModel.body).toBe(200);
    expect(enabledModel.json().model.enabled).toBe(1);

    const startedAt = Date.now();
    const generated = await app.inject({
      method: 'POST',
      url: '/api/managed/v1/images/edits',
      headers: { cookie: adminCookie, 'x-canvas-request-id': 'image:nanobanana2:bound-edit' },
      payload: {
        model: 'nanobanana2',
        prompt: 'Create an image using the reference.',
        image: 'data:image/png;base64,dGVzdA==',
      },
    });

    expect(generated.statusCode, generated.body).toBe(200);
    expect(Date.now() - startedAt).toBeLessThan(1_000);
    expect(generated.headers['x-ai-upstream-response-recovered']).toBe('1');
    expect(generated.headers['x-ai-image-protocol-corrected']).toBe('openai-chat');
    expect(generated.json()).toMatchObject({ data: [{ url: 'https://cdn.example.test/nano.png' }] });
    expect(upstreamPath).toBe('/v1/chat/completions');
    expect(upstreamBody).toContain('"model":"gemini-3.1-flash-image"');
    expect(upstreamBody).toContain('"type":"image_url"');
    expect(upstreamBody).toContain('data:image/png;base64,dGVzdA==');
  });

  it('processes an automatic payment event idempotently', async () => {
    const { app, database } = await makeApp();
    const register = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { email: 'autopay@example.com', password: 'AutoPay123!' },
    });
    const customerCookie = cookieFrom(register);
    const order = await app.inject({
      method: 'POST',
      url: '/api/orders',
      headers: { cookie: customerCookie },
      payload: { productId: 'ops-pro-monthly' },
    });
    const adminLogin = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'owner@example.com', password: 'AdminPass123!' },
    });
    const adminCookie = cookieFrom(adminLogin);

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const payment = await app.inject({
        method: 'POST',
        url: `/api/admin/orders/${order.json().order.id}/simulate-payment`,
        headers: { cookie: adminCookie },
      });
      expect(payment.statusCode).toBe(200);
      expect(payment.json().order.payment_channel).toBe('mock');
    }

    const summary = await app.inject({
      method: 'GET',
      url: '/api/account/summary',
      headers: { cookie: customerCookie },
    });
    expect(summary.json().aiPoints.wallet.balance).toBe(500);
    expect((database.prepare('SELECT COUNT(*) AS count FROM payment_transactions').get() as { count: number }).count).toBe(1);
    expect((database.prepare('SELECT COUNT(*) AS count FROM wallet_lots').get() as { count: number }).count).toBe(1);
  });

  it('uses the encrypted platform key and refunds points when the upstream fails', async () => {
    let upstreamAuthorization = '';
    let shouldFail = false;
    const upstream = createServer((request, response) => {
      upstreamAuthorization = request.headers.authorization ?? '';
      response.writeHead(shouldFail ? 502 : 200, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify(shouldFail ? { error: 'upstream failed' } : { data: [{ url: 'https://relay.example/generated.png' }] }));
    });
    upstreamServers.push(upstream);
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    const address = upstream.address();
    if (!address || typeof address === 'string') throw new Error('Mock relay did not bind to a port.');
    const { app } = await makeApp({ relayBaseUrl: `http://127.0.0.1:${address.port}` });
    const register = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { email: 'platform-key@example.com', password: 'Platform123!' },
    });
    const customerCookie = cookieFrom(register);
    const adminLogin = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'owner@example.com', password: 'AdminPass123!' },
    });
    const adminCookie = cookieFrom(adminLogin);
    await app.inject({
      method: 'PATCH',
      url: '/api/admin/ai/providers/platform-managed',
      headers: { cookie: adminCookie },
      payload: { apiKey: 'shared-platform-secret', enabled: true },
    });
    const connection = await app.inject({
      method: 'POST',
      url: '/api/admin/ai/providers/platform-managed/test',
      headers: { cookie: adminCookie },
    });
    expect(connection.statusCode).toBe(200);
    const videoModel = await app.inject({
      method: 'POST',
      url: '/api/admin/ai/models',
      headers: { cookie: adminCookie },
      payload: {
        displayName: 'Test Video',
        modelId: 'test-video-v1',
        capability: 'video',
        endpointPath: 'videos/generations',
        billingUnit: 'second',
        upstreamCostMicros: 150000,
        retailPriceFen: 30,
        pointsCost: 30,
      },
    });
    expect(videoModel.statusCode).toBe(201);
    expect(videoModel.json().model).toMatchObject({ model_id: 'test-video-v1', points_cost: 30 });
    const membership = await app.inject({
      method: 'POST',
      url: '/api/orders',
      headers: { cookie: customerCookie },
      payload: { productId: 'ops-pro-monthly' },
    });
    await app.inject({
      method: 'POST',
      url: `/api/admin/orders/${membership.json().order.id}/simulate-payment`,
      headers: { cookie: adminCookie },
    });

    const success = await app.inject({
      method: 'POST',
      url: '/api/managed/v1/images/generations',
      headers: { cookie: customerCookie, 'x-canvas-request-id': 'image:shared:success' },
      payload: { model: 'gpt-image-2', prompt: 'test' },
    });
    expect(success.statusCode).toBe(200);
    expect(upstreamAuthorization).toBe('Bearer shared-platform-secret');

    shouldFail = true;
    const failure = await app.inject({
      method: 'POST',
      url: '/api/managed/v1/images/generations',
      headers: { cookie: customerCookie, 'x-canvas-request-id': 'image:shared:failure' },
      payload: { model: 'gpt-image-2', prompt: 'test failure' },
    });
    expect(failure.statusCode).toBe(502);
    expect(failure.headers['x-ai-points-charged']).toBe('0');

    const summary = await app.inject({
      method: 'GET',
      url: '/api/account/summary',
      headers: { cookie: customerCookie },
    });
    expect(summary.json().aiPoints.wallet.balance).toBe(450);
    expect(summary.json().aiPoints.jobs.map((job: { status: string }) => job.status)).toEqual(['failed', 'succeeded']);

    await app.inject({
      method: 'PATCH',
      url: '/api/admin/ai/settings',
      headers: { cookie: adminCookie },
      payload: { imageEnabled: false },
    });
    const disabled = await app.inject({
      method: 'POST',
      url: '/api/managed/v1/images/generations',
      headers: { cookie: customerCookie, 'x-canvas-request-id': 'image:disabled' },
      payload: { model: 'gpt-image-2', prompt: 'must not run' },
    });
    expect(disabled.statusCode).toBe(400);
    const afterDisabled = await app.inject({
      method: 'GET',
      url: '/api/account/summary',
      headers: { cookie: customerCookie },
    });
    expect(afterDisabled.json().aiPoints.wallet.balance).toBe(450);
  });

  it('forwards the configured runtime model for managed multipart image edits', async () => {
    let upstreamBody = '';
    let upstreamContentType = '';
    const upstream = createServer((request, response) => {
      upstreamContentType = request.headers['content-type'] ?? '';
      request.setEncoding('utf8');
      request.on('data', (chunk) => { upstreamBody += chunk; });
      request.on('end', () => {
        response.writeHead(200, { 'Content-Type': 'application/json' });
        response.write('{"data":[{"url":"https://relay.example/generated.png"');
        setTimeout(() => response.destroy(), 10);
      });
    });
    upstreamServers.push(upstream);
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    const address = upstream.address();
    if (!address || typeof address === 'string') throw new Error('Mock relay did not bind to a port.');

    const { app } = await makeApp({ relayBaseUrl: `http://127.0.0.1:${address.port}` });
    const customer = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { email: 'managed-edit@example.com', password: 'ManagedEdit123!' },
    });
    const customerCookie = cookieFrom(customer);
    const admin = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'owner@example.com', password: 'AdminPass123!' },
    });
    const adminCookie = cookieFrom(admin);
    await app.inject({
      method: 'PATCH',
      url: '/api/admin/ai/providers/platform-managed',
      headers: { cookie: adminCookie },
      payload: { apiKey: 'managed-edit-secret', enabled: true },
    });
    const order = await app.inject({
      method: 'POST',
      url: '/api/orders',
      headers: { cookie: customerCookie },
      payload: { productId: 'ops-pro-monthly' },
    });
    await app.inject({
      method: 'POST',
      url: `/api/admin/orders/${order.json().order.id}/simulate-payment`,
      headers: { cookie: adminCookie },
    });

    const boundary = 'canvas-managed-edit-boundary';
    const multipartPayload = [
      `--${boundary}\r\nContent-Disposition: form-data; name="model"\r\n\r\ngpt-image-2-2k\r\n`,
      `--${boundary}\r\nContent-Disposition: form-data; name="prompt"\r\n\r\nKeep the product unchanged.\r\n`,
      `--${boundary}\r\nContent-Disposition: form-data; name="size"\r\n\r\n2048x2048\r\n`,
      `--${boundary}\r\nContent-Disposition: form-data; name="image"; filename="product.png"\r\nContent-Type: image/png\r\n\r\ntest-image\r\n`,
      `--${boundary}--\r\n`,
    ].join('');
    const generated = await app.inject({
      method: 'POST',
      url: '/api/managed/v1/images/edits',
      headers: {
        cookie: customerCookie,
        'content-type': `multipart/form-data; boundary=${boundary}`,
        'x-canvas-request-id': 'managed-edit:canonical-model',
      },
      payload: multipartPayload,
    });

    expect(generated.statusCode, generated.body).toBe(200);
    expect(generated.headers['x-ai-upstream-response-recovered']).toBe('1');
    expect(generated.json()).toEqual({ data: [{ url: 'https://relay.example/generated.png' }] });
    expect(upstreamContentType).toContain('multipart/form-data');
    expect(upstreamBody).toContain('name="model"');
    expect(upstreamBody).toContain('gpt-image-2');
    expect(upstreamBody).not.toContain('gpt-image-2-2k');
    expect(upstreamBody).toContain('2048x2048');
  });

  it('recovers a truncated base64 image payload after the relay closes early', async () => {
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      'base64',
    );
    const base64 = png.toString('base64');
    const upstream = createServer((_request, response) => {
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.write(`{"data":[{"b64_json":"${base64.slice(0, -2)}`);
      setTimeout(() => response.destroy(), 10);
    });
    upstreamServers.push(upstream);
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    const address = upstream.address();
    if (!address || typeof address === 'string') throw new Error('Mock relay did not bind to a port.');

    const { app } = await makeApp({ relayBaseUrl: `http://127.0.0.1:${address.port}` });
    const customer = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { email: 'managed-partial-base64@example.com', password: 'ManagedPartial123!' },
    });
    const admin = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'owner@example.com', password: 'AdminPass123!' },
    });
    await app.inject({
      method: 'PATCH',
      url: '/api/admin/ai/providers/platform-managed',
      headers: { cookie: cookieFrom(admin) },
      payload: { apiKey: 'managed-partial-base64-secret', enabled: true },
    });
    const order = await app.inject({
      method: 'POST',
      url: '/api/orders',
      headers: { cookie: cookieFrom(customer) },
      payload: { productId: 'ops-pro-monthly' },
    });
    await app.inject({
      method: 'POST',
      url: `/api/admin/orders/${order.json().order.id}/simulate-payment`,
      headers: { cookie: cookieFrom(admin) },
    });
    const generated = await app.inject({
      method: 'POST',
      url: '/api/managed/v1/images/generations',
      headers: { cookie: cookieFrom(customer), 'x-canvas-request-id': 'managed-partial-base64:1' },
      payload: { model: 'gpt-image-2', prompt: 'partial image' },
    });

    expect(generated.statusCode, generated.body).toBe(200);
    expect(generated.headers['x-ai-upstream-response-recovered']).toBe('1');
    const payload = generated.json() as { data: Array<{ b64_json: string }> };
    expect(payload.data[0].b64_json.startsWith('iVBORw0KGgo')).toBe(true);
    expect(Buffer.from(payload.data[0].b64_json, 'base64').subarray(0, 8)).toEqual(png.subarray(0, 8));
  }, 30_000);

  it('wraps an interrupted raw image response as an OpenAI image payload', async () => {
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      'base64',
    );
    const upstream = createServer((_request, response) => {
      response.writeHead(200, { 'Content-Type': 'image/png' });
      response.write(png);
      setTimeout(() => response.destroy(), 10);
    });
    upstreamServers.push(upstream);
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    const address = upstream.address();
    if (!address || typeof address === 'string') throw new Error('Mock relay did not bind to a port.');

    const { app } = await makeApp({ relayBaseUrl: `http://127.0.0.1:${address.port}` });
    const customer = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { email: 'managed-raw-image@example.com', password: 'ManagedRawImage123!' },
    });
    const admin = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'owner@example.com', password: 'AdminPass123!' },
    });
    await app.inject({
      method: 'PATCH',
      url: '/api/admin/ai/providers/platform-managed',
      headers: { cookie: cookieFrom(admin) },
      payload: { apiKey: 'managed-raw-image-secret', enabled: true },
    });
    const order = await app.inject({
      method: 'POST',
      url: '/api/orders',
      headers: { cookie: cookieFrom(customer) },
      payload: { productId: 'ops-pro-monthly' },
    });
    await app.inject({
      method: 'POST',
      url: `/api/admin/orders/${order.json().order.id}/simulate-payment`,
      headers: { cookie: cookieFrom(admin) },
    });
    const generated = await app.inject({
      method: 'POST',
      url: '/api/managed/v1/images/generations',
      headers: { cookie: cookieFrom(customer), 'x-canvas-request-id': 'managed-raw-image:1' },
      payload: { model: 'gpt-image-2', prompt: 'raw image' },
    });

    expect(generated.statusCode, generated.body).toBe(200);
    expect(generated.headers['x-ai-upstream-response-recovered']).toBe('1');
    const payload = generated.json() as { data: Array<{ b64_json: string }> };
    expect(Buffer.from(payload.data[0].b64_json, 'base64')).toEqual(png);
  }, 30_000);

  it('settles text models from upstream token usage and rejects provider overload', async () => {
    let release: (() => void) | undefined;
    const upstream = createServer((request, response) => {
      if (request.url?.endsWith('/chat/completions')) {
        if (!release) {
          response.writeHead(200, { 'Content-Type': 'application/json' });
          response.end(JSON.stringify({ choices: [{ message: { content: 'ok' } }], usage: { prompt_tokens: 100, completion_tokens: 50 } }));
          return;
        }
        new Promise<void>((resolve) => { release = resolve; }).then(() => {
          response.writeHead(200, { 'Content-Type': 'application/json' });
          response.end(JSON.stringify({ choices: [{ message: { content: 'ok' } }], usage: { prompt_tokens: 100, completion_tokens: 50 } }));
        });
        return;
      }
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ data: [] }));
    });
    upstreamServers.push(upstream);
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    const address = upstream.address();
    if (!address || typeof address === 'string') throw new Error('Mock relay did not bind to a port.');
    const { app } = await makeApp({ relayBaseUrl: `http://127.0.0.1:${address.port}` });
    const register = await app.inject({ method: 'POST', url: '/api/auth/register', payload: { email: 'text-billing@example.com', password: 'TextBilling123!' } });
    const cookie = cookieFrom(register);
    const admin = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'owner@example.com', password: 'AdminPass123!' } });
    const adminCookie = cookieFrom(admin);
    await app.inject({ method: 'PATCH', url: '/api/admin/ai/providers/platform-managed', headers: { cookie: adminCookie }, payload: { apiKey: 'shared-platform-secret', enabled: true, maxConcurrency: 1 } });
    const model = await app.inject({
      method: 'POST', url: '/api/admin/ai/models', headers: { cookie: adminCookie },
      payload: { displayName: 'Token Text', modelId: 'token-text', capability: 'text', endpointPath: 'chat/completions', billingUnit: 'token', inputPointsPerMillion: 1000, outputPointsPerMillion: 2000, pointsCost: 5, retailPriceFen: 20, enabled: true },
    });
    expect(model.statusCode).toBe(201);
    const membership = await app.inject({ method: 'POST', url: '/api/orders', headers: { cookie }, payload: { productId: 'ops-pro-monthly' } });
    await app.inject({ method: 'POST', url: `/api/admin/orders/${membership.json().order.id}/simulate-payment`, headers: { cookie: adminCookie } });

    const first = await app.inject({ method: 'POST', url: '/api/managed/v1/chat/completions', headers: { cookie, 'x-canvas-request-id': 'text:usage:1' }, payload: { model: 'token-text', messages: [{ role: 'user', content: 'hello' }], max_tokens: 512 } });
    expect(first.statusCode).toBe(200);
    const summary = await app.inject({ method: 'GET', url: '/api/account/summary', headers: { cookie } });
    expect(summary.json().aiPoints.jobs[0]).toMatchObject({ charged_points: 1, reserved_points: 2, status: 'succeeded' });
  });

  it('registers with a phone code and keeps payment entitlements on the same user', async () => {
    const { app, database } = await makeApp({ authPhoneRegistrationEnabled: true });
    const requestCode = await app.inject({
      method: 'POST',
      url: '/api/auth/code/request',
      payload: { channel: 'phone', purpose: 'register', target: '138 0000 1234' },
    });
    expect(requestCode.statusCode).toBe(200);
    expect(requestCode.json().developmentCode).toMatch(/^\d{6}$/);

    const throttled = await app.inject({
      method: 'POST',
      url: '/api/auth/code/request',
      payload: { channel: 'phone', purpose: 'register', target: '+8613800001234' },
    });
    expect(throttled.statusCode).toBe(429);

    const verify = await app.inject({
      method: 'POST',
      url: '/api/auth/code/verify',
      payload: {
        challengeId: requestCode.json().challengeId,
        code: requestCode.json().developmentCode,
      },
    });
    expect(verify.statusCode).toBe(200);
    expect(verify.json().user).toMatchObject({
      email: null,
      phone: '+8613800001234',
      loginMethods: ['phone'],
      hasPassword: false,
    });
    const customerCookie = cookieFrom(verify);
    const customerId = verify.json().user.id as string;

    const replay = await app.inject({
      method: 'POST',
      url: '/api/auth/code/verify',
      payload: {
        challengeId: requestCode.json().challengeId,
        code: requestCode.json().developmentCode,
      },
    });
    expect(replay.statusCode).toBe(410);

    const order = await app.inject({
      method: 'POST',
      url: '/api/orders',
      headers: { cookie: customerCookie },
      payload: { productId: 'ops-pro-monthly' },
    });
    const admin = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'owner@example.com', password: 'AdminPass123!' },
    });
    await app.inject({
      method: 'POST',
      url: `/api/admin/orders/${order.json().order.id}/simulate-payment`,
      headers: { cookie: cookieFrom(admin) },
    });

    const summary = await app.inject({
      method: 'GET',
      url: '/api/account/summary',
      headers: { cookie: customerCookie },
    });
    expect(summary.json().user.id).toBe(customerId);
    expect(summary.json().membership.active).toBe(true);
    expect(summary.json().aiPoints.wallet.balance).toBe(500);
    expect((database.prepare('SELECT user_id FROM orders WHERE id = ?').get(order.json().order.id) as { user_id: string }).user_id).toBe(customerId);
  });

  it('binds a verified phone identity to an existing email account', async () => {
    const { app } = await makeApp();
    const register = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { email: 'linked@example.com', password: 'LinkedPass123!' },
    });
    const cookie = cookieFrom(register);
    const requestCode = await app.inject({
      method: 'POST',
      url: '/api/auth/code/request',
      headers: { cookie },
      payload: { channel: 'phone', purpose: 'bind', target: '+8613900005678' },
    });
    const verify = await app.inject({
      method: 'POST',
      url: '/api/auth/code/verify',
      headers: { cookie },
      payload: {
        challengeId: requestCode.json().challengeId,
        code: requestCode.json().developmentCode,
      },
    });
    expect(verify.statusCode).toBe(200);
    expect(verify.json().user).toMatchObject({
      id: register.json().user.id,
      email: 'linked@example.com',
      phone: '+8613900005678',
    });
  });

  it('blocks identity conflicts and exposes the security event to administrators', async () => {
    const { app, database } = await makeApp();
    const first = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { email: 'first-owner@example.com', password: 'FirstOwner123!' },
    });
    const second = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { email: 'second-owner@example.com', password: 'SecondOwner123!' },
    });
    const phone = '+8613700002468';
    const firstCode = await app.inject({
      method: 'POST',
      url: '/api/auth/code/request',
      headers: { cookie: cookieFrom(first) },
      payload: { channel: 'phone', purpose: 'bind', target: phone },
    });
    await app.inject({
      method: 'POST',
      url: '/api/auth/code/verify',
      headers: { cookie: cookieFrom(first) },
      payload: { challengeId: firstCode.json().challengeId, code: firstCode.json().developmentCode },
    });

    database.prepare(`
      UPDATE verification_challenges SET created_at = ? WHERE normalized_target = ?
    `).run(new Date(Date.now() - 2 * 60_000).toISOString(), phone);
    const conflictingCode = await app.inject({
      method: 'POST',
      url: '/api/auth/code/request',
      headers: { cookie: cookieFrom(second) },
      payload: { channel: 'phone', purpose: 'bind', target: phone },
    });
    expect(conflictingCode.statusCode).toBe(200);
    const conflict = await app.inject({
      method: 'POST',
      url: '/api/auth/code/verify',
      headers: { cookie: cookieFrom(second) },
      payload: {
        challengeId: conflictingCode.json().challengeId,
        code: conflictingCode.json().developmentCode,
      },
    });
    expect(conflict.statusCode).toBe(409);

    const admin = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'owner@example.com', password: 'AdminPass123!' },
    });
    const events = await app.inject({
      method: 'GET',
      url: '/api/admin/auth/events',
      headers: { cookie: cookieFrom(admin) },
    });
    expect(events.statusCode).toBe(200);
    expect(events.json().events).toContainEqual(expect.objectContaining({
      user_id: second.json().user.id,
      event_type: 'identity.bind',
      result: 'blocked',
    }));
  });

  it('allows a verified-code session to reset an existing password safely', async () => {
    const { app } = await makeApp();
    await app.inject({
      method: 'POST', url: '/api/auth/register',
      payload: { email: 'password-reset@example.com', password: 'OldPassword123!' },
    });
    const challenge = await app.inject({
      method: 'POST', url: '/api/auth/code/request',
      payload: { channel: 'email', purpose: 'login', target: 'password-reset@example.com' },
    });
    const verified = await app.inject({
      method: 'POST', url: '/api/auth/code/verify',
      payload: { challengeId: challenge.json().challengeId, code: challenge.json().developmentCode },
    });
    expect(verified.statusCode).toBe(200);
    expect(verified.json().user.passwordResetAllowed).toBe(true);

    const reset = await app.inject({
      method: 'POST', url: '/api/auth/set-password',
      headers: { cookie: cookieFrom(verified) },
      payload: { newPassword: 'NewPassword456!' },
    });
    expect(reset.statusCode).toBe(200);
    expect(reset.json().user.passwordResetAllowed).toBeUndefined();
    expect((await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'password-reset@example.com', password: 'OldPassword123!' } })).statusCode).toBe(401);
    expect((await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'password-reset@example.com', password: 'NewPassword456!' } })).statusCode).toBe(200);
  });

  it('polls an asynchronous managed video job and settles its points once', async () => {
    const upstreamPaths: string[] = [];
    const upstream = createServer((request, response) => {
      upstreamPaths.push(`${request.method} ${request.url}`);
      response.setHeader('Content-Type', 'application/json');
      if (request.method === 'POST' && request.url === '/v1/videos/generations') {
        response.writeHead(202);
        response.end(JSON.stringify({ id: 'provider-video-1', status: 'queued' }));
        return;
      }
      if (request.method === 'GET' && request.url === '/v1/videos/provider-video-1') {
        response.writeHead(200);
        response.end(JSON.stringify({ status: 'completed', output: { url: 'https://cdn.example.com/video.mp4' } }));
        return;
      }
      response.writeHead(404);
      response.end(JSON.stringify({ error: 'not found' }));
    });
    upstreamServers.push(upstream);
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    const address = upstream.address();
    if (!address || typeof address === 'string') throw new Error('Mock relay did not bind to a port.');
    const { app } = await makeApp({ relayBaseUrl: `http://127.0.0.1:${address.port}` });
    const customer = await app.inject({ method: 'POST', url: '/api/auth/register', payload: { email: 'async-video@example.com', password: 'AsyncVideo123!' } });
    const customerCookie = cookieFrom(customer);
    const admin = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'owner@example.com', password: 'AdminPass123!' } });
    const adminCookie = cookieFrom(admin);
    await app.inject({ method: 'PATCH', url: '/api/admin/ai/providers/platform-managed', headers: { cookie: adminCookie }, payload: { apiKey: 'video-secret', enabled: true } });
    const model = await app.inject({
      method: 'POST', url: '/api/admin/ai/models', headers: { cookie: adminCookie },
      payload: { displayName: 'Async Video', modelId: 'async-video-v1', capability: 'video', endpointPath: 'videos/generations', billingUnit: 'second', upstreamCostMicros: 150000, retailPriceFen: 30, pointsCost: 30, enabled: true },
    });
    expect(model.statusCode).toBe(201);
    const order = await app.inject({ method: 'POST', url: '/api/orders', headers: { cookie: customerCookie }, payload: { productId: 'ops-pro-monthly' } });
    await app.inject({ method: 'POST', url: `/api/admin/orders/${order.json().order.id}/simulate-payment`, headers: { cookie: adminCookie } });

    const submitted = await app.inject({
      method: 'POST', url: '/api/managed/v1/videos/generations',
      headers: { cookie: customerCookie, 'x-canvas-request-id': 'async-video:test:1' },
      payload: { model: 'async-video-v1', prompt: 'test video', duration: 1 },
    });
    expect(submitted.statusCode).toBe(202);
    expect(submitted.headers['x-ai-points-charged']).toBe('pending');
    const jobId = String(submitted.headers['x-ai-job-id']);
    const completed = await app.inject({ method: 'GET', url: `/api/managed/jobs/${jobId}`, headers: { cookie: customerCookie } });
    expect(completed.statusCode, completed.body).toBe(200);
    expect(completed.json()).toMatchObject({ jobId, status: 'succeeded', result: { status: 'completed' } });
    expect(completed.headers['x-ai-points-charged']).toBe('30');
    const repeated = await app.inject({ method: 'GET', url: `/api/managed/jobs/${jobId}`, headers: { cookie: customerCookie } });
    expect(repeated.json().status).toBe('succeeded');
    const summary = await app.inject({ method: 'GET', url: '/api/account/summary', headers: { cookie: customerCookie } });
    expect(summary.json().aiPoints.wallet.balance).toBe(470);
    expect(upstreamPaths).toEqual(['POST /v1/videos/generations', 'GET /v1/videos/provider-video-1']);
  });

  it('scopes idempotency per user and blocks automatic refund after points are consumed', async () => {
    const { app, database } = await makeApp();
    const admin = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'owner@example.com', password: 'AdminPass123!' } });
    const adminCookie = cookieFrom(admin);
    const customers = await Promise.all(['one', 'two'].map(async (name) => {
      const registered = await app.inject({ method: 'POST', url: '/api/auth/register', payload: { email: `${name}@example.com`, password: 'CustomerPass123!' } });
      const cookie = cookieFrom(registered);
      const order = await app.inject({ method: 'POST', url: '/api/orders', headers: { cookie }, payload: { productId: 'ops-pro-monthly' } });
      await app.inject({ method: 'POST', url: `/api/admin/orders/${order.json().order.id}/simulate-payment`, headers: { cookie: adminCookie } });
      return { id: registered.json().user.id as string, cookie, orderId: order.json().order.id as string };
    }));
    for (const customer of customers) {
      const usage = await app.inject({
        method: 'POST', url: '/api/usage/skill-tasks/consume', headers: { cookie: customer.cookie },
        payload: { taskType: 'shared-reference-test', referenceKey: 'same-browser-reference' },
      });
      expect(usage.statusCode).toBe(200);
      expect(usage.json()).toMatchObject({ balance: 495, chargedPoints: 5 });
    }
    const commerce = new CommerceRepository(database);
    expect(() => commerce.beginRefund(customers[0].orderId, admin.json().user.id, 'customer request'))
      .toThrow(/积分已使用 5/);
  });

  it('quotes a multi-item Skill run once and refunds the failed item after settlement', async () => {
    const upstream = createServer((request, response) => {
      let body = '';
      request.on('data', (chunk) => { body += chunk.toString(); });
      request.on('end', () => {
        const failed = body.includes('fail-this-item');
        response.writeHead(failed ? 502 : 200, { 'Content-Type': 'application/json' });
        response.end(JSON.stringify(failed ? { error: 'failed' } : { data: [{ url: 'https://relay.example/generated.png' }] }));
      });
    });
    upstreamServers.push(upstream);
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    const address = upstream.address();
    if (!address || typeof address === 'string') throw new Error('Mock relay did not bind to a port.');
    const { app } = await makeApp({ relayBaseUrl: `http://127.0.0.1:${address.port}` });
    const customer = await app.inject({ method: 'POST', url: '/api/auth/register', payload: { email: 'skill-run@example.com', password: 'SkillRun123!' } });
    const customerCookie = cookieFrom(customer);
    const admin = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'owner@example.com', password: 'AdminPass123!' } });
    const adminCookie = cookieFrom(admin);
    await app.inject({ method: 'PATCH', url: '/api/admin/ai/providers/platform-managed', headers: { cookie: adminCookie }, payload: { apiKey: 'skill-run-secret', enabled: true } });
    const order = await app.inject({ method: 'POST', url: '/api/orders', headers: { cookie: customerCookie }, payload: { productId: 'ops-pro-monthly' } });
    await app.inject({ method: 'POST', url: `/api/admin/orders/${order.json().order.id}/simulate-payment`, headers: { cookie: adminCookie } });

    const quote = await app.inject({
      method: 'POST', url: '/api/ai/quotes', headers: { cookie: customerCookie },
      payload: {
        referenceKey: 'skill-run:partial-refund',
        items: [
          { itemKey: 'image-1', chargeCategory: 'image_generation', providerMode: 'platform', requestedModel: 'gpt-image-2', endpointPath: 'images/generations', units: 1 },
          { itemKey: 'image-2', chargeCategory: 'image_generation', providerMode: 'platform', requestedModel: 'gpt-image-2', endpointPath: 'images/generations', units: 1 },
        ],
      },
    });
    expect(quote.statusCode, quote.body).toBe(201);
    expect(quote.json().run).toMatchObject({ status: 'quoted', quoted_points: 100 });
    const runId = quote.json().run.id as string;
    const reserved = await app.inject({ method: 'POST', url: `/api/ai/skill-runs/${runId}/reserve`, headers: { cookie: customerCookie } });
    expect(reserved.json().run).toMatchObject({ status: 'running', reserved_points: 100 });

    const success = await app.inject({
      method: 'POST', url: '/api/managed/v1/images/generations',
      headers: { cookie: customerCookie, 'x-canvas-request-id': 'skill-run:image-1', 'x-skill-run-id': runId, 'x-skill-run-item-key': 'image-1' },
      payload: { model: 'gpt-image-2', prompt: 'success' },
    });
    expect(success.statusCode).toBe(200);
    const failure = await app.inject({
      method: 'POST', url: '/api/managed/v1/images/generations',
      headers: { cookie: customerCookie, 'x-canvas-request-id': 'skill-run:image-2', 'x-skill-run-id': runId, 'x-skill-run-item-key': 'image-2' },
      payload: { model: 'gpt-image-2', prompt: 'fail-this-item' },
    });
    expect(failure.statusCode).toBe(502);
    const settled = await app.inject({ method: 'GET', url: `/api/ai/skill-runs/${runId}`, headers: { cookie: customerCookie } });
    expect(settled.json().run).toMatchObject({
      status: 'partially_succeeded',
      charged_points: 50,
      refunded_points: 50,
    });
    const summary = await app.inject({ method: 'GET', url: '/api/account/summary', headers: { cookie: customerCookie } });
    expect(summary.json().aiPoints.wallet.balance).toBe(450);
  });

  it('keeps canvas custom providers outside operations quotes and platform points', async () => {
    let authorization = '';
    const upstream = createServer((request, response) => {
      authorization = request.headers.authorization ?? '';
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ data: [{ url: 'custom-ok' }] }));
    });
    upstreamServers.push(upstream);
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    const address = upstream.address();
    if (!address || typeof address === 'string') throw new Error('Mock relay did not bind to a port.');
    const { app } = await makeApp();
    const customer = await app.inject({ method: 'POST', url: '/api/auth/register', payload: { email: 'custom-provider@example.com', password: 'CustomProvider123!' } });
    const customerCookie = cookieFrom(customer);
    const created = await app.inject({
      method: 'POST', url: '/api/canvas/ai/providers', headers: { cookie: customerCookie },
      payload: {
        name: 'My Image Relay',
        baseUrl: `http://127.0.0.1:${address.port}`,
        apiKey: 'custom-secret',
        modelId: 'custom-image-v1',
        capability: 'image',
        endpointPath: 'images/generations',
      },
    });
    expect(created.statusCode, created.body).toBe(201);
    const providerId = created.json().provider.id as string;
    const quote = await app.inject({
      method: 'POST', url: '/api/ai/quotes', headers: { cookie: customerCookie },
      payload: {
        referenceKey: 'custom-provider:zero-points',
        items: [{ itemKey: 'custom-image', chargeCategory: 'image_generation', providerMode: 'custom', requestedModel: 'custom-image-v1', endpointPath: 'images/generations', units: 1 }],
      },
    });
    expect(quote.statusCode).toBe(400);
    expect(quote.json().error).toContain('运营工作台只能使用平台托管模型');
    const legacyProviders = await app.inject({
      method: 'GET', url: '/api/account/ai/providers', headers: { cookie: customerCookie },
    });
    expect(legacyProviders.statusCode).toBe(404);
    const legacyProxy = await app.inject({
      method: 'POST', url: '/api/custom-managed/v1/images/generations', headers: { cookie: customerCookie },
      payload: { model: 'custom-image-v1', prompt: 'legacy route' },
    });
    expect(legacyProxy.statusCode).toBe(404);
    const generated = await app.inject({
      method: 'POST', url: '/api/canvas/custom/v1/images/generations',
      headers: {
        cookie: customerCookie,
        authorization: `Bearer canvas-provider:${providerId}`,
      },
      payload: { model: 'ignored-client-model', prompt: 'test' },
    });
    expect(generated.statusCode, generated.body).toBe(200);
    expect(generated.headers['x-ai-points-charged']).toBe('0');
    expect(generated.headers['x-ai-billing-mode']).toBe('canvas-custom');
    expect(authorization).toBe('Bearer custom-secret');
    const summary = await app.inject({ method: 'GET', url: '/api/account/summary', headers: { cookie: customerCookie } });
    expect(summary.json().aiPoints.wallet.balance).toBe(0);
  });

});
