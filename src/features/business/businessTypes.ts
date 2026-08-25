export interface BusinessUser {
  id: string;
  email: string | null;
  phone: string | null;
  displayName: string | null;
  loginMethods: Array<'email' | 'phone'>;
  hasPassword: boolean;
  passwordResetAllowed?: boolean;
  role: 'customer' | 'admin';
  status: 'active' | 'frozen';
  lastLoginAt: string | null;
  createdAt: string;
}

export interface BusinessProduct {
  id: string;
  kind: 'membership' | 'compute';
  name: string;
  description: string;
  priceCents: number;
  membershipDays: number;
  grantedSkillTasks: number;
  grantedComputeCredits: number;
  grantedAiPoints: number;
  active: boolean;
  sortOrder: number;
}

export interface ProductAuditEntry {
  id: string;
  product_id: string;
  product_name: string;
  actor_email: string | null;
  created_at: string;
  before: BusinessProduct | null;
  after: BusinessProduct | null;
}

export interface BusinessOrder {
  id: string;
  order_no: string;
  user_id: string;
  user_email?: string;
  product_id: string;
  product_name: string;
  product_kind: 'membership' | 'compute';
  amount_cents: number;
  payment_status: 'pending' | 'paid' | 'cancelled' | 'refunded';
  fulfillment_status: 'pending' | 'success' | 'failed';
  customer_note: string;
  admin_note: string;
  created_at: string;
  paid_at?: string | null;
  payment_channel?: string | null;
  provider_transaction_id?: string | null;
  checkout_channel: 'wechat-native' | 'manual-transfer';
  payment_expires_at?: string | null;
  replaces_order_id?: string | null;
  replacement_order_id?: string | null;
  replacement_order_no?: string | null;
  refund_no?: string | null;
  refund_status?: 'pending' | 'processing' | 'succeeded' | 'failed' | 'closed' | null;
  granted_ai_points_snapshot: number;
  refund_policy_version: string;
}

export interface BusinessAccountSummary {
  user: BusinessUser;
  membership: null | {
    planId: string;
    planName: string;
    startsAt: string;
    expiresAt: string | null;
    lifetime: boolean;
    active: boolean;
    skillTaskBalance: number;
  };
  wallet: {
    user_id: string;
    balance: number;
    updated_at: string;
  };
  orders: BusinessOrder[];
  transactions: Array<{
    id: string;
    kind: string;
    amount: number;
    balance_after: number;
    note: string;
    created_at: string;
  }>;
  aiPoints: {
    wallet: {
      user_id: string;
      balance: number;
      updated_at: string;
    };
    lots: Array<{
      source_kind: 'membership' | 'topup' | 'adjustment' | 'refund' | 'migration';
      balance: number;
      nearest_expiry: string | null;
    }>;
    transactions: Array<{
      id: string;
      kind: string;
      amount: number;
      balance_after: number;
      note: string;
      created_at: string;
    }>;
    jobs: Array<{
      id: string;
      display_name: string;
      capability: string;
      charged_points: number;
      status: string;
      created_at: string;
    }>;
    settings: { points_per_cny: number };
  };
  notifications: Array<{
    id: string;
    type: string;
    title: string;
    message: string;
    read_at: string | null;
    created_at: string;
  }>;
}

export interface PublicBusinessConfig {
  customerServiceWechat: string;
  customerServiceQrUrl: string;
  checkoutMode: 'manual' | 'automatic';
  managedImageChannelAvailable?: boolean;
  automaticPaymentReady?: boolean;
  emailCodeAvailable?: boolean;
  phoneCodeAvailable?: boolean;
  phoneLoginAvailable?: boolean;
  phoneRegistrationAvailable?: boolean;
  passwordRegistrationAvailable?: boolean;
}

export interface AdminDashboardData {
  counts: {
    customers: number;
    pending_orders: number;
    active_members: number;
    paid_revenue_cents: number;
  };
  recentAudit: Array<{
    id: string;
    action: string;
    target_type: string;
    target_id: string;
    actor_email: string | null;
    created_at: string;
  }>;
  commerce?: {
    consumed_points: number;
    provider_cost_micros: number;
    retail_amount_fen: number;
    succeeded_jobs: number;
    failed_jobs: number;
    payment_alerts: number;
  };
}

export interface AiPlatformSettings {
  id: string;
  enabled: number;
  text_enabled: number;
  image_enabled: number;
  video_enabled: number;
  audio_enabled: number;
  points_per_cny: number;
  target_margin_bps: number;
  cost_buffer_bps: number;
  fixed_overhead_fen: number;
  enforce_margin: number;
  updated_at: string;
}

export interface AiProviderConfig {
  id: string;
  name: string;
  protocol: string;
  base_url: string;
  enabled: number;
  timeout_ms: number;
  max_concurrency: number;
  has_api_key: number;
  capabilities: string[];
  updated_at: string;
}

export interface AdminAiPersonalProviderConfig {
  id: string;
  name: string;
  protocol: string;
  base_url: string;
  enabled: number;
  timeout_ms: number;
  max_concurrency: number;
  has_api_key: number;
  capabilities: string[];
  created_at: string;
  updated_at: string;
  models?: AdminAiPersonalProviderModelConfig[];
}

export interface AdminAiPersonalProviderModelConfig {
  id: string;
  provider_id: string;
  provider_name: string;
  model_id: string;
  display_name: string;
  capabilities: string[];
  source: 'api' | 'manual';
  enabled: number;
  synced_at: string;
  created_at: string;
  updated_at: string;
}

export interface AdminAiPersonalRouteConfig {
  capability: 'text' | 'image' | 'video' | 'audio';
  provider_scope: 'shared' | 'admin';
  provider_id: string;
  provider_name: string;
  upstream_model_id?: string | null;
  backup_provider_scope?: 'shared' | 'admin' | null;
  backup_provider_id?: string | null;
  backup_provider_name?: string | null;
  backup_upstream_model_id?: string | null;
  enabled: number;
  updated_at: string;
}

export interface AdminAiPersonalModelBindingConfig {
  catalog_model_id: string;
  provider_scope: 'shared' | 'admin';
  provider_id: string;
  provider_name: string;
  upstream_model_id: string;
  request_protocol?: 'auto' | 'openai-images' | 'openai-chat' | 'gemini-native';
  backup_provider_scope?: 'shared' | 'admin' | null;
  backup_provider_id?: string | null;
  backup_provider_name?: string | null;
  backup_upstream_model_id?: string | null;
  catalog_display_name: string;
  catalog_model_key: string;
  capability: 'text' | 'image' | 'video' | 'audio' | 'multimodal';
  enabled: number;
  updated_at: string;
}

export interface UserAiProviderConfig {
  id: string;
  name: string;
  protocol: string;
  base_url: string;
  model_id: string;
  capability: 'text' | 'image' | 'video' | 'audio' | 'multimodal';
  endpoint_path: string;
  enabled: number;
  timeout_ms: number;
  has_api_key: number;
  created_at: string;
  updated_at: string;
}

export interface BusinessSkillRun {
  id: string;
  reference_key: string;
  status: 'quoted' | 'reserved' | 'running' | 'succeeded' | 'partially_succeeded' | 'failed' | 'cancelled' | 'expired';
  quoted_points: number;
  reserved_points: number;
  charged_points: number;
  refunded_points: number;
  expires_at: string;
  created_at: string;
  updated_at: string;
  items: Array<{
    id: string;
    item_key: string;
    charge_category: 'skill_reasoning' | 'image_generation' | 'video_generation' | 'audio_generation';
    provider_mode: 'platform' | 'custom';
    requested_model: string | null;
    quoted_points: number;
    charged_points: number;
    status: 'quoted' | 'running' | 'succeeded' | 'failed' | 'cancelled';
  }>;
}

export interface AiModelConfig {
  id: string;
  provider_id: string;
  provider_name: string;
  display_name: string;
  model_id: string;
  capability: 'text' | 'image' | 'video' | 'audio' | 'multimodal';
  endpoint_path: string;
  billing_unit: 'request' | 'image' | 'second' | 'token' | 'character';
  upstream_cost_micros: number;
  upstream_currency: string;
  retail_price_fen: number;
  minimum_retail_price_fen: number;
  points_cost: number;
  input_points_per_million: number;
  output_points_per_million: number;
  pricing_dimensions: Record<string, unknown>;
  enabled: number;
  version: number;
}

export interface AdminAiJob {
  id: string;
  user_id: string;
  user_email: string;
  display_name: string;
  upstream_model_id: string;
  provider_name: string;
  capability: string;
  request_units: number;
  reserved_points: number;
  charged_points: number;
  status: string;
  error: string | null;
  created_at: string;
  updated_at: string;
}

export interface AdminRefund {
  id: string;
  order_id: string;
  order_no: string;
  user_email: string;
  out_refund_no: string;
  provider_refund_id: string | null;
  amount_cents: number;
  reason: string;
  status: 'pending' | 'processing' | 'succeeded' | 'failed' | 'closed';
  error_code: string | null;
  error: string | null;
  retry_count: number;
  last_synced_at: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}

export interface AdminPaymentEvents {
  webhooks: Array<Record<string, unknown>>;
  transactions: Array<Record<string, unknown>>;
  refunds: AdminRefund[];
}

export interface AiAdminConfiguration {
  settings: AiPlatformSettings;
  providers: AiProviderConfig[];
  models: AiModelConfig[];
  personal: {
    providers: AdminAiPersonalProviderConfig[];
    routes: AdminAiPersonalRouteConfig[];
    models: AdminAiPersonalProviderModelConfig[];
    bindings: AdminAiPersonalModelBindingConfig[];
  };
}

export interface AdminUserRow {
  id: string;
  email: string | null;
  phone: string | null;
  login_methods: string | null;
  status: string;
  last_login_at: string | null;
  created_at: string;
  wallet_balance: number;
  operations_access: number | null;
  membership_expires_at: string | null;
  lifetime_access: number;
  skill_task_balance: number;
}

export interface AdminAuthEvent {
  id: string;
  user_id: string | null;
  user_email: string | null;
  user_phone: string | null;
  event_type: string;
  result: 'success' | 'failure' | 'blocked';
  identifier_masked: string | null;
  ip_hash: string | null;
  user_agent: string | null;
  metadata_json: string;
  created_at: string;
}
