import {
  Check,
  Bell,
  Clock3,
  Copy,
  CreditCard,
  LogOut,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  WalletCards,
  X,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AccountIdentityManager } from './AccountIdentityManager';
import { businessRequest, postBusiness } from './businessApi';
import type {
  BusinessAccountSummary,
  BusinessOrder,
  BusinessProduct,
  BusinessUser,
  PublicBusinessConfig,
} from './businessTypes';

interface CustomerBillingPageProps {
  user: BusinessUser;
  products: BusinessProduct[];
  publicConfig: PublicBusinessConfig;
  onLogout: () => void;
  onOpenAdmin: () => void;
  onUserChange: (user: BusinessUser) => void;
}

function money(cents: number) {
  return new Intl.NumberFormat('zh-CN', {
    style: 'currency',
    currency: 'CNY',
    maximumFractionDigits: 0,
  }).format(cents / 100);
}

function dateLabel(value?: string | null) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

function orderStatus(order: BusinessOrder) {
  if (order.payment_status === 'paid') return { label: '已到账', tone: 'success' };
  if (order.payment_status === 'cancelled') return { label: '已取消', tone: 'muted' };
  return { label: '待确认', tone: 'warning' };
}

export function CustomerBillingPage({
  user,
  products,
  publicConfig,
  onLogout,
  onOpenAdmin,
  onUserChange,
}: CustomerBillingPageProps) {
  const [summary, setSummary] = useState<BusinessAccountSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [creatingProductId, setCreatingProductId] = useState('');
  const [checkoutOrder, setCheckoutOrder] = useState<BusinessOrder | null>(null);
  const [wechatCheckout, setWechatCheckout] = useState<null | {
    qrCodeDataUrl: string;
    expiresAt: string;
    orderNo: string;
  }>(null);
  const [copied, setCopied] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [securitySaving, setSecuritySaving] = useState(false);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setSummary(await businessRequest<BusinessAccountSummary>('/api/account/summary'));
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : '账户信息加载失败。');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  useEffect(() => {
    if (!checkoutOrder || !wechatCheckout) return;
    const timer = window.setInterval(() => {
      void businessRequest(`/api/payments/wechat/order/${checkoutOrder.id}`).catch(() => undefined).then(() => (
        businessRequest<BusinessAccountSummary>('/api/account/summary')
      )).then((nextSummary) => {
        setSummary(nextSummary);
        const paid = nextSummary.orders.some((order) => order.id === checkoutOrder.id && order.payment_status === 'paid');
        if (paid) {
          setCheckoutOrder(null);
          setWechatCheckout(null);
        }
      }).catch(() => undefined);
    }, 3_000);
    return () => window.clearInterval(timer);
  }, [checkoutOrder, wechatCheckout]);

  const membershipProduct = useMemo(
    () => products.find((product) => product.kind === 'membership'),
    [products],
  );
  const computeProducts = useMemo(
    () => products.filter((product) => product.kind === 'compute'),
    [products],
  );
  const pointsBySource = useMemo(() => new Map(
    (summary?.aiPoints?.lots ?? []).map((lot) => [lot.source_kind, lot.balance]),
  ), [summary?.aiPoints?.lots]);
  const membershipPoints = pointsBySource.get('membership') ?? 0;
  const rechargePoints = (pointsBySource.get('topup') ?? 0)
    + (pointsBySource.get('adjustment') ?? 0)
    + (pointsBySource.get('migration') ?? 0);

  const openCheckout = async (order: BusinessOrder) => {
    setCheckoutOrder(order);
    setWechatCheckout(null);
    if (!publicConfig.automaticPaymentReady) return;
    try {
      setWechatCheckout(await postBusiness<{
        qrCodeDataUrl: string;
        expiresAt: string;
        orderNo: string;
      }>(`/api/payments/wechat/native/${order.id}`));
    } catch (paymentError) {
      setError(paymentError instanceof Error
        ? `${paymentError.message} 已切换到人工付款指引。`
        : '自动支付创建失败，已切换到人工付款指引。');
    }
  };

  const createOrder = async (product: BusinessProduct) => {
    setCreatingProductId(product.id);
    setError('');
    try {
      const response = await postBusiness<{ order: BusinessOrder }>('/api/orders', {
        productId: product.id,
      });
      await openCheckout(response.order);
      await loadSummary();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : '订单创建失败。');
    } finally {
      setCreatingProductId('');
    }
  };

  const copyCheckout = async () => {
    if (!checkoutOrder) return;
    const text = `订单号：${checkoutOrder.order_no}\n账户：${user.email ?? user.phone ?? user.id}\n商品：${checkoutOrder.product_name}`;
    await navigator.clipboard.writeText(text);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const changePassword = async () => {
    setSecuritySaving(true);
    setError('');
    try {
      await postBusiness('/api/auth/change-password', { currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : '密码修改失败。');
    } finally {
      setSecuritySaving(false);
    }
  };

  return (
    <main className="business-page">
      <header className="business-topbar">
        <div>
          <span className="business-brand-mark"><Sparkles aria-hidden="true" /></span>
          <div>
            <strong>运营工作台</strong>
            <span>账户与充值</span>
          </div>
        </div>
        <nav aria-label="账户操作">
          {user.role === 'admin' ? (
            <button type="button" onClick={onOpenAdmin}>
              <ShieldCheck aria-hidden="true" />
              <span>管理后台</span>
            </button>
          ) : null}
          <span className="business-account-email">{user.email ?? user.phone}</span>
          <button type="button" onClick={onLogout} title="退出登录">
            <LogOut aria-hidden="true" />
            <span>退出</span>
          </button>
        </nav>
      </header>

      <div className="business-content">
        <section className="business-title-row">
          <div>
            <p className="business-eyebrow">账户概览</p>
            <h1>会员和 AI 积分</h1>
            <p>语言、图片、视频和音频等平台托管模型统一使用 AI 积分。</p>
          </div>
          <button className="business-icon-button" type="button" onClick={() => void loadSummary()} title="刷新账户信息">
            <RefreshCw aria-hidden="true" />
          </button>
        </section>

        {error ? <div className="business-alert" role="alert">{error}</div> : null}

        <section className="business-stats" aria-label="当前权益">
          <article>
            <span><ShieldCheck aria-hidden="true" />会员状态</span>
            <strong>{summary?.membership?.active ? '已开通' : '未开通'}</strong>
            <small>{summary?.membership?.active ? `到期 ${dateLabel(summary.membership.expiresAt)}` : '开通后解锁运营工作台'}</small>
          </article>
          <article>
            <span><Zap aria-hidden="true" />可用 AI 积分</span>
            <strong>{summary?.aiPoints?.wallet?.balance ?? 0}</strong>
            <small>{summary?.aiPoints?.settings?.points_per_cny ?? 100} 积分折合 ¥1 站内用量</small>
          </article>
          <article>
            <span><Sparkles aria-hidden="true" />会员赠送</span>
            <strong>{membershipPoints}</strong>
            <small>随当前会员周期到期，优先使用</small>
          </article>
          <article>
            <span><WalletCards aria-hidden="true" />充值积分</span>
            <strong>{rechargePoints}</strong>
            <small>会员积分不足时自动继续使用</small>
          </article>
        </section>

        <section className="business-section" aria-labelledby="membership-heading">
          <div className="business-section-heading">
            <div>
              <h2 id="membership-heading">开通运营 Skill Pro</h2>
              <p>
                {publicConfig.automaticPaymentReady
                  ? '微信支付到账后将自动开通会员并发放本期 AI 积分。'
                  : '当前由客服确认到账；启用微信支付接口后可自动开通会员并发放积分。'}
              </p>
            </div>
            <span className="business-process-label">
              <Clock3 aria-hidden="true" />
              {publicConfig.automaticPaymentReady ? '支付成功后自动到账' : '通常 5 分钟内处理'}
            </span>
          </div>
          {membershipProduct ? (
            <article className="business-plan business-plan--primary">
              <div className="business-plan-name">
                <span>PRO</span>
                <div>
                  <h3>{membershipProduct.name}</h3>
                  <p>{membershipProduct.description}</p>
                </div>
              </div>
              <div className="business-plan-benefits">
                <span><Check aria-hidden="true" />{membershipProduct.membershipDays} 天运营工作台权限</span>
                <span><Check aria-hidden="true" />赠送 {membershipProduct.grantedAiPoints} AI 积分</span>
                <span><Check aria-hidden="true" />文本、图片和后续视频模型统一结算</span>
              </div>
              <div className="business-plan-action">
                <strong>{money(membershipProduct.priceCents)}<small>/月</small></strong>
                <button
                  className="business-primary-button"
                  type="button"
                  disabled={creatingProductId === membershipProduct.id}
                  onClick={() => void createOrder(membershipProduct)}
                >
                  <CreditCard aria-hidden="true" />
                  {creatingProductId === membershipProduct.id ? '创建中…' : '开通会员'}
                </button>
              </div>
            </article>
          ) : null}
        </section>

        <section className="business-section" aria-labelledby="compute-heading">
          <div className="business-section-heading">
            <div>
              <h2 id="compute-heading">AI 积分包</h2>
              <p>充值积分与会员赠送积分分批记录，模型调用前会显示预计消耗。</p>
            </div>
          </div>
          <div className="business-compute-grid">
            {computeProducts.map((product) => (
              <article className="business-compute-plan" key={product.id}>
                <span><WalletCards aria-hidden="true" />{product.name}</span>
                <strong>{product.grantedAiPoints}<small>积分</small></strong>
                <p>{product.description}</p>
                <div>
                  <b>{money(product.priceCents)}</b>
                  <button
                    type="button"
                    disabled={creatingProductId === product.id}
                    onClick={() => void createOrder(product)}
                  >
                    购买
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section className="business-section business-orders" aria-labelledby="usage-heading">
          <div className="business-section-heading">
            <div><h2 id="usage-heading">AI 消费明细</h2><p>预扣、实扣和失败退款均按任务记录。</p></div>
          </div>
          <div className="business-table-wrap">
            <table>
              <thead><tr><th>任务</th><th>类型</th><th>状态</th><th>实扣积分</th><th>时间</th></tr></thead>
              <tbody>
                {(summary?.aiPoints.jobs ?? []).slice(0, 30).map((job) => (
                  <tr key={job.id}><td>{job.display_name}</td><td>{job.capability}</td><td>{job.status}</td><td>{job.charged_points}</td><td>{dateLabel(job.created_at)}</td></tr>
                ))}
                {!summary?.aiPoints.jobs.length ? <tr><td colSpan={5} className="business-empty">暂无 AI 消费</td></tr> : null}
              </tbody>
            </table>
          </div>
        </section>

        <section className="business-section" aria-labelledby="notifications-heading">
          <div className="business-section-heading"><div><h2 id="notifications-heading"><Bell aria-hidden="true" />账户通知</h2></div></div>
          <div className="business-audit-list">
            {(summary?.notifications ?? []).slice(0, 10).map((notification) => (
              <button key={notification.id} type="button" onClick={() => void postBusiness(`/api/account/notifications/${notification.id}/read`).then(loadSummary)}>
                <span>{notification.title}</span><small>{notification.message} · {dateLabel(notification.created_at)}</small>
              </button>
            ))}
            {!summary?.notifications.length ? <p className="business-empty">暂无通知</p> : null}
          </div>
        </section>

        <section className="business-section" aria-labelledby="security-heading">
          <div className="business-section-heading"><div><h2 id="security-heading"><KeyRound aria-hidden="true" />账户安全</h2></div></div>
          <AccountIdentityManager user={user} onUserChange={onUserChange} />
          {user.hasPassword ? (
            <div className="business-inline-form">
              <input type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} placeholder="当前密码" aria-label="当前密码" />
              <input type="password" autoComplete="new-password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} placeholder="新密码，至少 8 位" aria-label="新密码" />
              <button type="button" disabled={securitySaving || !currentPassword || newPassword.length < 8} onClick={() => void changePassword()}>{securitySaving ? '保存中...' : '修改密码'}</button>
            </div>
          ) : null}
        </section>

        <section className="business-section business-orders" aria-labelledby="orders-heading">
          <div className="business-section-heading">
            <div>
              <h2 id="orders-heading">我的订单</h2>
              <p>待确认订单请将订单号发给客服。</p>
            </div>
          </div>
          <div className="business-table-wrap">
            <table>
              <thead><tr><th>订单号</th><th>商品</th><th>金额</th><th>状态</th><th>创建时间</th><th /></tr></thead>
              <tbody>
                {(summary?.orders ?? []).map((order) => {
                  const status = orderStatus(order);
                  return (
                    <tr key={order.id}>
                      <td className="business-mono">{order.order_no}</td>
                      <td>{order.product_name}</td>
                      <td>{money(order.amount_cents)}</td>
                      <td><span className={`business-status business-status--${status.tone}`}>{status.label}</span></td>
                      <td>{dateLabel(order.created_at)}</td>
                      <td>{order.payment_status === 'pending' ? <button type="button" onClick={() => void openCheckout(order)}>付款指引</button> : null}</td>
                    </tr>
                  );
                })}
                {!loading && !summary?.orders.length ? <tr><td colSpan={6} className="business-empty">还没有订单</td></tr> : null}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {checkoutOrder ? (
        <div className="business-modal-backdrop" role="presentation" onMouseDown={() => { setCheckoutOrder(null); setWechatCheckout(null); }}>
          <section className="business-checkout-modal" role="dialog" aria-modal="true" aria-labelledby="checkout-title" onMouseDown={(event) => event.stopPropagation()}>
            <button className="business-modal-close" type="button" onClick={() => { setCheckoutOrder(null); setWechatCheckout(null); }} title="关闭">
              <X aria-hidden="true" />
            </button>
            <span className="business-checkout-icon"><CreditCard aria-hidden="true" /></span>
            <p className="business-eyebrow">{wechatCheckout ? '微信安全支付' : '人工收款通道'}</p>
            <h2 id="checkout-title">{wechatCheckout ? '微信扫码完成付款' : '添加客服完成付款'}</h2>
            <p>{wechatCheckout ? '到账后会员、权限和 AI 积分会自动加入当前账户。' : '将下方订单信息发给客服，付款确认后权益会加入当前账户。'}</p>
            <dl>
              <div><dt>商品</dt><dd>{checkoutOrder.product_name}</dd></div>
              <div><dt>金额</dt><dd>{money(checkoutOrder.amount_cents)}</dd></div>
              <div><dt>订单号</dt><dd className="business-mono">{checkoutOrder.order_no}</dd></div>
              {!wechatCheckout ? <div><dt>客服微信</dt><dd>{publicConfig.customerServiceWechat}</dd></div> : null}
            </dl>
            {wechatCheckout ? (
              <img src={wechatCheckout.qrCodeDataUrl} alt="微信支付二维码" width="320" height="320" />
            ) : publicConfig.customerServiceQrUrl ? (
              <img src={publicConfig.customerServiceQrUrl} alt="客服微信二维码" />
            ) : (
              <div className="business-qr-placeholder">在服务器环境变量中配置客服二维码</div>
            )}
            {wechatCheckout ? (
              <p className="business-payment-wait"><Clock3 aria-hidden="true" />支付结果确认中，二维码有效至 {dateLabel(wechatCheckout.expiresAt)}</p>
            ) : (
              <button className="business-primary-button" type="button" onClick={() => void copyCheckout()}>
                {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
                {copied ? '已复制' : '复制订单信息'}
              </button>
            )}
          </section>
        </div>
      ) : null}
    </main>
  );
}
