import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  Check,
  ChevronDown,
  ClipboardCheck,
  Coins,
  Cpu,
  FlaskConical,
  Gift,
  History,
  KeyRound,
  LayoutDashboard,
  ListTodo,
  LogOut,
  Package,
  Plus,
  Search,
  RefreshCw,
  ReceiptText,
  RotateCcw,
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
import { useCallback, useEffect, useMemo, useRef, useState, type WheelEvent } from 'react';
import { businessRequest, patchBusiness, postBusiness } from './businessApi';
import { SkillDeveloperWorkspace } from '../skill-developer/SkillDeveloperWorkspace';
import type {
  AdminDashboardData,
  AdminAuthEvent,
  AdminAiJob,
  AdminAiPersonalModelBindingConfig,
  AdminAiPersonalProviderModelConfig,
  AdminAiPersonalProviderConfig,
  AdminAiPersonalRouteConfig,
  AdminPaymentEvents,
  AdminRefund,
  AdminUserRow,
  AiAdminConfiguration,
  AiModelConfig,
  AiProviderConfig,
  BusinessOrder,
  BusinessProduct,
  BusinessUser,
  ProductAuditEntry,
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

const aiCapabilityLabels = {
  text: '语言',
  image: '图片',
  video: '视频',
  audio: '音频',
  multimodal: '多模态',
} as const;

function aiCapabilityLabel(value: string) {
  return aiCapabilityLabels[value as keyof typeof aiCapabilityLabels] ?? value;
}

function describeAiCapabilities(capabilities: string[]) {
  return capabilities.map((value) => aiCapabilityLabel(value)).join(' · ');
}

function normalizeSearchTokens(value: string) {
  return value.trim().toLowerCase().split(/\s+/).filter(Boolean);
}

function providerSearchText(
  provider: {
    name: string;
    protocol: string;
    base_url: string;
    capabilities: string[];
  },
  modelText: string,
  modelCount: number,
) {
  return [
    provider.name,
    provider.protocol,
    provider.base_url,
    describeAiCapabilities(provider.capabilities),
    modelText,
    String(modelCount),
  ].join(' ').toLowerCase();
}

const tabs: Array<{ id: AdminTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'tasks', label: '任务与支付事件', icon: ListTodo },
  { id: 'overview', label: '经营概览', icon: LayoutDashboard },
  { id: 'orders', label: '收款订单', icon: ClipboardCheck },
  { id: 'users', label: '用户与积分', icon: Users },
  { id: 'security', label: '登录安全', icon: ShieldAlert },
  { id: 'ai', label: 'AI 服务', icon: Cpu },
  { id: 'skills', label: 'Skill 管理', icon: FlaskConical },
  { id: 'products', label: '商品与积分包', icon: Package },
];

export function AdminConsole({
  user,
  products,
  onProductsChange,
  onOpenAccount,
  onLogout,
}: AdminConsoleProps) {
  const [tab, setTab] = useState<AdminTab>(() => {
    if (typeof window === 'undefined') return 'overview';
    const requested = new URLSearchParams(window.location.search).get('adminTab');
    return tabs.some((item) => item.id === requested) ? requested as AdminTab : 'overview';
  });
  const [dashboard, setDashboard] = useState<AdminDashboardData | null>(null);
  const [orders, setOrders] = useState<BusinessOrder[]>([]);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [authEvents, setAuthEvents] = useState<AdminAuthEvent[]>([]);
  const [aiConfig, setAiConfig] = useState<AiAdminConfiguration | null>(null);
  const [aiJobs, setAiJobs] = useState<AdminAiJob[]>([]);
  const [paymentEvents, setPaymentEvents] = useState<AdminPaymentEvents>({ webhooks: [], transactions: [], refunds: [] });
  const [productAudits, setProductAudits] = useState<ProductAuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [orderAction, setOrderAction] = useState<{ order: BusinessOrder; type: 'confirm' | 'cancel' | 'refund' } | null>(null);
  const [orderSearch, setOrderSearch] = useState('');
  const [appliedOrderSearch, setAppliedOrderSearch] = useState('');
  const [selectedUserId, setSelectedUserId] = useState('');
  const [saving, setSaving] = useState('');
  const navigationRef = useRef<HTMLElement>(null);

  const loadAdmin = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [dashboardResponse, orderResponse, userResponse, authEventResponse, productResponse, productAuditResponse, aiResponse, jobResponse, paymentEventResponse] = await Promise.all([
        businessRequest<AdminDashboardData>('/api/admin/dashboard'),
        businessRequest<{ orders: BusinessOrder[] }>(appliedOrderSearch
          ? `/api/admin/orders?orderNo=${encodeURIComponent(appliedOrderSearch)}`
          : '/api/admin/orders'),
        businessRequest<{ users: AdminUserRow[] }>('/api/admin/users'),
        businessRequest<{ events: AdminAuthEvent[] }>('/api/admin/auth/events'),
        businessRequest<{ products: BusinessProduct[] }>('/api/admin/products'),
        businessRequest<{ audits: ProductAuditEntry[] }>('/api/admin/products/audit'),
        businessRequest<AiAdminConfiguration>('/api/admin/ai/config'),
        businessRequest<{ jobs: AdminAiJob[] }>('/api/admin/ai/jobs'),
        businessRequest<AdminPaymentEvents>('/api/admin/payments/events'),
      ]);
      setDashboard(dashboardResponse);
      setOrders(orderResponse.orders);
      setUsers(userResponse.users);
      setAuthEvents(authEventResponse.events);
      onProductsChange(productResponse.products);
      setProductAudits(productAuditResponse.audits);
      setAiConfig(aiResponse);
      setAiJobs(jobResponse.jobs);
      setPaymentEvents(paymentEventResponse);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : '后台数据加载失败。');
    } finally {
      setLoading(false);
    }
  }, [appliedOrderSearch, onProductsChange]);

  useEffect(() => {
    void loadAdmin();
  }, [loadAdmin]);

  useEffect(() => {
    navigationRef.current
      ?.querySelector<HTMLElement>(`[data-admin-tab="${tab}"]`)
      ?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [tab]);

  const selectTab = (next: AdminTab) => {
    setTab(next);
    const url = new URL(window.location.href);
    url.searchParams.set('adminTab', next);
    window.history.replaceState({}, '', url);
  };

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

  const runRefundAction = async (refundNo: string, action: 'sync' | 'retry') => {
    setSaving(`refund:${refundNo}:${action}`);
    setError('');
    try {
      await postBusiness(`/api/admin/refunds/${encodeURIComponent(refundNo)}/${action}`);
      setNotice(action === 'sync' ? '退款状态已同步。' : '退款请求已重新提交。');
      await loadAdmin();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : '退款操作失败。');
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
        <nav ref={navigationRef} aria-label="管理后台">
          {tabs.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" data-admin-tab={id} className={tab === id ? 'is-active' : ''} onClick={() => selectTab(id)}>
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
          <div className="business-admin-stack">
            <AdminOrders
              orders={orders}
              searchValue={orderSearch}
              appliedSearch={appliedOrderSearch}
              onSearchValueChange={setOrderSearch}
              onSearch={() => setAppliedOrderSearch(orderSearch.trim())}
              onClearSearch={() => { setOrderSearch(''); setAppliedOrderSearch(''); }}
              onAction={setOrderAction}
            />
            <AdminRefundCenter
              refunds={paymentEvents.refunds}
              saving={saving}
              onAction={runRefundAction}
            />
          </div>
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
            onUpdateModel={async (modelId, patch) => {
              setSaving('ai:model:quick-config');
              setError('');
              try {
                await patchBusiness(`/api/admin/ai/models/${modelId}`, patch);
                setNotice('同步模型配置已保存。');
                await loadAdmin();
              } catch (requestError) {
                setError(requestError instanceof Error ? requestError.message : '模型配置保存失败。');
                throw requestError;
              } finally {
                setSaving('');
              }
            }}
            onCreateProvider={async (patch) => {
              setSaving('ai:provider:new');
              setError('');
              try {
                await postBusiness('/api/admin/ai/providers', patch);
                setNotice('服务商已创建。');
                await loadAdmin();
              } catch (requestError) {
                setError(requestError instanceof Error ? requestError.message : '服务商创建失败。');
                throw requestError;
              } finally {
                setSaving('');
              }
            }}
            onSyncProviderModels={async (providerId) => {
              setSaving(`ai:provider-models:${providerId}`);
              setError('');
              try {
                const response = await postBusiness<{ models: AiModelConfig[] }>(`/api/admin/ai/providers/${providerId}/models/sync`);
                setNotice(`模型目录已全量刷新，仅保留当前中转返回的 ${response.models.length} 个模型；新模型默认停用。`);
                await loadAdmin();
                return response.models.length;
              } catch (requestError) {
                setError(requestError instanceof Error ? requestError.message : '服务商模型同步失败。');
                throw requestError;
              } finally {
                setSaving('');
              }
            }}
            onCreatePersonalProvider={async (patch) => {
              setSaving('ai:personal-provider:new');
              setError('');
              try {
                await postBusiness('/api/admin/ai/personal-providers', patch);
                setNotice('管理员专属中转已创建。');
                await loadAdmin();
              } catch (requestError) {
                setError(requestError instanceof Error ? requestError.message : '管理员专属中转创建失败。');
                throw requestError;
              } finally {
                setSaving('');
              }
            }}
            onSavePersonalProvider={async (providerId, patch) => {
              setSaving(`ai:personal-provider:${providerId}`);
              setError('');
              try {
                await patchBusiness(`/api/admin/ai/personal-providers/${providerId}`, patch);
                setNotice('管理员专属中转已保存。');
                await loadAdmin();
              } catch (requestError) {
                setError(requestError instanceof Error ? requestError.message : '管理员专属中转保存失败。');
              } finally {
                setSaving('');
              }
            }}
            onDeletePersonalProvider={async (providerId) => {
              setSaving(`ai:personal-provider:delete:${providerId}`);
              setError('');
              try {
                await businessRequest(`/api/admin/ai/personal-providers/${providerId}`, { method: 'DELETE' });
                setNotice('管理员专属中转已删除。');
                await loadAdmin();
              } catch (requestError) {
                setError(requestError instanceof Error ? requestError.message : '管理员专属中转删除失败。');
              } finally {
                setSaving('');
              }
            }}
            onSavePersonalRoute={async (capability, patch) => {
              setSaving(`ai:personal-route:${capability}`);
              setError('');
              try {
                await patchBusiness(`/api/admin/ai/personal-routes/${capability}`, patch);
                setNotice('AI 模型路由已保存。');
                await loadAdmin();
              } catch (requestError) {
                setError(requestError instanceof Error ? requestError.message : 'AI 模型路由保存失败。');
              } finally {
                setSaving('');
              }
            }}
            onSyncPersonalModels={async (providerId) => {
              setSaving(`ai:personal-models:${providerId}`);
              setError('');
              try {
                await postBusiness(`/api/admin/ai/personal-providers/${providerId}/models/sync`);
                setNotice('管理员专属中转模型已同步。');
                await loadAdmin();
              } catch (requestError) {
                setError(requestError instanceof Error ? requestError.message : '管理员专属中转模型同步失败。');
              } finally {
                setSaving('');
              }
            }}
            onAddPersonalModel={async (providerId, patch) => {
              setSaving(`ai:personal-model:${providerId}`);
              setError('');
              try {
                await postBusiness(`/api/admin/ai/personal-providers/${providerId}/models`, patch);
                setNotice('管理员专属模型已保存。');
                await loadAdmin();
              } catch (requestError) {
                setError(requestError instanceof Error ? requestError.message : '管理员专属模型保存失败。');
              } finally {
                setSaving('');
              }
            }}
            onSavePersonalBinding={async (catalogModelId, patch) => {
              setSaving(`ai:personal-binding:${catalogModelId}`);
              setError('');
              try {
                await patchBusiness(`/api/admin/ai/personal-model-bindings/${catalogModelId}`, patch);
                setNotice('运营模型绑定已保存。');
                await loadAdmin();
              } catch (requestError) {
                setError(requestError instanceof Error ? requestError.message : '运营模型绑定保存失败。');
              } finally {
                setSaving('');
              }
            }}
            onDeleteProvider={async (providerId) => {
              setSaving(`ai:provider:delete:${providerId}`);
              setError('');
              try { await businessRequest(`/api/admin/ai/providers/${providerId}`, { method: 'DELETE' }); setNotice('服务商已删除。'); await loadAdmin(); } catch (requestError) { setError(requestError instanceof Error ? requestError.message : '服务商删除失败。'); } finally { setSaving(''); }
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
            audits={productAudits}
            pointsPerCny={aiConfig?.settings.points_per_cny ?? 100}
            saving={saving}
            onSave={async (productId, patch) => {
              setSaving(`product:${productId}`);
              setError('');
              try {
                await patchBusiness(`/api/admin/products/${productId}`, patch);
                setNotice('商品配置已保存，仅影响之后创建的新订单。');
                await loadAdmin();
              } catch (requestError) {
                setError(requestError instanceof Error ? requestError.message : '商品配置保存失败。');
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
            {orderAction.type === 'confirm' ? <p className="business-confirm-modal-warning">请先在微信账单中核对实际到账金额、收款时间和付款人信息。确认后系统会立即标记订单已到账，并发放永久权益及积分。</p> : null}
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
        <article><span><Coins aria-hidden="true" />累计收入</span><strong>{money(counts?.paid_revenue_cents ?? 0)}</strong><small>已支付订单累计金额</small></article>
      </section>
      <section className="business-stats business-stats--admin">
        <article><span><Cpu aria-hidden="true" />成功任务</span><strong>{commerce?.succeeded_jobs ?? 0}</strong><small>{commerce?.failed_jobs ?? 0} 个失败任务已退款</small></article>
        <article><span><Coins aria-hidden="true" />消耗积分</span><strong>{commerce?.consumed_points ?? 0}</strong><small>运营积分统一结算</small></article>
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
        <div className="business-section-heading"><div><h2>最近操作记录</h2><p>订单、调账、平台 API 配置和商品修改都会保留审计记录。</p></div></div>
        <div className="business-audit-list">
          {(dashboard?.recentAudit ?? []).slice(0, 8).map((entry) => (
            <div key={entry.id}><span>{entry.action}</span><code>{entry.target_type}:{entry.target_id.slice(0, 8)}</code><small>{entry.actor_email ?? '系统'} · {dateLabel(entry.created_at)}</small></div>
          ))}
        </div>
      </section>
    </div>
  );
}

function AdminOrders({
  orders,
  searchValue,
  appliedSearch,
  onSearchValueChange,
  onSearch,
  onClearSearch,
  onAction,
}: {
  orders: BusinessOrder[];
  searchValue: string;
  appliedSearch: string;
  onSearchValueChange: (value: string) => void;
  onSearch: () => void;
  onClearSearch: () => void;
  onAction: (action: { order: BusinessOrder; type: 'confirm' | 'cancel' | 'refund' }) => void;
}) {
  return (
    <section className="business-admin-section business-admin-table-section">
      <div className="business-section-heading">
        <div><h2>收款订单</h2><p>自动支付会直接到账；线下收款请核对微信实际到账后再确认。</p></div>
        <form className="business-order-search" onSubmit={(event) => { event.preventDefault(); onSearch(); }}>
          <Search aria-hidden="true" />
          <input value={searchValue} onChange={(event) => onSearchValueChange(event.target.value)} placeholder="输入完整订单号" aria-label="搜索订单号" />
          <button type="submit">查询订单</button>
          {appliedSearch ? <button className="is-quiet" type="button" onClick={onClearSearch} title="清除订单搜索" aria-label="清除订单搜索"><X aria-hidden="true" /></button> : null}
        </form>
      </div>
      <div className="business-table-wrap">
        <table><thead><tr><th>订单/用户</th><th>商品</th><th>金额</th><th>状态</th><th>时间</th><th>操作</th></tr></thead>
          <tbody>{orders.map((order) => (
            <tr key={order.id}>
              <td><span className="business-table-primary business-mono">{order.order_no}</span><small>{order.user_email}</small></td>
              <td>{order.product_name}</td><td>{money(order.amount_cents)}</td>
              <td><span className={`business-status business-status--${order.payment_status === 'paid' ? 'success' : order.payment_status === 'pending' ? 'warning' : 'muted'}`}>{order.payment_status === 'paid' ? '已到账' : order.payment_status === 'refunded' ? '已退款' : order.payment_status === 'pending' ? order.checkout_channel === 'manual-transfer' ? '待人工确认' : '待支付' : '已取消'}</span></td>
              <td>{dateLabel(order.created_at)}</td>
              <td>{order.payment_status === 'pending' ? (
                <div className="business-table-actions">
                  {order.checkout_channel === 'manual-transfer' ? <button className="is-success" type="button" onClick={() => onAction({ order, type: 'confirm' })}>确认到账</button> : <small>等待微信支付回调</small>}
                  <button type="button" onClick={() => onAction({ order, type: 'cancel' })}>取消</button>
                </div>
              ) : order.refund_status ? (
                <small>退款：{order.refund_status}</small>
              ) : order.payment_status === 'paid' && order.payment_channel?.startsWith('wechat') ? <div className="business-table-actions"><button type="button" onClick={() => onAction({ order, type: 'refund' })}>发起退款</button></div> : '—'}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      {!orders.length ? <p className="business-empty">{appliedSearch ? `没有找到订单号“${appliedSearch}”。` : '当前没有订单。'}</p> : null}
    </section>
  );
}

function refundStatusPresentation(status: AdminRefund['status']) {
  if (status === 'succeeded') return { label: '退款成功', tone: 'success' };
  if (status === 'failed') return { label: '退款异常', tone: 'danger' };
  if (status === 'closed') return { label: '退款关闭', tone: 'muted' };
  return { label: status === 'pending' ? '等待提交' : '处理中', tone: 'warning' };
}

function AdminRefundCenter({
  refunds,
  saving,
  onAction,
}: {
  refunds: AdminRefund[];
  saving: string;
  onAction: (refundNo: string, action: 'sync' | 'retry') => Promise<void>;
}) {
  return (
    <section className="business-admin-section business-admin-table-section business-refund-center" aria-labelledby="refund-center-heading">
      <div className="business-section-heading">
        <div>
          <h2 id="refund-center-heading"><ReceiptText aria-hidden="true" />退款管理</h2>
          <p>微信退款回调会自动更新状态；处理中可主动同步，明确失败后可使用原退款单号安全重试。</p>
        </div>
      </div>
      <div className="business-table-wrap">
        <table className="business-refund-table">
          <thead><tr><th>订单 / 用户</th><th>退款单</th><th>金额</th><th>状态</th><th>最近同步</th><th>操作</th></tr></thead>
          <tbody>
            {refunds.map((refund) => {
              const status = refundStatusPresentation(refund.status);
              const syncing = saving === `refund:${refund.out_refund_no}:sync`;
              const retrying = saving === `refund:${refund.out_refund_no}:retry`;
              return (
                <tr key={refund.id}>
                  <td><span className="business-table-primary business-mono">{refund.order_no}</span><small>{refund.user_email}</small></td>
                  <td><span className="business-table-primary business-mono">{refund.out_refund_no}</span><small>{refund.provider_refund_id || '等待微信退款单号'}</small></td>
                  <td>{money(refund.amount_cents)}</td>
                  <td>
                    <span className={`business-status business-status--${status.tone}`}>{status.label}</span>
                    {refund.error ? <small className="business-refund-error"><AlertTriangle aria-hidden="true" />{refund.error_code ? `${refund.error_code} · ` : ''}{refund.error}</small> : null}
                  </td>
                  <td>{dateLabel(refund.last_synced_at ?? refund.updated_at)}<small>已重试 {refund.retry_count} 次</small></td>
                  <td>
                    <div className="business-table-actions">
                      {refund.status !== 'succeeded' && refund.status !== 'closed' ? (
                        <button type="button" disabled={Boolean(saving)} onClick={() => void onAction(refund.out_refund_no, 'sync')}>
                          <RefreshCw className={syncing ? 'is-spinning' : ''} aria-hidden="true" />同步状态
                        </button>
                      ) : null}
                      {refund.status === 'failed' ? (
                        <button className="is-danger" type="button" disabled={Boolean(saving)} onClick={() => void onAction(refund.out_refund_no, 'retry')}>
                          <RotateCcw className={retrying ? 'is-spinning' : ''} aria-hidden="true" />重试退款
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              );
            })}
            {!refunds.length ? <tr><td colSpan={6} className="business-empty">暂无退款记录</td></tr> : null}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function AdminUsers({ users, onManage }: { users: AdminUserRow[]; onManage: (id: string) => void }) {
  return (
    <section className="business-admin-section business-admin-table-section">
      <div className="business-section-heading"><div><h2>用户账户</h2><p>运营积分由本站账本统一结算；画布自定义服务由用户在无限画布内自行管理。</p></div></div>
      <div className="business-table-wrap">
        <table><thead><tr><th>用户</th><th>登录方式</th><th>最后登录</th><th>永久版</th><th>运营积分</th><th>操作</th></tr></thead>
          <tbody>{users.map((item) => (
            <tr key={item.id}>
              <td><span className="business-table-primary">{item.email ?? item.phone ?? item.id.slice(0, 8)}</span><small>注册 {dateLabel(item.created_at)}</small></td>
              <td><span className="business-status business-status--muted">{item.login_methods?.split(',').join(' + ') ?? '未验证'}</span>{item.phone && item.email ? <small>{item.phone}</small> : null}</td>
              <td>{dateLabel(item.last_login_at)}</td>
              <td>{item.lifetime_access ? <span className="business-status business-status--success">永久有效</span> : item.operations_access && item.membership_expires_at && Date.parse(item.membership_expires_at) > Date.now() ? <span className="business-status business-status--success">有效至 {dateLabel(item.membership_expires_at)}</span> : <span className="business-status business-status--muted">未开通</span>}</td>
              <td>{item.wallet_balance}</td>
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

function AdminProducts({
  products,
  audits,
  pointsPerCny,
  saving,
  onSave,
}: {
  products: BusinessProduct[];
  audits: ProductAuditEntry[];
  pointsPerCny: number;
  saving: string;
  onSave: (id: string, patch: Record<string, unknown>) => Promise<void>;
}) {
  const memberships = products.filter((product) => product.kind === 'membership');
  const pointPacks = products.filter((product) => product.kind === 'compute');
  return (
    <div className="business-admin-stack business-products-admin">
      <section className="business-admin-section business-product-policy">
        <div className="business-section-heading">
          <div><h2>商品规则</h2><p>这里只配置用户购买的永久版权益和积分包；模型单次扣费继续在“AI 服务”中管理。</p></div>
        </div>
        <div className="business-product-policy-grid">
          <div><ShieldCheck aria-hidden="true" /><span><strong>永久版</strong><small>一次付款，运营工作台永久有效</small></span></div>
          <div><Gift aria-hidden="true" /><span><strong>运营积分</strong><small>赠送与充值积分进入同一余额，仅用于运营平台模型</small></span></div>
          <div><ArrowRight aria-hidden="true" /><span><strong>只影响新订单</strong><small>已创建订单继续使用创建时的金额快照</small></span></div>
        </div>
      </section>

      <section className="business-admin-section">
        <div className="business-section-heading"><div><h2>永久版商品</h2><p>权益期限固定为永久。商品 ID 在系统内部保留，避免影响历史订单。</p></div></div>
        <div className="business-product-editor">
          {memberships.map((product) => <ProductEditor key={product.id} product={product} pointsPerCny={pointsPerCny} saving={saving === `product:${product.id}`} onSave={onSave} />)}
          {!memberships.length ? <p className="business-empty">暂无永久版商品</p> : null}
        </div>
      </section>

      <section className="business-admin-section">
        <div className="business-section-heading"><div><h2>积分充值包</h2><p>当前基础汇率为每 1 元 {pointsPerCny} 积分；额外到账积分会自动显示为赠送比例。</p></div></div>
        <div className="business-product-editor">
          {pointPacks.map((product) => <ProductEditor key={product.id} product={product} pointsPerCny={pointsPerCny} saving={saving === `product:${product.id}`} onSave={onSave} />)}
          {!pointPacks.length ? <p className="business-empty">暂无积分充值包</p> : null}
        </div>
      </section>

      <ProductAuditHistory audits={audits} />
    </div>
  );
}

function ProductEditor({
  product,
  pointsPerCny,
  saving,
  onSave,
}: {
  product: BusinessProduct;
  pointsPerCny: number;
  saving: boolean;
  onSave: (id: string, patch: Record<string, unknown>) => Promise<void>;
}) {
  const [draft, setDraft] = useState(product);
  const [priceYuan, setPriceYuan] = useState((product.priceCents / 100).toFixed(2));
  const [confirming, setConfirming] = useState(false);
  useEffect(() => {
    setDraft(product);
    setPriceYuan((product.priceCents / 100).toFixed(2));
    setConfirming(false);
  }, [product]);

  const updateDraft = (patch: Partial<BusinessProduct>) => {
    setDraft((current) => ({ ...current, ...patch }));
    setConfirming(false);
  };
  const changes = [
    draft.name.trim() !== product.name ? { label: '商品名称', before: product.name, after: draft.name.trim() } : null,
    draft.description.trim() !== product.description ? { label: '商品说明', before: product.description, after: draft.description.trim() } : null,
    draft.priceCents !== product.priceCents ? { label: '售价', before: money(product.priceCents), after: money(draft.priceCents) } : null,
    draft.grantedAiPoints !== product.grantedAiPoints ? { label: product.kind === 'membership' ? '赠送积分' : '到账积分', before: `${product.grantedAiPoints} 积分`, after: `${draft.grantedAiPoints} 积分` } : null,
    draft.active !== product.active ? { label: '上架状态', before: product.active ? '已上架' : '已下架', after: draft.active ? '已上架' : '已下架' } : null,
  ].filter((item): item is { label: string; before: string; after: string } => Boolean(item));
  const validationError = !draft.name.trim()
    ? '请填写商品名称。'
    : !draft.description.trim()
      ? '请填写商品说明。'
      : draft.priceCents <= 0
        ? '商品价格必须大于 0 元。'
        : product.kind === 'compute' && draft.grantedAiPoints <= 0
          ? '积分充值包的到账积分必须大于 0。'
          : draft.grantedAiPoints < 0
            ? '到账积分不能小于 0。'
            : '';
  const priceInYuan = draft.priceCents / 100;
  const basePoints = priceInYuan * pointsPerCny;
  const pointsPerYuan = priceInYuan > 0 ? draft.grantedAiPoints / priceInYuan : 0;
  const bonusPercent = basePoints > 0 ? ((draft.grantedAiPoints - basePoints) / basePoints) * 100 : 0;
  const warningId = `product-warning-${product.id}`;

  const reset = () => {
    setDraft(product);
    setPriceYuan((product.priceCents / 100).toFixed(2));
    setConfirming(false);
  };

  return (
    <article className={changes.length ? 'has-unsaved-changes' : ''}>
      <header>
        <span>{product.kind === 'membership' ? <ShieldCheck aria-hidden="true" /> : <Boxes aria-hidden="true" />}</span>
        <div><strong>{product.name}</strong><small>{product.kind === 'membership' ? '永久版商品' : '积分充值包'}</small></div>
        <label className="business-switch"><input type="checkbox" checked={draft.active} onChange={(event) => updateDraft({ active: event.target.checked })} /><span />{draft.active ? '已上架' : '已下架'}</label>
      </header>
      <div className="business-product-fields">
        <label><span>商品名称</span><input value={draft.name} onChange={(event) => updateDraft({ name: event.target.value })} /></label>
        <label className="is-wide"><span>商品说明</span><input value={draft.description} onChange={(event) => updateDraft({ description: event.target.value })} /></label>
        <label>
          <span>售价（元）</span>
          <input type="number" min="0.01" step="0.01" inputMode="decimal" value={priceYuan} onChange={(event) => {
            setPriceYuan(event.target.value);
            const next = Number(event.target.value);
            updateDraft({ priceCents: Number.isFinite(next) ? Math.round(next * 100) : 0 });
          }} />
          <small>用户实际支付金额，精确到分</small>
        </label>
        <label>
          <span>{product.kind === 'membership' ? '开通赠送积分' : '到账运营积分'}</span>
          <input type="number" min="0" step="1" inputMode="numeric" value={draft.grantedAiPoints} onChange={(event) => updateDraft({ grantedAiPoints: Number.parseInt(event.target.value || '0', 10) })} />
          <small>积分进入统一余额且永久有效</small>
        </label>
        {product.kind === 'membership' ? (
          <div className="business-product-readonly"><span>权益有效期</span><strong>永久有效</strong><small>该字段已锁定，不能误改成按月</small></div>
        ) : (
          <div className="business-product-readonly"><span>实际换算</span><strong>{pointsPerYuan.toLocaleString('zh-CN', { maximumFractionDigits: 2 })} 积分 / 元</strong><small>{bonusPercent > 0 ? `较基础汇率多赠 ${bonusPercent.toFixed(1)}%` : bonusPercent < 0 ? `低于基础汇率 ${Math.abs(bonusPercent).toFixed(1)}%` : '与基础汇率一致，无额外赠送'}</small></div>
        )}
      </div>

      {validationError ? <p id={warningId} className="business-product-validation" role="alert"><AlertTriangle aria-hidden="true" />{validationError}</p> : null}
      {!validationError && product.kind === 'membership' && draft.grantedAiPoints === 0 ? <p id={warningId} className="business-product-validation business-product-validation--warning"><AlertTriangle aria-hidden="true" />保存后，新用户开通永久版将不再获得赠送积分。</p> : null}

      {confirming ? (
        <div className="business-product-confirm" role="group" aria-label="确认商品配置变更">
          <div><AlertTriangle aria-hidden="true" /><span><strong>确认以下变更</strong><small>保存后仅影响新创建的订单；已创建订单仍按原金额结算。</small></span></div>
          <ul>{changes.map((change) => <li key={change.label}><span>{change.label}</span><del>{change.before}</del><ArrowRight aria-hidden="true" /><strong>{change.after}</strong></li>)}</ul>
          <div className="business-product-actions">
            <button className="business-secondary-button" type="button" disabled={saving} onClick={() => setConfirming(false)}><X aria-hidden="true" />返回修改</button>
            <button className="business-primary-button" type="button" disabled={saving} onClick={() => void onSave(product.id, { name: draft.name.trim(), description: draft.description.trim(), priceCents: draft.priceCents, grantedAiPoints: draft.grantedAiPoints, active: draft.active })}><Save aria-hidden="true" />{saving ? '保存中…' : '确认并保存'}</button>
          </div>
        </div>
      ) : (
        <div className="business-product-actions">
          {changes.length ? <button className="business-secondary-button" type="button" disabled={saving} onClick={reset}><X aria-hidden="true" />撤销修改</button> : null}
          <button className="business-primary-button" type="button" aria-describedby={validationError ? warningId : undefined} disabled={saving || !changes.length || Boolean(validationError)} onClick={() => setConfirming(true)}><Save aria-hidden="true" />{saving ? '保存中…' : changes.length ? '核对并保存' : '暂无修改'}</button>
        </div>
      )}
    </article>
  );
}

function ProductAuditHistory({ audits }: { audits: ProductAuditEntry[] }) {
  const summary = (entry: ProductAuditEntry) => {
    if (!entry.before || !entry.after) return '保存了商品配置';
    const changes = [
      entry.before.priceCents !== entry.after.priceCents ? `售价 ${money(entry.before.priceCents)} → ${money(entry.after.priceCents)}` : '',
      entry.before.grantedAiPoints !== entry.after.grantedAiPoints ? `积分 ${entry.before.grantedAiPoints} → ${entry.after.grantedAiPoints}` : '',
      entry.before.active !== entry.after.active ? `${entry.after.active ? '上架' : '下架'}商品` : '',
      entry.before.name !== entry.after.name ? '修改名称' : '',
      entry.before.description !== entry.after.description ? '修改说明' : '',
    ].filter(Boolean);
    return changes.join('；') || '保存了商品配置';
  };
  return (
    <section className="business-admin-section">
      <div className="business-section-heading"><div><h2><History aria-hidden="true" />最近商品修改</h2><p>记录修改人、时间和关键数值变化，便于上线后核对。</p></div></div>
      <div className="business-product-audit-list">
        {audits.slice(0, 12).map((entry) => <div key={entry.id}><span><strong>{entry.product_name}</strong><small>{summary(entry)}</small></span><span>{entry.actor_email ?? '系统'}<small>{dateLabel(entry.created_at)}</small></span></div>)}
        {!audits.length ? <p className="business-empty">暂时没有商品修改记录</p> : null}
      </div>
    </section>
  );
}

function AdminAiServices({
  config,
  saving,
  onSave,
  onCreate,
  onUpdateModel,
  onCreateProvider,
  onSyncProviderModels,
  onDeleteProvider,
  onCreatePersonalProvider,
  onSavePersonalProvider,
  onDeletePersonalProvider,
  onSavePersonalRoute,
  onSyncPersonalModels,
  onAddPersonalModel,
  onSavePersonalBinding,
  onDeleteModel,
}: {
  config: AiAdminConfiguration;
  saving: string;
  onSave: (key: string, path: string, patch: Record<string, unknown>) => Promise<void>;
  onCreate: (patch: Record<string, unknown>) => Promise<void>;
  onUpdateModel: (modelId: string, patch: Record<string, unknown>) => Promise<void>;
  onCreateProvider: (patch: Record<string, unknown>) => Promise<void>;
  onSyncProviderModels: (providerId: string) => Promise<number>;
  onDeleteProvider: (providerId: string) => Promise<void>;
  onCreatePersonalProvider: (patch: Record<string, unknown>) => Promise<void>;
  onSavePersonalProvider: (providerId: string, patch: Record<string, unknown>) => Promise<void>;
  onDeletePersonalProvider: (providerId: string) => Promise<void>;
  onSavePersonalRoute: (capability: string, patch: Record<string, unknown>) => Promise<void>;
  onSyncPersonalModels: (providerId: string) => Promise<void>;
  onAddPersonalModel: (providerId: string, patch: Record<string, unknown>) => Promise<void>;
  onSavePersonalBinding: (catalogModelId: string, patch: Record<string, unknown>) => Promise<void>;
  onDeleteModel: (modelId: string) => Promise<void>;
}) {
  type AiWorkspaceTab = 'overview' | 'providers' | 'models' | 'routing' | 'checks';
  type ModelStatusFilter = 'all' | 'enabled' | 'disabled';
  type ModelCapabilityFilter = 'all' | AiModelConfig['capability'];
  type ModelSort = 'enabled' | 'name' | 'provider' | 'price-asc' | 'price-desc';
  type ProviderStatusFilter = 'all' | 'enabled' | 'disabled' | 'keyed' | 'missing-key';
  type ProviderSort = 'updated' | 'name' | 'model-count' | 'protocol';
  const [activeTab, setActiveTab] = useState<AiWorkspaceTab>('overview');
  const [modelQuery, setModelQuery] = useState('');
  const [modelCapability, setModelCapability] = useState<ModelCapabilityFilter>('all');
  const [modelStatus, setModelStatus] = useState<ModelStatusFilter>('all');
  const [modelSort, setModelSort] = useState<ModelSort>('enabled');
  const [providerQuery, setProviderQuery] = useState('');
  const [providerStatus, setProviderStatus] = useState<ProviderStatusFilter>('all');
  const [providerSort, setProviderSort] = useState<ProviderSort>('updated');
  const [settings, setSettings] = useState({
    enabled: Boolean(config.settings.enabled),
    textEnabled: Boolean(config.settings.text_enabled),
    imageEnabled: Boolean(config.settings.image_enabled),
    videoEnabled: Boolean(config.settings.video_enabled),
    audioEnabled: Boolean(config.settings.audio_enabled),
    pointsPerCny: config.settings.points_per_cny,
    targetMarginBps: config.settings.target_margin_bps,
    costBufferBps: config.settings.cost_buffer_bps,
    fixedOverheadFen: config.settings.fixed_overhead_fen,
    enforceMargin: Boolean(config.settings.enforce_margin),
  });
  useEffect(() => setSettings({
    enabled: Boolean(config.settings.enabled),
    textEnabled: Boolean(config.settings.text_enabled),
    imageEnabled: Boolean(config.settings.image_enabled),
    videoEnabled: Boolean(config.settings.video_enabled),
    audioEnabled: Boolean(config.settings.audio_enabled),
    pointsPerCny: config.settings.points_per_cny,
    targetMarginBps: config.settings.target_margin_bps,
    costBufferBps: config.settings.cost_buffer_bps,
    fixedOverheadFen: config.settings.fixed_overhead_fen,
    enforceMargin: Boolean(config.settings.enforce_margin),
  }), [config.settings]);

  const capabilitySwitches = [
    ['textEnabled', '语言模型'],
    ['imageEnabled', '图片模型'],
    ['videoEnabled', '视频模型'],
    ['audioEnabled', '音频模型'],
  ] as const;

  const enabledProviders = config.providers.filter((provider) => Boolean(provider.enabled));
  const enabledModels = config.models.filter((model) => Boolean(model.enabled));
  const enabledPersonalProviders = config.personal.providers.filter((provider) => Boolean(provider.enabled));
  const configuredRoutes = config.personal.routes.filter((route) => Boolean(route.enabled && route.provider_id));
  const configuredBindings = config.personal.bindings.filter((binding) => Boolean(binding.enabled && binding.provider_id));
  const providerTokens = useMemo(() => normalizeSearchTokens(providerQuery), [providerQuery]);
  const sharedProviderRows = useMemo(() => {
    const rows = config.providers
      .map((provider) => {
        const models = config.models.filter((model) => model.provider_id === provider.id);
        const modelText = models.slice(0, 12).map((model) => `${model.display_name} ${model.model_id}`).join(' ');
        return {
          provider,
          models,
          modelCount: models.length,
          searchText: providerSearchText(provider, modelText, models.length),
        };
      })
      .filter(({ provider, searchText }) => {
        const matchesStatus = providerStatus === 'all'
          || (providerStatus === 'enabled' ? Boolean(provider.enabled)
            : providerStatus === 'disabled' ? !provider.enabled
              : providerStatus === 'keyed' ? Boolean(provider.has_api_key)
                : !provider.has_api_key);
        return matchesStatus && providerTokens.every((token) => searchText.includes(token));
      });

    rows.sort((left, right) => {
      if (providerSort === 'updated') return Date.parse(right.provider.updated_at) - Date.parse(left.provider.updated_at) || left.provider.name.localeCompare(right.provider.name, 'zh-CN');
      if (providerSort === 'name') return left.provider.name.localeCompare(right.provider.name, 'zh-CN');
      if (providerSort === 'protocol') return left.provider.protocol.localeCompare(right.provider.protocol, 'zh-CN') || left.provider.name.localeCompare(right.provider.name, 'zh-CN');
      if (right.modelCount !== left.modelCount) return right.modelCount - left.modelCount;
      return left.provider.name.localeCompare(right.provider.name, 'zh-CN');
    });

    return rows;
  }, [config.models, config.providers, providerSort, providerStatus, providerTokens]);
  const personalProviderRows = useMemo(() => {
    const rows = config.personal.providers
      .map((provider) => {
        const models = config.personal.models.filter((model) => model.provider_id === provider.id);
        const modelText = models.slice(0, 12).map((model) => `${model.display_name} ${model.model_id}`).join(' ');
        return {
          provider,
          models,
          modelCount: models.length,
          searchText: providerSearchText(provider, modelText, models.length),
        };
      })
      .filter(({ provider, searchText }) => {
        const matchesStatus = providerStatus === 'all'
          || (providerStatus === 'enabled' ? Boolean(provider.enabled)
            : providerStatus === 'disabled' ? !provider.enabled
              : providerStatus === 'keyed' ? Boolean(provider.has_api_key)
                : !provider.has_api_key);
        return matchesStatus && providerTokens.every((token) => searchText.includes(token));
      });

    rows.sort((left, right) => {
      if (providerSort === 'updated') return Date.parse(right.provider.updated_at) - Date.parse(left.provider.updated_at) || left.provider.name.localeCompare(right.provider.name, 'zh-CN');
      if (providerSort === 'name') return left.provider.name.localeCompare(right.provider.name, 'zh-CN');
      if (providerSort === 'protocol') return left.provider.protocol.localeCompare(right.provider.protocol, 'zh-CN') || left.provider.name.localeCompare(right.provider.name, 'zh-CN');
      if (right.modelCount !== left.modelCount) return right.modelCount - left.modelCount;
      return left.provider.name.localeCompare(right.provider.name, 'zh-CN');
    });

    return rows;
  }, [config.personal.models, config.personal.providers, providerSort, providerStatus, providerTokens]);
  const filteredModels = useMemo(() => {
    const tokens = normalizeSearchTokens(modelQuery);

    const matchesQuery = (model: AiModelConfig) => {
      if (!tokens.length) return true;
      const billingLabel = {
        request: '每次请求',
        image: '每张图片',
        second: '每秒',
        token: 'Token',
        character: '字符',
      }[model.billing_unit];
      const haystack = [
        model.display_name,
        model.model_id,
        model.provider_name,
        model.provider_id,
        model.capability,
        aiCapabilityLabel(model.capability),
        model.billing_unit,
        billingLabel,
      ].join(' ').toLowerCase();
      return tokens.every((token) => haystack.includes(token));
    };

    const next = [...config.models].filter((model) => {
      const matchesCapability = modelCapability === 'all' || model.capability === modelCapability;
      const matchesStatus = modelStatus === 'all'
        || (modelStatus === 'enabled' ? Boolean(model.enabled) : !model.enabled);
      return matchesCapability && matchesStatus && matchesQuery(model);
    });

    next.sort((left, right) => {
      if (modelSort === 'price-asc') return left.retail_price_fen - right.retail_price_fen || left.display_name.localeCompare(right.display_name, 'zh-CN');
      if (modelSort === 'price-desc') return right.retail_price_fen - left.retail_price_fen || left.display_name.localeCompare(right.display_name, 'zh-CN');
      if (modelSort === 'provider') return left.provider_name.localeCompare(right.provider_name, 'zh-CN') || left.display_name.localeCompare(right.display_name, 'zh-CN');
      if (modelSort === 'name') return left.display_name.localeCompare(right.display_name, 'zh-CN') || left.model_id.localeCompare(right.model_id, 'zh-CN');
      if (left.enabled !== right.enabled) return Number(right.enabled) - Number(left.enabled);
      return left.provider_name.localeCompare(right.provider_name, 'zh-CN') || left.display_name.localeCompare(right.display_name, 'zh-CN');
    });

    return next;
  }, [config.models, modelCapability, modelQuery, modelSort, modelStatus]);
  const hasModelFilters = Boolean(modelQuery.trim()) || modelCapability !== 'all' || modelStatus !== 'all' || modelSort !== 'enabled';
  const clearModelFilters = () => {
    setModelQuery('');
    setModelCapability('all');
    setModelStatus('all');
    setModelSort('enabled');
  };
  const hasProviderFilters = Boolean(providerQuery.trim()) || providerStatus !== 'all' || providerSort !== 'updated';
  const clearProviderFilters = () => {
    setProviderQuery('');
    setProviderStatus('all');
    setProviderSort('updated');
  };
  const readinessChecks = [
    { label: '平台 AI 总控已开启', detail: '关闭时所有用户侧 AI 请求都会停止。', passed: settings.enabled, tab: 'overview' as const },
    { label: '至少有一个可用 API 服务商', detail: '服务商需要已启用并配置服务器密钥。', passed: enabledProviders.some((provider) => Boolean(provider.has_api_key)), tab: 'providers' as const },
    { label: '已启用可计费模型', detail: '用户侧只展示已启用且完成定价的模型。', passed: enabledModels.length > 0, tab: 'models' as const },
    { label: '已覆盖开启的模型能力', detail: '语言、图片等已开启能力都应至少有一个可用模型。', passed: capabilitySwitches.every(([key], index) => !settings[key] || enabledModels.some((model) => model.capability === ['text', 'image', 'video', 'audio'][index] || (index === 0 && model.capability === 'multimodal'))), tab: 'models' as const },
    { label: '管理员运营路由可回退', detail: '专属路由不是必需项；未配置时会使用平台共享服务商。', passed: !enabledPersonalProviders.length || configuredRoutes.length > 0 || configuredBindings.length > 0, tab: 'routing' as const },
  ];

  const workspaceTabs: Array<{ id: AiWorkspaceTab; label: string; description: string; icon: typeof Settings2; count?: number }> = [
    { id: 'overview', label: '总控设置', description: '能力开关与计费总则', icon: Settings2 },
    { id: 'providers', label: '服务商', description: '共享与管理员专属中转', icon: KeyRound, count: config.providers.length + config.personal.providers.length },
    { id: 'models', label: '模型目录', description: '模型、售价与积分', icon: Boxes, count: config.models.length },
    { id: 'routing', label: '路由规则', description: '默认线路与精确绑定', icon: SlidersHorizontal, count: configuredRoutes.length + configuredBindings.length },
    { id: 'checks', label: '上线检查', description: '集中发现缺失配置', icon: ClipboardCheck, count: readinessChecks.filter((item) => !item.passed).length },
  ];

  return (
    <div className="business-admin-stack business-ai-admin">
      <section className="business-ai-workspace-header">
        <div className="business-ai-workspace-title">
          <span className="business-ai-workspace-icon"><Cpu aria-hidden="true" /></span>
          <div>
            <p>后台管理</p>
            <h2>AI 服务控制台</h2>
            <span>统一管理服务商、模型目录、运营路由和上线状态。</span>
          </div>
          <span className={`business-ai-workspace-state${settings.enabled ? ' is-active' : ''}`}>{settings.enabled ? '服务运行中' : '服务已关闭'}</span>
        </div>
        <nav className="business-ai-workspace-tabs" aria-label="AI 服务管理区">
          {workspaceTabs.map((item) => {
            const Icon = item.icon;
            return (
              <button
                className={activeTab === item.id ? 'is-active' : ''}
                type="button"
                key={item.id}
                aria-current={activeTab === item.id ? 'page' : undefined}
                onClick={() => setActiveTab(item.id)}
              >
                <Icon aria-hidden="true" />
                <span><strong>{item.label}</strong><small>{item.description}</small></span>
                {typeof item.count === 'number' ? <b className={item.id === 'checks' && item.count > 0 ? 'is-warning' : ''}>{item.count}</b> : null}
              </button>
            );
          })}
        </nav>
      </section>

      {activeTab === 'overview' ? <>
        <div className="business-ai-overview-grid">
          <button type="button" onClick={() => setActiveTab('providers')}>
            <span>可用服务商</span><strong>{enabledProviders.length + enabledPersonalProviders.length}</strong><small>共享 {enabledProviders.length} · 专属 {enabledPersonalProviders.length}</small><ArrowRight aria-hidden="true" />
          </button>
          <button type="button" onClick={() => setActiveTab('models')}>
            <span>已启用模型</span><strong>{enabledModels.length}</strong><small>模型目录共 {config.models.length} 个</small><ArrowRight aria-hidden="true" />
          </button>
          <button type="button" onClick={() => setActiveTab('routing')}>
            <span>运营路由</span><strong>{configuredRoutes.length + configuredBindings.length}</strong><small>默认路由 {configuredRoutes.length} · 精确绑定 {configuredBindings.length}</small><ArrowRight aria-hidden="true" />
          </button>
          <button type="button" onClick={() => setActiveTab('checks')}>
            <span>待处理检查</span><strong>{readinessChecks.filter((item) => !item.passed).length}</strong><small>{readinessChecks.every((item) => item.passed) ? '当前配置可正常上线' : '建议上线前完成处理'}</small><ArrowRight aria-hidden="true" />
          </button>
        </div>

        <section className="business-admin-section business-ai-settings-panel">
        <div className="business-section-heading">
          <div><h2><Settings2 aria-hidden="true" />平台 AI 总控</h2><p>这里仅管理平台级能力和计费规则。服务商、模型和路由分别在上方工作区维护。</p></div>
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
          <label className="business-ai-rate">
            <span>目标毛利率</span>
            <input type="number" min="0" max="99.99" step="0.01" value={settings.targetMarginBps / 100} onChange={(event) => setSettings((current) => ({ ...current, targetMarginBps: Math.round(Number(event.target.value || 0) * 100) }))} />
            <small>%</small>
          </label>
          <label className="business-ai-rate">
            <span>成本缓冲</span>
            <input type="number" min="0" step="0.01" value={settings.costBufferBps / 100} onChange={(event) => setSettings((current) => ({ ...current, costBufferBps: Math.round(Number(event.target.value || 0) * 100) }))} />
            <small>%</small>
          </label>
          <label className="business-ai-rate">
            <span>固定开销</span>
            <input type="number" min="0" step="1" value={settings.fixedOverheadFen} onChange={(event) => setSettings((current) => ({ ...current, fixedOverheadFen: Number.parseInt(event.target.value || '0', 10) }))} />
            <small>分 / 次</small>
          </label>
          <label>
            <input type="checkbox" checked={settings.enforceMargin} onChange={(event) => setSettings((current) => ({ ...current, enforceMargin: event.target.checked }))} />
            <span>毛利保护（仅提示）</span>
          </label>
        </div>
        <button className="business-primary-button" type="button" disabled={saving === 'ai:settings'} onClick={() => void onSave('ai:settings', '/api/admin/ai/settings', settings)}>
          <Save aria-hidden="true" />{saving === 'ai:settings' ? '保存中…' : '保存总控设置'}
        </button>
        </section>
      </> : null}

      {activeTab === 'routing' ? <AdminPersonalRelaySection
        view="routing"
        config={config.personal}
        sharedProviders={config.providers}
        saving={saving}
        onCreate={onCreatePersonalProvider}
        onSave={onSavePersonalProvider}
        onDelete={onDeletePersonalProvider}
        onSaveRoute={onSavePersonalRoute}
        onSyncModels={onSyncPersonalModels}
        onAddModel={onAddPersonalModel}
        catalogModels={config.models}
        onSaveBinding={onSavePersonalBinding}
      /> : null}

      {activeTab === 'providers' ? <section className="business-ai-provider-catalog">
        <div className="business-section-heading">
          <div><h2><KeyRound aria-hidden="true" />服务商管理</h2><p>按名称、协议、Base URL、能力和模型名搜索。共享与专属分开管理，默认只展开少量卡片。</p></div>
        </div>
        <div className="business-ai-provider-toolbar">
          <label className="business-ai-toolbar-field business-ai-toolbar-field--search">
            <span>搜索</span>
            <div className="business-ai-searchbox">
              <Search aria-hidden="true" />
              <input
                value={providerQuery}
                onChange={(event) => setProviderQuery(event.target.value)}
                placeholder="名称、协议、Base URL、模型名"
              />
            </div>
          </label>
          <label className="business-ai-toolbar-field">
            <span>状态</span>
            <select value={providerStatus} onChange={(event) => setProviderStatus(event.target.value as ProviderStatusFilter)}>
              <option value="all">全部状态</option>
              <option value="enabled">仅已启用</option>
              <option value="disabled">仅已停用</option>
              <option value="keyed">已配密钥</option>
              <option value="missing-key">缺少密钥</option>
            </select>
          </label>
          <label className="business-ai-toolbar-field">
            <span>排序</span>
            <select value={providerSort} onChange={(event) => setProviderSort(event.target.value as ProviderSort)}>
              <option value="updated">最近更新</option>
              <option value="name">名称</option>
              <option value="model-count">模型数</option>
              <option value="protocol">协议</option>
            </select>
          </label>
        </div>
        <div className="business-ai-provider-toolbar-meta">
          <span>显示 {sharedProviderRows.length + personalProviderRows.length} / {config.providers.length + config.personal.providers.length}</span>
          {hasProviderFilters ? (
            <button type="button" onClick={clearProviderFilters}><X aria-hidden="true" />清空筛选</button>
          ) : null}
        </div>

        <section className="business-admin-section business-ai-provider-group">
          <div className="business-section-heading">
            <div><h2><KeyRound aria-hidden="true" />平台共享服务商</h2><p>这些服务商面向客户侧模型目录。每个模型会明确显示它绑定的 API 服务商，密钥只在服务器加密保存。</p></div>
            <span className="business-ai-section-count">{sharedProviderRows.length} / {config.providers.length} 个</span>
          </div>
          <div className="business-ai-provider-list">
            {sharedProviderRows.map(({ provider, models }, index) => (
              <AiProviderEditor
                key={provider.id}
                provider={provider}
                models={models}
                defaultExpanded={index === 0}
                saving={saving === `ai:provider:${provider.id}`}
                syncingModels={saving === `ai:provider-models:${provider.id}`}
                onSave={(patch) => onSave(`ai:provider:${provider.id}`, `/api/admin/ai/providers/${provider.id}`, patch)}
                onSyncModels={() => onSyncProviderModels(provider.id)}
                onDelete={() => void onDeleteProvider(provider.id)}
              />
            ))}
            {!sharedProviderRows.length ? <p className="business-empty">没有符合条件的平台共享服务商</p> : null}
          </div>
          <NewAiProviderForm saving={saving === 'ai:provider:new'} onCreate={onCreateProvider} />
        </section>

        <AdminPersonalRelaySection
          view="providers"
          config={config.personal}
          sharedProviders={config.providers}
          saving={saving}
          providerRows={personalProviderRows}
          onCreate={onCreatePersonalProvider}
          onSave={onSavePersonalProvider}
          onDelete={onDeletePersonalProvider}
          onSaveRoute={onSavePersonalRoute}
          onSyncModels={onSyncPersonalModels}
          onAddModel={onAddPersonalModel}
          catalogModels={config.models}
          onSaveBinding={onSavePersonalBinding}
        />
      </section> : null}

      {activeTab === 'models' ? <section className="business-admin-section business-admin-table-section business-ai-model-catalog">
        <div className="business-section-heading"><div><h2><Boxes aria-hidden="true" />模型目录与价格</h2><p>模型卡片会同时显示 API 服务商、上游模型 ID、能力和售价，避免只看到模型名称却不知道实际走哪条线路。</p></div><span className="business-ai-section-count">{enabledModels.length} / {config.models.length} 已启用</span></div>
        <div className="business-ai-model-toolbar">
          <label className="business-ai-toolbar-field business-ai-toolbar-field--search">
            <span>搜索</span>
            <div className="business-ai-searchbox">
              <Search aria-hidden="true" />
              <input
                value={modelQuery}
                onChange={(event) => setModelQuery(event.target.value)}
                placeholder="模型名、model id、服务商、能力"
              />
            </div>
          </label>
          <label className="business-ai-toolbar-field">
            <span>状态</span>
            <select value={modelStatus} onChange={(event) => setModelStatus(event.target.value as ModelStatusFilter)}>
              <option value="all">全部状态</option>
              <option value="enabled">仅已启用</option>
              <option value="disabled">仅已停用</option>
            </select>
          </label>
          <label className="business-ai-toolbar-field">
            <span>能力</span>
            <select value={modelCapability} onChange={(event) => setModelCapability(event.target.value as ModelCapabilityFilter)}>
              <option value="all">全部能力</option>
              <option value="text">语言</option>
              <option value="image">图片</option>
              <option value="video">视频</option>
              <option value="audio">音频</option>
              <option value="multimodal">多模态</option>
            </select>
          </label>
          <label className="business-ai-toolbar-field">
            <span>排序</span>
            <select value={modelSort} onChange={(event) => setModelSort(event.target.value as ModelSort)}>
              <option value="enabled">启用优先</option>
              <option value="name">名称</option>
              <option value="provider">服务商</option>
              <option value="price-asc">售价低到高</option>
              <option value="price-desc">售价高到低</option>
            </select>
          </label>
        </div>
        <div className="business-ai-model-toolbar-meta">
          <span>显示 {filteredModels.length} / {config.models.length}</span>
          {hasModelFilters ? (
            <button type="button" onClick={clearModelFilters}><X aria-hidden="true" />清空筛选</button>
          ) : null}
        </div>
        <NewAiModelForm
          providers={config.providers}
          models={config.models}
          pointsPerCny={settings.pointsPerCny}
          saving={saving === 'ai:model:new' || saving === 'ai:model:quick-config'}
          onCreate={onCreate}
          onUpdate={onUpdateModel}
        />
        <div className="business-ai-model-list">
          {filteredModels.map((model) => (
            <AiModelEditor key={model.id} model={model} providers={config.providers} pointsPerCny={settings.pointsPerCny} saving={saving === `ai:model:${model.id}` || saving === `ai:model:delete:${model.id}`} onSave={(patch) => onSave(`ai:model:${model.id}`, `/api/admin/ai/models/${model.id}`, patch)} onDelete={() => void onDeleteModel(model.id)} />
          ))}
          {!filteredModels.length ? <p className="business-empty">没有符合条件的模型</p> : null}
        </div>
      </section> : null}

      {activeTab === 'checks' ? (
        <section className="business-admin-section business-ai-checks-panel">
          <div className="business-section-heading"><div><h2><ClipboardCheck aria-hidden="true" />上线检查</h2><p>集中检查服务开关、密钥、模型定价和路由覆盖情况；点击检查项可直接回到对应配置区。</p></div><span className={`business-ai-check-summary${readinessChecks.every((item) => item.passed) ? ' is-ready' : ''}`}>{readinessChecks.filter((item) => item.passed).length} / {readinessChecks.length} 通过</span></div>
          <div className="business-ai-check-list">
            {readinessChecks.map((item) => (
              <button type="button" key={item.label} onClick={() => setActiveTab(item.tab)}>
                <span className={item.passed ? 'is-passed' : 'is-warning'}>{item.passed ? <Check aria-hidden="true" /> : <AlertTriangle aria-hidden="true" />}</span>
                <span><strong>{item.label}</strong><small>{item.detail}</small></span>
                <b>{item.passed ? '已通过' : '去处理'}</b>
                <ArrowRight aria-hidden="true" />
              </button>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}

function AdminPersonalRelaySection({
  view,
  config,
  sharedProviders,
  saving,
  providerRows,
  onCreate,
  onSave,
  onDelete,
  onSaveRoute,
  onSyncModels,
  onAddModel,
  catalogModels,
  onSaveBinding,
}: {
  view: 'routing' | 'providers';
  config: {
    providers: AdminAiPersonalProviderConfig[];
    routes: AdminAiPersonalRouteConfig[];
    models: AdminAiPersonalProviderModelConfig[];
    bindings: AdminAiPersonalModelBindingConfig[];
  };
  sharedProviders: AiProviderConfig[];
  saving: string;
  providerRows?: Array<{
    provider: AdminAiPersonalProviderConfig;
    models: AdminAiPersonalProviderModelConfig[];
  }>;
  onCreate: (patch: Record<string, unknown>) => Promise<void>;
  onSave: (providerId: string, patch: Record<string, unknown>) => Promise<void>;
  onDelete: (providerId: string) => Promise<void>;
  onSaveRoute: (capability: string, patch: Record<string, unknown>) => Promise<void>;
  onSyncModels: (providerId: string) => Promise<void>;
  onAddModel: (providerId: string, patch: Record<string, unknown>) => Promise<void>;
  catalogModels: AiModelConfig[];
  onSaveBinding: (catalogModelId: string, patch: Record<string, unknown>) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [capabilities, setCapabilities] = useState<string[]>(['text', 'image']);
  const [createError, setCreateError] = useState('');
  const displayedProviders = providerRows ?? config.providers.map((provider) => ({
    provider,
    models: config.models.filter((model) => model.provider_id === provider.id),
  }));
  const capabilityLabels: Array<[string, string]> = [
    ['text', '语言'],
    ['image', '图片'],
    ['video', '视频'],
    ['audio', '音频'],
  ];
  const routeFor = (capability: string) => config.routes.find((route) => route.capability === capability);
  type RouteProviderScope = AdminAiPersonalRouteConfig['provider_scope'];
  const providerValue = (scope: RouteProviderScope, providerId: string) => `${scope}:${providerId}`;
  const parseProviderValue = (value: string) => {
    if (!value) return null;
    const separator = value.indexOf(':');
    if (separator < 0) return { scope: 'admin' as const, providerId: value };
    return {
      scope: value.slice(0, separator) === 'shared' ? 'shared' as const : 'admin' as const,
      providerId: value.slice(separator + 1),
    };
  };
  const providerFor = (scope: RouteProviderScope, providerId: string) => (
    scope === 'shared'
      ? sharedProviders.find((provider) => provider.id === providerId)
      : config.providers.find((provider) => provider.id === providerId)
  );
  const providersFor = (scope: RouteProviderScope, capability: string) => (
    (scope === 'shared' ? sharedProviders : config.providers)
      .filter((provider) => provider.enabled && provider.capabilities.includes(capability))
  );
  const modelsFor = (scope: RouteProviderScope, providerId: string, capability: string) => (
    scope === 'shared'
      ? catalogModels.filter((model) => (
        model.enabled
          && model.provider_id === providerId
          && (capability === 'text'
            ? model.capability === 'text' || model.capability === 'multimodal'
            : model.capability === capability)
      ))
      : config.models.filter((model) => (
        model.enabled
          && model.provider_id === providerId
          && (model.capabilities ?? []).includes(capability)
      ))
  );
  const providerOptionsFor = (
    capability: string,
    excluded?: { scope: RouteProviderScope; providerId: string },
  ) => {
    const optionsFor = (scope: RouteProviderScope) => providersFor(scope, capability).filter((provider) => (
      !excluded || excluded.scope !== scope || excluded.providerId !== provider.id
    ));
    const sharedOptions = optionsFor('shared');
    const adminOptions = optionsFor('admin');
    return <>
      {sharedOptions.length ? <optgroup label="平台共享服务商">{sharedOptions.map((provider) => (
        <option key={providerValue('shared', provider.id)} value={providerValue('shared', provider.id)}>{provider.name}</option>
      ))}</optgroup> : null}
      {adminOptions.length ? <optgroup label="管理员专属服务商">{adminOptions.map((provider) => (
        <option key={providerValue('admin', provider.id)} value={providerValue('admin', provider.id)}>{provider.name}</option>
      ))}</optgroup> : null}
    </>;
  };
  const bindingFor = (catalogModelId: string) => config.bindings.find((binding) => binding.catalog_model_id === catalogModelId);
  const toggleCapability = (capability: string) => {
    setCapabilities((current) => current.includes(capability)
      ? current.filter((item) => item !== capability)
      : [...current, capability]);
  };

  if (view === 'providers') {
    return (
      <section className="business-admin-section">
        <div className="business-section-heading">
          <div>
            <h2><KeyRound aria-hidden="true" />管理员专属服务商</h2>
            <p>仅运营工作台使用，不进入客户侧模型目录。上游模型同步后，可在“路由规则”中选择主线路、备用线路和精确绑定。</p>
          </div>
          <span className="business-ai-section-count">{displayedProviders.filter(({ provider }) => provider.enabled).length} / {displayedProviders.length} 个启用</span>
        </div>
        <div className="business-ai-provider-list">
          {displayedProviders.map(({ provider, models }) => (
            <AdminPersonalProviderEditor
              key={provider.id}
              provider={provider}
              models={models}
              defaultExpanded={false}
              saving={saving === `ai:personal-provider:${provider.id}`}
              onSave={(patch) => onSave(provider.id, patch)}
              onDelete={() => void onDelete(provider.id)}
              onSyncModels={() => onSyncModels(provider.id)}
              onAddModel={(patch) => onAddModel(provider.id, patch)}
            />
          ))}
          {!displayedProviders.length ? <p className="business-empty">没有符合条件的管理员专属服务商</p> : null}
        </div>
        {!open ? (
          <button className="business-ai-add-button" type="button" onClick={() => { setCreateError(''); setOpen(true); }}><Plus aria-hidden="true" />新增管理员专属服务商</button>
        ) : (
          <div className="business-ai-new-model">
            <div className="business-ai-new-model-heading"><div><strong>新增管理员专属服务商</strong><small>密钥仅加密保存在服务器，普通用户不会看到该服务商。</small></div><button type="button" onClick={() => { setCreateError(''); setOpen(false); }}><X aria-hidden="true" /><span>取消</span></button></div>
            <div className="business-ai-new-model-fields">
              <label><span>名称</span><input value={name} onChange={(event) => setName(event.target.value)} placeholder="我的图片中转" /></label>
              <label className="is-wide"><span>API Base URL</span><input inputMode="url" value={baseUrl} onChange={(event) => setBaseUrl(event.target.value)} placeholder="https://relay.example.com/v1" /></label>
              <label className="is-wide"><span>API Key</span><input type="password" value={apiKey} onChange={(event) => setApiKey(event.target.value)} /></label>
              <div><span>支持类型</span><div className="business-ai-switches">{capabilityLabels.map(([capability, label]) => <label key={capability}><input type="checkbox" checked={capabilities.includes(capability)} onChange={() => toggleCapability(capability)} /><span>{label}</span></label>)}</div></div>
            </div>
            {createError ? <p className="business-ai-form-error" role="alert">{createError}</p> : null}
            <button className="business-primary-button" type="button" disabled={saving === 'ai:personal-provider:new' || !name.trim() || !baseUrl.trim() || !apiKey.trim() || !capabilities.length} onClick={() => void onCreate({ name, baseUrl, apiKey, protocol: 'openai-compatible', capabilities, enabled: true, maxConcurrency: 4, timeoutMs: 180000 }).then(() => { setCreateError(''); setOpen(false); setName(''); setBaseUrl(''); setApiKey(''); }).catch((requestError) => { setCreateError(requestError instanceof Error ? requestError.message : '管理员专属中转创建失败。'); })}><Plus aria-hidden="true" />{saving === 'ai:personal-provider:new' ? '创建中…' : '创建专属服务商'}</button>
          </div>
        )}
      </section>
    );
  }

  return (
    <section className="business-admin-section">
      <div className="business-section-heading">
        <div>
          <h2><SlidersHorizontal aria-hidden="true" />管理员运营路由</h2>
          <p>先按语言、图片、视频、音频设置默认服务商，再按具体运营模型进行精确绑定。未配置的能力自动使用平台共享服务商。</p>
        </div>
      </div>
      <div className="business-ai-personal-routes">
        {capabilityLabels.map(([capability, label]) => {
          const route = routeFor(capability);
          const routeScope = route?.provider_scope ?? 'admin';
          const backupRouteScope = route?.backup_provider_scope ?? 'admin';
          const routeModels = route?.provider_id ? modelsFor(routeScope, route.provider_id, capability) : [];
          const backupRouteModels = route?.backup_provider_id
            ? modelsFor(backupRouteScope, route.backup_provider_id, capability)
            : [];
          const routePatch = (patch: Record<string, unknown>) => ({
            providerScope: route?.provider_scope ?? 'admin',
            providerId: route?.provider_id ?? null,
            upstreamModelId: route?.upstream_model_id ?? null,
            backupProviderScope: route?.backup_provider_scope ?? null,
            backupProviderId: route?.backup_provider_id ?? null,
            backupUpstreamModelId: route?.backup_upstream_model_id ?? null,
            enabled: Boolean(route?.provider_id),
            ...patch,
          });
          return (
            <div className="business-ai-personal-route" key={capability}>
              <label>
                <span>{label}默认路由 · 主中转 <small>未单独绑定模型时使用</small></span>
                <select
                  value={route?.provider_id ? providerValue(routeScope, route.provider_id) : ''}
                  title={`未单独绑定的${label}模型使用此默认路由`}
                  onChange={(event) => {
                    const selected = parseProviderValue(event.target.value);
                    if (!selected) {
                      void onSaveRoute(capability, {
                        providerScope: null,
                        providerId: null,
                        upstreamModelId: null,
                        backupProviderScope: null,
                        backupProviderId: null,
                        backupUpstreamModelId: null,
                        enabled: false,
                      });
                      return;
                    }
                    const defaultModelId = modelsFor(selected.scope, selected.providerId, capability)[0]?.model_id ?? '';
                    const sameAsCurrent = selected.scope === route?.provider_scope
                      && selected.providerId === route?.provider_id;
                    const conflictsWithBackup = selected.scope === route?.backup_provider_scope
                      && selected.providerId === route?.backup_provider_id;
                    void onSaveRoute(capability, {
                      providerScope: selected.scope,
                      providerId: selected.providerId,
                      upstreamModelId: sameAsCurrent ? route?.upstream_model_id ?? defaultModelId : defaultModelId,
                      backupProviderScope: conflictsWithBackup ? null : route?.backup_provider_scope ?? null,
                      backupProviderId: conflictsWithBackup ? null : route?.backup_provider_id ?? null,
                      backupUpstreamModelId: conflictsWithBackup ? null : route?.backup_upstream_model_id ?? null,
                      enabled: true,
                    });
                  }}
                  disabled={saving === `ai:personal-route:${capability}`}
                >
                  <option value="">自动使用平台共享中转</option>
                  {providerOptionsFor(capability)}
                </select>
              </label>
              {route?.provider_id ? (
                <label>
                  <span>默认上游模型</span>
                  <select
                    value={route?.upstream_model_id ?? ''}
                    onChange={(event) => void onSaveRoute(capability, routePatch({
                      providerScope: routeScope,
                      providerId: route.provider_id,
                      upstreamModelId: event.target.value || null,
                      enabled: true,
                    }))}
                    disabled={saving === `ai:personal-route:${capability}`}
                  >
                    <option value="">沿用运营模型 ID</option>
                    {route?.upstream_model_id && !routeModels.some((model) => model.model_id === route.upstream_model_id)
                      ? <option value={route.upstream_model_id}>{route.upstream_model_id}</option>
                      : null}
                    {routeModels.map((model) => <option key={model.id} value={model.model_id}>{model.display_name} · {model.model_id}</option>)}
                  </select>
                </label>
              ) : null}
              {route?.provider_id ? (
                <label>
                  <span>备用中转 <small>主站失败时切换</small></span>
                  <select
                    value={route.backup_provider_id ? providerValue(backupRouteScope, route.backup_provider_id) : ''}
                    onChange={(event) => {
                      const selected = parseProviderValue(event.target.value);
                      const backupModelId = selected
                        ? modelsFor(selected.scope, selected.providerId, capability)[0]?.model_id ?? ''
                        : null;
                      void onSaveRoute(capability, routePatch({
                        backupProviderScope: selected?.scope ?? null,
                        backupProviderId: selected?.providerId ?? null,
                        backupUpstreamModelId: backupModelId,
                      }));
                    }}
                    disabled={saving === `ai:personal-route:${capability}`}
                  >
                    <option value="">不设置备用中转</option>
                    {providerOptionsFor(capability, { scope: routeScope, providerId: route.provider_id })}
                  </select>
                </label>
              ) : null}
              {route?.backup_provider_id ? (
                <label>
                  <span>备用上游模型</span>
                  <select
                    value={route.backup_upstream_model_id ?? ''}
                    onChange={(event) => void onSaveRoute(capability, routePatch({
                      backupProviderScope: backupRouteScope,
                      backupProviderId: route.backup_provider_id,
                      backupUpstreamModelId: event.target.value || null,
                    }))}
                    disabled={saving === `ai:personal-route:${capability}`}
                  >
                    <option value="">沿用运营模型 ID</option>
                    {route.backup_upstream_model_id && !backupRouteModels.some((model) => model.model_id === route.backup_upstream_model_id)
                      ? <option value={route.backup_upstream_model_id}>{route.backup_upstream_model_id}</option>
                      : null}
                    {backupRouteModels.map((model) => <option key={model.id} value={model.model_id}>{model.display_name} · {model.model_id}</option>)}
                  </select>
                </label>
              ) : null}
            </div>
          );
        })}
      </div>
      <div className="business-ai-personal-bindings">
        <div className="business-section-heading business-section-heading--compact">
          <div><h3>运营模型精确绑定</h3><p>可为每个运营模型指定平台共享或管理员专属服务商；精确绑定优先，未绑定时使用上面的能力默认路由。</p></div>
        </div>
        <div className="business-ai-personal-binding-list">
          {catalogModels.filter((model) => Boolean(model.enabled)).map((model) => {
            const binding = bindingFor(model.id);
            const bindingCapability = model.capability === 'multimodal' ? 'text' : model.capability;
            const bindingScope = binding?.provider_scope ?? 'admin';
            const backupBindingScope = binding?.backup_provider_scope ?? 'admin';
            const provider = binding?.provider_id
              ? providerFor(bindingScope, binding.provider_id)
              : undefined;
            const bindingModels = binding?.provider_id
              ? modelsFor(bindingScope, binding.provider_id, bindingCapability)
              : [];
            const backupProvider = binding?.backup_provider_id
              ? providerFor(backupBindingScope, binding.backup_provider_id)
              : undefined;
            const backupBindingModels = backupProvider && binding?.backup_provider_id
              ? modelsFor(backupBindingScope, binding.backup_provider_id, bindingCapability)
              : [];
            const bindingPatch = (patch: Record<string, unknown>) => ({
              providerScope: binding?.provider_scope ?? 'admin',
              providerId: binding?.provider_id ?? null,
              upstreamModelId: binding?.upstream_model_id ?? null,
              backupProviderScope: binding?.backup_provider_scope ?? null,
              backupProviderId: binding?.backup_provider_id ?? null,
              backupUpstreamModelId: binding?.backup_upstream_model_id ?? null,
              requestProtocol: binding?.request_protocol ?? 'auto',
              enabled: Boolean(binding?.provider_id),
              ...patch,
            });
            const isYManNanoBananaBinding = Boolean(provider
              && /^https:\/\/vip\.yman\.cc(?:\/|$)/i.test(provider.base_url.trim())
              && (model.id === 'model-nanobanana2' || model.id === 'model-nanobanana-pro'));
            const hasYManProtocolRisk = isYManNanoBananaBinding
              && (binding?.request_protocol ?? 'auto') === 'auto';
            return (
              <div className="business-ai-personal-binding" key={model.id}>
                <div><strong>{model.display_name}</strong><small>{model.model_id} · {model.capability}</small></div>
                <select
                  value={binding?.provider_id ? providerValue(bindingScope, binding.provider_id) : ''}
                  title={`为${model.display_name}指定平台共享或管理员专属服务商；留空时跟随能力默认路由`}
                  onChange={(event) => {
                    const selected = parseProviderValue(event.target.value);
                    if (!selected) {
                      void onSaveBinding(model.id, {
                        providerScope: null,
                        providerId: null,
                        upstreamModelId: null,
                        backupProviderScope: null,
                        backupProviderId: null,
                        backupUpstreamModelId: null,
                        enabled: false,
                      });
                      return;
                    }
                    const defaultModelId = modelsFor(
                      selected.scope,
                      selected.providerId,
                      bindingCapability,
                    )[0]?.model_id || model.model_id;
                    const sameAsCurrent = selected.scope === binding?.provider_scope
                      && selected.providerId === binding?.provider_id;
                    const conflictsWithBackup = selected.scope === binding?.backup_provider_scope
                      && selected.providerId === binding?.backup_provider_id;
                    void onSaveBinding(model.id, {
                      providerScope: selected.scope,
                      providerId: selected.providerId,
                      upstreamModelId: sameAsCurrent
                        ? binding?.upstream_model_id ?? defaultModelId
                        : defaultModelId,
                      backupProviderScope: conflictsWithBackup ? null : binding?.backup_provider_scope ?? null,
                      backupProviderId: conflictsWithBackup ? null : binding?.backup_provider_id ?? null,
                      backupUpstreamModelId: conflictsWithBackup ? null : binding?.backup_upstream_model_id ?? null,
                      requestProtocol: binding?.request_protocol ?? 'auto',
                      enabled: true,
                    });
                  }}
                  disabled={saving === `ai:personal-binding:${model.id}`}
                >
                  <option value="">跟随能力默认路由（未单独绑定）</option>
                  {providerOptionsFor(bindingCapability)}
                </select>
                {binding?.provider_id ? (
                  <select
                    value={binding.upstream_model_id}
                    onChange={(event) => void onSaveBinding(model.id, bindingPatch({
                      providerScope: bindingScope,
                      providerId: binding.provider_id,
                      upstreamModelId: event.target.value,
                      enabled: true,
                    }))}
                    disabled={saving === `ai:personal-binding:${model.id}`}
                  >
                    <option value="">选择上游模型</option>
                    {binding.upstream_model_id && !bindingModels.some((item) => item.model_id === binding.upstream_model_id)
                      ? <option value={binding.upstream_model_id}>{binding.upstream_model_id}</option>
                      : null}
                    {bindingModels.map((item) => <option key={item.id} value={item.model_id}>{item.display_name} · {item.model_id}</option>)}
                  </select>
                ) : null}
                {binding?.provider_id && (model.capability === 'image' || model.capability === 'multimodal') ? (
                  <select
                    aria-label={`${model.display_name}图片请求协议`}
                    value={binding.request_protocol ?? 'auto'}
                    title="按当前中转站实际支持的图片接口选择；不要按模型名称猜测"
                    onChange={(event) => void onSaveBinding(model.id, bindingPatch({
                      providerScope: bindingScope,
                      providerId: binding.provider_id,
                      requestProtocol: event.target.value,
                      enabled: true,
                    }))}
                    disabled={saving === `ai:personal-binding:${model.id}`}
                  >
                    <option value="auto">自动（兼容旧配置）</option>
                    <option value="openai-images">OpenAI Images · /images/generations</option>
                    <option value="openai-chat">OpenAI Chat Image · /chat/completions</option>
                  </select>
                ) : null}
                {binding?.provider_id ? (
                  <select
                    aria-label={`${model.display_name}备用中转`}
                    value={binding.backup_provider_id
                      ? providerValue(backupBindingScope, binding.backup_provider_id)
                      : ''}
                    onChange={(event) => {
                      const selected = parseProviderValue(event.target.value);
                      const backupModelId = selected
                        ? modelsFor(selected.scope, selected.providerId, bindingCapability)[0]?.model_id ?? model.model_id
                        : null;
                      void onSaveBinding(model.id, bindingPatch({
                        backupProviderScope: selected?.scope ?? null,
                        backupProviderId: selected?.providerId ?? null,
                        backupUpstreamModelId: backupModelId,
                      }));
                    }}
                    disabled={saving === `ai:personal-binding:${model.id}`}
                  >
                    <option value="">不设置备用中转</option>
                    {providerOptionsFor(bindingCapability, {
                      scope: bindingScope,
                      providerId: binding.provider_id,
                    })}
                  </select>
                ) : null}
                {binding?.backup_provider_id ? (
                  <select
                    aria-label={`${model.display_name}备用上游模型`}
                    value={binding.backup_upstream_model_id ?? ''}
                    onChange={(event) => void onSaveBinding(model.id, bindingPatch({
                      backupProviderScope: backupBindingScope,
                      backupProviderId: binding.backup_provider_id,
                      backupUpstreamModelId: event.target.value || null,
                    }))}
                    disabled={saving === `ai:personal-binding:${model.id}`}
                  >
                    <option value="">沿用运营模型 ID</option>
                    {binding.backup_upstream_model_id && !backupBindingModels.some((item) => item.model_id === binding.backup_upstream_model_id)
                      ? <option value={binding.backup_upstream_model_id}>{binding.backup_upstream_model_id}</option>
                      : null}
                    {backupBindingModels.map((item) => <option key={item.id} value={item.model_id}>{item.display_name} · {item.model_id}</option>)}
                  </select>
                ) : null}
                {isYManNanoBananaBinding ? (
                  <p className={`business-ai-binding-protocol-note${hasYManProtocolRisk ? ' is-warning' : ''}`}>
                    {hasYManProtocolRisk
                      ? 'YMan 的 Nano Banana 参考图必须使用 OpenAI Chat Image；自动模式可能丢失参考图并长时间等待结果。'
                      : 'YMan 的 Nano Banana 参考图使用 OpenAI Chat Image，商品主参考图会随请求发送。'}
                  </p>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function AdminPersonalProviderEditor({
  provider,
  models,
  saving,
  defaultExpanded = false,
  onSave,
  onDelete,
  onSyncModels,
  onAddModel,
}: {
  provider: AdminAiPersonalProviderConfig;
  models: AdminAiPersonalProviderModelConfig[];
  saving: boolean;
  defaultExpanded?: boolean;
  onSave: (patch: Record<string, unknown>) => Promise<void>;
  onDelete: () => void;
  onSyncModels: () => Promise<void>;
  onAddModel: (patch: Record<string, unknown>) => Promise<void>;
}) {
  const [name, setName] = useState(provider.name);
  const [baseUrl, setBaseUrl] = useState(provider.base_url);
  const [apiKey, setApiKey] = useState('');
  const [enabled, setEnabled] = useState(Boolean(provider.enabled));
  const [timeoutMs, setTimeoutMs] = useState(provider.timeout_ms);
  const [maxConcurrency, setMaxConcurrency] = useState(provider.max_concurrency);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState('');
  const [modelId, setModelId] = useState('');
  const [modelName, setModelName] = useState('');
  const [syncingModels, setSyncingModels] = useState(false);
  const [expanded, setExpanded] = useState(defaultExpanded);
  useEffect(() => {
    setName(provider.name);
    setBaseUrl(provider.base_url);
    setApiKey('');
    setEnabled(Boolean(provider.enabled));
    setTimeoutMs(provider.timeout_ms);
    setMaxConcurrency(provider.max_concurrency);
    setTestResult('');
    setModelId('');
    setModelName('');
  }, [provider]);
  const capabilityText = describeAiCapabilities(provider.capabilities);
  const editorId = `ai-personal-provider-${provider.id}`;
  return (
    <div className={`business-ai-provider-row${expanded ? ' is-expanded' : ''}`}>
      <div className="business-ai-provider-summary">
        <div className="business-ai-provider-summary-main">
          <div className="business-ai-row-title">
            <span><KeyRound aria-hidden="true" /></span>
            <div><strong>{provider.name}</strong><small>{provider.protocol} · {provider.base_url || '未填写 Base URL'}</small></div>
          </div>
          <div className="business-ai-provider-summary-meta">
            <span className={`business-ai-provider-key-state${provider.has_api_key ? ' is-ready' : ''}`}>{provider.has_api_key ? '密钥已配置' : '密钥未配置'}</span>
            <span>{models.length} 个上游模型</span>
            <span>{capabilityText || '未声明能力'}</span>
          </div>
        </div>
        <div className="business-ai-provider-summary-actions">
          <label className="business-switch"><input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} /><span />启用</label>
          <button className="business-icon-button" type="button" aria-expanded={expanded} aria-controls={editorId} onClick={() => setExpanded((current) => !current)}>
            <ChevronDown className={expanded ? 'is-expanded' : ''} aria-hidden="true" />
          </button>
        </div>
      </div>
      {expanded ? (
        <div className="business-ai-provider-body" id={editorId}>
          <div className="business-ai-provider-fields">
            <label><span>服务商名称</span><input value={name} onChange={(event) => setName(event.target.value)} /></label>
            <label className="is-wide"><span>API Base URL</span><input inputMode="url" value={baseUrl} onChange={(event) => setBaseUrl(event.target.value)} /></label>
            <label className="is-wide"><span>API Key</span><input type="password" value={apiKey} onChange={(event) => setApiKey(event.target.value)} placeholder={provider.has_api_key ? '已保存，留空保持不变' : '输入管理员专属密钥'} /></label>
            <label><span>超时（毫秒）</span><input type="number" min="1000" value={timeoutMs} onChange={(event) => setTimeoutMs(Number.parseInt(event.target.value || '1000', 10))} /></label>
            <label><span>最大并发</span><input type="number" min="1" max="100" value={maxConcurrency} onChange={(event) => setMaxConcurrency(Number.parseInt(event.target.value || '1', 10))} /></label>
          </div>
          <div className="business-ai-provider-models">
            <div className="business-ai-provider-models-heading">
              <div><strong>上游模型目录</strong><small>{models.length ? `已保存 ${models.length} 个模型` : '尚未同步模型，可手动添加模型 ID'}</small></div>
              <button type="button" disabled={syncingModels || !provider.has_api_key} onClick={() => { setSyncingModels(true); void onSyncModels().finally(() => setSyncingModels(false)); }}><RefreshCw aria-hidden="true" className={syncingModels ? 'is-spinning' : ''} />{syncingModels ? '同步中…' : '同步模型'}</button>
            </div>
            {models.length ? <div className="business-ai-provider-model-tags">{models.slice(0, 24).map((model) => <span key={model.id}>{model.display_name} <small>{model.model_id}</small></span>)}</div> : null}
            <div className="business-ai-provider-model-add">
              <input value={modelName} onChange={(event) => setModelName(event.target.value)} placeholder="显示名称（可选）" />
              <input value={modelId} onChange={(event) => setModelId(event.target.value)} placeholder="上游模型 ID，例如 gpt-5.6" />
              <button type="button" disabled={!modelId.trim()} onClick={() => void onAddModel({ modelId, displayName: modelName }).then(() => { setModelId(''); setModelName(''); })}><Plus aria-hidden="true" />手动添加</button>
            </div>
          </div>
          <div className="business-ai-provider-actions">
            {testResult ? <span role="status">{testResult}</span> : null}
            <button type="button" disabled={saving} onClick={() => void onSave({ name, baseUrl, apiKey, enabled, timeoutMs, maxConcurrency })}><Save aria-hidden="true" />{saving ? '保存中…' : '保存专属中转'}</button>
            <button type="button" disabled={testing || !provider.has_api_key} onClick={() => { setTesting(true); setTestResult(''); void postBusiness<{ latencyMs: number }>(`/api/admin/ai/personal-providers/${provider.id}/test`).then((result) => setTestResult(`连接正常 · ${result.latencyMs}ms`)).catch((error) => setTestResult(error instanceof Error ? error.message : '连接测试失败。')).finally(() => setTesting(false)); }}><RefreshCw aria-hidden="true" className={testing ? 'is-spinning' : ''} />{testing ? '测试中…' : '测试连接'}</button>
            <button type="button" disabled={saving} onClick={() => { if (window.confirm('删除管理员专属中转会移除其模型和路由绑定，且无法恢复。确定继续吗？')) onDelete(); }}><X aria-hidden="true" />删除</button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function NewAiProviderForm({ saving, onCreate }: { saving: boolean; onCreate: (patch: Record<string, unknown>) => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [error, setError] = useState('');
  if (!open) return <button className="business-ai-add-button" type="button" onClick={() => { setError(''); setOpen(true); }}><Plus aria-hidden="true" />新增 API 服务商</button>;
  return (
    <div className="business-ai-new-model">
      <div className="business-ai-new-model-heading"><div><strong>新增 API 服务商</strong></div><button type="button" onClick={() => { setError(''); setOpen(false); }}><X aria-hidden="true" /><span>取消</span></button></div>
      <div className="business-ai-new-model-fields">
        <label><span>名称</span><input value={name} onChange={(event) => setName(event.target.value)} /></label>
        <label><span>Base URL</span><input value={baseUrl} onChange={(event) => setBaseUrl(event.target.value)} placeholder="https://relay.example.com/v1" /></label>
        <label><span>API Key</span><input type="password" value={apiKey} onChange={(event) => setApiKey(event.target.value)} /></label>
      </div>
      {error ? <p className="business-ai-form-error" role="alert">{error}</p> : null}
      <button className="business-primary-button" type="button" disabled={saving || !name.trim()} onClick={() => void onCreate({ name, baseUrl, apiKey, protocol: 'openai-compatible', capabilities: ['text', 'image', 'video', 'audio'], maxConcurrency: 4, timeoutMs: 180000, enabled: false }).then(() => { setError(''); setOpen(false); setName(''); setBaseUrl(''); setApiKey(''); }).catch((requestError) => { setError(requestError instanceof Error ? requestError.message : '服务商创建失败。'); })}><Plus aria-hidden="true" />{saving ? '创建中...' : '创建服务商'}</button>
    </div>
  );
}

function NewAiModelForm({
  providers,
  models,
  pointsPerCny,
  saving,
  onCreate,
  onUpdate,
}: {
  providers: AiProviderConfig[];
  models: AiModelConfig[];
  pointsPerCny: number;
  saving: boolean;
  onCreate: (patch: Record<string, unknown>) => Promise<void>;
  onUpdate: (modelId: string, patch: Record<string, unknown>) => Promise<void>;
}) {
  type ModelSourceMode = 'auto' | 'catalog' | 'manual';

  const [open, setOpen] = useState(false);
  const [modelSourceMode, setModelSourceMode] = useState<ModelSourceMode>('auto');
  const [selectedCatalogModelId, setSelectedCatalogModelId] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [modelId, setModelId] = useState('');
  const [capability, setCapability] = useState<AiModelConfig['capability']>('image');
  const [billingUnit, setBillingUnit] = useState<AiModelConfig['billing_unit']>('image');
  const [endpointPath, setEndpointPath] = useState('images/generations');
  const [upstreamCost, setUpstreamCost] = useState(0);
  const [retailPrice, setRetailPrice] = useState(0);
  const [providerId, setProviderId] = useState(providers[0]?.id ?? 'platform-managed');
  const [inputPointsPerMillion, setInputPointsPerMillion] = useState(0);
  const [outputPointsPerMillion, setOutputPointsPerMillion] = useState(0);
  const [catalogPointsCost, setCatalogPointsCost] = useState<number | null>(null);
  const endpointByCapability: Record<AiModelConfig['capability'], string> = {
    text: 'chat/completions',
    image: 'images/generations',
    video: 'videos/generations',
    audio: 'audio/speech',
    multimodal: 'chat/completions',
  };
  const providerModels = useMemo(
    () => models.filter((model) => model.provider_id === providerId),
    [models, providerId],
  );
  const selectedCatalogModel = useMemo(
    () => providerModels.find((model) => model.id === selectedCatalogModelId),
    [providerModels, selectedCatalogModelId],
  );
  const applyCatalogModel = useCallback((model: AiModelConfig) => {
    setSelectedCatalogModelId(model.id);
    setModelId(model.model_id);
    setDisplayName(model.display_name);
    setCapability(model.capability);
    setBillingUnit(model.billing_unit);
    setEndpointPath(model.endpoint_path);
    setUpstreamCost(model.upstream_cost_micros / 1_000_000);
    setRetailPrice(model.retail_price_fen / 100);
    setInputPointsPerMillion(model.input_points_per_million);
    setOutputPointsPerMillion(model.output_points_per_million);
    setCatalogPointsCost(model.points_cost);
  }, []);
  const resetModelFields = useCallback(() => {
    setSelectedCatalogModelId('');
    setDisplayName('');
    setModelId('');
    setCapability('image');
    setBillingUnit('image');
    setEndpointPath('images/generations');
    setUpstreamCost(0);
    setRetailPrice(0);
    setInputPointsPerMillion(0);
    setOutputPointsPerMillion(0);
    setCatalogPointsCost(null);
  }, []);

  useEffect(() => {
    if (!open || modelSourceMode !== 'auto' || selectedCatalogModel) return;
    const candidate = providerModels.find((model) => model.capability === capability) ?? providerModels[0];
    if (candidate) applyCatalogModel(candidate);
  }, [applyCatalogModel, capability, modelSourceMode, open, providerModels, selectedCatalogModel]);

  const pointsCost = catalogPointsCost ?? Math.max(0, Math.ceil(retailPrice * pointsPerCny));
  const usesCatalogModel = modelSourceMode !== 'manual';
  const canSubmit = Boolean(
    displayName.trim()
    && modelId.trim()
    && (!usesCatalogModel || selectedCatalogModel),
  );

  const handleProviderChange = (nextProviderId: string) => {
    setProviderId(nextProviderId);
    resetModelFields();
  };

  const handleSourceModeChange = (nextMode: ModelSourceMode) => {
    setModelSourceMode(nextMode);
    resetModelFields();
    if (nextMode === 'catalog') {
      const candidate = providerModels.find((model) => model.capability === 'image') ?? providerModels[0];
      if (candidate) applyCatalogModel(candidate);
    }
  };

  const handleCapabilityChange = (nextCapability: AiModelConfig['capability']) => {
    setCapability(nextCapability);
    if (modelSourceMode === 'manual') setEndpointPath(endpointByCapability[nextCapability]);
  };

  const closeAndReset = () => {
    setOpen(false);
    setModelSourceMode('auto');
    resetModelFields();
  };

  if (!open) {
    return <button className="business-ai-add-button" type="button" onClick={() => setOpen(true)}><Plus aria-hidden="true" />新增模型</button>;
  }
  return (
    <div className="business-ai-new-model">
      <div className="business-ai-new-model-heading"><div><strong>新增或配置模型</strong><small>优先从已同步目录匹配，也可以手动添加目录里没有的模型 ID。</small></div><button type="button" onClick={closeAndReset}><X aria-hidden="true" /><span>取消</span></button></div>
      <div className="business-ai-new-model-fields">
        <label><span>API 服务商</span><select value={providerId} onChange={(event) => handleProviderChange(event.target.value)}>{providers.map((provider) => <option key={provider.id} value={provider.id}>{provider.name}</option>)}</select></label>
        <label>
          <span>模型来源</span>
          <select value={modelSourceMode} onChange={(event) => handleSourceModeChange(event.target.value as ModelSourceMode)}>
            <option value="auto">自动匹配同步模型</option>
            <option value="catalog">从同步目录选择</option>
            <option value="manual">手动输入模型 ID</option>
          </select>
        </label>
        <label><span>显示名称</span><input value={displayName} onChange={(event) => setDisplayName(event.target.value)} /></label>
        {modelSourceMode === 'catalog' ? (
          <label>
            <span>同步模型</span>
            <select
              value={selectedCatalogModelId}
              disabled={!providerModels.length}
              onChange={(event) => {
                const selected = providerModels.find((model) => model.id === event.target.value);
                if (selected) applyCatalogModel(selected);
              }}
            >
              {!providerModels.length ? <option value="">暂无同步模型</option> : null}
              {providerModels.map((model) => <option key={model.id} value={model.id}>{model.display_name} · {model.model_id} · {aiCapabilityLabel(model.capability)}</option>)}
            </select>
            <small className="business-ai-model-source-help">{providerModels.length ? `当前服务商已同步 ${providerModels.length} 个模型。` : '请先到“服务商”页同步模型，或切换为手动输入。'}</small>
          </label>
        ) : (
          <label>
            <span>中转模型 ID</span>
            <input
              value={modelId}
              readOnly={modelSourceMode === 'auto'}
              placeholder={modelSourceMode === 'auto' && !providerModels.length ? '当前服务商暂无同步模型' : undefined}
              onChange={(event) => setModelId(event.target.value)}
            />
            <small className="business-ai-model-source-help">{modelSourceMode === 'auto' ? (selectedCatalogModel ? `已自动匹配：${selectedCatalogModel.display_name}` : '请先同步模型，或改用手动输入。') : '仅在同步目录未返回目标模型时手动填写。'}</small>
          </label>
        )}
        <label><span>模型类型</span><select value={capability} disabled={usesCatalogModel} onChange={(event) => handleCapabilityChange(event.target.value as AiModelConfig['capability'])}><option value="text">语言</option><option value="image">图片</option><option value="video">视频</option><option value="audio">音频</option><option value="multimodal">多模态</option></select></label>
        <label><span>计费单位</span><select value={billingUnit} disabled={usesCatalogModel} onChange={(event) => setBillingUnit(event.target.value as AiModelConfig['billing_unit'])}><option value="request">每次请求</option><option value="image">每张图片</option><option value="second">每秒</option><option value="token">Token</option><option value="character">字符</option></select></label>
        <label><span>上游成本（元）</span><input type="number" min="0" step="0.000001" value={upstreamCost} onChange={(event) => setUpstreamCost(Number(event.target.value || 0))} /></label>
        <label><span>用户售价（元）</span><input type="number" min="0" step="0.01" value={retailPrice} onChange={(event) => { setRetailPrice(Number(event.target.value || 0)); setCatalogPointsCost(null); }} /></label>
        {billingUnit === 'token' ? <><label><span>输入 / 百万 Token</span><input type="number" min="0" value={inputPointsPerMillion} onChange={(event) => setInputPointsPerMillion(Number(event.target.value || 0))} /></label><label><span>输出 / 百万 Token</span><input type="number" min="0" value={outputPointsPerMillion} onChange={(event) => setOutputPointsPerMillion(Number(event.target.value || 0))} /></label></> : null}
        <div><span>自动换算</span><strong>{pointsCost} 积分</strong></div>
      </div>
      <button className="business-primary-button" type="button" disabled={saving || !canSubmit} onClick={() => {
        const patch = {
          providerId,
          displayName,
          modelId,
          capability,
          endpointPath,
          billingUnit,
          upstreamCostMicros: Math.round(upstreamCost * 1_000_000),
          upstreamCurrency: 'CNY',
          retailPriceFen: Math.round(retailPrice * 100),
          pointsCost,
          inputPointsPerMillion,
          outputPointsPerMillion,
          ...(usesCatalogModel ? {} : { enabled: false }),
        };
        const request = usesCatalogModel && selectedCatalogModel
          ? onUpdate(selectedCatalogModel.id, patch)
          : onCreate(patch);
        void request.then(closeAndReset).catch(() => undefined);
      }}><Plus aria-hidden="true" />{saving ? '保存中…' : usesCatalogModel ? '保存模型配置' : '创建模型'}</button>
    </div>
  );
}

function AiProviderEditor({
  provider,
  models,
  saving,
  syncingModels,
  defaultExpanded = false,
  onSave,
  onSyncModels,
  onDelete,
}: {
  provider: AiProviderConfig;
  models: AiModelConfig[];
  saving: boolean;
  syncingModels: boolean;
  defaultExpanded?: boolean;
  onSave: (patch: Record<string, unknown>) => Promise<void>;
  onSyncModels: () => Promise<number>;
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
  const [expanded, setExpanded] = useState(defaultExpanded);
  useEffect(() => {
    setName(provider.name);
    setBaseUrl(provider.base_url);
    setApiKey('');
    setEnabled(Boolean(provider.enabled));
    setTimeoutMs(provider.timeout_ms);
    setMaxConcurrency(provider.max_concurrency);
    setTestResult('');
  }, [provider]);
  const capabilityText = describeAiCapabilities(provider.capabilities);
  const editorId = `ai-shared-provider-${provider.id}`;
  const [syncResult, setSyncResult] = useState<{ tone: 'success' | 'error'; message: string } | null>(null);
  const syncModels = async () => {
    setSyncResult(null);
    try {
      const count = await onSyncModels();
      setSyncResult({ tone: 'success', message: `全量刷新完成，仅保留当前中转返回的 ${count} 个模型。` });
    } catch (requestError) {
      setSyncResult({
        tone: 'error',
        message: requestError instanceof Error ? requestError.message : '服务商模型同步失败。',
      });
    }
  };
  return (
    <div className={`business-ai-provider-row${expanded ? ' is-expanded' : ''}`}>
      <div className="business-ai-provider-summary">
        <div className="business-ai-provider-summary-main">
          <div className="business-ai-row-title">
            <span><KeyRound aria-hidden="true" /></span>
            <div><strong>{provider.name}</strong><small>{provider.protocol} · {provider.base_url || '未填写 Base URL'}</small></div>
          </div>
          <div className="business-ai-provider-summary-meta">
            <span className={`business-ai-provider-key-state${provider.has_api_key ? ' is-ready' : ''}`}>{provider.has_api_key ? '密钥已配置' : '密钥未配置'}</span>
            <span>{models.length} 个上游模型</span>
            <span>{capabilityText || '未声明能力'}</span>
          </div>
        </div>
        <div className="business-ai-provider-summary-actions">
          <label className="business-switch"><input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} /><span />启用</label>
          <button className="business-icon-button" type="button" aria-expanded={expanded} aria-controls={editorId} onClick={() => setExpanded((current) => !current)}>
            <ChevronDown className={expanded ? 'is-expanded' : ''} aria-hidden="true" />
          </button>
        </div>
      </div>
      {expanded ? (
        <div className="business-ai-provider-body" id={editorId}>
          <div className="business-ai-provider-fields">
            <label><span>服务商名称</span><input value={name} onChange={(event) => setName(event.target.value)} /></label>
            <label className="is-wide"><span>API Base URL</span><input inputMode="url" value={baseUrl} onChange={(event) => setBaseUrl(event.target.value)} placeholder="https://relay.example.com/v1" /></label>
            <label className="is-wide"><span>API Key</span><input type="password" value={apiKey} onChange={(event) => setApiKey(event.target.value)} placeholder={provider.has_api_key ? '已保存，留空保持不变' : '输入平台共享密钥'} /></label>
            <label><span>超时（毫秒）</span><input type="number" min="1000" value={timeoutMs} onChange={(event) => setTimeoutMs(Number.parseInt(event.target.value || '1000', 10))} /></label>
            <label><span>最大并发</span><input type="number" min="1" max="100" value={maxConcurrency} onChange={(event) => setMaxConcurrency(Number.parseInt(event.target.value || '1', 10))} /></label>
          </div>
          <div className="business-ai-provider-models">
            <div className="business-ai-provider-models-heading">
              <div>
                <strong>上游模型目录</strong>
                <small>{models.length ? `已加入模型与价格 ${models.length} 个模型` : '尚未同步模型，同步后默认停用并等待定价'}</small>
                {syncingModels ? (
                  <span className="business-ai-provider-sync-result" role="status">正在连接上游并读取模型目录，最长等待 30 秒。</span>
                ) : syncResult ? (
                  <span className={`business-ai-provider-sync-result is-${syncResult.tone}`} role={syncResult.tone === 'error' ? 'alert' : 'status'}>{syncResult.message}</span>
                ) : null}
              </div>
              <button type="button" disabled={syncingModels || !provider.has_api_key} onClick={() => void syncModels()}><RefreshCw aria-hidden="true" className={syncingModels ? 'is-spinning' : ''} />{syncingModels ? '同步中…' : '同步模型'}</button>
            </div>
            {models.length ? <div className="business-ai-provider-model-tags">{models.slice(0, 24).map((model) => <span key={model.id}>{model.display_name} <small>{model.model_id}</small></span>)}</div> : null}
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
            {provider.id !== 'platform-managed' ? <button type="button" disabled={saving} onClick={() => { if (window.confirm('删除服务商会移除其模型目录和路由绑定；已有历史任务的服务商不能删除，请改为停用。确定继续吗？')) onDelete(); }}><X aria-hidden="true" />删除</button> : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function AiModelEditor({
  model,
  providers,
  pointsPerCny,
  saving,
  onSave,
  onDelete,
}: {
  model: AiModelConfig;
  providers: AiProviderConfig[];
  pointsPerCny: number;
  saving: boolean;
  onSave: (patch: Record<string, unknown>) => Promise<void>;
  onDelete: () => void;
}) {
  const syncedVersionRef = useRef<number | null>(null);
  const [displayName, setDisplayName] = useState(model.display_name);
  const [providerId, setProviderId] = useState(model.provider_id);
  const [upstreamCost, setUpstreamCost] = useState(model.upstream_cost_micros / 1_000_000);
  const [retailPrice, setRetailPrice] = useState(model.retail_price_fen / 100);
  const [pointsCost, setPointsCost] = useState(model.points_cost);
  const [inputPointsPerMillion, setInputPointsPerMillion] = useState(model.input_points_per_million ?? 0);
  const [outputPointsPerMillion, setOutputPointsPerMillion] = useState(model.output_points_per_million ?? 0);
  const [enabled, setEnabled] = useState(Boolean(model.enabled));
  const [expanded, setExpanded] = useState(Boolean(model.enabled));
  useEffect(() => {
    if (syncedVersionRef.current === model.version) return;
    syncedVersionRef.current = model.version;
    setDisplayName(model.display_name);
    setProviderId(model.provider_id);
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
  const requiredCapability = model.capability === 'multimodal' ? 'text' : model.capability;
  const compatibleProviders = providers.filter((provider) => (
    provider.id === model.provider_id || provider.capabilities.includes(requiredCapability)
  ));
  const selectedProvider = providers.find((provider) => provider.id === providerId);
  const selectedProviderSupportsModel = Boolean(selectedProvider?.capabilities.includes(requiredCapability));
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
          <span className="business-ai-model-copy"><strong>{displayName}</strong><small>{selectedProvider?.name ?? model.provider_name} · {model.model_id} · {model.capability} / {model.billing_unit}</small></span>
        </span>
        <span className="business-ai-model-snapshot"><small>售价 / 每单位</small><strong>¥{retailPrice.toLocaleString('zh-CN')} · {pointsCost} 积分</strong></span>
        <span className={`business-ai-model-status ${enabled ? 'is-enabled' : ''}`}>{enabled ? '已启用' : '已停用'}</span>
        <ChevronDown className={expanded ? 'is-expanded' : ''} aria-hidden="true" />
      </button>
      {expanded ? (
        <div className="business-ai-model-fields" id={editorId}>
          <label><span>API 服务商</span><select value={providerId} onChange={(event) => setProviderId(event.target.value)}>
            {compatibleProviders.map((provider) => <option key={provider.id} value={provider.id}>{provider.name}{provider.enabled ? '' : ' · 已停用'}</option>)}
          </select></label>
          {!selectedProviderSupportsModel ? <p className="business-ai-model-provider-warning" role="alert">当前服务商未声明支持“{model.capability}”能力，请选择兼容服务商后再保存。</p> : null}
          <label><span>显示名称</span><input value={displayName} onChange={(event) => setDisplayName(event.target.value)} /></label>
          <label><span>上游成本（元）</span><input type="number" min="0" step="0.000001" value={upstreamCost} onChange={(event) => setUpstreamCost(Number(event.target.value || 0))} /></label>
          <label><span>用户售价（元）</span><input type="number" min="0" step="0.01" value={retailPrice} onChange={(event) => updateRetail(event.target.value)} /></label>
          <label><span>每单位积分</span><input type="number" min="0" value={pointsCost} onChange={(event) => setPointsCost(Number.parseInt(event.target.value || '0', 10))} /></label>
          {model.billing_unit === 'token' ? <><label><span>输入 / 百万 Token</span><input type="number" min="0" value={inputPointsPerMillion} onChange={(event) => setInputPointsPerMillion(Number(event.target.value || 0))} /></label><label><span>输出 / 百万 Token</span><input type="number" min="0" value={outputPointsPerMillion} onChange={(event) => setOutputPointsPerMillion(Number(event.target.value || 0))} /></label></> : null}
          <div className="business-ai-margin"><span>预计毛利率（仅供参考）</span><strong className={margin < 0 ? 'is-negative' : ''}>{margin.toFixed(1)}%</strong></div>
          <label className="business-switch"><input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} /><span />启用</label>
          <div className="business-ai-model-actions">
            <button type="button" disabled={saving} onClick={() => void onSave({
              displayName,
              providerId,
              upstreamCostMicros: Math.round(upstreamCost * 1_000_000),
              upstreamCurrency: model.upstream_currency,
              retailPriceFen: Math.round(retailPrice * 100),
              pointsCost,
              inputPointsPerMillion,
              outputPointsPerMillion,
              pricingDimensions: model.pricing_dimensions,
              enabled,
            })}><Save aria-hidden="true" />{saving ? '保存中…' : '保存模型'}</button>
            <button className="is-danger" type="button" disabled={saving} onClick={() => { if (window.confirm('删除模型后无法恢复；已有历史任务的模型不能删除，请改为停用。确定继续吗？')) onDelete(); }}><X aria-hidden="true" />删除模型</button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function UserManagementDialog({ user, saving, onClose, onSaved, setSaving, setError }: { user: AdminUserRow; saving: string; onClose: () => void; onSaved: (message: string) => Promise<void>; setSaving: (value: string) => void; setError: (value: string) => void }) {
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('人工充值或售后调整');
  const run = async (id: string, request: () => Promise<unknown>, message: string) => {
    setSaving(id); setError('');
    try { await request(); await onSaved(message); } catch (requestError) { setError(requestError instanceof Error ? requestError.message : '操作失败。'); } finally { setSaving(''); }
  };
  return (
    <div className="business-modal-backdrop" role="presentation" onMouseDown={onClose}>
      <section className="business-user-dialog" role="dialog" aria-modal="true" aria-labelledby="manage-user-title" onMouseDown={(event) => event.stopPropagation()}>
        <section><div><ShieldCheck aria-hidden="true" /><span><strong>账户状态</strong><small>{user.status === 'frozen' ? '当前已冻结' : '当前可正常登录和调用服务'}</small></span></div><div className="business-inline-form business-inline-form--short"><button type="button" disabled={saving === 'status'} onClick={() => void run('status', () => patchBusiness(`/api/admin/users/${user.id}/status`, { status: user.status === 'frozen' ? 'active' : 'frozen' }), user.status === 'frozen' ? '用户已解冻。' : '用户已冻结。')}>{user.status === 'frozen' ? '解冻账户' : '冻结账户'}</button></div></section>
        <header><div><p className="business-eyebrow">用户账户</p><h2 id="manage-user-title">{user.email}</h2></div><button className="business-modal-close" type="button" onClick={onClose}><X aria-hidden="true" /></button></header>
        <div className="business-user-balance"><span>当前运营积分<strong>{user.wallet_balance}</strong></span></div>
        <section><div><UserRoundCog aria-hidden="true" /><span><strong>人工调整运营积分</strong><small>正数增加、负数扣减，全部进入不可变流水。</small></span></div><div className="business-inline-form"><input type="number" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="例如 500" /><input value={reason} onChange={(event) => setReason(event.target.value)} placeholder="调账原因" /><button type="button" disabled={saving === 'wallet'} onClick={() => void run('wallet', () => postBusiness(`/api/admin/users/${user.id}/wallet-adjustment`, { amount: Number.parseInt(amount, 10), reason }), '运营积分已调整。')}>确认调整</button></div></section>
      </section>
    </div>
  );
}
