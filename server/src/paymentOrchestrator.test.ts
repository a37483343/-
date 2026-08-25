import { randomUUID } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CommerceRepository } from './commerceRepository.js';
import { createBusinessDatabase, type BusinessDatabase } from './database.js';
import { PaymentOrchestrator } from './paymentOrchestrator.js';
import { BusinessRepository } from './repository.js';
import { WechatPayApiError, type WechatOrderQueryResult } from './wechatPay.js';

const databases: BusinessDatabase[] = [];

afterEach(() => {
  databases.splice(0).forEach((database) => database.close());
});

function setup() {
  const database = createBusinessDatabase(':memory:');
  databases.push(database);
  const timestamp = new Date().toISOString();
  const userId = randomUUID();
  database.prepare(`
    INSERT INTO users (id, email, password_hash, role, status, created_at, updated_at)
    VALUES (?, ?, 'test', 'customer', 'active', ?, ?)
  `).run(userId, `${userId}@example.com`, timestamp, timestamp);
  const repository = new BusinessRepository(database);
  const commerce = new CommerceRepository(database);
  return { database, userId, repository, commerce };
}

function payment(orderNo: string, tradeState: string, amountCents = 3_000): WechatOrderQueryResult {
  return {
    appid: 'wx-app',
    mchid: 'merchant-1',
    out_trade_no: orderNo,
    ...(tradeState === 'SUCCESS' ? { transaction_id: `WX-${orderNo}`, success_time: new Date().toISOString() } : {}),
    trade_state: tradeState,
    trade_state_desc: tradeState,
    amount: { total: amountCents, currency: 'CNY' },
  };
}

function gateway(overrides: Record<string, unknown> = {}) {
  return {
    createNativeOrder: vi.fn(async (order: { expiresAt: string }) => ({ codeUrl: 'weixin://checkout', expiresAt: order.expiresAt })),
    queryNativeOrder: vi.fn(),
    closeNativeOrder: vi.fn(async () => ({})),
    createRefund: vi.fn(async () => ({ refund_id: 'WX-REFUND', status: 'PROCESSING' })),
    queryRefund: vi.fn(async () => ({ refund_id: 'WX-REFUND', status: 'PROCESSING' })),
    ...overrides,
  };
}

describe('payment orchestration', () => {
  it('closes an unpaid WeChat order before creating one linked manual order', async () => {
    const { database, userId, repository, commerce } = setup();
    const order = repository.createOrder(userId, 'compute-30', '', 'wechat-native') as { id: string; order_no: string };
    const queryNativeOrder = vi.fn()
      .mockResolvedValueOnce(payment(order.order_no, 'NOTPAY'))
      .mockResolvedValueOnce(payment(order.order_no, 'CLOSED'));
    const client = gateway({ queryNativeOrder });
    const payments = new PaymentOrchestrator(repository, commerce, client, { mchId: 'merchant-1', appId: 'wx-app' });

    const result = await payments.switchToManual(order.id, userId);

    expect(result.state).toBe('manual');
    expect(result.originalOrder).toMatchObject({ payment_status: 'cancelled', replacement_order_id: result.order.id });
    expect(result.order).toMatchObject({
      payment_status: 'pending',
      checkout_channel: 'manual-transfer',
      replaces_order_id: order.id,
    });
    expect(client.closeNativeOrder).toHaveBeenCalledWith(order.order_no);
    expect(database.prepare('SELECT COUNT(*) AS count FROM orders WHERE replaces_order_id = ?').get(order.id))
      .toEqual({ count: 1 });

    const repeated = await payments.switchToManual(order.id, userId);
    expect(repeated.order).toMatchObject({ id: result.order.id });
    expect(database.prepare('SELECT COUNT(*) AS count FROM orders WHERE replaces_order_id = ?').get(order.id))
      .toEqual({ count: 1 });
  });

  it('settles a successful WeChat payment instead of switching it to manual', async () => {
    const { userId, repository, commerce } = setup();
    const order = repository.createOrder(userId, 'compute-30', '', 'wechat-native') as { id: string; order_no: string };
    const client = gateway({ queryNativeOrder: vi.fn(async () => payment(order.order_no, 'SUCCESS')) });
    const payments = new PaymentOrchestrator(repository, commerce, client, { mchId: 'merchant-1', appId: 'wx-app' });

    const result = await payments.switchToManual(order.id, userId);

    expect(result.state).toBe('paid');
    expect(result.order).toMatchObject({ payment_status: 'paid', checkout_channel: 'wechat-native' });
    expect(client.closeNativeOrder).not.toHaveBeenCalled();
  });

  it('retries a failed refund with the same refund number', async () => {
    const { database, userId, repository, commerce } = setup();
    const order = repository.createOrder(userId, 'compute-30', '', 'wechat-native') as { id: string; amount_cents: number };
    commerce.fulfillOrderPayment({
      orderId: order.id,
      actorUserId: null,
      channel: 'wechat-native',
      providerTransactionId: `WX-${order.id}`,
      paidAmountCents: order.amount_cents,
    });
    const createRefund = vi.fn()
      .mockRejectedValueOnce(new WechatPayApiError('temporary failure', 'SYSTEM_ERROR', 500))
      .mockResolvedValueOnce({ refund_id: 'WX-REFUND', status: 'PROCESSING' });
    const client = gateway({ createRefund });
    const payments = new PaymentOrchestrator(repository, commerce, client, { mchId: 'merchant-1', appId: 'wx-app' });

    await expect(payments.createRefund(order.id, userId, 'customer request')).rejects.toThrow('temporary failure');
    const failed = database.prepare('SELECT * FROM refunds WHERE order_id = ?').get(order.id) as Record<string, unknown>;
    expect(failed).toMatchObject({ status: 'failed', error_code: 'SYSTEM_ERROR', retry_count: 0 });

    const retried = await payments.retryRefund(String(failed.out_refund_no), userId) as Record<string, unknown>;
    expect(retried).toMatchObject({
      out_refund_no: failed.out_refund_no,
      status: 'processing',
      provider_refund_id: 'WX-REFUND',
      retry_count: 1,
    });
    expect(createRefund).toHaveBeenCalledTimes(2);
    expect(createRefund.mock.calls[0]?.[0]).toMatchObject({ refundNo: failed.out_refund_no });
    expect(createRefund.mock.calls[1]?.[0]).toMatchObject({ refundNo: failed.out_refund_no });
  });
});
