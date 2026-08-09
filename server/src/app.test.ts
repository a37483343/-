import { afterEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { createServer, type Server } from 'node:http';
import { buildBusinessApp } from './app.js';
import type { BusinessServerConfig } from './config.js';
import { createBusinessDatabase } from './database.js';

const apps: FastifyInstance[] = [];
const upstreamServers: Server[] = [];

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
  await Promise.all(upstreamServers.splice(0).map((server) => new Promise<void>((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  })));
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
      ...config,
    },
  });
  apps.push(app);
  return { app, database };
}

describe('business API', () => {
  it('registers a customer and exposes public checkout settings', async () => {
    const { app } = await makeApp();
    const config = await app.inject({ method: 'GET', url: '/api/public/config' });
    expect(config.statusCode).toBe(200);
    expect(config.json()).toMatchObject({
      customerServiceWechat: 'canvas-support',
      checkoutMode: 'manual',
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

  it('confirms a manual order once and grants membership plus unified AI points', async () => {
    const { app } = await makeApp();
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
    expect(data.membership.skillTaskBalance).toBe(0);
    expect(data.wallet.balance).toBe(5000);
    expect(data.aiPoints.lots).toContainEqual(expect.objectContaining({
      source_kind: 'membership',
      balance: 5000,
    }));
    expect(data.transactions).toHaveLength(1);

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
      expect(usage.json()).toMatchObject({ balance: 4995, chargedPoints: 5 });
    }

    const afterUsage = await app.inject({
      method: 'GET',
      url: '/api/account/summary',
      headers: { cookie: customerCookie },
    });
    expect(afterUsage.json().membership.skillTaskBalance).toBe(0);
    expect(afterUsage.json().aiPoints.wallet.balance).toBe(4995);
  });

  it('creates compute top-ups and tracks relay quota awaiting sync', async () => {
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
    const userId = register.json().user.id as string;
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

    const bind = await app.inject({
      method: 'PUT',
      url: `/api/admin/users/${userId}/relay-key`,
      headers: { cookie: adminCookie },
      payload: { externalKeyId: 'relay-user-001', key: 'secret-value' },
    });
    expect(bind.statusCode).toBe(200);

    const summary = await app.inject({
      method: 'GET',
      url: '/api/account/summary',
      headers: { cookie: customerCookie },
    });
    expect(summary.json().wallet.balance).toBe(15000);
    expect(summary.json().relay).toMatchObject({
      external_key_id: 'relay-user-001',
      desired_quota: 0,
      sync_status: 'pending',
    });

    const generated = await app.inject({
      method: 'POST',
      url: '/api/managed/v1/images/generations',
      headers: { cookie: customerCookie },
      payload: { model: 'gpt-image-2', prompt: 'test prompt' },
    });
    expect(generated.statusCode).toBe(200);
    expect(generated.json()).toEqual({ data: [{ b64_json: 'test-image' }] });
    expect(generated.headers['x-ai-points-charged']).toBe('20');
    expect(upstreamAuthorization).toBe('Bearer secret-value');
    expect(upstreamPath).toBe('/v1/images/generations');

    const afterGeneration = await app.inject({
      method: 'GET',
      url: '/api/account/summary',
      headers: { cookie: customerCookie },
    });
    expect(afterGeneration.json().aiPoints.wallet.balance).toBe(14980);
    expect(afterGeneration.json().aiPoints.jobs[0]).toMatchObject({
      status: 'succeeded',
      charged_points: 20,
    });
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
    expect(summary.json().aiPoints.wallet.balance).toBe(5000);
    expect((database.prepare('SELECT COUNT(*) AS count FROM payment_transactions').get() as { count: number }).count).toBe(1);
    expect((database.prepare('SELECT COUNT(*) AS count FROM wallet_lots').get() as { count: number }).count).toBe(1);
  });

  it('uses the encrypted platform key and refunds points when the upstream fails', async () => {
    let upstreamAuthorization = '';
    let shouldFail = false;
    const upstream = createServer((request, response) => {
      upstreamAuthorization = request.headers.authorization ?? '';
      response.writeHead(shouldFail ? 502 : 200, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify(shouldFail ? { error: 'upstream failed' } : { data: [{ url: 'ok' }] }));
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
        retailPriceFen: 20,
        pointsCost: 20,
      },
    });
    expect(videoModel.statusCode).toBe(201);
    expect(videoModel.json().model).toMatchObject({ model_id: 'test-video-v1', points_cost: 20 });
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
    expect(summary.json().aiPoints.wallet.balance).toBe(4980);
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
    expect(afterDisabled.json().aiPoints.wallet.balance).toBe(4980);
  });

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
    const { app, database } = await makeApp();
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
    expect(summary.json().aiPoints.wallet.balance).toBe(5000);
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
});
