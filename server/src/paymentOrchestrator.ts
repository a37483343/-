import { createHash } from 'node:crypto';
import { BusinessRuleError } from './businessError.js';
import { CommerceRepository } from './commerceRepository.js';
import { BusinessRepository } from './repository.js';
import {
  WechatPayApiError,
  type WechatOrderQueryResult,
  type WechatPayClient,
} from './wechatPay.js';

interface PaymentOrderRecord {
  id: string;
  order_no: string;
  user_id: string;
  product_name: string;
  amount_cents: number;
  payment_status: 'pending' | 'paid' | 'cancelled' | 'refunded';
  checkout_channel: 'wechat-native' | 'manual-transfer';
  payment_expires_at: string | null;
  replacement_order_id?: string | null;
}

type WechatGateway = Pick<WechatPayClient,
  'createNativeOrder' | 'queryNativeOrder' | 'closeNativeOrder' | 'createRefund' | 'queryRefund'>;

function asPaymentOrder(value: unknown) {
  return value as PaymentOrderRecord | undefined;
}

function providerError(error: unknown) {
  return {
    message: error instanceof Error ? error.message : '微信支付请求失败。',
    code: error instanceof WechatPayApiError ? error.code : 'WECHAT_PAY_REQUEST_FAILED',
  };
}

export function normalizeWechatRefundStatus(status: string) {
  if (status === 'SUCCESS') return 'succeeded' as const;
  if (status === 'CLOSED') return 'closed' as const;
  if (status === 'ABNORMAL') return 'failed' as const;
  return 'processing' as const;
}

export class PaymentOrchestrator {
  constructor(
    private readonly repository: BusinessRepository,
    private readonly commerce: CommerceRepository,
    private readonly wechatPay: WechatGateway,
    private readonly merchant: { mchId: string; appId: string },
  ) {}

  private requireOrder(orderId: string, userId?: string) {
    const order = asPaymentOrder(this.repository.getOrder(orderId));
    if (!order || (userId && order.user_id !== userId)) throw new BusinessRuleError('订单不存在。', 404);
    return order;
  }

  private validatePayment(order: PaymentOrderRecord, payment: WechatOrderQueryResult) {
    if (payment.out_trade_no !== order.order_no
      || payment.mchid !== this.merchant.mchId
      || payment.appid !== this.merchant.appId) {
      throw new BusinessRuleError('微信查单结果与本站订单身份不匹配。');
    }
  }

  private settlePayment(order: PaymentOrderRecord, payment: WechatOrderQueryResult) {
    if (!payment.transaction_id) throw new BusinessRuleError('微信支付成功结果缺少交易号。');
    return this.commerce.processVerifiedPaymentEvent({
      channel: 'wechat-native-query',
      eventId: `query:${payment.transaction_id}`,
      payloadHash: createHash('sha256').update(JSON.stringify(payment)).digest('hex'),
      orderNo: payment.out_trade_no,
      providerTransactionId: payment.transaction_id,
      amountCents: payment.amount.total,
      currency: payment.amount.currency,
      paidAt: payment.success_time || new Date().toISOString(),
    });
  }

  private async queryProviderOrder(order: PaymentOrderRecord) {
    try {
      const payment = await this.wechatPay.queryNativeOrder(order.order_no);
      this.validatePayment(order, payment);
      return { kind: 'payment' as const, payment };
    } catch (error) {
      if (error instanceof WechatPayApiError && error.code === 'ORDER_NOT_EXIST') {
        return { kind: 'missing' as const };
      }
      throw error;
    }
  }

  async createNativeCheckout(userId: string, orderId: string) {
    const order = this.commerce.checkoutOrder(userId, orderId);
    const activeAttempt = this.commerce.activePaymentAttempt(order.id);
    if (activeAttempt?.code_url) {
      return {
        codeUrl: String(activeAttempt.code_url),
        expiresAt: String(activeAttempt.expires_at),
        orderNo: order.order_no,
      };
    }
    const expiresAt = order.payment_expires_at
      ?? new Date(Date.now() + 15 * 60_000).toISOString();
    this.commerce.beginPaymentAttempt(order.id, order.order_no, expiresAt);
    try {
      const checkout = await this.wechatPay.createNativeOrder({
        orderNo: order.order_no,
        description: order.product_name,
        amountCents: order.amount_cents,
        expiresAt,
      });
      this.commerce.completePaymentAttempt(order.id, checkout.codeUrl);
      return { ...checkout, orderNo: order.order_no };
    } catch (error) {
      const detail = providerError(error);
      this.commerce.failPaymentAttempt(order.id, detail.message, detail.code);
      throw error;
    }
  }

  async refreshOrder(orderId: string, userId?: string) {
    const order = this.requireOrder(orderId, userId);
    if (order.checkout_channel !== 'wechat-native' || order.payment_status !== 'pending') {
      return { order: this.repository.getOrder(order.id), payment: null };
    }
    const result = await this.queryProviderOrder(order);
    if (result.kind === 'missing') {
      this.commerce.cancelPendingOrderByGateway(order.id, null, '微信支付平台未找到该订单，本站已安全关闭。');
      return { order: this.repository.getOrder(order.id), payment: null };
    }
    const { payment } = result;
    if (payment.trade_state === 'SUCCESS') {
      this.settlePayment(order, payment);
    } else if (['CLOSED', 'REVOKED', 'PAYERROR'].includes(payment.trade_state)) {
      this.commerce.cancelPendingOrderByGateway(order.id);
    }
    return { order: this.repository.getOrder(order.id), payment };
  }

  async cancelOrder(orderId: string, options: { userId?: string; actorUserId?: string | null } = {}) {
    const order = this.requireOrder(orderId, options.userId);
    const actorUserId = options.actorUserId ?? options.userId ?? null;
    if (order.payment_status !== 'pending') {
      throw new BusinessRuleError('只有待支付订单可以取消。');
    }
    if (order.checkout_channel === 'manual-transfer') {
      return { state: 'cancelled' as const, order: this.repository.cancelOrder(order.id, actorUserId ?? order.user_id, '用户主动取消待支付订单。') };
    }

    const initial = await this.queryProviderOrder(order);
    if (initial.kind === 'missing') {
      this.commerce.cancelPendingOrderByGateway(order.id, actorUserId, '微信支付平台未找到该订单，本站已安全关闭。');
      return { state: 'cancelled' as const, order: this.repository.getOrder(order.id) };
    }
    if (initial.payment.trade_state === 'SUCCESS') {
      this.settlePayment(order, initial.payment);
      return { state: 'paid' as const, order: this.repository.getOrder(order.id) };
    }
    if (['CLOSED', 'REVOKED', 'PAYERROR'].includes(initial.payment.trade_state)) {
      this.commerce.cancelPendingOrderByGateway(order.id, actorUserId);
      return { state: 'cancelled' as const, order: this.repository.getOrder(order.id) };
    }
    if (initial.payment.trade_state !== 'NOTPAY') {
      throw new BusinessRuleError(`微信订单当前状态为 ${initial.payment.trade_state}，暂时不能取消。`);
    }

    try {
      await this.wechatPay.closeNativeOrder(order.order_no);
    } catch (error) {
      const refreshed = await this.queryProviderOrder(order);
      if (refreshed.kind === 'payment' && refreshed.payment.trade_state === 'SUCCESS') {
        this.settlePayment(order, refreshed.payment);
        return { state: 'paid' as const, order: this.repository.getOrder(order.id) };
      }
      if (refreshed.kind === 'payment' && refreshed.payment.trade_state === 'CLOSED') {
        this.commerce.cancelPendingOrderByGateway(order.id, actorUserId);
        return { state: 'cancelled' as const, order: this.repository.getOrder(order.id) };
      }
      throw error;
    }

    const confirmed = await this.queryProviderOrder(order);
    if (confirmed.kind !== 'payment' || confirmed.payment.trade_state !== 'CLOSED') {
      throw new BusinessRuleError('微信关单结果仍在确认中，请稍后重试，当前不会切换为人工付款。');
    }
    this.commerce.cancelPendingOrderByGateway(order.id, actorUserId);
    return { state: 'cancelled' as const, order: this.repository.getOrder(order.id) };
  }

  async switchToManual(orderId: string, userId: string) {
    const order = this.requireOrder(orderId, userId);
    if (order.replacement_order_id) {
      return {
        state: 'manual' as const,
        originalOrder: this.repository.getOrder(order.id),
        order: this.repository.getOrder(order.replacement_order_id),
      };
    }
    if (order.checkout_channel !== 'wechat-native' || order.payment_status !== 'pending') {
      throw new BusinessRuleError('只有待支付的微信订单可以改用人工付款。');
    }
    const closed = await this.cancelOrder(order.id, { userId, actorUserId: userId });
    if (closed.state === 'paid') {
      return { state: 'paid' as const, originalOrder: closed.order, order: closed.order };
    }
    const replacementOrder = this.repository.createManualReplacementOrder(userId, order.id);
    return {
      state: 'manual' as const,
      originalOrder: this.repository.getOrder(order.id),
      order: replacementOrder,
    };
  }

  async reconcileExpiredOrders(onError?: (error: unknown, orderId: string) => void) {
    this.repository.expirePendingOrders();
    const orders = this.repository.listExpiredWechatOrders() as unknown as PaymentOrderRecord[];
    for (const order of orders) {
      try {
        await this.cancelOrder(order.id);
      } catch (error) {
        onError?.(error, order.id);
      }
    }
  }

  private async submitRefund(refund: Record<string, unknown>, actorUserId: string) {
    try {
      const remote = await this.wechatPay.createRefund({
        orderNo: String(refund.order_no),
        refundNo: String(refund.out_refund_no),
        amountCents: Number(refund.amount_cents),
        totalCents: Number(refund.order_amount_cents),
        reason: String(refund.reason ?? ''),
      });
      const status = normalizeWechatRefundStatus(String(remote.status ?? 'PROCESSING'));
      return this.commerce.updateRefundState(String(refund.out_refund_no), status, {
        providerRefundId: remote.refund_id,
        error: status === 'failed' ? '微信支付返回退款异常状态。' : undefined,
        errorCode: status === 'failed' ? 'ABNORMAL' : undefined,
      }, actorUserId);
    } catch (error) {
      const detail = providerError(error);
      this.commerce.updateRefundState(String(refund.out_refund_no), 'failed', {
        error: detail.message,
        errorCode: detail.code,
      }, actorUserId);
      throw error;
    }
  }

  async createRefund(orderId: string, adminId: string, reason: string) {
    const record = this.commerce.beginRefund(orderId, adminId, reason) as Record<string, unknown>;
    if (String(record.status) !== 'pending') return record;
    const refund = this.commerce.refundByNumber(String(record.out_refund_no));
    if (!refund) throw new BusinessRuleError('退款单不存在。');
    return this.submitRefund(refund, adminId);
  }

  async syncRefund(refundNo: string, actorUserId: string | null = null) {
    const remote = await this.wechatPay.queryRefund(refundNo);
    const status = normalizeWechatRefundStatus(String(remote.status ?? 'PROCESSING'));
    return this.commerce.updateRefundState(refundNo, status, {
      providerRefundId: remote.refund_id,
      error: status === 'failed' ? '微信支付返回退款异常状态。' : undefined,
      errorCode: status === 'failed' ? 'ABNORMAL' : undefined,
    }, actorUserId);
  }

  async retryRefund(refundNo: string, adminId: string) {
    const refund = this.commerce.prepareRefundRetry(refundNo, adminId);
    return this.submitRefund(refund, adminId);
  }

  async reconcileRefunds(onError?: (error: unknown, refundNo: string) => void) {
    for (const refund of this.commerce.refundsForReconciliation()) {
      const refundNo = String(refund.out_refund_no);
      try {
        await this.syncRefund(refundNo);
      } catch (error) {
        onError?.(error, refundNo);
      }
    }
  }
}
