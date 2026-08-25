import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

export type BusinessDatabase = DatabaseSync;

const schema = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('customer', 'admin')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'frozen')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  auth_method TEXT NOT NULL DEFAULT 'password',
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  last_seen_at TEXT,
  ip_hash TEXT,
  user_agent TEXT
);

CREATE TABLE IF NOT EXISTS user_identities (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('email', 'phone')),
  value TEXT NOT NULL,
  normalized_value TEXT NOT NULL,
  verified_at TEXT,
  is_primary INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(kind, normalized_value)
);

CREATE TABLE IF NOT EXISTS verification_challenges (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK (channel IN ('email', 'phone')),
  purpose TEXT NOT NULL CHECK (purpose IN ('login', 'register', 'bind')),
  target_value TEXT NOT NULL,
  normalized_target TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  max_attempts INTEGER NOT NULL DEFAULT 5,
  attempts INTEGER NOT NULL DEFAULT 0,
  consumed_at TEXT,
  request_ip_hash TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS auth_events (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  result TEXT NOT NULL CHECK (result IN ('success', 'failure', 'blocked')),
  identifier_masked TEXT,
  ip_hash TEXT,
  user_agent TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS schema_migrations (
  id TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('membership', 'compute')),
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  price_cents INTEGER NOT NULL CHECK (price_cents >= 0),
  membership_days INTEGER NOT NULL DEFAULT 0,
  granted_skill_tasks INTEGER NOT NULL DEFAULT 0,
  granted_compute_credits INTEGER NOT NULL DEFAULT 0,
  granted_ai_points INTEGER,
  active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  order_no TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL REFERENCES users(id),
  product_id TEXT NOT NULL REFERENCES products(id),
  amount_cents INTEGER NOT NULL,
  product_name_snapshot TEXT NOT NULL DEFAULT '',
  product_kind_snapshot TEXT NOT NULL DEFAULT '',
  membership_days_snapshot INTEGER NOT NULL DEFAULT 0,
  granted_skill_tasks_snapshot INTEGER NOT NULL DEFAULT 0,
  granted_compute_credits_snapshot INTEGER NOT NULL DEFAULT 0,
  granted_ai_points_snapshot INTEGER NOT NULL DEFAULT 0,
  entitlement_snapshot_json TEXT NOT NULL DEFAULT '{}',
  refund_policy_version TEXT NOT NULL DEFAULT 'points-v1',
  checkout_channel TEXT NOT NULL DEFAULT 'manual-transfer',
  replaces_order_id TEXT UNIQUE REFERENCES orders(id),
  payment_status TEXT NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('pending', 'paid', 'cancelled', 'refunded')),
  fulfillment_status TEXT NOT NULL DEFAULT 'pending' CHECK (fulfillment_status IN ('pending', 'success', 'failed')),
  customer_note TEXT NOT NULL DEFAULT '',
  admin_note TEXT NOT NULL DEFAULT '',
  confirmed_by TEXT REFERENCES users(id),
  payment_channel TEXT,
  provider_transaction_id TEXT,
  payment_expires_at TEXT,
  refunded_at TEXT,
  created_at TEXT NOT NULL,
  paid_at TEXT,
  fulfilled_at TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS subscriptions (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  plan_id TEXT NOT NULL REFERENCES products(id),
  starts_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  skill_task_balance INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS wallets (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  balance INTEGER NOT NULL DEFAULT 0 CHECK (balance >= 0),
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS wallet_transactions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL CHECK (kind IN ('topup', 'trial', 'reserve', 'consume', 'refund', 'adjustment')),
  amount INTEGER NOT NULL,
  balance_after INTEGER NOT NULL CHECK (balance_after >= 0),
  order_id TEXT REFERENCES orders(id),
  generation_job_id TEXT,
  skill_run_id TEXT,
  reference_key TEXT NOT NULL UNIQUE,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS skill_transactions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  task_type TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK (amount > 0),
  balance_after INTEGER NOT NULL CHECK (balance_after >= 0),
  reference_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS relay_keys (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  external_key_id TEXT,
  encrypted_key TEXT,
  desired_quota INTEGER NOT NULL DEFAULT 0,
  synced_quota INTEGER NOT NULL DEFAULT 0,
  used_quota INTEGER NOT NULL DEFAULT 0,
  sync_status TEXT NOT NULL DEFAULT 'unconfigured' CHECK (sync_status IN ('unconfigured', 'pending', 'synced', 'failed')),
  last_error TEXT,
  last_synced_at TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS generation_jobs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  provider_job_id TEXT,
  model TEXT NOT NULL,
  requested_credits INTEGER NOT NULL,
  charged_credits INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('queued', 'running', 'succeeded', 'failed', 'cancelled')),
  error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_user_id TEXT REFERENCES users(id),
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_entitlements (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  operations_access INTEGER NOT NULL DEFAULT 0,
  source_order_id TEXT REFERENCES orders(id),
  expires_at TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS wallet_lots (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  source_kind TEXT NOT NULL CHECK (source_kind IN ('membership', 'topup', 'adjustment', 'refund', 'migration')),
  initial_amount INTEGER NOT NULL CHECK (initial_amount >= 0),
  remaining_amount INTEGER NOT NULL CHECK (remaining_amount >= 0),
  expires_at TEXT,
  order_id TEXT REFERENCES orders(id),
  reference_key TEXT NOT NULL UNIQUE,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_platform_settings (
  id TEXT PRIMARY KEY,
  enabled INTEGER NOT NULL DEFAULT 1,
  text_enabled INTEGER NOT NULL DEFAULT 1,
  image_enabled INTEGER NOT NULL DEFAULT 1,
  video_enabled INTEGER NOT NULL DEFAULT 1,
  audio_enabled INTEGER NOT NULL DEFAULT 1,
  points_per_cny INTEGER NOT NULL DEFAULT 100 CHECK (points_per_cny > 0),
  target_margin_bps INTEGER NOT NULL DEFAULT 4000 CHECK (target_margin_bps >= 0 AND target_margin_bps < 10000),
  cost_buffer_bps INTEGER NOT NULL DEFAULT 1000 CHECK (cost_buffer_bps >= 0),
  fixed_overhead_fen INTEGER NOT NULL DEFAULT 1 CHECK (fixed_overhead_fen >= 0),
  enforce_margin INTEGER NOT NULL DEFAULT 1,
  updated_by TEXT REFERENCES users(id),
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_providers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  protocol TEXT NOT NULL DEFAULT 'openai-compatible',
  base_url TEXT NOT NULL DEFAULT '',
  encrypted_api_key TEXT,
  capabilities_json TEXT NOT NULL DEFAULT '["text","image"]',
  enabled INTEGER NOT NULL DEFAULT 0,
  timeout_ms INTEGER NOT NULL DEFAULT 180000,
  max_concurrency INTEGER NOT NULL DEFAULT 4,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_ai_providers (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  protocol TEXT NOT NULL DEFAULT 'openai-compatible',
  base_url TEXT NOT NULL,
  encrypted_api_key TEXT NOT NULL,
  model_id TEXT NOT NULL,
  capability TEXT NOT NULL CHECK (capability IN ('text', 'image', 'video', 'audio', 'multimodal')),
  endpoint_path TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  timeout_ms INTEGER NOT NULL DEFAULT 180000,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(user_id, name)
);

CREATE TABLE IF NOT EXISTS admin_ai_providers (
  id TEXT PRIMARY KEY,
  admin_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  protocol TEXT NOT NULL DEFAULT 'openai-compatible',
  base_url TEXT NOT NULL,
  encrypted_api_key TEXT NOT NULL,
  capabilities_json TEXT NOT NULL DEFAULT '["text","image"]',
  enabled INTEGER NOT NULL DEFAULT 1,
  timeout_ms INTEGER NOT NULL DEFAULT 180000,
  max_concurrency INTEGER NOT NULL DEFAULT 4,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(admin_user_id, name)
);

CREATE TABLE IF NOT EXISTS admin_ai_routes (
  admin_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  capability TEXT NOT NULL CHECK (capability IN ('text', 'image', 'video', 'audio')),
  provider_scope TEXT NOT NULL DEFAULT 'admin' CHECK (provider_scope IN ('shared', 'admin')),
  provider_id TEXT NOT NULL,
  upstream_model_id TEXT,
  backup_provider_scope TEXT CHECK (backup_provider_scope IN ('shared', 'admin')),
  backup_provider_id TEXT,
  backup_upstream_model_id TEXT,
  enabled INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (admin_user_id, capability)
);

CREATE TABLE IF NOT EXISTS admin_ai_provider_models (
  id TEXT PRIMARY KEY,
  provider_id TEXT NOT NULL REFERENCES admin_ai_providers(id) ON DELETE CASCADE,
  model_id TEXT NOT NULL,
  display_name TEXT NOT NULL,
  capabilities_json TEXT NOT NULL DEFAULT '[]',
  source TEXT NOT NULL DEFAULT 'api' CHECK (source IN ('api', 'manual')),
  enabled INTEGER NOT NULL DEFAULT 1,
  synced_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(provider_id, model_id)
);

CREATE TABLE IF NOT EXISTS admin_ai_model_bindings (
  admin_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  catalog_model_id TEXT NOT NULL REFERENCES ai_models(id) ON DELETE CASCADE,
  provider_scope TEXT NOT NULL DEFAULT 'admin' CHECK (provider_scope IN ('shared', 'admin')),
  provider_id TEXT NOT NULL,
  upstream_model_id TEXT NOT NULL,
  request_protocol TEXT NOT NULL DEFAULT 'auto',
  backup_provider_scope TEXT CHECK (backup_provider_scope IN ('shared', 'admin')),
  backup_provider_id TEXT,
  backup_upstream_model_id TEXT,
  enabled INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (admin_user_id, catalog_model_id)
);

CREATE TABLE IF NOT EXISTS ai_models (
  id TEXT PRIMARY KEY,
  provider_id TEXT NOT NULL REFERENCES ai_providers(id),
  display_name TEXT NOT NULL,
  model_id TEXT NOT NULL,
  capability TEXT NOT NULL CHECK (capability IN ('text', 'image', 'video', 'audio', 'multimodal')),
  endpoint_path TEXT NOT NULL,
  billing_unit TEXT NOT NULL CHECK (billing_unit IN ('request', 'image', 'second', 'token', 'character')),
  upstream_cost_micros INTEGER NOT NULL DEFAULT 0 CHECK (upstream_cost_micros >= 0),
  upstream_currency TEXT NOT NULL DEFAULT 'CNY',
  retail_price_fen INTEGER NOT NULL DEFAULT 0 CHECK (retail_price_fen >= 0),
  minimum_retail_price_fen INTEGER NOT NULL DEFAULT 0 CHECK (minimum_retail_price_fen >= 0),
  points_cost INTEGER NOT NULL DEFAULT 0 CHECK (points_cost >= 0),
  input_points_per_million INTEGER NOT NULL DEFAULT 0 CHECK (input_points_per_million >= 0),
  output_points_per_million INTEGER NOT NULL DEFAULT 0 CHECK (output_points_per_million >= 0),
  pricing_dimensions_json TEXT NOT NULL DEFAULT '{}',
  enabled INTEGER NOT NULL DEFAULT 0,
  catalog_visible INTEGER NOT NULL DEFAULT 1,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(provider_id, model_id, endpoint_path)
);

CREATE TABLE IF NOT EXISTS skill_runs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reference_key TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('quoted', 'reserved', 'running', 'succeeded', 'partially_succeeded', 'failed', 'cancelled', 'expired')),
  quoted_points INTEGER NOT NULL DEFAULT 0 CHECK (quoted_points >= 0),
  reserved_points INTEGER NOT NULL DEFAULT 0 CHECK (reserved_points >= 0),
  charged_points INTEGER NOT NULL DEFAULT 0 CHECK (charged_points >= 0),
  refunded_points INTEGER NOT NULL DEFAULT 0 CHECK (refunded_points >= 0),
  quote_snapshot_json TEXT NOT NULL DEFAULT '{}',
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  completed_at TEXT,
  UNIQUE(user_id, reference_key)
);

CREATE TABLE IF NOT EXISTS skill_run_items (
  id TEXT PRIMARY KEY,
  skill_run_id TEXT NOT NULL REFERENCES skill_runs(id) ON DELETE CASCADE,
  item_key TEXT NOT NULL,
  charge_category TEXT NOT NULL CHECK (charge_category IN ('skill_reasoning', 'image_generation', 'video_generation', 'audio_generation')),
  provider_mode TEXT NOT NULL CHECK (provider_mode IN ('platform', 'custom')),
  model_id TEXT REFERENCES ai_models(id),
  requested_model TEXT,
  endpoint_path TEXT,
  request_units INTEGER NOT NULL DEFAULT 1 CHECK (request_units > 0),
  quoted_points INTEGER NOT NULL DEFAULT 0 CHECK (quoted_points >= 0),
  charged_points INTEGER NOT NULL DEFAULT 0 CHECK (charged_points >= 0),
  status TEXT NOT NULL CHECK (status IN ('quoted', 'running', 'succeeded', 'failed', 'cancelled')),
  ai_job_id TEXT,
  pricing_snapshot_json TEXT NOT NULL DEFAULT '{}',
  error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(skill_run_id, item_key)
);

CREATE TABLE IF NOT EXISTS ai_jobs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  model_id TEXT NOT NULL REFERENCES ai_models(id),
  skill_run_id TEXT REFERENCES skill_runs(id) ON DELETE SET NULL,
  skill_run_item_key TEXT,
  charge_category TEXT NOT NULL DEFAULT 'image_generation' CHECK (charge_category IN ('skill_reasoning', 'image_generation', 'video_generation', 'audio_generation')),
  reference_key TEXT NOT NULL UNIQUE,
  request_units INTEGER NOT NULL DEFAULT 1 CHECK (request_units > 0),
  quoted_points INTEGER NOT NULL DEFAULT 0,
  reserved_points INTEGER NOT NULL DEFAULT 0,
  charged_points INTEGER NOT NULL DEFAULT 0,
  provider_cost_micros INTEGER NOT NULL DEFAULT 0,
  retail_amount_fen INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('quoted', 'reserved', 'running', 'succeeded', 'failed', 'cancelled')),
  provider_job_id TEXT,
  runtime_provider_id TEXT,
  runtime_provider_name TEXT,
  runtime_base_url TEXT,
  runtime_encrypted_api_key TEXT,
  runtime_timeout_ms INTEGER,
  runtime_model_id TEXT,
  runtime_failover_count INTEGER NOT NULL DEFAULT 0,
  runtime_attempts_json TEXT NOT NULL DEFAULT '[]',
  error TEXT,
  pricing_snapshot_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS wallet_reservation_allocations (
  job_id TEXT NOT NULL REFERENCES ai_jobs(id) ON DELETE CASCADE,
  lot_id TEXT NOT NULL REFERENCES wallet_lots(id),
  amount INTEGER NOT NULL CHECK (amount > 0),
  PRIMARY KEY (job_id, lot_id)
);

CREATE TABLE IF NOT EXISTS skill_run_wallet_allocations (
  skill_run_id TEXT NOT NULL REFERENCES skill_runs(id) ON DELETE CASCADE,
  lot_id TEXT NOT NULL REFERENCES wallet_lots(id),
  amount INTEGER NOT NULL CHECK (amount > 0),
  PRIMARY KEY (skill_run_id, lot_id)
);

CREATE TABLE IF NOT EXISTS payment_transactions (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id),
  channel TEXT NOT NULL,
  provider_transaction_id TEXT NOT NULL UNIQUE,
  amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
  currency TEXT NOT NULL DEFAULT 'CNY',
  status TEXT NOT NULL CHECK (status IN ('paid', 'refunded', 'failed')),
  paid_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(order_id, channel, status)
);

CREATE TABLE IF NOT EXISTS payment_webhook_events (
  id TEXT PRIMARY KEY,
  channel TEXT NOT NULL,
  event_id TEXT NOT NULL,
  payload_hash TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('received', 'processed', 'rejected', 'failed')),
  error TEXT,
  created_at TEXT NOT NULL,
  processed_at TEXT,
  UNIQUE(channel, event_id)
);

CREATE TABLE IF NOT EXISTS payment_attempts (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id),
  channel TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('creating', 'pending', 'paid', 'closed', 'failed')),
  provider_order_no TEXT NOT NULL,
  code_url TEXT,
  error_code TEXT,
  error TEXT,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  closed_at TEXT,
  UNIQUE(order_id, channel)
);

CREATE TABLE IF NOT EXISTS refunds (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id),
  out_refund_no TEXT NOT NULL UNIQUE,
  provider_refund_id TEXT,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  reason TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('pending', 'processing', 'succeeded', 'failed', 'closed')),
  error_code TEXT,
  error TEXT,
  retry_count INTEGER NOT NULL DEFAULT 0,
  last_synced_at TEXT,
  requested_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  completed_at TEXT,
  UNIQUE(order_id)
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  read_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS published_image_skills (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  definition_json TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  published_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  published_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_orders_user_created ON orders(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_status_created ON orders(payment_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_wallet_transactions_user_created ON wallet_transactions(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_skill_transactions_user_created ON skill_transactions(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_wallet_lots_user_expiry ON wallet_lots(user_id, expires_at, created_at);
CREATE INDEX IF NOT EXISTS idx_ai_models_provider ON ai_models(provider_id, capability, enabled);
CREATE INDEX IF NOT EXISTS idx_user_ai_providers_user ON user_ai_providers(user_id, capability, enabled);
CREATE INDEX IF NOT EXISTS idx_ai_jobs_user_created ON ai_jobs(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_skill_runs_user_created ON skill_runs(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_skill_run_items_run_status ON skill_run_items(skill_run_id, status);
CREATE INDEX IF NOT EXISTS idx_payment_transactions_order ON payment_transactions(order_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payment_attempts_status_expiry ON payment_attempts(status, expires_at);
CREATE INDEX IF NOT EXISTS idx_refunds_status_created ON refunds(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_user_created ON notifications(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sessions_user_expiry ON sessions(user_id, expires_at);
CREATE INDEX IF NOT EXISTS idx_user_identities_user ON user_identities(user_id, kind);
CREATE INDEX IF NOT EXISTS idx_verification_target_created ON verification_challenges(channel, normalized_target, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_verification_ip_created ON verification_challenges(request_ip_hash, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_auth_events_created ON auth_events(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_auth_events_user_created ON auth_events(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_ai_providers_user ON admin_ai_providers(admin_user_id, enabled);
CREATE INDEX IF NOT EXISTS idx_admin_ai_routes_provider ON admin_ai_routes(provider_scope, provider_id, enabled);
CREATE INDEX IF NOT EXISTS idx_admin_ai_provider_models_provider ON admin_ai_provider_models(provider_id, enabled);
CREATE INDEX IF NOT EXISTS idx_admin_ai_model_bindings_provider ON admin_ai_model_bindings(provider_scope, provider_id, enabled);
CREATE INDEX IF NOT EXISTS idx_published_image_skills_active ON published_image_skills(active, sort_order, updated_at DESC);
`;

function tableHasColumn(database: BusinessDatabase, table: string, column: string) {
  const columns = database.prepare(`PRAGMA table_info(${table})`).all() as unknown as Array<{ name: string }>;
  return columns.some((item) => item.name === column);
}

function runMigration(
  database: BusinessDatabase,
  id: string,
  migrate: () => void,
) {
  const applied = database.prepare('SELECT 1 FROM schema_migrations WHERE id = ?').get(id);
  if (applied) return false;
  database.exec('BEGIN IMMEDIATE');
  try {
    migrate();
    database.prepare('INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?)')
      .run(id, new Date().toISOString());
    database.exec('COMMIT');
    return true;
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }
}

function migrateSchema(database: BusinessDatabase) {
  if (!tableHasColumn(database, 'users', 'display_name')) {
    database.exec('ALTER TABLE users ADD COLUMN display_name TEXT;');
  }
  if (!tableHasColumn(database, 'users', 'last_login_at')) {
    database.exec('ALTER TABLE users ADD COLUMN last_login_at TEXT;');
  }
  if (!tableHasColumn(database, 'sessions', 'last_seen_at')) {
    database.exec('ALTER TABLE sessions ADD COLUMN last_seen_at TEXT;');
  }
  if (!tableHasColumn(database, 'sessions', 'ip_hash')) {
    database.exec('ALTER TABLE sessions ADD COLUMN ip_hash TEXT;');
  }
  if (!tableHasColumn(database, 'sessions', 'user_agent')) {
    database.exec('ALTER TABLE sessions ADD COLUMN user_agent TEXT;');
  }
  if (!tableHasColumn(database, 'sessions', 'auth_method')) {
    database.exec("ALTER TABLE sessions ADD COLUMN auth_method TEXT NOT NULL DEFAULT 'password';");
  }
  if (!tableHasColumn(database, 'products', 'granted_ai_points')) {
    database.exec('ALTER TABLE products ADD COLUMN granted_ai_points INTEGER;');
  }
  if (!tableHasColumn(database, 'ai_jobs', 'runtime_provider_id')) {
    database.exec('ALTER TABLE ai_jobs ADD COLUMN runtime_provider_id TEXT;');
  }
  if (!tableHasColumn(database, 'ai_jobs', 'runtime_provider_name')) {
    database.exec('ALTER TABLE ai_jobs ADD COLUMN runtime_provider_name TEXT;');
  }
  if (!tableHasColumn(database, 'ai_jobs', 'runtime_base_url')) {
    database.exec('ALTER TABLE ai_jobs ADD COLUMN runtime_base_url TEXT;');
  }
  if (!tableHasColumn(database, 'ai_jobs', 'runtime_encrypted_api_key')) {
    database.exec('ALTER TABLE ai_jobs ADD COLUMN runtime_encrypted_api_key TEXT;');
  }
  if (!tableHasColumn(database, 'ai_jobs', 'runtime_timeout_ms')) {
    database.exec('ALTER TABLE ai_jobs ADD COLUMN runtime_timeout_ms INTEGER;');
  }
  if (!tableHasColumn(database, 'ai_jobs', 'runtime_model_id')) {
    database.exec('ALTER TABLE ai_jobs ADD COLUMN runtime_model_id TEXT;');
  }
  if (!tableHasColumn(database, 'admin_ai_routes', 'upstream_model_id')) {
    database.exec('ALTER TABLE admin_ai_routes ADD COLUMN upstream_model_id TEXT;');
  }
  if (!tableHasColumn(database, 'admin_ai_routes', 'backup_provider_id')) {
    database.exec('ALTER TABLE admin_ai_routes ADD COLUMN backup_provider_id TEXT;');
  }
  if (!tableHasColumn(database, 'admin_ai_routes', 'backup_upstream_model_id')) {
    database.exec('ALTER TABLE admin_ai_routes ADD COLUMN backup_upstream_model_id TEXT;');
  }
  if (!tableHasColumn(database, 'admin_ai_model_bindings', 'backup_provider_id')) {
    database.exec('ALTER TABLE admin_ai_model_bindings ADD COLUMN backup_provider_id TEXT;');
  }
  if (!tableHasColumn(database, 'admin_ai_model_bindings', 'request_protocol')) {
    database.exec("ALTER TABLE admin_ai_model_bindings ADD COLUMN request_protocol TEXT NOT NULL DEFAULT 'auto';");
  }
  if (!tableHasColumn(database, 'admin_ai_model_bindings', 'backup_upstream_model_id')) {
    database.exec('ALTER TABLE admin_ai_model_bindings ADD COLUMN backup_upstream_model_id TEXT;');
  }
  if (!tableHasColumn(database, 'ai_jobs', 'runtime_failover_count')) {
    database.exec('ALTER TABLE ai_jobs ADD COLUMN runtime_failover_count INTEGER NOT NULL DEFAULT 0;');
  }
  if (!tableHasColumn(database, 'ai_jobs', 'runtime_attempts_json')) {
    database.exec("ALTER TABLE ai_jobs ADD COLUMN runtime_attempts_json TEXT NOT NULL DEFAULT '[]';");
  }
  database.exec(`
    CREATE INDEX IF NOT EXISTS idx_admin_ai_routes_backup_provider
      ON admin_ai_routes(backup_provider_scope, backup_provider_id, enabled);
    CREATE INDEX IF NOT EXISTS idx_admin_ai_model_bindings_backup_provider
      ON admin_ai_model_bindings(backup_provider_scope, backup_provider_id, enabled);
  `);
  if (!tableHasColumn(database, 'orders', 'payment_channel')) {
    database.exec('ALTER TABLE orders ADD COLUMN payment_channel TEXT;');
  }
  if (!tableHasColumn(database, 'orders', 'provider_transaction_id')) {
    database.exec('ALTER TABLE orders ADD COLUMN provider_transaction_id TEXT;');
  }
  if (!tableHasColumn(database, 'orders', 'payment_expires_at')) {
    database.exec('ALTER TABLE orders ADD COLUMN payment_expires_at TEXT;');
  }
  if (!tableHasColumn(database, 'orders', 'refunded_at')) {
    database.exec('ALTER TABLE orders ADD COLUMN refunded_at TEXT;');
  }
  if (!tableHasColumn(database, 'orders', 'product_name_snapshot')) {
    database.exec("ALTER TABLE orders ADD COLUMN product_name_snapshot TEXT NOT NULL DEFAULT '';");
  }
  if (!tableHasColumn(database, 'orders', 'product_kind_snapshot')) {
    database.exec("ALTER TABLE orders ADD COLUMN product_kind_snapshot TEXT NOT NULL DEFAULT '';");
  }
  if (!tableHasColumn(database, 'orders', 'membership_days_snapshot')) {
    database.exec('ALTER TABLE orders ADD COLUMN membership_days_snapshot INTEGER NOT NULL DEFAULT 0;');
  }
  if (!tableHasColumn(database, 'orders', 'granted_skill_tasks_snapshot')) {
    database.exec('ALTER TABLE orders ADD COLUMN granted_skill_tasks_snapshot INTEGER NOT NULL DEFAULT 0;');
  }
  if (!tableHasColumn(database, 'orders', 'granted_compute_credits_snapshot')) {
    database.exec('ALTER TABLE orders ADD COLUMN granted_compute_credits_snapshot INTEGER NOT NULL DEFAULT 0;');
  }
  if (!tableHasColumn(database, 'orders', 'granted_ai_points_snapshot')) {
    database.exec('ALTER TABLE orders ADD COLUMN granted_ai_points_snapshot INTEGER NOT NULL DEFAULT 0;');
  }
  if (!tableHasColumn(database, 'orders', 'entitlement_snapshot_json')) {
    database.exec("ALTER TABLE orders ADD COLUMN entitlement_snapshot_json TEXT NOT NULL DEFAULT '{}';");
  }
  if (!tableHasColumn(database, 'orders', 'refund_policy_version')) {
    database.exec("ALTER TABLE orders ADD COLUMN refund_policy_version TEXT NOT NULL DEFAULT 'points-v1';");
  }
  if (!tableHasColumn(database, 'orders', 'checkout_channel')) {
    database.exec("ALTER TABLE orders ADD COLUMN checkout_channel TEXT NOT NULL DEFAULT 'manual-transfer';");
  }
  if (!tableHasColumn(database, 'orders', 'replaces_order_id')) {
    database.exec('ALTER TABLE orders ADD COLUMN replaces_order_id TEXT REFERENCES orders(id);');
  }
  if (!tableHasColumn(database, 'refunds', 'error_code')) {
    database.exec('ALTER TABLE refunds ADD COLUMN error_code TEXT;');
  }
  if (!tableHasColumn(database, 'refunds', 'retry_count')) {
    database.exec('ALTER TABLE refunds ADD COLUMN retry_count INTEGER NOT NULL DEFAULT 0;');
  }
  if (!tableHasColumn(database, 'refunds', 'last_synced_at')) {
    database.exec('ALTER TABLE refunds ADD COLUMN last_synced_at TEXT;');
  }
  if (!tableHasColumn(database, 'ai_models', 'minimum_retail_price_fen')) {
    database.exec('ALTER TABLE ai_models ADD COLUMN minimum_retail_price_fen INTEGER NOT NULL DEFAULT 0;');
  }
  if (!tableHasColumn(database, 'ai_models', 'catalog_visible')) {
    database.exec('ALTER TABLE ai_models ADD COLUMN catalog_visible INTEGER NOT NULL DEFAULT 1;');
  }
  if (!tableHasColumn(database, 'ai_platform_settings', 'target_margin_bps')) {
    database.exec('ALTER TABLE ai_platform_settings ADD COLUMN target_margin_bps INTEGER NOT NULL DEFAULT 4000;');
  }
  if (!tableHasColumn(database, 'ai_platform_settings', 'cost_buffer_bps')) {
    database.exec('ALTER TABLE ai_platform_settings ADD COLUMN cost_buffer_bps INTEGER NOT NULL DEFAULT 1000;');
  }
  if (!tableHasColumn(database, 'ai_platform_settings', 'fixed_overhead_fen')) {
    database.exec('ALTER TABLE ai_platform_settings ADD COLUMN fixed_overhead_fen INTEGER NOT NULL DEFAULT 1;');
  }
  if (!tableHasColumn(database, 'ai_platform_settings', 'enforce_margin')) {
    database.exec('ALTER TABLE ai_platform_settings ADD COLUMN enforce_margin INTEGER NOT NULL DEFAULT 1;');
  }
  if (!tableHasColumn(database, 'wallet_transactions', 'skill_run_id')) {
    database.exec('ALTER TABLE wallet_transactions ADD COLUMN skill_run_id TEXT;');
  }
  if (!tableHasColumn(database, 'ai_jobs', 'skill_run_id')) {
    database.exec('ALTER TABLE ai_jobs ADD COLUMN skill_run_id TEXT REFERENCES skill_runs(id) ON DELETE SET NULL;');
  }
  if (!tableHasColumn(database, 'ai_jobs', 'skill_run_item_key')) {
    database.exec('ALTER TABLE ai_jobs ADD COLUMN skill_run_item_key TEXT;');
  }
  if (!tableHasColumn(database, 'ai_jobs', 'charge_category')) {
    database.exec("ALTER TABLE ai_jobs ADD COLUMN charge_category TEXT NOT NULL DEFAULT 'image_generation';");
  }
  database.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_provider_transaction
    ON orders(provider_transaction_id) WHERE provider_transaction_id IS NOT NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_replaces_order
    ON orders(replaces_order_id) WHERE replaces_order_id IS NOT NULL;
  `);

  const existingUsers = database.prepare(`
    SELECT u.id, u.email, u.created_at, u.updated_at
    FROM users u
    WHERE u.email NOT LIKE 'phone-%@identity.invalid'
      AND NOT EXISTS (
        SELECT 1 FROM user_identities i
        WHERE i.user_id = u.id AND i.kind = 'email'
      )
  `).all() as unknown as Array<{
    id: string;
    email: string;
    created_at: string;
    updated_at: string;
  }>;
  const insertIdentity = database.prepare(`
    INSERT OR IGNORE INTO user_identities (
      id, user_id, kind, value, normalized_value, verified_at,
      is_primary, created_at, updated_at
    ) VALUES (?, ?, 'email', ?, ?, ?, 1, ?, ?)
  `);
  for (const user of existingUsers) {
    const normalizedEmail = user.email.trim().toLowerCase();
    insertIdentity.run(
      randomUUID(),
      user.id,
      normalizedEmail,
      normalizedEmail,
      user.created_at,
      user.created_at,
      user.updated_at,
    );
  }
}

function migrateOrderSnapshots(database: BusinessDatabase) {
  runMigration(database, '20260817-order-benefit-snapshots-v1', () => {
    const orders = database.prepare(`
      SELECT o.id, p.name, p.kind, p.membership_days, p.granted_skill_tasks,
             p.granted_compute_credits, COALESCE(p.granted_ai_points, p.granted_compute_credits) AS granted_ai_points
      FROM orders o
      JOIN products p ON p.id = o.product_id
      WHERE o.product_name_snapshot = '' OR o.product_kind_snapshot = ''
    `).all() as unknown as Array<{
      id: string;
      name: string;
      kind: 'membership' | 'compute';
      membership_days: number;
      granted_skill_tasks: number;
      granted_compute_credits: number;
      granted_ai_points: number;
    }>;
    const update = database.prepare(`
      UPDATE orders SET
        product_name_snapshot = ?,
        product_kind_snapshot = ?,
        membership_days_snapshot = ?,
        granted_skill_tasks_snapshot = ?,
        granted_compute_credits_snapshot = ?,
        granted_ai_points_snapshot = ?,
        entitlement_snapshot_json = ?,
        refund_policy_version = 'points-v1'
      WHERE id = ?
    `);
    for (const order of orders) {
      update.run(
        order.name,
        order.kind,
        order.membership_days,
        order.granted_skill_tasks,
        order.granted_compute_credits,
        order.granted_ai_points,
        JSON.stringify({
          operationsAccess: order.kind === 'membership',
          lifetime: order.kind === 'membership' && order.membership_days === 0,
          membershipDays: order.membership_days,
          grantedAiPoints: order.granted_ai_points,
        }),
        order.id,
      );
    }
  });
}

function seedProducts(database: BusinessDatabase) {
  const now = new Date().toISOString();
  const insert = database.prepare(`
    INSERT OR IGNORE INTO products (
      id, kind, name, description, price_cents, membership_days,
      granted_skill_tasks, granted_compute_credits, granted_ai_points,
      active, sort_order, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
  `);
  insert.run(
    'ops-pro-monthly',
    'membership',
    '运营 Skill Pro 永久版',
    '一次开通永久使用运营工作台，包含 500 运营积分；仅用于运营工作台的平台托管 AI 服务，永久有效。',
    29_900,
    0,
    0,
    0,
    500,
    10,
    now,
    now,
  );
  insert.run('compute-30', 'compute', '轻量积分包', '仅用于运营工作台的平台托管 AI 服务。', 3_000, 0, 0, 0, 3_000, 20, now, now);
  insert.run('compute-100', 'compute', '标准积分包', '仅用于运营工作台的平台托管 AI 服务，适合持续运营。', 10_000, 0, 0, 0, 10_000, 30, now, now);
  insert.run('compute-300', 'compute', '高频积分包', '仅用于运营工作台的平台托管 AI 服务，适合批量生产。', 30_000, 0, 0, 0, 30_000, 40, now, now);
  database.exec(`
    UPDATE products SET granted_ai_points = CASE id
      WHEN 'ops-pro-monthly' THEN 500
      WHEN 'compute-30' THEN 3000
      WHEN 'compute-100' THEN 10000
      WHEN 'compute-300' THEN 30000
      ELSE COALESCE(granted_compute_credits, 0)
    END
    WHERE granted_ai_points IS NULL;
  `);

  database.prepare(`
    INSERT OR IGNORE INTO ai_platform_settings (
      id, enabled, text_enabled, image_enabled, video_enabled, audio_enabled,
      points_per_cny, updated_at
    ) VALUES ('global', 1, 1, 1, 1, 1, 100, ?)
  `).run(now);

  database.prepare(`
    INSERT OR IGNORE INTO ai_providers (
      id, name, protocol, base_url, capabilities_json, enabled,
      timeout_ms, max_concurrency, sort_order, created_at, updated_at
    ) VALUES ('platform-managed', '平台托管中转', 'openai-compatible', '',
      '["text","image","video","audio"]', 0, 180000, 4, 10, ?, ?)
  `).run(now, now);

  const insertModel = database.prepare(`
    INSERT OR IGNORE INTO ai_models (
      id, provider_id, display_name, model_id, capability, endpoint_path,
      billing_unit, upstream_cost_micros, upstream_currency, retail_price_fen,
      minimum_retail_price_fen, points_cost, pricing_dimensions_json, enabled, created_at, updated_at
    ) VALUES (?, 'platform-managed', ?, ?, ?, ?, ?, ?, 'CNY', ?, ?, ?, ?, ?, ?, ?)
  `);
  insertModel.run('model-gpt-image-2', 'GPT Image 2', 'gpt-image-2', 'image', 'images/generations', 'image', 0, 50, 50, 50, '{}', 1, now, now);
  insertModel.run('model-nanobanana2', 'Nano Banana 2', 'nanobanana2', 'image', 'images/generations', 'image', 150_000, 30, 30, 30, '{"resolutions":["2K","4K"],"samePriceAcrossResolutions":true}', 0, now, now);
  insertModel.run('model-nanobanana-pro', 'Nano Banana Pro', 'nano-banana-pro', 'image', 'images/generations', 'image', 300_000, 60, 60, 60, '{"resolutions":["2K","4K"],"samePriceAcrossResolutions":true}', 0, now, now);
  insertModel.run('model-platform-text', '平台语言模型（待配置）', 'platform-text-default', 'text', 'chat/completions', 'request', 0, 5, 0, 5, '{}', 0, now, now);
  insertModel.run('model-platform-video', '平台视频模型', 'platform-video-default', 'video', 'videos/generations', 'second', 0, 100, 0, 100, '{}', 0, now, now);
  insertModel.run('model-platform-audio', '平台音频模型', 'platform-audio-default', 'audio', 'audio/speech', 'character', 0, 5, 0, 5, '{}', 0, now, now);

}

function migratePermanentOperationsLicense(database: BusinessDatabase) {
  runMigration(database, '20260817-permanent-operations-license-v1', () => {
    const now = new Date().toISOString();

    // Keep the legacy product ID so existing orders and external references remain valid.
    database.prepare(`
      UPDATE products SET
        name = '运营 Skill Pro 永久版',
        description = '一次开通永久使用运营工作台，包含 500 运营积分；仅用于运营工作台的平台托管 AI 服务，永久有效。',
        price_cents = 29900,
        membership_days = 0,
        granted_skill_tasks = 0,
        granted_compute_credits = 0,
        granted_ai_points = 500,
        updated_at = ?
      WHERE id = 'ops-pro-monthly'
    `).run(now);

    database.exec(`
      INSERT INTO user_entitlements (
        user_id, operations_access, source_order_id, expires_at, updated_at
      )
      SELECT o.user_id, 1, o.id, NULL, '${now.replaceAll("'", "''")}'
      FROM orders o
      WHERE o.product_id = 'ops-pro-monthly'
        AND o.payment_status = 'paid'
        AND o.fulfillment_status = 'success'
        AND o.id = (
          SELECT latest.id FROM orders latest
          WHERE latest.user_id = o.user_id
            AND latest.product_id = 'ops-pro-monthly'
            AND latest.payment_status = 'paid'
            AND latest.fulfillment_status = 'success'
          ORDER BY COALESCE(latest.paid_at, latest.fulfilled_at, latest.created_at) DESC
          LIMIT 1
        )
      ON CONFLICT(user_id) DO UPDATE SET
        operations_access = 1,
        source_order_id = excluded.source_order_id,
        expires_at = NULL,
        updated_at = excluded.updated_at;

      UPDATE wallet_lots SET expires_at = NULL, updated_at = '${now.replaceAll("'", "''")}'
      WHERE source_kind = 'membership'
        AND order_id IN (
          SELECT id FROM orders WHERE product_id = 'ops-pro-monthly'
        );
    `);

    const legacyLots = database.prepare(`
      SELECT wl.id, wl.user_id, wl.initial_amount, wl.remaining_amount
      FROM wallet_lots wl
      JOIN orders o ON o.id = wl.order_id
      WHERE wl.source_kind = 'membership'
        AND o.product_id = 'ops-pro-monthly'
        AND wl.initial_amount <> 500
    `).all() as unknown as Array<{
      id: string;
      user_id: string;
      initial_amount: number;
      remaining_amount: number;
    }>;
    for (const lot of legacyLots) {
      const consumed = Math.max(0, lot.initial_amount - lot.remaining_amount);
      const nextRemaining = Math.max(0, 500 - consumed);
      const adjustment = nextRemaining - lot.remaining_amount;
      database.prepare(`
        UPDATE wallet_lots
        SET initial_amount = 500, remaining_amount = ?, expires_at = NULL, updated_at = ?
        WHERE id = ?
      `).run(nextRemaining, now, lot.id);
      if (!adjustment) continue;
      const wallet = database.prepare('SELECT balance FROM wallets WHERE user_id = ?')
        .get(lot.user_id) as { balance: number };
      const nextBalance = Math.max(0, wallet.balance + adjustment);
      database.prepare('UPDATE wallets SET balance = ?, updated_at = ? WHERE user_id = ?')
        .run(nextBalance, now, lot.user_id);
      database.prepare(`
        INSERT OR IGNORE INTO wallet_transactions (
          id, user_id, kind, amount, balance_after, reference_key, note, created_at
        ) VALUES (?, ?, 'adjustment', ?, ?, ?, ?, ?)
      `).run(
        randomUUID(),
        lot.user_id,
        adjustment,
        nextBalance,
        `migration:permanent-license-500:${lot.id}`,
        '永久版赠送积分统一调整为 500',
        now,
      );
    }
  });
}

function migrateOperationsPointScope(database: BusinessDatabase) {
  runMigration(database, '20260817-operations-points-scope-v1', () => {
    const now = new Date().toISOString();
    database.prepare(`
      UPDATE products SET description = ?, updated_at = ?
      WHERE id = 'ops-pro-monthly'
        AND description IN (
          '一次开通永久使用运营工作台，包含 500 AI 积分且永久有效。',
          '一次开通永久使用运营工作台，包含 500 运营积分且永久有效。'
        )
    `).run(
      '一次开通永久使用运营工作台，包含 500 运营积分；仅用于运营工作台的平台托管 AI 服务，永久有效。',
      now,
    );
    database.prepare(`
      UPDATE products SET description = CASE id
        WHEN 'compute-30' THEN '仅用于运营工作台的平台托管 AI 服务。'
        WHEN 'compute-100' THEN '仅用于运营工作台的平台托管 AI 服务，适合持续运营。'
        WHEN 'compute-300' THEN '仅用于运营工作台的平台托管 AI 服务，适合批量生产。'
        ELSE description
      END, updated_at = ?
      WHERE id IN ('compute-30', 'compute-100', 'compute-300')
        AND description IN (
          '用于语言、图片、视频等平台托管模型。',
          '适合持续运营和多轮 AI 生成。',
          '适合批量 SKU 和高频内容生产。'
        )
    `).run(now);
  });
}

function migrateOperationsPointProductLabels(database: BusinessDatabase) {
  runMigration(database, '20260818-operations-point-product-labels-v2', () => {
    const now = new Date().toISOString();
    database.prepare(`
      UPDATE products SET
        name = '轻量积分包',
        description = '仅用于运营工作台的平台托管 AI 服务。',
        updated_at = ?
      WHERE id = 'compute-30'
        AND name = '轻量算力包'
        AND description = '适合少量商品图生成。'
    `).run(now);
    database.prepare(`
      UPDATE products SET
        name = '标准积分包',
        description = '仅用于运营工作台的平台托管 AI 服务，适合持续运营。',
        updated_at = ?
      WHERE id = 'compute-100'
        AND name = '标准算力包'
        AND description = '适合持续运营和多轮生成。'
    `).run(now);
    database.prepare(`
      UPDATE products SET
        name = '高频积分包',
        description = '仅用于运营工作台的平台托管 AI 服务，适合批量生产。',
        updated_at = ?
      WHERE id = 'compute-300'
        AND name = '高频算力包'
        AND description IN (
          '适合批量 SKU 与高频内容生产。',
          '适合批量 SKU 和高频内容生产。'
        )
    `).run(now);
  });
}

function migrateRemovedImageUpscaleFeature(database: BusinessDatabase) {
  runMigration(database, '20260817-remove-image-upscale-v1', () => {
    database.exec(`
      DROP TABLE IF EXISTS upscale_jobs;
      UPDATE skill_run_items
      SET model_id = NULL
      WHERE model_id = 'model-local-realesrgan';
      DELETE FROM ai_models
      WHERE id = 'model-local-realesrgan'
        AND NOT EXISTS (
          SELECT 1 FROM ai_jobs WHERE model_id = 'model-local-realesrgan'
        );
      DELETE FROM ai_providers
      WHERE id = 'local-upscaler'
        AND NOT EXISTS (
          SELECT 1 FROM ai_models WHERE provider_id = 'local-upscaler'
        );
    `);
  });
}

function migrateYManNanoBananaBindingsToChatImage(database: BusinessDatabase) {
  runMigration(database, '20260820-yman-nano-banana-chat-image-v1', () => {
    const now = new Date().toISOString();
    database.prepare(`
      UPDATE admin_ai_model_bindings
      SET request_protocol = 'openai-chat', updated_at = ?
      WHERE request_protocol = 'auto'
        AND catalog_model_id IN ('model-nanobanana2', 'model-nanobanana-pro')
        AND EXISTS (
          SELECT 1
          FROM admin_ai_providers provider
          WHERE provider.id = admin_ai_model_bindings.provider_id
            AND admin_ai_model_bindings.provider_scope = 'admin'
            AND (
              lower(rtrim(provider.base_url, '/')) = 'https://vip.yman.cc'
              OR lower(rtrim(provider.base_url, '/')) LIKE 'https://vip.yman.cc/%'
            )
        )
    `).run(now);
  });
}
function migrateUnifiedAiRouteProviders(database: BusinessDatabase) {
  runMigration(database, '20260824-unified-ai-route-providers-v1', () => {
    if (tableHasColumn(database, 'admin_ai_routes', 'provider_scope')
      && tableHasColumn(database, 'admin_ai_model_bindings', 'provider_scope')) return;
    database.exec(`
      CREATE TABLE admin_ai_routes_v2 (
        admin_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        capability TEXT NOT NULL CHECK (capability IN ('text', 'image', 'video', 'audio')),
        provider_scope TEXT NOT NULL DEFAULT 'admin' CHECK (provider_scope IN ('shared', 'admin')),
        provider_id TEXT NOT NULL,
        upstream_model_id TEXT,
        backup_provider_scope TEXT CHECK (backup_provider_scope IN ('shared', 'admin')),
        backup_provider_id TEXT,
        backup_upstream_model_id TEXT,
        enabled INTEGER NOT NULL DEFAULT 1,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (admin_user_id, capability)
      );
      INSERT INTO admin_ai_routes_v2 (
        admin_user_id, capability, provider_scope, provider_id, upstream_model_id,
        backup_provider_scope, backup_provider_id, backup_upstream_model_id, enabled, updated_at
      )
      SELECT admin_user_id, capability, 'admin', provider_id, upstream_model_id,
        CASE WHEN backup_provider_id IS NULL THEN NULL ELSE 'admin' END,
        backup_provider_id, backup_upstream_model_id, enabled, updated_at
      FROM admin_ai_routes;
      DROP TABLE admin_ai_routes;
      ALTER TABLE admin_ai_routes_v2 RENAME TO admin_ai_routes;

      CREATE TABLE admin_ai_model_bindings_v2 (
        admin_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        catalog_model_id TEXT NOT NULL REFERENCES ai_models(id) ON DELETE CASCADE,
        provider_scope TEXT NOT NULL DEFAULT 'admin' CHECK (provider_scope IN ('shared', 'admin')),
        provider_id TEXT NOT NULL,
        upstream_model_id TEXT NOT NULL,
        request_protocol TEXT NOT NULL DEFAULT 'auto',
        backup_provider_scope TEXT CHECK (backup_provider_scope IN ('shared', 'admin')),
        backup_provider_id TEXT,
        backup_upstream_model_id TEXT,
        enabled INTEGER NOT NULL DEFAULT 1,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (admin_user_id, catalog_model_id)
      );
      INSERT INTO admin_ai_model_bindings_v2 (
        admin_user_id, catalog_model_id, provider_scope, provider_id, upstream_model_id,
        request_protocol, backup_provider_scope, backup_provider_id,
        backup_upstream_model_id, enabled, updated_at
      )
      SELECT admin_user_id, catalog_model_id, 'admin', provider_id, upstream_model_id,
        request_protocol, CASE WHEN backup_provider_id IS NULL THEN NULL ELSE 'admin' END,
        backup_provider_id, backup_upstream_model_id, enabled, updated_at
      FROM admin_ai_model_bindings;
      DROP TABLE admin_ai_model_bindings;
      ALTER TABLE admin_ai_model_bindings_v2 RENAME TO admin_ai_model_bindings;

      CREATE INDEX idx_admin_ai_routes_provider
        ON admin_ai_routes(provider_scope, provider_id, enabled);
      CREATE INDEX idx_admin_ai_routes_backup_provider
        ON admin_ai_routes(backup_provider_scope, backup_provider_id, enabled);
      CREATE INDEX idx_admin_ai_model_bindings_provider
        ON admin_ai_model_bindings(provider_scope, provider_id, enabled);
      CREATE INDEX idx_admin_ai_model_bindings_backup_provider
        ON admin_ai_model_bindings(backup_provider_scope, backup_provider_id, enabled);
    `);
  });
}

export function createBusinessDatabase(databasePath: string) {
  if (databasePath !== ':memory:') {
    fs.mkdirSync(path.dirname(databasePath), { recursive: true });
  }
  const database = new DatabaseSync(databasePath);
  database.exec('PRAGMA foreign_keys = ON;');
  database.exec('PRAGMA journal_mode = WAL;');
  database.exec('PRAGMA busy_timeout = 5000;');
  database.exec(schema);
  migrateSchema(database);
  seedProducts(database);
  migrateOrderSnapshots(database);
  migratePermanentOperationsLicense(database);
  migrateRemovedImageUpscaleFeature(database);
  migrateOperationsPointScope(database);
  migrateOperationsPointProductLabels(database);
  migrateUnifiedAiRouteProviders(database);
  migrateYManNanoBananaBindingsToChatImage(database);
  return database;
}
