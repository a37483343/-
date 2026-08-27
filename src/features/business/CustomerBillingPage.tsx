import {
  AlertTriangle,
  Check,
  Bell,
  Clock3,
  Copy,
  CreditCard,
  LogOut,
  KeyRound,
  LoaderCircle,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  WalletCards,
  X,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  if (order.payment_status === 'refunded') return { label: '已退款', tone: 'muted' };
  if (order.payment_status === 'cancelled') return { label: '已取消', tone: 'muted' };
  if (order.payment_expires_at && Date.parse(order.payment_expires_at) <= Date.now()) {
    return { label: '关单中', tone: 'muted' };
  }
  return { label: order.checkout_channel === 'manual-transfer' ? '待客服确认' : '待确认', tone: 'warning' };
}

function countdownLabel(expiresAt?: string | null, now = Date.now()) {
  if (!expiresAt) return '等待付款';
  const remainingSeconds = Math.max(0, Math.ceil((Date.parse(expiresAt) - now) / 1000));
  if (remainingSeconds <= 0) return '已到期，正在安全关单';
  const minutes = Math.floor(remainingSeconds / 60).toString().padStart(2, '0');
  const seconds = (remainingSeconds % 60).toString().padStart(2, '0');
  return `剩余 ${minutes}:${seconds}`;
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
  const [checkoutError, setCheckoutError] = useState('');
  const [checkoutAction, setCheckoutAction] = useState('');
  const [cancelConfirming, setCancelConfirming] = useState(false);
  const [checkoutClock, setCheckoutClock] = useState(Date.now());
  const [copied, setCopied] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [securitySaving, setSecuritySaving] = useState(false);
  const checkoutModalRef = useRef<HTMLElement>(null);

  const closeCheckout = useCallback(() => {
    setCheckoutOrder(null);
    setWechatCheckout(null);
    setCheckoutError('');
    setCheckoutAction('');
    setCancelConfirming(false);
  }, []);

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
    let active = true;
    let timer: number | undefined;
    const poll = async () => {
      if (!active) return;
      if (Date.parse(wechatCheckout.expiresAt) <= Date.now()) {
        setCheckoutError('微信支付二维码已到期，服务器正在确认并关闭微信订单。');
        setWechatCheckout(null);
        return;
      }
      try {
        await businessRequest(`/api/payments/wechat/order/${checkoutOrder.id}`);
        const nextSummary = await businessRequest<BusinessAccountSummary>('/api/account/summary');
        if (!active) return;
        setSummary(nextSummary);
        const refreshedOrder = nextSummary.orders.find((order) => order.id === checkoutOrder.id);
        if (refreshedOrder?.payment_status === 'paid' || refreshedOrder?.payment_status === 'cancelled') {
          closeCheckout();
          return;
        }
      } catch {
        // A transient query failure is retried without starting an overlapping request.
      }
      if (active) timer = window.setTimeout(() => void poll(), 3_000);
    };
    timer = window.setTimeout(() => void poll(), 3_000);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [checkoutOrder, closeCheckout, wechatCheckout]);

  useEffect(() => {
    if (!checkoutOrder) return undefined;
    setCheckoutClock(Date.now());
    const timer = window.setInterval(() => setCheckoutClock(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, [checkoutOrder]);

  useEffect(() => {
    if (!checkoutOrder) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.setTimeout(() => checkoutModalRef.current?.querySelector<HTMLElement>('button')?.focus(), 0);
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeCheckout();
        return;
      }
      if (event.key !== 'Tab' || !checkoutModalRef.current) return;
      const controls = Array.from(checkoutModalRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), a[href], input:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ));
      if (!controls.length) return;
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [checkoutOrder, closeCheckout]);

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
  const hasPermanentAccess = Boolean(summary?.membership?.active && summary.membership.lifetime);

  const requestWechatCheckout = async (order: BusinessOrder) => {
    setCheckoutAction('wechat');
    setCheckoutError('');
    setWechatCheckout(null);
    try {
      setWechatCheckout(await postBusiness<{
        qrCodeDataUrl: string;
        expiresAt: string;
        orderNo: string;
      }>(`/api/payments/wechat/native/${order.id}`));
    } catch (paymentError) {
      setCheckoutError(paymentError instanceof Error
        ? paymentError.message
        : '微信支付二维码创建失败，请重试或改用人工付款。');
    } finally {
      setCheckoutAction('');
    }
  };

  const openCheckout = async (order: BusinessOrder) => {
    setCheckoutOrder(order);
    setWechatCheckout(null);
    setCheckoutError('');
    setCancelConfirming(false);
    if (order.checkout_channel !== 'wechat-native') return;
    if (!publicConfig.automaticPaymentReady) {
      setCheckoutError('微信支付服务暂时不可用，当前不能确认订单状态或切换付款方式。');
      return;
    }
    await requestWechatCheckout(order);
  };

  const openCancelConfirmation = (order: BusinessOrder) => {
    setCheckoutOrder(order);
    setWechatCheckout(null);
    setCheckoutError('');
    setCancelConfirming(true);
  };

  const cancelOrder = async () => {
    if (!checkoutOrder) return;
    setCheckoutAction('cancel');
    setCheckoutError('');
    try {
      const response = await postBusiness<{ state: 'cancelled' | 'paid'; order: BusinessOrder }>(
        `/api/orders/${checkoutOrder.id}/cancel`,
      );
      closeCheckout();
      await loadSummary();
      if (response.state === 'paid') setError('微信已确认这笔订单支付成功，订单没有取消。');
    } catch (requestError) {
      setCheckoutError(requestError instanceof Error ? requestError.message : '订单取消失败，请稍后重试。');
      setCancelConfirming(false);
    } finally {
      setCheckoutAction('');
    }
  };

  const switchToManual = async () => {
    if (!checkoutOrder) return;
    setCheckoutAction('manual');
    setCheckoutError('');
    try {
      const response = await postBusiness<{
        state: 'manual' | 'paid';
        originalOrder: BusinessOrder;
        order: BusinessOrder;
      }>(`/api/orders/${checkoutOrder.id}/switch-to-manual`);
      await loadSummary();
      if (response.state === 'paid') {
        closeCheckout();
        setError('微信已确认这笔订单支付成功，无需再进行人工付款。');
        return;
      }
      setCheckoutOrder(response.order);
      setWechatCheckout(null);
      setCancelConfirming(false);
    } catch (requestError) {
      setCheckoutError(requestError instanceof Error ? requestError.message : '暂时不能切换人工付款，请稍后重试。');
    } finally {
      setCheckoutAction('');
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
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError('浏览器未允许复制，请手动复制订单号。');
    }
  };

  const changePassword = async () => {
    setSecuritySaving(true);
    setError('');
    try {
      const response = await postBusiness<{ user: BusinessUser }>(
        user.hasPassword && !user.passwordResetAllowed ? '/api/auth/change-password' : '/api/auth/set-password',
        user.hasPassword && !user.passwordResetAllowed ? { currentPassword, newPassword } : { newPassword },
      );
      onUserChange(response.user);
      setCurrentPassword('');
      setNewPassword('');
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : '密码修改失败。');
    } finally {
      setSecuritySaving(false);
    }
  };

  const checkoutIsWechat = checkoutOrder?.checkout_channel === 'wechat-native';
  const checkoutExpiry = wechatCheckout?.expiresAt ?? checkoutOrder?.payment_expires_at;
  const checkoutExpired = Boolean(checkoutExpiry && Date.parse(checkoutExpiry) <= checkoutClock);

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
            <h1>永久权益和运营积分</h1>
            <p>一次开通永久使用运营工作台；运营积分仅用于工作台内的平台托管语言、图片、视频和音频模型。</p>
          </div>
          <button className="business-icon-button" type="button" onClick={() => void loadSummary()} title="刷新账户信息">
            <RefreshCw aria-hidden="true" />
          </button>
        </section>

        {error ? <div className="business-alert" role="alert">{error}</div> : null}

        <section className="business-stats" aria-label="当前权益">
          <article>
            <span><ShieldCheck aria-hidden="true" />永久版状态</span>
            <strong>{summary?.membership?.active ? '已开通' : '未开通'}</strong>
            <small>{hasPermanentAccess ? '永久有效' : summary?.membership?.active ? `到期 ${dateLabel(summary.membership.expiresAt)}` : '开通后永久解锁运营工作台'}</small>
          </article>
          <article>
            <span><Zap aria-hidden="true" />可用运营积分</span>
            <strong>{summary?.aiPoints?.wallet?.balance ?? 0}</strong>
            <small>{summary?.aiPoints?.settings?.points_per_cny ?? 100} 积分折合 ¥1 站内用量</small>
          </article>
          <article>
            <span><Sparkles aria-hidden="true" />永久版积分</span>
            <strong>{membershipPoints}</strong>
            <small>{membershipProduct ? `${membershipProduct.name}到账积分，永久有效` : '永久版当前暂不可购买'}</small>
          </article>
          <article>
            <span><WalletCards aria-hidden="true" />充值积分</span>
            <strong>{rechargePoints}</strong>
            <small>与永久版积分合并用于运营工作台平台模型</small>
          </article>
        </section>

        <section className="business-section" aria-labelledby="membership-heading">
          <div className="business-section-heading">
            <div>
              <h2 id="membership-heading">开通{membershipProduct?.name ?? '运营 Skill Pro 永久版'}</h2>
              <p>
                {!membershipProduct
                  ? '永久版当前暂未上架，请稍后刷新或联系客服。'
                  : publicConfig.automaticPaymentReady
                    ? `微信支付到账后自动开通永久权益，${membershipProduct.grantedAiPoints} 运营积分同时到账且永久有效。`
                    : `当前由客服确认到账；确认后自动开通永久权益并发放 ${membershipProduct.grantedAiPoints} 运营积分。`}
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
                <span><Check aria-hidden="true" />运营工作台全部功能永久使用</span>
                <span><Check aria-hidden="true" />到账 {membershipProduct.grantedAiPoints} 运营积分，永久有效</span>
                <span><Check aria-hidden="true" />仅限运营工作台的平台托管模型统一结算</span>
              </div>
              <div className="business-plan-action">
                <strong>{money(membershipProduct.priceCents)}<small>一次性</small></strong>
                <button
                  className="business-primary-button"
                  type="button"
                  disabled={hasPermanentAccess || creatingProductId === membershipProduct.id}
                  onClick={() => void createOrder(membershipProduct)}
                >
                  <CreditCard aria-hidden="true" />
                  {hasPermanentAccess ? '已永久开通' : creatingProductId === membershipProduct.id ? '创建中…' : '永久开通'}
                </button>
              </div>
            </article>
          ) : <p className="business-empty">永久版当前暂未上架</p>}
        </section>

        <section className="business-section" aria-labelledby="compute-heading">
          <div className="business-section-heading">
            <div>
              <h2 id="compute-heading">运营积分包</h2>
              <p>充值积分与永久版到账积分分批记录，仅用于运营工作台的平台托管模型；调用前会显示预计消耗。</p>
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
            <div><h2 id="usage-heading">运营积分消费明细</h2><p>预扣、实扣和失败退款均按任务记录。</p></div>
          </div>
          <div className="business-table-wrap">
            <table>
              <thead><tr><th>任务</th><th>类型</th><th>状态</th><th>实扣积分</th><th>时间</th></tr></thead>
              <tbody>
                {(summary?.aiPoints.jobs ?? []).slice(0, 30).map((job) => (
                  <tr key={job.id}><td>{job.display_name}</td><td>{job.capability}</td><td>{job.status}</td><td>{job.charged_points}</td><td>{dateLabel(job.created_at)}</td></tr>
                ))}
                {!summary?.aiPoints.jobs.length ? <tr><td colSpan={5} className="business-empty">暂无运营积分消费</td></tr> : null}
              </tbody>
            </table>
          </div>
        </section>

        <section className="business-section" aria-labelledby="notifications-heading">
          <div className="business-section-heading"><div><h2 id="notifications-heading"><Bell aria-hidden="true" />账户通知</h2></div></div>
          <div className="business-audit-list">
            {(summary?.notifications ?? []).slice(0, 10).map((notification) => (
              <button key={notification.id} type="button" onClick={() => void postBusiness(`/api/account/notifications/${notification.id}/read`).then(loadSummary).catch((requestError) => setError(requestError instanceof Error ? requestError.message : '通知状态更新失败。'))}>
                <span>{notification.title}</span><small>{notification.message} · {dateLabel(notification.created_at)}</small>
              </button>
            ))}
            {!summary?.notifications.length ? <p className="business-empty">暂无通知</p> : null}
          </div>
        </section>

        <section className="business-section" aria-labelledby="security-heading">
          <div className="business-section-heading"><div><h2 id="security-heading"><KeyRound aria-hidden="true" />账户安全</h2></div></div>
          <AccountIdentityManager user={user} onUserChange={onUserChange} />
          <div className="business-inline-form">
            {user.hasPassword && !user.passwordResetAllowed ? (
              <input type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} placeholder="当前密码" aria-label="当前密码" />
            ) : null}
            <input type="password" autoComplete="new-password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} placeholder="新密码，至少 8 位" aria-label="新密码" />
            <button
              type="button"
              disabled={securitySaving || (user.hasPassword && !user.passwordResetAllowed && !currentPassword) || newPassword.length < 8}
              onClick={() => void changePassword()}
            >
              {securitySaving ? '保存中...' : user.passwordResetAllowed ? '验证后重置密码' : user.hasPassword ? '修改密码' : '设置登录密码'}
            </button>
          </div>
        </section>

        <section className="business-section business-orders" aria-labelledby="orders-heading">
          <div className="business-section-heading">
            <div>
              <h2 id="orders-heading">我的订单</h2>
              <p>待支付订单可以继续付款或主动取消；关闭付款窗口不会取消订单。</p>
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
                      <td>{order.payment_status === 'pending' ? (
                        <div className="business-table-actions">
                          <button type="button" onClick={() => void openCheckout(order)}>继续支付</button>
                          <button className="is-danger" type="button" onClick={() => openCancelConfirmation(order)}>取消订单</button>
                        </div>
                      ) : null}</td>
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
        <div className="business-modal-backdrop" role="presentation" onMouseDown={closeCheckout}>
          <section ref={checkoutModalRef} className="business-checkout-modal" role="dialog" aria-modal="true" aria-labelledby="checkout-title" onMouseDown={(event) => event.stopPropagation()}>
            <button className="business-modal-close" type="button" onClick={closeCheckout} title="暂时关闭" aria-label="暂时关闭支付窗口，订单不会取消">
              <X aria-hidden="true" />
            </button>
            <span className={`business-checkout-icon${cancelConfirming ? ' is-warning' : ''}`}>
              {cancelConfirming ? <AlertTriangle aria-hidden="true" /> : <CreditCard aria-hidden="true" />}
            </span>
            <p className="business-eyebrow">{cancelConfirming ? '订单操作' : checkoutIsWechat ? '微信安全支付' : '人工收款通道'}</p>
            <h2 id="checkout-title">{cancelConfirming ? '确认取消这笔订单？' : checkoutIsWechat ? '微信扫码完成付款' : '添加客服完成付款'}</h2>
            <p>{cancelConfirming
              ? checkoutIsWechat ? '系统会先向微信确认订单未支付并完成关单，确认后才会取消本站订单。' : '取消后这张人工付款订单将不能再确认到账。'
              : checkoutIsWechat ? '到账后会员、权限和运营积分会自动加入当前账户。' : '付款后请把订单号发给客服，客服核验实际到账后，权益会自动加入当前账户。'}</p>
            <dl>
              <div><dt>商品</dt><dd>{checkoutOrder.product_name}</dd></div>
              <div><dt>金额</dt><dd>{money(checkoutOrder.amount_cents)}</dd></div>
              <div><dt>订单号</dt><dd className="business-mono">{checkoutOrder.order_no}</dd></div>
              {!checkoutIsWechat && !cancelConfirming ? <div><dt>客服微信</dt><dd>{publicConfig.customerServiceWechat}</dd></div> : null}
              {!cancelConfirming ? <div><dt>有效时间</dt><dd>{countdownLabel(checkoutExpiry, checkoutClock)}</dd></div> : null}
            </dl>
            {checkoutError ? <div className="business-checkout-error" role="alert"><AlertTriangle aria-hidden="true" /><span>{checkoutError}</span></div> : null}
            {cancelConfirming ? (
              <div className="business-checkout-confirm-actions">
                <button type="button" disabled={Boolean(checkoutAction)} onClick={() => setCancelConfirming(false)}>返回支付</button>
                <button className="business-danger-button" type="button" disabled={Boolean(checkoutAction)} onClick={() => void cancelOrder()}>
                  {checkoutAction === 'cancel' ? <LoaderCircle className="is-spinning" aria-hidden="true" /> : null}
                  {checkoutAction === 'cancel' ? '正在确认状态' : '确认取消订单'}
                </button>
              </div>
            ) : (
              <>
                {checkoutIsWechat ? (
                  wechatCheckout && !checkoutExpired ? (
                    <img src={wechatCheckout.qrCodeDataUrl} alt="微信支付二维码" width="320" height="320" />
                  ) : (
                    <div className="business-qr-placeholder">
                      {checkoutAction === 'wechat' ? <LoaderCircle className="is-spinning" aria-hidden="true" /> : <RefreshCw aria-hidden="true" />}
                      {checkoutAction === 'wechat' ? '正在创建微信支付二维码' : checkoutExpired ? '支付时间已到，等待服务器完成安全关单' : '暂未取得微信支付二维码'}
                    </div>
                  )
                ) : publicConfig.customerServiceQrUrl ? (
                  <img
                    className="business-customer-service-qr"
                    src={publicConfig.customerServiceQrUrl}
                    alt={`客服微信 ${publicConfig.customerServiceWechat} 二维码`}
                    width="1242"
                    height="1692"
                  />
                ) : (
                  <div className="business-qr-placeholder">在服务器环境变量中配置客服二维码</div>
                )}
                {checkoutIsWechat && wechatCheckout && !checkoutExpired ? (
                  <p className="business-payment-wait"><Clock3 aria-hidden="true" />支付结果确认中，{countdownLabel(wechatCheckout.expiresAt, checkoutClock)}</p>
                ) : null}
                <div className="business-checkout-actions">
                  {checkoutIsWechat ? (
                    <>
                      <button type="button" disabled={Boolean(checkoutAction) || checkoutExpired} onClick={() => void requestWechatCheckout(checkoutOrder)}>
                        {checkoutAction === 'wechat' ? <LoaderCircle className="is-spinning" aria-hidden="true" /> : <RefreshCw aria-hidden="true" />}
                        重新获取
                      </button>
                      <button type="button" disabled={Boolean(checkoutAction)} onClick={() => void switchToManual()}>
                        {checkoutAction === 'manual' ? <LoaderCircle className="is-spinning" aria-hidden="true" /> : <WalletCards aria-hidden="true" />}
                        改用人工付款
                      </button>
                    </>
                  ) : (
                    <button className="business-primary-button" type="button" disabled={Boolean(checkoutAction)} onClick={() => void copyCheckout()}>
                      {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
                      {copied ? '已复制' : '复制订单信息'}
                    </button>
                  )}
                  <button className="is-danger" type="button" disabled={Boolean(checkoutAction)} onClick={() => setCancelConfirming(true)}>取消订单</button>
                  <button type="button" disabled={Boolean(checkoutAction)} onClick={closeCheckout}>暂时关闭</button>
                </div>
              </>
            )}
          </section>
        </div>
      ) : null}
    </main>
  );
}
