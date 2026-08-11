import {
  Boxes,
  Check,
  ChevronDown,
  ClipboardCheck,
  Coins,
  Cpu,
  FlaskConical,
  KeyRound,
  LayoutDashboard,
  ListTodo,
  LogOut,
  Package,
  Plus,
  RefreshCw,
  ReceiptText,
  Save,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  UserRoundCog,
  Users,
  WalletCards,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type WheelEvent } from 'react';
import { businessRequest, patchBusiness, postBusiness, putBusiness } from './businessApi';
import { SkillDeveloperWorkspace } from '../skill-developer/SkillDeveloperWorkspace';
import type {
  AdminDashboardData,
  AdminAuthEvent,
  AdminAiJob,
  AdminPaymentEvents,
  AdminUserRow,
  AiAdminConfiguration,
  AiModelConfig,
  AiProviderConfig,
  BusinessOrder,
  BusinessProduct,
  BusinessUser,
} from './businessTypes';

type AdminTab = 'overview' | 'orders' | 'users' | 'security' | 'products' | 'ai' | 'tasks' | 'skills';

interface AdminConsoleProps {
  user: BusinessUser;
  products: BusinessProduct[];
  onProductsChange: (products: BusinessProduct[]) => void;
  onOpenAccount: () => void;
  onLogout: () => void;
}

function money(cents: number) {
  return `¥${(cents / 100).toLocaleString('zh-CN')}`;
}

function dateLabel(value?: string | null) {
  return value ? new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—';
}

const tabs: Array<{ id: AdminTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'tasks', label: '任务与支付事件', icon: ListTodo },
  { id: 'overview', label: '经营概览', icon: LayoutDashboard },
  { id: 'orders', label: '收款订单', icon: ClipboardCheck },
  { id: 'users', label: '用户与额度', icon: Users },
  { id: 'security', label: '登录安全', icon: ShieldAlert },
  { id: 'ai', label: 'AI 服务', icon: Cpu },
  { id: 'skills', label: 'Skill 管理', icon: FlaskConical },
  { id: 'products', label: '套餐配置', icon: Package },
];

export function AdminConsole({
  user,
  products,
  onProductsChange,
  onOpenAccount,
  onLogout,
}: AdminConsoleProps) {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [dashboard, setDashboard] = useState<AdminDashboardData | null>(null);
  const [orders, setOrders] = useState<BusinessOrder[]>([]);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [authEvents, setAuthEvents] = useState<AdminAuthEvent[]>([]);
  const [aiConfig, setAiConfig] = useState<AiAdminConfiguration | null>(null);
  const [aiJobs, setAiJobs] = useState<AdminAiJob[]>([]);
  const [paymentEvents, setPaymentEvents] = useState<AdminPaymentEvents>({ webhooks: [], transactions: [], refunds: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [orderAction, setOrderAction] = useState<{ order: BusinessOrder; type: 'confirm' | 'cancel' | 'refund' } | null>(null);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [saving, setSaving] = useState('');

  const loadAdmin = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [dashboardResponse, orderResponse, userResponse, authEventResponse, productResponse, aiResponse, jobResponse, paymentEventResponse] = await Promise.all([
        businessRequest<AdminDashboardData>('/api/admin/dashboard'),
        businessRequest<{ orders: BusinessOrder[] }>('/api/admin/orders'),
        businessRequest<{ users: AdminUserRow[] }>('/api/admin/users'),
        businessRequest<{ events: AdminAuthEvent[] }>('/api/admin/auth/events'),
        businessRequest<{ products: BusinessProduct[] }>('/api/admin/products'),
        businessRequest<AiAdminConfiguration>('/api/admin/ai/config'),
        businessRequest<{ jobs: AdminAiJob[] }>('/api/admin/ai/jobs'),
        businessRequest<AdminPaymentEvents>('/api/admin/payments/events'),
      ]);
      setDashboard(dashboardResponse);
      setOrders(orderResponse.orders);
      setUsers(userResponse.users);
      setAuthEvents(authEventResponse.events);
      onProductsChange(productResponse.products);
      setAiConfig(aiResponse);
      setAiJobs(jobResponse.jobs);
      setPaymentEvents(paymentEventResponse);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : '后台数据加载失败。');
    } finally {
      setLoading(false);
    }
  }, [onProductsChange]);

  useEffect(() => {
    void loadAdmin();
  }, [loadAdmin]);

  const selectedUser = useMemo(
    () => users.find((item) => item.id === selectedUserId) ?? null,
    [selectedUserId, users],
  );
  const pendingOrders = orders.filter((order) => order.payment_status === 'pending');

  const handleContentWheelCapture = (event: WheelEvent<HTMLElement>) => {
    const target = event.target;
    if (target instanceof HTMLInputElement && target.type === 'number' && document.activeElement === target) {
      target.blur();
    }
  };

  const runOrderAction = async () => {
    if (!orderAction) return;
    setSaving(`order:${orderAction.order.id}`);
    setError('');
    try {
      await postBusiness(`/api/admin/orders/${orderAction.order.id}/${orderAction.type}`, {
        note: orderAction.type === 'confirm' ? '客服已核对收款' : '客服取消待付订单',
        reason: orderAction.type === 'refund' ? '管理员审核退款' : undefined,
      });
      setNotice(orderAction.type === 'confirm' ? '订单已到账，权益已发放。' : orderAction.type === 'refund' ? '退款请求已提交。' : '订单已取消。');
      setOrderAction(null);
      await loadAdmin();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : '订单处理失败。');
    } finally {
      setSaving('');
    }
  };

  return (
    <main className="business-admin">
      <aside className="business-admin-sidebar">
        <div className="business-admin-brand">
          <span><ShieldCheck aria-hidden="true" /></span>
          <div><strong>运营工作台</strong><small>商业管理后台</small></div>
        </div>
        <nav aria-label="管理后台">
          {tabs.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" className={tab === id ? 'is-active' : ''} onClick={() => setTab(id)}>
              <Icon aria-hidden="true" />{label}
              {id === 'orders' && pendingOrders.length ? <span>{pendingOrders.length}</span> : null}
            </button>
          ))}
        </nav>
        <div className="business-admin-account">
          <span>{user.email}</span>
          <button type="button" onClick={onOpenAccount}><WalletCards aria-hidden="true" />客户视图</button>
          <button type="button" onClick={onLogout}><LogOut aria-hidden="true" />退出登录</button>
        </div>
      </aside>

      <section
        className={'business-admin-main' + (tab === 'skills' ? ' business-admin-main--skills' : '')}
        onWheelCapture={handleContentWheelCapture}
      >
        {tab !== 'skills' ? (
          <>
            <header className="business-admin-header">
              <div>
                <p className="business-eyebrow">后台管理</p>
                <h1>{tabs.find((item) => item.id === tab)?.label}</h1>
              </div>
              <button className="business-icon-button" type="button" title="刷新数据" onClick={() => void loadAdmin()}>
                <RefreshCw aria-hidden="true" className={loading ? 'is-spinning' : ''} />
              </button>
            </header>

            {error ? <div className="business-alert" role="alert">{error}</div> : null}
            {notice ? <div className="business-alert business-alert--success"><Check aria-hidden="true" />{notice}</div> : null}
          </>
        ) : null}

        {tab === 'skills' ? (
          <SkillDeveloperWorkspace
            embedded
            canOpenOperations={false}
            onBack={() => setTab('overview')}
            onOpenOperations={() => undefined}
          />
        ) : null}

        {tab === 'overview' ? (
          <AdminOverview dashboard={dashboard} pendingOrders={pendingOrders} />
        ) : null}
        {tab === 'orders' ? (
          <AdminOrders orders={orders} onAction={setOrderAction} />
        ) : null}
        {tab === 'users' ? (
          <AdminUsers users={users} onManage={setSelectedUserId} />
        ) : null}
        {tab === 'security' ? (
          <AdminAuthSecurity events={authEvents} />
        ) : null}
        {tab === 'ai' && aiConfig ? (
          <AdminAiServices
            config={aiConfig}
            saving={saving}
            onSave={async (key, path, patch) => {
              setSaving(key);
              setError('');
              try {
                await patchBusiness(path, patch);
                setNotice('AI 服务配置已保存。');
                await loadAdmin();
              } catch (requestError) {
                setError(requestError instanceof Error ? requestError.message : 'AI 服务配置保存失败。');
              } finally {
                setSaving('');
              }
            }}
            onCreate={async (patch) => {
              setSaving('ai:model:new');
              setError('');
              try {
                await postBusiness('/api/admin/ai/models', patch);
                setNotice('新模型已经加入价格中心。');
                await loadAdmin();
              } catch (requestError) {
                setError(requestError instanceof Error ? requestError.message : '模型创建失败。');
                throw requestError;
              } finally {
                setSaving('');
              }
            }}
            onCreateProvider={async (patch) => {
              setSaving('ai:provider:new');
              try {
                await postBusiness('/api/admin/ai/providers', patch);
                setNotice('服务商已创建。');
                await loadAdmin();
              } finally {
                setSaving('');
              }
            }}
            onDeleteProvider={async (providerId) => {
              setSaving(`ai:provider:delete:${providerId}`);
              try { await businessRequest(`/api/admin/ai/providers/${providerId}`, { method: 'DELETE' }); setNotice('服务商已删除。'); await loadAdmin(); } finally { setSaving(''); }
            }}
            onDeleteModel={async (modelId) => {
              setSaving(`ai:model:delete:${modelId}`);
              setError('');
              try {
                await businessRequest(`/api/admin/ai/models/${modelId}`, { method: 'DELETE' });
                setNotice('模型已删除。');
                await loadAdmin();
              } catch (requestError) {
                setError(requestError instanceof Error ? requestError.message : '模型删除失败。');
              } finally {
                setSaving('');
              }
            }}
          />
        ) : null}
        {tab === 'tasks' ? (
          <AdminTaskCenter
            jobs={aiJobs}
            events={paymentEvents}
            saving={saving}
            onCancel={async (jobId) => {
              setSaving(`job:${jobId}`);
              setError('');
              try {
                await postBusiness(`/api/admin/ai/jobs/${jobId}/cancel`);
                setNotice('任务已取消，预扣积分已退回。');
                await loadAdmin();
              } catch (requestError) {
                setError(requestError instanceof Error ? requestError.message : '任务取消失败。');
              } finally {
                setSaving('');
              }
            }}
          />
        ) : null}
        {tab === 'products' ? (
          <AdminProducts
            products={products}
            saving={saving}
            onSave={async (productId, patch) => {
              setSaving(`product:${productId}`);
              setError('');
              try {
                await patchBusiness(`/api/admin/products/${productId}`, patch);
                setNotice('套餐配置已保存。');
                await loadAdmin();
              } catch (requestError) {
                setError(requestError instanceof Error ? requestError.message : '套餐保存失败。');
              } finally {
                setSaving('');
              }
            }}
          />
        ) : null}
      </section>

      {selectedUser ? (
        <UserManagementDialog
          user={selectedUser}
          saving={saving}
          onClose={() => setSelectedUserId('')}
          onSaved={async (message) => {
            setNotice(message);
            await loadAdmin();
          }}
          setSaving={setSaving}
          setError={setError}
        />
      ) : null}

      {orderAction ? (
        <div className="business-modal-backdrop" role="presentation" onMouseDown={() => setOrderAction(null)}>
          <section className="business-confirm-modal" role="alertdialog" aria-modal="true" onMouseDown={(event) => event.stopPropagation()}>
            <span className={orderAction.type === 'confirm' ? 'is-success' : 'is-danger'}>
              {orderAction.type === 'confirm' ? <ClipboardCheck aria-hidden="true" /> : <X aria-hidden="true" />}
            </span>
            <h2>{orderAction.type === 'confirm' ? '确认收款并发放权益？' : orderAction.type === 'refund' ? '确认向微信支付发起全额退款？' : '取消这笔订单？'}</h2>
            <p>{orderAction.order.user_email} · {orderAction.order.product_name} · {money(orderAction.order.amount_cents)}</p>
            <code>{orderAction.order.order_no}</code>
            <div>
              <button type="button" onClick={() => setOrderAction(null)}>返回</button>
              <button className={orderAction.type === 'confirm' ? 'business-primary-button' : 'business-danger-button'} type="button" disabled={Boolean(saving)} onClick={() => void runOrderAction()}>
                {saving ? '处理中…' : orderAction.type === 'confirm' ? '确认已收款' : orderAction.type === 'refund' ? '确认退款' : '确认取消'}
              </button>
            </div>
          </section>
        </div>
      ) : null}
    </main>
  );
}

function AdminTaskCenter({
  jobs,
  events,
  saving,
  onCancel,
}: {
  jobs: AdminAiJob[];
  events: AdminPaymentEvents;
  saving: string;
  onCancel: (jobId: string) => Promise<void>;
}) {
  return (
    <div className="business-admin-stack">
      <section className="business-admin-section business-admin-table-section">
        <div className="business-section-heading"><div><h2>AI 任务中心</h2><p>查看每个用户、模型、积分预扣与实际结算状态；运行中的任务可以人工取消。</p></div></div>
        <div className="business-table-wrap">
          <table><thead><tr><th>用户 / 任务</th><th>模型</th><th>状态</th><th>积分</th><th>时间</th><th /></tr></thead>
            <tbody>{jobs.map((job) => (
              <tr key={job.id}>
                <td><span className="business-table-primary">{job.user_email}</span><small>{job.id.slice(0, 12)}</small></td>
                <td>{job.display_name}<small>{job.provider_name} / {job.request_units} 单位</small></td>
                <td><span className={`business-status business-status--${job.status === 'succeeded' ? 'success' : job.status === 'failed' || job.status === 'cancelled' ? 'danger' : 'warning'}`}>{job.status}</span></td>
                <td>{job.charged_points} / {job.reserved_points}</td>
                <td>{dateLabel(job.updated_at)}</td>
                <td>{job.status === 'running' || job.status === 'reserved' ? <button type="button" disabled={saving === `job:${job.id}`} onClick={() => void onCancel(job.id)}>取消任务</button> : null}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </section>
      <section className="business-admin-section business-admin-table-section">
        <div className="business-section-heading"><div><h2><ReceiptText aria-hidden="true" />支付事件与退款</h2><p>回调、支付交易和退款单统一留痕，便于对账与异常处理。</p></div></div>
        <div className="business-table-wrap">
          <table><thead><tr><th>类型</th><th>订单</th><th>状态</th><th>时间</th></tr></thead>
            <tbody>
              {events.webhooks.map((event) => <tr key={`webhook:${String(event.id)}`}><td>回调 {String(event.channel ?? '')}</td><td className="business-mono">{String(event.event_id ?? '')}</td><td>{String(event.status ?? '')}</td><td>{dateLabel(String(event.created_at ?? ''))}</td></tr>)}
              {events.refunds.map((refund) => <tr key={`refund:${String(refund.id)}`}><td>退款</td><td className="business-mono">{String(refund.order_no ?? '')}</td><td>{String(refund.status ?? '')}</td><td>{dateLabel(String(refund.updated_at ?? ''))}</td></tr>)}
              {!events.webhooks.length && !events.refunds.length ? <tr><td colSpan={4} className="business-empty">暂无支付事件</td></tr> : null}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function AdminOverview({ dashboard, pendingOrders }: { dashboard: AdminDashboardData | null; pendingOrders: BusinessOrder[] }) {
  const counts = dashboard?.counts;
  const commerce = dashboard?.commerce;
  return (
    <div className="business-admin-stack">
      <section className="business-stats business-stats--admin">
        <article><span><Users aria-hidden="true" />注册用户</span><strong>{counts?.customers ?? 0}</strong><small>已创建账户</small></article>
        <article><span><ClipboardCheck aria-hidden="true" />待确认订单</span><strong>{counts?.pending_orders ?? 0}</strong><small>等待支付回调或人工核对</small></article>
        <article><span><ShieldCheck aria-hidden="true" />永久版用户</span><strong>{counts?.active_members ?? 0}</strong><small>已开通 Skill Pro 永久权益</small></article>
        <article><span><Coins aria-hidden="true" />累计收入</span><strong>{money(counts?.paid_revenue_cents ?? 0)}</strong><small>{counts?.relay_attention ?? 0} 个中转账户待同步</small></article>
      </section>
      <section className="business-stats business-stats--admin">
        <article><span><Cpu aria-hidden="true" />成功任务</span><strong>{commerce?.succeeded_jobs ?? 0}</strong><small>{commerce?.failed_jobs ?? 0} 个失败任务已退款</small></article>
        <article><span><Coins aria-hidden="true" />消耗积分</span><strong>{commerce?.consumed_points ?? 0}</strong><small>统一 AI 积分结算</small></article>
        <article><span><WalletCards aria-hidden="true" />模型销售额</span><strong>{money(commerce?.retail_amount_fen ?? 0)}</strong><small>按任务价格快照统计</small></article>
        <article><span><ShieldCheck aria-hidden="true" />上游成本</span><strong>{`¥${((commerce?.provider_cost_micros ?? 0) / 1_000_000).toFixed(2)}`}</strong><small>{commerce?.payment_alerts ?? 0} 个支付事件需关注</small></article>
      </section>
      <section className="business-admin-section">
        <div className="business-section-heading"><div><h2>待处理收款</h2><p>自动支付由回调完成；线下收款请进入“收款订单”人工确认。</p></div></div>
        <div className="business-queue-list">
          {pendingOrders.slice(0, 5).map((order) => (
            <div key={order.id}><span>{order.user_email}<small>{order.order_no}</small></span><strong>{order.product_name}</strong><b>{money(order.amount_cents)}</b></div>
          ))}
          {!pendingOrders.length ? <p className="business-empty">当前没有待确认订单</p> : null}
        </div>
      </section>
      <section className="business-admin-section">
        <div className="business-section-heading"><div><h2>最近操作记录</h2><p>订单、调账、Key 绑定和套餐修改都会保留审计记录。</p></div></div>
        <div className="business-audit-list">
          {(dashboard?.recentAudit ?? []).slice(0, 8).map((entry) => (
            <div key={entry.id}><span>{entry.action}</span><code>{entry.target_type}:{entry.target_id.slice(0, 8)}</code><small>{entry.actor_email ?? '系统'} · {dateLabel(entry.created_at)}</small></div>
          ))}
        </div>
      </section>
    </div>
  );
}

function AdminOrders({ orders, onAction }: { orders: BusinessOrder[]; onAction: (action: { order: BusinessOrder; type: 'confirm' | 'cancel' | 'refund' }) => void }) {
  return (
    <section className="business-admin-section business-admin-table-section">
      <div className="business-section-heading"><div><h2>全部订单</h2><p>自动支付会直接到账；线下收款核对后再确认，同一订单不会重复发放。</p></div></div>
      <div className="business-table-wrap">
        <table><thead><tr><th>订单/用户</th><th>商品</th><th>金额</th><th>状态</th><th>时间</th><th>操作</th></tr></thead>
          <tbody>{orders.map((order) => (
            <tr key={order.id}>
              <td><span className="business-table-primary business-mono">{order.order_no}</span><small>{order.user_email}</small></td>
              <td>{order.product_name}</td><td>{money(order.amount_cents)}</td>
              <td><span className={`business-status business-status--${order.payment_status === 'paid' ? 'success' : order.payment_status === 'pending' ? 'warning' : 'muted'}`}>{order.payment_status === 'paid' ? '已到账' : order.payment_status === 'pending' ? '待确认' : '已取消'}</span></td>
              <td>{dateLabel(order.created_at)}</td>
              <td>{order.payment_status === 'pending' ? <div className="business-table-actions"><button className="is-success" type="button" onClick={() => onAction({ order, type: 'confirm' })}>确认到账</button><button type="button" onClick={() => onAction({ order, type: 'cancel' })}>取消</button></div> : order.payment_status === 'paid' && order.payment_channel?.startsWith('wechat') ? <div className="business-table-actions"><button type="button" onClick={() => onAction({ order, type: 'refund' })}>发起退款</button></div> : '—'}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </section>
  );
}

function AdminUsers({ users, onManage }: { users: AdminUserRow[]; onManage: (id: string) => void }) {
  return (
    <section className="business-admin-section business-admin-table-section">
      <div className="business-section-heading"><div><h2>用户账户</h2><p>统一积分由本站账本结算；独立中转 Key 作为共享平台密钥之外的兼容通道保留。</p></div></div>
      <div className="business-table-wrap">
        <table><thead><tr><th>用户</th><th>登录方式</th><th>最后登录</th><th>永久版</th><th>AI 积分</th><th>备用中转 Key</th><th>操作</th></tr></thead>
          <tbody>{users.map((item) => (
            <tr key={item.id}>
              <td><span className="business-table-primary">{item.email ?? item.phone ?? item.id.slice(0, 8)}</span><small>注册 {dateLabel(item.created_at)}</small></td>
              <td><span className="business-status business-status--muted">{item.login_methods?.split(',').join(' + ') ?? '未验证'}</span>{item.phone && item.email ? <small>{item.phone}</small> : null}</td>
              <td>{dateLabel(item.last_login_at)}</td>
              <td>{item.lifetime_access ? <span className="business-status business-status--success">永久有效</span> : item.operations_access && item.membership_expires_at && Date.parse(item.membership_expires_at) > Date.now() ? <span className="business-status business-status--success">有效至 {dateLabel(item.membership_expires_at)}</span> : <span className="business-status business-status--muted">未开通</span>}</td>
              <td>{item.wallet_balance}</td><td className="business-mono">{item.external_key_id ?? '未绑定'}</td>
              <td><button type="button" onClick={() => onManage(item.id)}><Settings2 aria-hidden="true" />管理</button></td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </section>
  );
}

function AdminAuthSecurity({ events }: { events: AdminAuthEvent[] }) {
  return (
    <section className="business-admin-section business-admin-table-section">
      <div className="business-section-heading">
        <div><h2>登录与身份事件</h2><p>登录、验证码、身份绑定和风控拦截均保留审计记录；IP 只保存不可逆摘要。</p></div>
      </div>
      <div className="business-table-wrap">
        <table>
          <thead><tr><th>账户</th><th>事件</th><th>结果</th><th>标识</th><th>设备 / IP 摘要</th><th>时间</th></tr></thead>
          <tbody>
            {events.map((event) => (
              <tr key={event.id}>
                <td><span className="business-table-primary">{event.user_email ?? event.user_phone ?? '未识别账户'}</span><small>{event.user_id?.slice(0, 12) ?? '匿名请求'}</small></td>
                <td className="business-mono">{event.event_type}</td>
                <td><span className={`business-status business-status--${event.result === 'success' ? 'success' : event.result === 'blocked' ? 'warning' : 'danger'}`}>{event.result}</span></td>
                <td>{event.identifier_masked ?? '-'}</td>
                <td><span className="business-auth-event-device">{event.user_agent || '未知设备'}</span><small className="business-mono">{event.ip_hash?.slice(0, 12) ?? '-'}</small></td>
                <td>{dateLabel(event.created_at)}</td>
              </tr>
            ))}
            {!events.length ? <tr><td colSpan={6} className="business-empty">暂无登录事件</td></tr> : null}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function AdminProducts({ products, saving, onSave }: { products: BusinessProduct[]; saving: string; onSave: (id: string, patch: Record<string, unknown>) => Promise<void> }) {
  return (
    <section className="business-admin-section">
      <div className="business-section-heading"><div><h2>在售商品</h2><p>永久版一次开通；到账积分与充值积分进入同一 AI 余额且永久有效。</p></div></div>
      <div className="business-product-editor">
        {products.map((product) => <ProductEditor key={product.id} product={product} saving={saving === `product:${product.id}`} onSave={onSave} />)}
      </div>
    </section>
  );
}

function ProductEditor({ product, saving, onSave }: { product: BusinessProduct; saving: boolean; onSave: (id: string, patch: Record<string, unknown>) => Promise<void> }) {
  const [draft, setDraft] = useState(product);
  useEffect(() => setDraft(product), [product]);
  const numberField = (field: 'priceCents' | 'grantedAiPoints', value: string) => setDraft((current) => ({ ...current, [field]: Number.parseInt(value || '0', 10) }));
  return (
    <article>
      <header><span>{product.kind === 'membership' ? <ShieldCheck aria-hidden="true" /> : <Boxes aria-hidden="true" />}</span><div><strong>{product.name}</strong><small>{product.id}</small></div><label className="business-switch"><input type="checkbox" checked={draft.active} onChange={(event) => setDraft((current) => ({ ...current, active: event.target.checked }))} /><span />上架</label></header>
      <div className="business-product-fields">
        <label><span>名称</span><input value={draft.name} onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))} /></label>
        <label className="is-wide"><span>说明</span><input value={draft.description} onChange={(event) => setDraft((current) => ({ ...current, description: event.target.value }))} /></label>
        <label><span>价格（分）</span><input type="number" min="0" value={draft.priceCents} onChange={(event) => numberField('priceCents', event.target.value)} /></label>
        <label><span>权益类型</span><input value={product.kind === 'membership' ? '永久使用' : '积分充值'} readOnly aria-readonly="true" /></label>
        <label><span>到账 AI 积分</span><input type="number" min="0" value={draft.grantedAiPoints} onChange={(event) => numberField('grantedAiPoints', event.target.value)} /></label>
      </div>
      <button
        className="business-primary-button"
        type="button"
        disabled={saving}
        onClick={() => void onSave(product.id, {
          name: draft.name,
          description: draft.description,
          priceCents: draft.priceCents,
          membershipDays: product.kind === 'membership' ? 0 : draft.membershipDays,
          grantedAiPoints: draft.grantedAiPoints,
          active: draft.active,
        })}
      >
        <Save aria-hidden="true" />{saving ? '保存中…' : '保存套餐'}
      </button>
    </article>
  );
}

function AdminAiServices({
  config,
  saving,
  onSave,
  onCreate,
  onCreateProvider,
  onDeleteProvider,
  onDeleteModel,
}: {
  config: AiAdminConfiguration;
  saving: string;
  onSave: (key: string, path: string, patch: Record<string, unknown>) => Promise<void>;
  onCreate: (patch: Record<string, unknown>) => Promise<void>;
  onCreateProvider: (patch: Record<string, unknown>) => Promise<void>;
  onDeleteProvider: (providerId: string) => Promise<void>;
  onDeleteModel: (modelId: string) => Promise<void>;
}) {
  const [settings, setSettings] = useState({
    enabled: Boolean(config.settings.enabled),
    textEnabled: Boolean(config.settings.text_enabled),
    imageEnabled: Boolean(config.settings.image_enabled),
    videoEnabled: Boolean(config.settings.video_enabled),
    audioEnabled: Boolean(config.settings.audio_enabled),
    pointsPerCny: config.settings.points_per_cny,
  });
  useEffect(() => setSettings({
    enabled: Boolean(config.settings.enabled),
    textEnabled: Boolean(config.settings.text_enabled),
    imageEnabled: Boolean(config.settings.image_enabled),
    videoEnabled: Boolean(config.settings.video_enabled),
    audioEnabled: Boolean(config.settings.audio_enabled),
    pointsPerCny: config.settings.points_per_cny,
  }), [config.settings]);

  const capabilitySwitches = [
    ['textEnabled', '语言模型'],
    ['imageEnabled', '图片模型'],
    ['videoEnabled', '视频模型'],
    ['audioEnabled', '音频模型'],
  ] as const;

  return (
    <div className="business-admin-stack business-ai-admin">
      <section className="business-admin-section">
        <div className="business-section-heading">
          <div><h2>平台 AI 总控</h2><p>任一层级关闭后都不会请求上游，也不会扣除用户积分。</p></div>
          <label className="business-switch business-switch--prominent">
            <input type="checkbox" checked={settings.enabled} onChange={(event) => setSettings((current) => ({ ...current, enabled: event.target.checked }))} />
            <span />{settings.enabled ? '服务开启' : '服务关闭'}
          </label>
        </div>
        <div className="business-ai-switches">
          {capabilitySwitches.map(([key, label]) => (
            <label key={key}>
              <input type="checkbox" checked={settings[key]} onChange={(event) => setSettings((current) => ({ ...current, [key]: event.target.checked }))} />
              <span>{label}</span>
            </label>
          ))}
          <label className="business-ai-rate">
            <span>积分汇率</span>
            <input type="number" min="1" value={settings.pointsPerCny} onChange={(event) => setSettings((current) => ({ ...current, pointsPerCny: Number.parseInt(event.target.value || '1', 10) }))} />
            <small>积分 = ¥1</small>
          </label>
        </div>
        <button className="business-primary-button" type="button" disabled={saving === 'ai:settings'} onClick={() => void onSave('ai:settings', '/api/admin/ai/settings', settings)}>
          <Save aria-hidden="true" />{saving === 'ai:settings' ? '保存中…' : '保存总控设置'}
        </button>
      </section>

      <section className="business-admin-section">
        <div className="business-section-heading"><div><h2>API 服务商</h2><p>共享密钥只在服务器加密保存。留空密钥时，不会覆盖已经保存的值。</p></div></div>
        <div className="business-ai-provider-list">
          {config.providers.map((provider) => (
            <AiProviderEditor key={provider.id} provider={provider} saving={saving === `ai:provider:${provider.id}`} onSave={(patch) => onSave(`ai:provider:${provider.id}`, `/api/admin/ai/providers/${provider.id}`, patch)} onDelete={() => void onDeleteProvider(provider.id)} />
          ))}
        </div>
        <NewAiProviderForm saving={saving === 'ai:provider:new'} onCreate={onCreateProvider} />
      </section>

      <section className="business-admin-section business-admin-table-section">
        <div className="business-section-heading"><div><h2>模型与价格</h2><p>上游成本用于利润统计，用户售价自动换算积分；历史任务始终保留当时的价格快照。</p></div></div>
        <NewAiModelForm providers={config.providers} pointsPerCny={settings.pointsPerCny} saving={saving === 'ai:model:new'} onCreate={onCreate} />
        <div className="business-ai-model-list">
          {config.models.map((model) => (
            <AiModelEditor key={model.id} model={model} pointsPerCny={settings.pointsPerCny} saving={saving === `ai:model:${model.id}` || saving === `ai:model:delete:${model.id}`} onSave={(patch) => onSave(`ai:model:${model.id}`, `/api/admin/ai/models/${model.id}`, patch)} onDelete={() => void onDeleteModel(model.id)} />
          ))}
        </div>
      </section>
    </div>
  );
}

function NewAiProviderForm({ saving, onCreate }: { saving: boolean; onCreate: (patch: Record<string, unknown>) => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  if (!open) return <button className="business-ai-add-button" type="button" onClick={() => setOpen(true)}><Plus aria-hidden="true" />新增 API 服务商</button>;
  return (
    <div className="business-ai-new-model">
      <div className="business-ai-new-model-heading"><div><strong>新增 API 服务商</strong></div><button type="button" onClick={() => setOpen(false)}><X aria-hidden="true" /><span>取消</span></button></div>
      <div className="business-ai-new-model-fields">
        <label><span>名称</span><input value={name} onChange={(event) => setName(event.target.value)} /></label>
        <label><span>Base URL</span><input value={baseUrl} onChange={(event) => setBaseUrl(event.target.value)} placeholder="https://relay.example.com/v1" /></label>
        <label><span>API Key</span><input type="password" value={apiKey} onChange={(event) => setApiKey(event.target.value)} /></label>
      </div>
      <button className="business-primary-button" type="button" disabled={saving || !name.trim()} onClick={() => void onCreate({ name, baseUrl, apiKey, protocol: 'openai-compatible', capabilities: ['text', 'image', 'video', 'audio'], maxConcurrency: 4, timeoutMs: 180000, enabled: false }).then(() => { setOpen(false); setName(''); setBaseUrl(''); setApiKey(''); })}><Plus aria-hidden="true" />{saving ? '创建中...' : '创建服务商'}</button>
    </div>
  );
}

function NewAiModelForm({
  providers,
  pointsPerCny,
  saving,
  onCreate,
}: {
  providers: AiProviderConfig[];
  pointsPerCny: number;
  saving: boolean;
  onCreate: (patch: Record<string, unknown>) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [modelId, setModelId] = useState('');
  const [capability, setCapability] = useState<AiModelConfig['capability']>('image');
  const [billingUnit, setBillingUnit] = useState<AiModelConfig['billing_unit']>('image');
  const [upstreamCost, setUpstreamCost] = useState(0);
  const [retailPrice, setRetailPrice] = useState(0);
  const [providerId, setProviderId] = useState(providers[0]?.id ?? 'platform-managed');
  const [inputPointsPerMillion, setInputPointsPerMillion] = useState(0);
  const [outputPointsPerMillion, setOutputPointsPerMillion] = useState(0);
  const endpointByCapability: Record<AiModelConfig['capability'], string> = {
    text: 'chat/completions',
    image: 'images/generations',
    video: 'videos/generations',
    audio: 'audio/speech',
    multimodal: 'chat/completions',
  };
  const pointsCost = Math.max(0, Math.ceil(retailPrice * pointsPerCny));
  if (!open) {
    return <button className="business-ai-add-button" type="button" onClick={() => setOpen(true)}><Plus aria-hidden="true" />新增模型</button>;
  }
  return (
    <div className="business-ai-new-model">
      <div className="business-ai-new-model-heading"><div><strong>新增模型</strong><small>创建后仍可在下方继续调整价格和开关。</small></div><button type="button" onClick={() => setOpen(false)}><X aria-hidden="true" /><span>取消</span></button></div>
      <div className="business-ai-new-model-fields">
        <label><span>API 服务商</span><select value={providerId} onChange={(event) => setProviderId(event.target.value)}>{providers.map((provider) => <option key={provider.id} value={provider.id}>{provider.name}</option>)}</select></label>
        <label><span>显示名称</span><input value={displayName} onChange={(event) => setDisplayName(event.target.value)} /></label>
        <label><span>中转模型 ID</span><input value={modelId} onChange={(event) => setModelId(event.target.value)} /></label>
        <label><span>模型类型</span><select value={capability} onChange={(event) => setCapability(event.target.value as AiModelConfig['capability'])}><option value="text">语言</option><option value="image">图片</option><option value="video">视频</option><option value="audio">音频</option><option value="multimodal">多模态</option></select></label>
        <label><span>计费单位</span><select value={billingUnit} onChange={(event) => setBillingUnit(event.target.value as AiModelConfig['billing_unit'])}><option value="request">每次请求</option><option value="image">每张图片</option><option value="second">每秒</option><option value="token">Token</option><option value="character">字符</option></select></label>
        <label><span>上游成本（元）</span><input type="number" min="0" step="0.000001" value={upstreamCost} onChange={(event) => setUpstreamCost(Number(event.target.value || 0))} /></label>
        <label><span>用户售价（元）</span><input type="number" min="0" step="0.01" value={retailPrice} onChange={(event) => setRetailPrice(Number(event.target.value || 0))} /></label>
        {billingUnit === 'token' ? <><label><span>输入 / 百万 Token</span><input type="number" min="0" value={inputPointsPerMillion} onChange={(event) => setInputPointsPerMillion(Number(event.target.value || 0))} /></label><label><span>输出 / 百万 Token</span><input type="number" min="0" value={outputPointsPerMillion} onChange={(event) => setOutputPointsPerMillion(Number(event.target.value || 0))} /></label></> : null}
        <div><span>自动换算</span><strong>{pointsCost} 积分</strong></div>
      </div>
      <button className="business-primary-button" type="button" disabled={saving || !displayName.trim() || !modelId.trim()} onClick={() => void onCreate({
        providerId,
        displayName,
        modelId,
        capability,
        endpointPath: endpointByCapability[capability],
        billingUnit,
        upstreamCostMicros: Math.round(upstreamCost * 1_000_000),
        upstreamCurrency: 'CNY',
        retailPriceFen: Math.round(retailPrice * 100),
        pointsCost,
        inputPointsPerMillion,
        outputPointsPerMillion,
        enabled: false,
      }).then(() => {
        setOpen(false);
        setDisplayName('');
        setModelId('');
      }).catch(() => undefined)}><Plus aria-hidden="true" />{saving ? '创建中…' : '创建模型'}</button>
    </div>
  );
}

function AiProviderEditor({
  provider,
  saving,
  onSave,
  onDelete,
}: {
  provider: AiProviderConfig;
  saving: boolean;
  onSave: (patch: Record<string, unknown>) => Promise<void>;
  onDelete: () => void;
}) {
  const [name, setName] = useState(provider.name);
  const [baseUrl, setBaseUrl] = useState(provider.base_url);
  const [apiKey, setApiKey] = useState('');
  const [enabled, setEnabled] = useState(Boolean(provider.enabled));
  const [timeoutMs, setTimeoutMs] = useState(provider.timeout_ms);
  const [maxConcurrency, setMaxConcurrency] = useState(provider.max_concurrency);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState('');
  useEffect(() => {
    setName(provider.name);
    setBaseUrl(provider.base_url);
    setApiKey('');
    setEnabled(Boolean(provider.enabled));
    setTimeoutMs(provider.timeout_ms);
    setMaxConcurrency(provider.max_concurrency);
    setTestResult('');
  }, [provider]);
  return (
    <div className="business-ai-provider-row">
      <div className="business-ai-row-title">
        <span><KeyRound aria-hidden="true" /></span>
        <div><strong>{provider.name}</strong><small>{provider.protocol} · {provider.has_api_key ? '密钥已配置' : '密钥未配置'}</small></div>
        <label className="business-switch"><input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} /><span />启用</label>
      </div>
      <div className="business-ai-provider-fields">
        <label><span>服务商名称</span><input value={name} onChange={(event) => setName(event.target.value)} /></label>
        <label className="is-wide"><span>API Base URL</span><input inputMode="url" value={baseUrl} onChange={(event) => setBaseUrl(event.target.value)} placeholder="https://relay.example.com/v1" /></label>
        <label className="is-wide"><span>API Key</span><input type="password" value={apiKey} onChange={(event) => setApiKey(event.target.value)} placeholder={provider.has_api_key ? '已保存，留空保持不变' : '输入平台共享密钥'} /></label>
        <label><span>超时（毫秒）</span><input type="number" min="1000" value={timeoutMs} onChange={(event) => setTimeoutMs(Number.parseInt(event.target.value || '1000', 10))} /></label>
        <label><span>最大并发</span><input type="number" min="1" max="100" value={maxConcurrency} onChange={(event) => setMaxConcurrency(Number.parseInt(event.target.value || '1', 10))} /></label>
      </div>
      <div className="business-ai-provider-actions">
        {testResult ? <span role="status">{testResult}</span> : null}
        <button type="button" disabled={saving} onClick={() => void onSave({ name, baseUrl, apiKey, enabled, timeoutMs, maxConcurrency })}>
          <Save aria-hidden="true" />{saving ? '保存中…' : '保存服务商'}
        </button>
        <button type="button" disabled={testing || !provider.has_api_key} onClick={() => {
          setTesting(true);
          setTestResult('');
          void postBusiness<{ latencyMs: number }>(`/api/admin/ai/providers/${provider.id}/test`)
            .then((result) => setTestResult(`连接正常 · ${result.latencyMs}ms`))
            .catch((requestError) => setTestResult(requestError instanceof Error ? requestError.message : '连接测试失败。'))
            .finally(() => setTesting(false));
        }}><RefreshCw aria-hidden="true" className={testing ? 'is-spinning' : ''} />{testing ? '测试中…' : '测试连接'}</button>
        {provider.id !== 'platform-managed' ? <button type="button" disabled={saving} onClick={onDelete}><X aria-hidden="true" />删除</button> : null}
      </div>
    </div>
  );
}

function AiModelEditor({
  model,
  pointsPerCny,
  saving,
  onSave,
  onDelete,
}: {
  model: AiModelConfig;
  pointsPerCny: number;
  saving: boolean;
  onSave: (patch: Record<string, unknown>) => Promise<void>;
  onDelete: () => void;
}) {
  const [displayName, setDisplayName] = useState(model.display_name);
  const [upstreamCost, setUpstreamCost] = useState(model.upstream_cost_micros / 1_000_000);
  const [retailPrice, setRetailPrice] = useState(model.retail_price_fen / 100);
  const [pointsCost, setPointsCost] = useState(model.points_cost);
  const [inputPointsPerMillion, setInputPointsPerMillion] = useState(model.input_points_per_million ?? 0);
  const [outputPointsPerMillion, setOutputPointsPerMillion] = useState(model.output_points_per_million ?? 0);
  const [enabled, setEnabled] = useState(Boolean(model.enabled));
  const [expanded, setExpanded] = useState(true);
  useEffect(() => {
    setDisplayName(model.display_name);
    setUpstreamCost(model.upstream_cost_micros / 1_000_000);
    setRetailPrice(model.retail_price_fen / 100);
    setPointsCost(model.points_cost);
    setInputPointsPerMillion(model.input_points_per_million ?? 0);
    setOutputPointsPerMillion(model.output_points_per_million ?? 0);
    setEnabled(Boolean(model.enabled));
  }, [model]);
  const margin = retailPrice > 0 ? ((retailPrice - upstreamCost) / retailPrice) * 100 : 0;
  const updateRetail = (value: string) => {
    const next = Number(value || 0);
    setRetailPrice(next);
    setPointsCost(Math.max(0, Math.ceil(next * pointsPerCny)));
  };
  const editorId = `ai-model-editor-${model.id}`;
  return (
    <div className="business-ai-model-row">
      <button
        className="business-ai-model-summary"
        type="button"
        aria-expanded={expanded}
        aria-controls={editorId}
        onClick={() => setExpanded((current) => !current)}
      >
        <span className="business-ai-model-identity">
          <span className="business-ai-model-icon"><SlidersHorizontal aria-hidden="true" /></span>
          <span className="business-ai-model-copy"><strong>{displayName}</strong><small>{model.model_id} · {model.capability} / {model.billing_unit}</small></span>
        </span>
        <span className="business-ai-model-snapshot"><small>售价 / 每单位</small><strong>¥{retailPrice.toLocaleString('zh-CN')} · {pointsCost} 积分</strong></span>
        <span className={`business-ai-model-status ${enabled ? 'is-enabled' : ''}`}>{enabled ? '已启用' : '已停用'}</span>
        <ChevronDown className={expanded ? 'is-expanded' : ''} aria-hidden="true" />
      </button>
      {expanded ? (
        <div className="business-ai-model-fields" id={editorId}>
          <label><span>显示名称</span><input value={displayName} onChange={(event) => setDisplayName(event.target.value)} /></label>
          <label><span>上游成本（元）</span><input type="number" min="0" step="0.000001" value={upstreamCost} onChange={(event) => setUpstreamCost(Number(event.target.value || 0))} /></label>
          <label><span>用户售价（元）</span><input type="number" min="0" step="0.01" value={retailPrice} onChange={(event) => updateRetail(event.target.value)} /></label>
          <label><span>每单位积分</span><input type="number" min="0" value={pointsCost} onChange={(event) => setPointsCost(Number.parseInt(event.target.value || '0', 10))} /></label>
          {model.billing_unit === 'token' ? <><label><span>输入 / 百万 Token</span><input type="number" min="0" value={inputPointsPerMillion} onChange={(event) => setInputPointsPerMillion(Number(event.target.value || 0))} /></label><label><span>输出 / 百万 Token</span><input type="number" min="0" value={outputPointsPerMillion} onChange={(event) => setOutputPointsPerMillion(Number(event.target.value || 0))} /></label></> : null}
          <div className="business-ai-margin"><span>预计毛利率</span><strong className={margin < 0 ? 'is-negative' : ''}>{margin.toFixed(1)}%</strong></div>
          <label className="business-switch"><input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} /><span />启用</label>
          <div className="business-ai-model-actions">
            <button type="button" disabled={saving} onClick={() => void onSave({
              displayName,
              upstreamCostMicros: Math.round(upstreamCost * 1_000_000),
              upstreamCurrency: model.upstream_currency,
              retailPriceFen: Math.round(retailPrice * 100),
              pointsCost,
              inputPointsPerMillion,
              outputPointsPerMillion,
              pricingDimensions: model.pricing_dimensions,
              enabled,
            })}><Save aria-hidden="true" />{saving ? '保存中…' : '保存模型'}</button>
            <button className="is-danger" type="button" disabled={saving} onClick={onDelete}><X aria-hidden="true" />删除模型</button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function UserManagementDialog({ user, saving, onClose, onSaved, setSaving, setError }: { user: AdminUserRow; saving: string; onClose: () => void; onSaved: (message: string) => Promise<void>; setSaving: (value: string) => void; setError: (value: string) => void }) {
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('人工充值或售后调整');
  const [externalKeyId, setExternalKeyId] = useState(user.external_key_id ?? '');
  const [key, setKey] = useState('');
  const [syncedQuota, setSyncedQuota] = useState(String(user.desired_quota));
  const run = async (id: string, request: () => Promise<unknown>, message: string) => {
    setSaving(id); setError('');
    try { await request(); await onSaved(message); } catch (requestError) { setError(requestError instanceof Error ? requestError.message : '操作失败。'); } finally { setSaving(''); }
  };
  return (
    <div className="business-modal-backdrop" role="presentation" onMouseDown={onClose}>
      <section className="business-user-dialog" role="dialog" aria-modal="true" aria-labelledby="manage-user-title" onMouseDown={(event) => event.stopPropagation()}>
        <section><div><ShieldCheck aria-hidden="true" /><span><strong>账户状态</strong><small>{user.status === 'frozen' ? '当前已冻结' : '当前可正常登录和调用服务'}</small></span></div><div className="business-inline-form business-inline-form--short"><button type="button" disabled={saving === 'status'} onClick={() => void run('status', () => patchBusiness(`/api/admin/users/${user.id}/status`, { status: user.status === 'frozen' ? 'active' : 'frozen' }), user.status === 'frozen' ? '用户已解冻。' : '用户已冻结。')}>{user.status === 'frozen' ? '解冻账户' : '冻结账户'}</button></div></section>
        <header><div><p className="business-eyebrow">用户账户</p><h2 id="manage-user-title">{user.email}</h2></div><button className="business-modal-close" type="button" onClick={onClose}><X aria-hidden="true" /></button></header>
        <div className="business-user-balance"><span>当前 AI 积分<strong>{user.wallet_balance}</strong></span><span>备用中转额度<strong>{user.desired_quota}</strong></span><span>旧通道已同步<strong>{user.synced_quota}</strong></span></div>
        <section><div><UserRoundCog aria-hidden="true" /><span><strong>人工调整 AI 积分</strong><small>正数增加、负数扣减，全部进入不可变流水。</small></span></div><div className="business-inline-form"><input type="number" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="例如 500" /><input value={reason} onChange={(event) => setReason(event.target.value)} placeholder="调账原因" /><button type="button" disabled={saving === 'wallet'} onClick={() => void run('wallet', () => postBusiness(`/api/admin/users/${user.id}/wallet-adjustment`, { amount: Number.parseInt(amount, 10), reason }), 'AI 积分已调整。')}>确认调整</button></div></section>
        <section><div><Settings2 aria-hidden="true" /><span><strong>绑定独立中转 Key</strong><small>Key 密文保存；界面不会再显示完整 Key。</small></span></div><div className="business-inline-form"><input value={externalKeyId} onChange={(event) => setExternalKeyId(event.target.value)} placeholder="中转站 Key ID" /><input type="password" value={key} onChange={(event) => setKey(event.target.value)} placeholder="实际 Key（可选）" /><button type="button" disabled={saving === 'relay'} onClick={() => void run('relay', () => putBusiness(`/api/admin/users/${user.id}/relay-key`, { externalKeyId, key }), '中转 Key 已绑定。')}>保存 Key</button></div></section>
        <section><div><RefreshCw aria-hidden="true" /><span><strong>标记中转额度已同步</strong><small>先在你的中转站设置额度，再在这里登记实际已同步值。</small></span></div><div className="business-inline-form business-inline-form--short"><input type="number" min="0" value={syncedQuota} onChange={(event) => setSyncedQuota(event.target.value)} /><button type="button" disabled={saving === 'sync'} onClick={() => void run('sync', () => postBusiness(`/api/admin/users/${user.id}/relay-synced`, { syncedQuota: Number.parseInt(syncedQuota, 10) }), '中转额度已标记同步。')}>确认已同步</button></div></section>
      </section>
    </div>
  );
}
