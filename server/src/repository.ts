import { randomUUID } from 'node:crypto';
import { BusinessRuleError } from './businessError.js';
import type { BusinessDatabase } from './database.js';
import { hashPassword } from './security.js';

type UserRole = 'customer' | 'admin';

interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  role: UserRole;
  status: 'active' | 'frozen';
  display_name: string | null;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

interface IdentityRow {
  id: string;
  user_id: string;
  kind: 'email' | 'phone';
  value: string;
  normalized_value: string;
  verified_at: string | null;
  is_primary: number;
  created_at: string;
  updated_at: string;
}

export interface VerificationChallengeRow {
  id: string;
  user_id: string | null;
  channel: 'email' | 'phone';
  purpose: 'login' | 'register' | 'bind';
  target_value: string;
  normalized_target: string;
  code_hash: string;
  expires_at: string;
  max_attempts: number;
  attempts: number;
  consumed_at: string | null;
  request_ip_hash: string | null;
  created_at: string;
}

interface ProductRow {
  id: string;
  kind: 'membership' | 'compute';
  name: string;
  description: string;
  price_cents: number;
  membership_days: number;
  granted_skill_tasks: number;
  granted_compute_credits: number;
  granted_ai_points: number | null;
  active: number;
  sort_order: number;
}

interface OrderFulfillmentRow {
  id: string;
  order_no: string;
  user_id: string;
  product_id: string;
  amount_cents: number;
  payment_status: 'pending' | 'paid' | 'cancelled' | 'refunded';
  fulfillment_status: 'pending' | 'success' | 'failed';
  kind: 'membership' | 'compute';
  membership_days: number;
  granted_skill_tasks: number;
  granted_compute_credits: number;
  product_name: string;
}

interface SubscriptionRow {
  user_id: string;
  plan_id: string;
  starts_at: string;
  expires_at: string;
  skill_task_balance: number;
  updated_at: string;
}

function nowIso() {
  return new Date().toISOString();
}

const PAYMENT_WINDOW_MS = 15 * 60_000;

function addDays(timestamp: number, days: number) {
  return new Date(timestamp + days * 24 * 60 * 60 * 1000).toISOString();
}

function publicUser(user: UserRow, identities: IdentityRow[] = []) {
  const verified = identities.filter((identity) => identity.verified_at);
  const emailIdentity = verified.find((identity) => identity.kind === 'email');
  const phoneIdentity = verified.find((identity) => identity.kind === 'phone');
  const legacyEmail = user.email.endsWith('@identity.invalid') ? null : user.email;
  return {
    id: user.id,
    email: emailIdentity?.value ?? legacyEmail,
    phone: phoneIdentity?.value ?? null,
    displayName: user.display_name,
    loginMethods: verified.map((identity) => identity.kind),
    hasPassword: user.password_hash.startsWith('scrypt:'),
    role: user.role,
    status: user.status,
    lastLoginAt: user.last_login_at,
    createdAt: user.created_at,
  };
}

function productDto(product: ProductRow) {
  return {
    id: product.id,
    kind: product.kind,
    name: product.name,
    description: product.description,
    priceCents: product.price_cents,
    membershipDays: product.membership_days,
    grantedSkillTasks: product.granted_skill_tasks,
    grantedComputeCredits: product.granted_compute_credits,
    grantedAiPoints: product.granted_ai_points ?? product.granted_compute_credits,
    active: Boolean(product.active),
    sortOrder: product.sort_order,
  };
}

function audit(
  database: BusinessDatabase,
  actorUserId: string | null,
  action: string,
  targetType: string,
  targetId: string,
  metadata: Record<string, unknown> = {},
) {
  database.prepare(`
    INSERT INTO audit_logs (id, actor_user_id, action, target_type, target_id, metadata_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(randomUUID(), actorUserId, action, targetType, targetId, JSON.stringify(metadata), nowIso());
}

function ensureWallet(database: BusinessDatabase, userId: string, timestamp = nowIso()) {
  database.prepare(`
    INSERT OR IGNORE INTO wallets (user_id, balance, updated_at) VALUES (?, 0, ?)
  `).run(userId, timestamp);
}

const ADMIN_INITIAL_AI_POINTS = 500;

function ensureAdminInitialAiPoints(database: BusinessDatabase, userId: string) {
  ensureWallet(database, userId);
  const referenceKey = `admin-initial-ai-points:${userId}`;
  const seeded = database.prepare('SELECT 1 FROM wallet_transactions WHERE reference_key = ?')
    .get(referenceKey);
  if (seeded) return;
  const wallet = database.prepare('SELECT balance FROM wallets WHERE user_id = ?')
    .get(userId) as { balance: number };
  const transactionCount = database.prepare('SELECT COUNT(*) AS count FROM wallet_transactions WHERE user_id = ?')
    .get(userId) as { count: number };
  if (wallet.balance > 0 || transactionCount.count > 0) return;
  grantWalletCredits(database, {
    userId,
    credits: ADMIN_INITIAL_AI_POINTS,
    kind: 'trial',
    referenceKey,
    note: '管理员本地计费模拟初始积分',
  });
}

function grantWalletCredits(
  database: BusinessDatabase,
  options: {
    userId: string;
    credits: number;
    kind: 'topup' | 'trial' | 'adjustment' | 'refund';
    referenceKey: string;
    note: string;
    orderId?: string;
  },
) {
  if (!options.credits) return;
  const timestamp = nowIso();
  ensureWallet(database, options.userId, timestamp);
  const wallet = database.prepare('SELECT balance FROM wallets WHERE user_id = ?')
    .get(options.userId) as { balance: number };
  const nextBalance = wallet.balance + options.credits;
  if (nextBalance < 0) throw new BusinessRuleError('钱包余额不足，无法完成本次调整。');

  database.prepare('UPDATE wallets SET balance = ?, updated_at = ? WHERE user_id = ?')
    .run(nextBalance, timestamp, options.userId);
  database.prepare(`
    INSERT INTO wallet_transactions (
      id, user_id, kind, amount, balance_after, order_id, reference_key, note, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    randomUUID(),
    options.userId,
    options.kind,
    options.credits,
    nextBalance,
    options.orderId ?? null,
    options.referenceKey,
    options.note,
    timestamp,
  );

}

export class BusinessRepository {
  constructor(private readonly database: BusinessDatabase) {}

  private identitiesForUser(userId: string) {
    return this.database.prepare(`
      SELECT * FROM user_identities WHERE user_id = ? ORDER BY is_primary DESC, created_at
    `).all(userId) as unknown as IdentityRow[];
  }

  private publicUser(user: UserRow) {
    return publicUser(user, this.identitiesForUser(user.id));
  }

  private insertIdentity(
    userId: string,
    kind: 'email' | 'phone',
    value: string,
    normalizedValue: string,
    timestamp: string,
    primary = true,
  ) {
    this.database.prepare(`
      INSERT INTO user_identities (
        id, user_id, kind, value, normalized_value, verified_at,
        is_primary, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      randomUUID(),
      userId,
      kind,
      value,
      normalizedValue,
      timestamp,
      primary ? 1 : 0,
      timestamp,
      timestamp,
    );
  }

  private ensureIdentity(user: UserRow, kind: 'email' | 'phone', value: string) {
    const normalizedValue = value.trim().toLowerCase();
    const existing = this.database.prepare(`
      SELECT id FROM user_identities WHERE kind = ? AND normalized_value = ?
    `).get(kind, normalizedValue);
    if (!existing) {
      this.insertIdentity(user.id, kind, value, normalizedValue, user.created_at, true);
    }
  }

  ensureAdmin(email: string, password: string) {
    const normalizedEmail = email.trim().toLowerCase();
    const existing = this.findUserByEmail(normalizedEmail);
    if (existing) {
      if (existing.role !== 'admin') {
        throw new BusinessRuleError(`Configured admin email ${normalizedEmail} already belongs to a customer.`);
      }
      this.ensureIdentity(existing, 'email', normalizedEmail);
      ensureAdminInitialAiPoints(this.database, existing.id);
      return this.publicUser(existing);
    }
    const timestamp = nowIso();
    const user: UserRow = {
      id: randomUUID(),
      email: normalizedEmail,
      password_hash: hashPassword(password),
      role: 'admin',
      status: 'active',
      display_name: null,
      last_login_at: null,
      created_at: timestamp,
      updated_at: timestamp,
    };
    this.database.prepare(`
      INSERT INTO users (id, email, password_hash, role, status, created_at, updated_at)
      VALUES (?, ?, ?, 'admin', 'active', ?, ?)
    `).run(user.id, user.email, user.password_hash, timestamp, timestamp);
    this.insertIdentity(user.id, 'email', normalizedEmail, normalizedEmail, timestamp, true);
    ensureAdminInitialAiPoints(this.database, user.id);
    audit(this.database, user.id, 'admin.seeded', 'user', user.id);
    return this.publicUser(user);
  }

  createCustomer(email: string, password: string) {
    const normalizedEmail = email.trim().toLowerCase();
    if (this.findUserByEmail(normalizedEmail)) throw new BusinessRuleError('该邮箱已经注册。');
    const timestamp = nowIso();
    const user: UserRow = {
      id: randomUUID(),
      email: normalizedEmail,
      password_hash: hashPassword(password),
      role: 'customer',
      status: 'active',
      display_name: null,
      last_login_at: null,
      created_at: timestamp,
      updated_at: timestamp,
    };
    this.database.exec('BEGIN IMMEDIATE');
    try {
      this.database.prepare(`
        INSERT INTO users (id, email, password_hash, role, status, created_at, updated_at)
        VALUES (?, ?, ?, 'customer', 'active', ?, ?)
      `).run(user.id, user.email, user.password_hash, timestamp, timestamp);
      this.insertIdentity(user.id, 'email', normalizedEmail, normalizedEmail, timestamp, true);
      ensureWallet(this.database, user.id, timestamp);
      audit(this.database, user.id, 'customer.registered', 'user', user.id);
      this.database.exec('COMMIT');
    } catch (error) {
      this.database.exec('ROLLBACK');
      throw error;
    }
    return this.publicUser(user);
  }

  findUserByEmail(email: string) {
    const normalizedEmail = email.trim().toLowerCase();
    return this.database.prepare(`
      SELECT u.* FROM users u
      LEFT JOIN user_identities i ON i.user_id = u.id AND i.kind = 'email'
      WHERE i.normalized_value = ? OR (i.id IS NULL AND u.email = ?)
      LIMIT 1
    `).get(normalizedEmail, normalizedEmail) as UserRow | undefined;
  }

  findUserByPhone(phone: string) {
    return this.database.prepare(`
      SELECT u.* FROM users u
      JOIN user_identities i ON i.user_id = u.id
      WHERE i.kind = 'phone' AND i.normalized_value = ? AND i.verified_at IS NOT NULL
      LIMIT 1
    `).get(phone) as UserRow | undefined;
  }

  findUserByIdentity(kind: 'email' | 'phone', normalizedValue: string) {
    return kind === 'email'
      ? this.findUserByEmail(normalizedValue)
      : this.findUserByPhone(normalizedValue);
  }

  getPublicUser(userId: string) {
    const user = this.database.prepare('SELECT * FROM users WHERE id = ?').get(userId) as UserRow | undefined;
    return user ? this.publicUser(user) : undefined;
  }

  createPasswordlessCustomer(kind: 'email' | 'phone', value: string, normalizedValue: string) {
    if (this.findUserByIdentity(kind, normalizedValue)) throw new BusinessRuleError('This account is already registered.');
    const timestamp = nowIso();
    const user: UserRow = {
      id: randomUUID(),
      email: kind === 'email' ? normalizedValue : `phone-${randomUUID()}@identity.invalid`,
      password_hash: `disabled:${randomUUID()}`,
      role: 'customer',
      status: 'active',
      display_name: null,
      last_login_at: null,
      created_at: timestamp,
      updated_at: timestamp,
    };
    this.database.exec('BEGIN IMMEDIATE');
    try {
      this.database.prepare(`
        INSERT INTO users (id, email, password_hash, role, status, created_at, updated_at)
        VALUES (?, ?, ?, 'customer', 'active', ?, ?)
      `).run(user.id, user.email, user.password_hash, timestamp, timestamp);
      this.insertIdentity(user.id, kind, value, normalizedValue, timestamp, true);
      ensureWallet(this.database, user.id, timestamp);
      audit(this.database, user.id, 'customer.registered.passwordless', 'user', user.id, { kind });
      this.database.exec('COMMIT');
    } catch (error) {
      this.database.exec('ROLLBACK');
      throw error;
    }
    return this.publicUser(user);
  }

  createSession(
    userId: string,
    tokenHash: string,
    expiresAt: string,
    metadata: {
      ipHash?: string;
      userAgent?: string;
      authMethod?: 'password' | 'verification-code' | 'local-development';
    } = {},
  ) {
    const timestamp = nowIso();
    this.database.prepare(`
        INSERT INTO sessions (
          token_hash, user_id, auth_method, expires_at, created_at, last_seen_at, ip_hash, user_agent
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        tokenHash,
        userId,
        metadata.authMethod ?? 'password',
        expiresAt,
      timestamp,
      timestamp,
      metadata.ipHash ?? null,
      metadata.userAgent?.slice(0, 500) ?? null,
    );
  }

  deleteSession(tokenHash: string) {
    this.database.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
  }

  resolveSession(tokenHash: string) {
    const user = this.database.prepare(`
      SELECT u.*, s.auth_method AS session_auth_method FROM sessions s
      JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ? AND s.expires_at > ? AND u.status = 'active'
    `).get(tokenHash, nowIso()) as (UserRow & { session_auth_method: string }) | undefined;
    if (!user) return undefined;
    this.database.prepare('UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?')
      .run(nowIso(), tokenHash);
    return {
      ...this.publicUser(user),
      passwordResetAllowed: user.session_auth_method === 'verification-code',
    };
  }

  getPasswordHash(userId: string) {
    const row = this.database.prepare('SELECT password_hash FROM users WHERE id = ?')
      .get(userId) as { password_hash: string } | undefined;
    return row?.password_hash;
  }

  touchLastLogin(userId: string) {
    const timestamp = nowIso();
    this.database.prepare('UPDATE users SET last_login_at = ?, updated_at = ? WHERE id = ?')
      .run(timestamp, timestamp, userId);
  }

  recordAuthEvent(options: {
    userId?: string;
    eventType: string;
    result: 'success' | 'failure' | 'blocked';
    identifierMasked?: string;
    ipHash?: string;
    userAgent?: string;
    metadata?: Record<string, unknown>;
  }) {
    this.database.prepare(`
      INSERT INTO auth_events (
        id, user_id, event_type, result, identifier_masked,
        ip_hash, user_agent, metadata_json, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      randomUUID(),
      options.userId ?? null,
      options.eventType.slice(0, 80),
      options.result,
      options.identifierMasked?.slice(0, 160) ?? null,
      options.ipHash ?? null,
      options.userAgent?.slice(0, 500) ?? null,
      JSON.stringify(options.metadata ?? {}),
      nowIso(),
    );
  }

    recentFailedAuthCount(identifierMasked: string, ipHash: string, windowMinutes = 15) {
    const since = new Date(Date.now() - windowMinutes * 60_000).toISOString();
    const row = this.database.prepare(`
      SELECT COUNT(*) AS count FROM auth_events
      WHERE result IN ('failure', 'blocked') AND created_at >= ?
          AND identifier_masked = ? AND ip_hash = ?
    `).get(since, identifierMasked, ipHash) as { count: number };
    return row.count;
  }

  verificationRequestState(channel: 'email' | 'phone', normalizedTarget: string) {
    const oneHourAgo = new Date(Date.now() - 60 * 60_000).toISOString();
    const row = this.database.prepare(`
      SELECT COUNT(*) AS requests, MAX(created_at) AS latest
      FROM verification_challenges
      WHERE channel = ? AND normalized_target = ? AND created_at >= ?
    `).get(channel, normalizedTarget, oneHourAgo) as { requests: number; latest: string | null };
    const latestTimestamp = row.latest ? Date.parse(row.latest) : 0;
    const retryAfterSeconds = latestTimestamp
      ? Math.max(0, Math.ceil((latestTimestamp + 60_000 - Date.now()) / 1000))
      : 0;
    return { requestsLastHour: row.requests, retryAfterSeconds };
  }

  createVerificationChallenge(options: {
    id?: string;
    userId?: string;
    channel: 'email' | 'phone';
    purpose: 'login' | 'register' | 'bind';
    targetValue: string;
    normalizedTarget: string;
    codeHash: string;
    expiresAt: string;
    requestIpHash?: string;
    maxAttempts?: number;
  }) {
    const id = options.id ?? randomUUID();
    this.database.prepare(`
      INSERT INTO verification_challenges (
        id, user_id, channel, purpose, target_value, normalized_target,
        code_hash, expires_at, max_attempts, request_ip_hash, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      options.userId ?? null,
      options.channel,
      options.purpose,
      options.targetValue,
      options.normalizedTarget,
      options.codeHash,
      options.expiresAt,
      options.maxAttempts ?? 5,
      options.requestIpHash ?? null,
      nowIso(),
    );
    return id;
  }

  getVerificationChallenge(challengeId: string) {
    return this.database.prepare('SELECT * FROM verification_challenges WHERE id = ?')
      .get(challengeId) as VerificationChallengeRow | undefined;
  }

  recordVerificationFailure(challengeId: string) {
    this.database.prepare(`
      UPDATE verification_challenges SET attempts = attempts + 1
      WHERE id = ? AND consumed_at IS NULL
    `).run(challengeId);
    return this.getVerificationChallenge(challengeId);
  }

  consumeVerificationChallenge(challengeId: string) {
    const timestamp = nowIso();
    const result = this.database.prepare(`
      UPDATE verification_challenges SET consumed_at = ?
      WHERE id = ? AND consumed_at IS NULL AND expires_at > ? AND attempts < max_attempts
    `).run(timestamp, challengeId, timestamp);
    return Boolean(result.changes);
  }

  deleteVerificationChallenge(challengeId: string) {
    this.database.prepare('DELETE FROM verification_challenges WHERE id = ?').run(challengeId);
  }

  bindVerifiedIdentity(
    userId: string,
    kind: 'email' | 'phone',
    value: string,
    normalizedValue: string,
  ) {
    const owner = this.findUserByIdentity(kind, normalizedValue);
    if (owner && owner.id !== userId) {
      throw new BusinessRuleError('This email address or phone number belongs to another account. Contact support to merge accounts safely.');
    }
    if (owner?.id === userId) return this.getPublicUser(userId);
    const timestamp = nowIso();
    this.insertIdentity(userId, kind, value, normalizedValue, timestamp, false);
    if (kind === 'email') {
      const legacy = this.database.prepare('SELECT email FROM users WHERE id = ?').get(userId) as { email: string } | undefined;
      if (legacy?.email.endsWith('@identity.invalid')) {
        this.database.prepare('UPDATE users SET email = ?, updated_at = ? WHERE id = ?')
          .run(normalizedValue, timestamp, userId);
      }
    }
    audit(this.database, userId, 'user.identity.bound', 'user', userId, { kind });
    return this.getPublicUser(userId);
  }

  listAuthEvents(limit = 200) {
    const safeLimit = Math.max(1, Math.min(500, Math.trunc(limit)));
    return this.database.prepare(`
      SELECT e.id, e.user_id, e.event_type, e.result, e.identifier_masked,
             e.ip_hash, e.user_agent, e.metadata_json, e.created_at,
             COALESCE(
               (SELECT i.value FROM user_identities i
                WHERE i.user_id = e.user_id AND i.kind = 'email' AND i.verified_at IS NOT NULL
                ORDER BY i.is_primary DESC, i.created_at LIMIT 1),
               CASE WHEN u.email NOT LIKE '%@identity.invalid' THEN u.email END
             ) AS user_email,
             (SELECT i.value FROM user_identities i
              WHERE i.user_id = e.user_id AND i.kind = 'phone' AND i.verified_at IS NOT NULL
              ORDER BY i.is_primary DESC, i.created_at LIMIT 1) AS user_phone
      FROM auth_events e
      LEFT JOIN users u ON u.id = e.user_id
      ORDER BY e.created_at DESC LIMIT ?
    `).all(safeLimit);
  }

  listProducts(includeInactive = false) {
    const rows = this.database.prepare(`
      SELECT * FROM products ${includeInactive ? '' : 'WHERE active = 1'} ORDER BY sort_order, price_cents
    `).all() as unknown as ProductRow[];
    return rows.map(productDto);
  }

  listProductAudit(limit = 30) {
    const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
    const rows = this.database.prepare(`
      SELECT a.id, a.target_id AS product_id, a.metadata_json, a.created_at,
             COALESCE(p.name, a.target_id) AS product_name,
             COALESCE(
               (SELECT i.value FROM user_identities i
                WHERE i.user_id = u.id AND i.kind = 'email' AND i.verified_at IS NOT NULL
                ORDER BY i.is_primary DESC, i.created_at LIMIT 1),
               CASE WHEN u.email NOT LIKE '%@identity.invalid' THEN u.email END
             ) AS actor_email
      FROM audit_logs a
      LEFT JOIN users u ON u.id = a.actor_user_id
      LEFT JOIN products p ON p.id = a.target_id
      WHERE a.action = 'product.updated' AND a.target_type = 'product'
      ORDER BY a.created_at DESC
      LIMIT ?
    `).all(safeLimit) as unknown as Array<{
      id: string;
      product_id: string;
      product_name: string;
      actor_email: string | null;
      metadata_json: string;
      created_at: string;
    }>;
    return rows.map(({ metadata_json: metadataJson, ...row }) => {
      try {
        const metadata = JSON.parse(metadataJson) as {
          before?: ReturnType<typeof productDto>;
          after?: ReturnType<typeof productDto>;
        } & Partial<ReturnType<typeof productDto>>;
        return {
          ...row,
          before: metadata.before ?? null,
          after: metadata.after ?? (typeof metadata.priceCents === 'number' ? metadata : null),
        };
      } catch {
        return { ...row, before: null, after: null };
      }
    });
  }

  createOrder(
    userId: string,
    productId: string,
    customerNote = '',
    checkoutChannel: 'wechat-native' | 'manual-transfer' = 'manual-transfer',
  ) {
    this.expirePendingOrders();
    const product = this.database.prepare('SELECT * FROM products WHERE id = ? AND active = 1')
      .get(productId) as ProductRow | undefined;
    if (!product) throw new BusinessRuleError('该商品不存在或已经下架。');
    if (product.kind === 'membership' && product.membership_days === 0) {
      const permanentAccess = this.database.prepare(`
        SELECT 1 FROM user_entitlements
        WHERE user_id = ? AND operations_access = 1 AND expires_at IS NULL
      `).get(userId);
      if (permanentAccess) throw new BusinessRuleError('永久版已经开通，无需重复购买。');
      const pendingOrder = this.database.prepare(`
        SELECT 1 FROM orders o
        WHERE o.user_id = ? AND o.product_kind_snapshot = 'membership'
          AND o.membership_days_snapshot = 0
          AND o.payment_status = 'pending'
        LIMIT 1
      `).get(userId);
      if (pendingOrder) throw new BusinessRuleError('已有待支付的永久版订单，请先完成或取消该订单。');
    }
    const timestamp = nowIso();
    const paymentExpiresAt = new Date(Date.now() + PAYMENT_WINDOW_MS).toISOString();
    const id = randomUUID();
    const orderNo = `ORD-${timestamp.slice(0, 10).replaceAll('-', '')}-${randomUUID().slice(0, 8).toUpperCase()}`;
    const grantedAiPoints = product.granted_ai_points ?? product.granted_compute_credits;
    const entitlementSnapshot = JSON.stringify({
      operationsAccess: product.kind === 'membership',
      lifetime: product.kind === 'membership' && product.membership_days === 0,
      membershipDays: product.membership_days,
      grantedAiPoints,
    });
    this.database.prepare(`
      INSERT INTO orders (
        id, order_no, user_id, product_id, amount_cents,
        product_name_snapshot, product_kind_snapshot, membership_days_snapshot,
        granted_skill_tasks_snapshot, granted_compute_credits_snapshot,
        granted_ai_points_snapshot, entitlement_snapshot_json, refund_policy_version, checkout_channel,
        payment_status, fulfillment_status, customer_note, payment_expires_at,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'points-v1', ?, 'pending', 'pending', ?, ?, ?, ?)
    `).run(
      id,
      orderNo,
      userId,
      product.id,
      product.price_cents,
      product.name,
      product.kind,
      product.membership_days,
      product.granted_skill_tasks,
      product.granted_compute_credits,
      grantedAiPoints,
      entitlementSnapshot,
      checkoutChannel,
      customerNote.slice(0, 240),
      paymentExpiresAt,
      timestamp,
      timestamp,
    );
    audit(this.database, userId, 'order.created', 'order', id, {
      orderNo,
      productId,
      amountCents: product.price_cents,
      productName: product.name,
      productKind: product.kind,
      membershipDays: product.membership_days,
      grantedAiPoints,
      refundPolicyVersion: 'points-v1',
      checkoutChannel,
    });
    return this.getOrder(id);
  }

  getOrder(orderId: string) {
    return this.database.prepare(`
      SELECT o.*, o.product_name_snapshot AS product_name,
             o.product_kind_snapshot AS product_kind,
             replacement.id AS replacement_order_id,
             replacement.order_no AS replacement_order_no,
             r.out_refund_no AS refund_no,
             r.status AS refund_status
      FROM orders o
      LEFT JOIN orders replacement ON replacement.replaces_order_id = o.id
      LEFT JOIN refunds r ON r.order_id = o.id
      WHERE o.id = ?
    `).get(orderId);
  }

  listOrders(userId?: string, orderNo = '') {
    this.expirePendingOrders();
    const normalizedOrderNo = orderNo.trim().slice(0, 80);
    const rows = userId
      ? this.database.prepare(`
          SELECT o.*, o.product_name_snapshot AS product_name,
                 o.product_kind_snapshot AS product_kind,
                 replacement.id AS replacement_order_id,
                 replacement.order_no AS replacement_order_no,
                 r.out_refund_no AS refund_no,
                 r.status AS refund_status,
                 COALESCE(
                   (SELECT i.value FROM user_identities i
                    WHERE i.user_id = u.id AND i.kind = 'email' AND i.verified_at IS NOT NULL
                    ORDER BY i.is_primary DESC, i.created_at LIMIT 1),
                   (SELECT i.value FROM user_identities i
                    WHERE i.user_id = u.id AND i.kind = 'phone' AND i.verified_at IS NOT NULL
                    ORDER BY i.is_primary DESC, i.created_at LIMIT 1),
                   CASE WHEN u.email NOT LIKE '%@identity.invalid' THEN u.email END
                 ) AS user_email
          FROM orders o
          JOIN users u ON u.id = o.user_id
          LEFT JOIN orders replacement ON replacement.replaces_order_id = o.id
          LEFT JOIN refunds r ON r.order_id = o.id
          WHERE o.user_id = ? ORDER BY o.created_at DESC
        `).all(userId)
      : this.database.prepare(`
          SELECT o.*, o.product_name_snapshot AS product_name,
                 o.product_kind_snapshot AS product_kind,
                 replacement.id AS replacement_order_id,
                 replacement.order_no AS replacement_order_no,
                 r.out_refund_no AS refund_no,
                 r.status AS refund_status,
                 COALESCE(
                   (SELECT i.value FROM user_identities i
                    WHERE i.user_id = u.id AND i.kind = 'email' AND i.verified_at IS NOT NULL
                    ORDER BY i.is_primary DESC, i.created_at LIMIT 1),
                   (SELECT i.value FROM user_identities i
                    WHERE i.user_id = u.id AND i.kind = 'phone' AND i.verified_at IS NOT NULL
                    ORDER BY i.is_primary DESC, i.created_at LIMIT 1),
                   CASE WHEN u.email NOT LIKE '%@identity.invalid' THEN u.email END
                 ) AS user_email
          FROM orders o
          JOIN users u ON u.id = o.user_id
          LEFT JOIN orders replacement ON replacement.replaces_order_id = o.id
          LEFT JOIN refunds r ON r.order_id = o.id
           WHERE (? = '' OR o.order_no = ?)
           ORDER BY CASE WHEN o.payment_status = 'pending' THEN 0 ELSE 1 END, o.created_at DESC
         `).all(normalizedOrderNo, normalizedOrderNo);
    return rows;
  }

  expirePendingOrders() {
    const timestamp = nowIso();
    const rows = this.database.prepare(`
      SELECT id FROM orders
      WHERE payment_status = 'pending' AND checkout_channel = 'manual-transfer' AND (
        (payment_expires_at IS NOT NULL AND payment_expires_at <= ?)
        OR (payment_expires_at IS NULL AND created_at <= ?)
      )
    `).all(timestamp, new Date(Date.now() - PAYMENT_WINDOW_MS).toISOString()) as unknown as Array<{ id: string }>;
    for (const row of rows) {
      this.database.prepare(`UPDATE orders SET payment_status = 'cancelled', admin_note = ?, updated_at = ? WHERE id = ? AND payment_status = 'pending'`)
        .run('订单超过支付有效期，系统自动关闭。', timestamp, row.id);
      audit(this.database, null, 'order.expired', 'order', row.id);
    }
    return rows.length;
  }

  listExpiredWechatOrders(limit = 50) {
    const safeLimit = Math.max(1, Math.min(200, Math.trunc(limit)));
    return this.database.prepare(`
      SELECT o.*, o.product_name_snapshot AS product_name
      FROM orders o
      WHERE o.payment_status = 'pending'
        AND o.checkout_channel = 'wechat-native'
        AND o.payment_expires_at IS NOT NULL
        AND o.payment_expires_at <= ?
      ORDER BY o.payment_expires_at
      LIMIT ?
    `).all(nowIso(), safeLimit);
  }

  createManualReplacementOrder(userId: string, originalOrderId: string) {
    this.database.exec('BEGIN IMMEDIATE');
    try {
      const existing = this.database.prepare(`
        SELECT id FROM orders WHERE replaces_order_id = ?
      `).get(originalOrderId) as { id: string } | undefined;
      if (existing) {
        const result = this.getOrder(existing.id);
        this.database.exec('COMMIT');
        return result;
      }
      const original = this.database.prepare('SELECT * FROM orders WHERE id = ? AND user_id = ?')
        .get(originalOrderId, userId) as Record<string, unknown> | undefined;
      if (!original) throw new BusinessRuleError('订单不存在。');
      if (original.checkout_channel !== 'wechat-native') throw new BusinessRuleError('只有微信自动支付订单可以转为人工付款。');
      if (original.payment_status !== 'pending' && original.payment_status !== 'cancelled') {
        throw new BusinessRuleError('该订单当前状态不能切换付款方式。');
      }
      const timestamp = nowIso();
      const replacementId = randomUUID();
      const replacementOrderNo = `ORD-${timestamp.slice(0, 10).replaceAll('-', '')}-${randomUUID().slice(0, 8).toUpperCase()}`;
      const paymentExpiresAt = new Date(Date.now() + PAYMENT_WINDOW_MS).toISOString();
      this.database.prepare(`
        UPDATE orders SET payment_status = 'cancelled', admin_note = ?, updated_at = ?
        WHERE id = ? AND payment_status = 'pending'
      `).run(`微信订单已关闭，已改用人工付款，新订单：${replacementOrderNo}`, timestamp, originalOrderId);
      this.database.prepare(`
        INSERT INTO orders (
          id, order_no, user_id, product_id, amount_cents,
          product_name_snapshot, product_kind_snapshot, membership_days_snapshot,
          granted_skill_tasks_snapshot, granted_compute_credits_snapshot,
          granted_ai_points_snapshot, entitlement_snapshot_json, refund_policy_version,
          checkout_channel, replaces_order_id, payment_status, fulfillment_status,
          customer_note, payment_expires_at, created_at, updated_at
        ) SELECT ?, ?, user_id, product_id, amount_cents,
          product_name_snapshot, product_kind_snapshot, membership_days_snapshot,
          granted_skill_tasks_snapshot, granted_compute_credits_snapshot,
          granted_ai_points_snapshot, entitlement_snapshot_json, refund_policy_version,
          'manual-transfer', id, 'pending', 'pending', customer_note, ?, ?, ?
        FROM orders WHERE id = ?
      `).run(
        replacementId,
        replacementOrderNo,
        paymentExpiresAt,
        timestamp,
        timestamp,
        originalOrderId,
      );
      audit(this.database, userId, 'order.payment-channel-switched', 'order', originalOrderId, {
        replacementOrderId: replacementId,
        replacementOrderNo,
        from: 'wechat-native',
        to: 'manual-transfer',
      });
      audit(this.database, userId, 'order.created', 'order', replacementId, {
        orderNo: replacementOrderNo,
        replacesOrderId: originalOrderId,
        checkoutChannel: 'manual-transfer',
      });
      const result = this.getOrder(replacementId);
      this.database.exec('COMMIT');
      return result;
    } catch (error) {
      this.database.exec('ROLLBACK');
      throw error;
    }
  }

  accountSummary(userId: string) {
    const user = this.database.prepare('SELECT * FROM users WHERE id = ?').get(userId) as UserRow | undefined;
    if (!user) throw new BusinessRuleError('用户不存在。');
    ensureWallet(this.database, userId);
    const wallet = this.database.prepare('SELECT * FROM wallets WHERE user_id = ?').get(userId);
    const entitlement = this.database.prepare(`
      SELECT e.operations_access, e.expires_at, e.updated_at,
             COALESCE(o.product_id, s.plan_id) AS plan_id,
             COALESCE(NULLIF(o.product_name_snapshot, ''), p.name, legacy_plan.name, '运营 Skill Pro') AS plan_name,
             COALESCE(o.paid_at, o.fulfilled_at, o.created_at, s.starts_at, e.updated_at) AS starts_at,
             COALESCE(s.skill_task_balance, 0) AS skill_task_balance
      FROM user_entitlements e
      LEFT JOIN orders o ON o.id = e.source_order_id
      LEFT JOIN products p ON p.id = o.product_id
      LEFT JOIN subscriptions s ON s.user_id = e.user_id
      LEFT JOIN products legacy_plan ON legacy_plan.id = s.plan_id
      WHERE e.user_id = ?
    `).get(userId) as {
      operations_access: number;
      expires_at: string | null;
      updated_at: string;
      plan_id: string | null;
      plan_name: string;
      starts_at: string;
      skill_task_balance: number;
    } | undefined;
    const transactions = this.database.prepare(`
      SELECT * FROM wallet_transactions WHERE user_id = ? ORDER BY created_at DESC LIMIT 50
    `).all(userId);
    return {
      user: this.publicUser(user),
      membership: entitlement
        ? {
            planId: entitlement.plan_id ?? 'ops-pro-monthly',
            planName: entitlement.plan_name,
            startsAt: entitlement.starts_at,
            expiresAt: entitlement.expires_at,
            lifetime: entitlement.expires_at === null,
            active: Boolean(entitlement.operations_access)
              && (entitlement.expires_at === null || Date.parse(entitlement.expires_at) > Date.now()),
            skillTaskBalance: entitlement.skill_task_balance,
          }
        : null,
      wallet,
      orders: this.listOrders(userId),
      transactions,
      notifications: this.listNotifications(userId),
    };
  }

  requirePasswordHash(userId: string) {
    const row = this.database.prepare('SELECT password_hash FROM users WHERE id = ?').get(userId) as { password_hash: string } | undefined;
    if (!row) throw new BusinessRuleError('用户不存在。');
    return row.password_hash;
  }

  changePassword(userId: string, password: string) {
    if (password.length < 8) throw new BusinessRuleError('密码至少需要 8 位。');
    const timestamp = nowIso();
    this.database.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?')
      .run(hashPassword(password), timestamp, userId);
    this.database.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
    audit(this.database, userId, 'user.password.changed', 'user', userId);
  }

  pruneExpiredOperationalData(timestamp = nowIso()) {
    const verificationCutoff = new Date(Date.parse(timestamp) - 24 * 60 * 60_000).toISOString();
    const authEventCutoff = new Date(Date.parse(timestamp) - 180 * 24 * 60 * 60_000).toISOString();
    const notificationCutoff = new Date(Date.parse(timestamp) - 90 * 24 * 60 * 60_000).toISOString();
    const auditCutoff = new Date(Date.parse(timestamp) - 365 * 24 * 60 * 60_000).toISOString();
    return {
      sessions: this.database.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(timestamp).changes,
      verificationChallenges: this.database.prepare(`
        DELETE FROM verification_challenges
        WHERE expires_at <= ? AND created_at <= ?
      `).run(timestamp, verificationCutoff).changes,
      authEvents: this.database.prepare('DELETE FROM auth_events WHERE created_at < ?')
        .run(authEventCutoff).changes,
      readNotifications: this.database.prepare(`
        DELETE FROM notifications WHERE read_at IS NOT NULL AND created_at < ?
      `).run(notificationCutoff).changes,
      auditLogs: this.database.prepare('DELETE FROM audit_logs WHERE created_at < ?')
        .run(auditCutoff).changes,
    };
  }

  setUserStatus(userId: string, status: 'active' | 'frozen', adminId: string) {
    const result = this.database.prepare('UPDATE users SET status = ?, updated_at = ? WHERE id = ? AND role = \'customer\'')
      .run(status, nowIso(), userId);
    if (!result.changes) throw new BusinessRuleError('客户用户不存在。');
    audit(this.database, adminId, `user.${status}`, 'user', userId);
    return this.database.prepare('SELECT id, email, role, status, created_at FROM users WHERE id = ?').get(userId);
  }

  createNotification(userId: string, type: string, title: string, message: string) {
    this.database.prepare(`
      INSERT INTO notifications (id, user_id, type, title, message, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(randomUUID(), userId, type, title, message.slice(0, 500), nowIso());
  }

  listNotifications(userId: string) {
    return this.database.prepare(`
      SELECT id, type, title, message, read_at, created_at
      FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50
    `).all(userId);
  }

  markNotificationRead(userId: string, notificationId: string) {
    this.database.prepare('UPDATE notifications SET read_at = ? WHERE id = ? AND user_id = ?')
      .run(nowIso(), notificationId, userId);
  }

  consumeSkillTasks(
    userId: string,
    amount: number,
    taskType: string,
    referenceKey: string,
  ) {
    if (!Number.isInteger(amount) || amount <= 0 || amount > 100) {
      throw new BusinessRuleError('Skill task amount must be an integer from 1 to 100.');
    }
    if (!taskType.trim() || !referenceKey.trim()) {
      throw new BusinessRuleError('Skill task type and reference key are required.');
    }
    this.database.exec('BEGIN IMMEDIATE');
    try {
      const existing = this.database.prepare(`
        SELECT amount, balance_after FROM skill_transactions WHERE reference_key = ?
      `).get(referenceKey) as { amount: number; balance_after: number } | undefined;
      if (existing) {
        this.database.exec('COMMIT');
        return { accepted: true, balance: existing.balance_after, idempotent: true };
      }

      const user = this.database.prepare('SELECT role FROM users WHERE id = ?')
        .get(userId) as { role: UserRole } | undefined;
      if (user?.role === 'admin') {
        this.database.exec('COMMIT');
        return { accepted: true, balance: null, unlimited: true };
      }

      const subscription = this.database.prepare(`
        SELECT COALESCE(s.skill_task_balance, 0) AS skill_task_balance,
               e.operations_access, e.expires_at
        FROM user_entitlements e
        LEFT JOIN subscriptions s ON s.user_id = e.user_id
        WHERE e.user_id = ?
      `).get(userId) as {
        skill_task_balance: number;
        operations_access: number;
        expires_at: string | null;
      } | undefined;
      if (!subscription?.operations_access
        || (subscription.expires_at !== null && Date.parse(subscription.expires_at) <= Date.now())) {
        throw new BusinessRuleError('An active Operations Skill Pro membership is required.');
      }
      if (subscription.skill_task_balance < amount) {
        throw new BusinessRuleError('Skill task balance is insufficient.');
      }
      const balance = subscription.skill_task_balance - amount;
      const timestamp = nowIso();
      this.database.prepare(`
        UPDATE subscriptions SET skill_task_balance = ?, updated_at = ? WHERE user_id = ?
      `).run(balance, timestamp, userId);
      this.database.prepare(`
        INSERT INTO skill_transactions (
          id, user_id, task_type, amount, balance_after, reference_key, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(
        randomUUID(),
        userId,
        taskType.trim().slice(0, 80),
        amount,
        balance,
        referenceKey.trim().slice(0, 160),
        timestamp,
      );
      audit(this.database, userId, 'skill.consumed', 'user', userId, {
        amount,
        taskType,
        referenceKey,
        balance,
      });
      this.database.exec('COMMIT');
      return { accepted: true, balance, idempotent: false };
    } catch (error) {
      this.database.exec('ROLLBACK');
      throw error;
    }
  }

  adminDashboard() {
    const counts = this.database.prepare(`
      SELECT
        (SELECT COUNT(*) FROM users WHERE role = 'customer') AS customers,
        (SELECT COUNT(*) FROM orders WHERE payment_status = 'pending') AS pending_orders,
        (SELECT COUNT(*) FROM user_entitlements e
          JOIN users u ON u.id = e.user_id
          WHERE u.role = 'customer' AND e.operations_access = 1
            AND (e.expires_at IS NULL OR e.expires_at > ?)) AS active_members,
        (SELECT COALESCE(SUM(amount_cents), 0) FROM orders WHERE payment_status = 'paid') AS paid_revenue_cents
    `).get(nowIso());
    const recentAudit = this.database.prepare(`
      SELECT a.*,
             COALESCE(
               (SELECT i.value FROM user_identities i
                WHERE i.user_id = u.id AND i.kind = 'email' AND i.verified_at IS NOT NULL
                ORDER BY i.is_primary DESC, i.created_at LIMIT 1),
               CASE WHEN u.email NOT LIKE '%@identity.invalid' THEN u.email END
             ) AS actor_email
      FROM audit_logs a
      LEFT JOIN users u ON u.id = a.actor_user_id ORDER BY a.created_at DESC LIMIT 20
    `).all();
    return { counts, recentAudit };
  }

  listUsers() {
    return this.database.prepare(`
      SELECT u.id,
             COALESCE(
               (SELECT i.value FROM user_identities i
                WHERE i.user_id = u.id AND i.kind = 'email' AND i.verified_at IS NOT NULL
                ORDER BY i.is_primary DESC, i.created_at LIMIT 1),
               CASE WHEN u.email NOT LIKE '%@identity.invalid' THEN u.email END
             ) AS email,
             (SELECT i.value FROM user_identities i
              WHERE i.user_id = u.id AND i.kind = 'phone' AND i.verified_at IS NOT NULL
              ORDER BY i.is_primary DESC, i.created_at LIMIT 1) AS phone,
             (SELECT GROUP_CONCAT(DISTINCT i.kind) FROM user_identities i
              WHERE i.user_id = u.id AND i.verified_at IS NOT NULL) AS login_methods,
             u.role, u.status, u.last_login_at, u.created_at,
             COALESCE(w.balance, 0) AS wallet_balance,
             e.operations_access,
             e.expires_at AS membership_expires_at,
             CASE WHEN e.operations_access = 1 AND e.expires_at IS NULL THEN 1 ELSE 0 END AS lifetime_access,
             COALESCE(s.skill_task_balance, 0) AS skill_task_balance
      FROM users u
      LEFT JOIN wallets w ON w.user_id = u.id
      LEFT JOIN subscriptions s ON s.user_id = u.id
      LEFT JOIN user_entitlements e ON e.user_id = u.id
      WHERE u.role = 'customer'
      ORDER BY u.created_at DESC
    `).all();
  }

  confirmOrder(orderId: string, adminId: string, adminNote = '') {
    this.database.exec('BEGIN IMMEDIATE');
    try {
      const order = this.database.prepare(`
        SELECT o.*, o.product_kind_snapshot AS kind,
               o.membership_days_snapshot AS membership_days,
               o.granted_skill_tasks_snapshot AS granted_skill_tasks,
               o.granted_compute_credits_snapshot AS granted_compute_credits,
               o.product_name_snapshot AS product_name
        FROM orders o WHERE o.id = ?
      `).get(orderId) as OrderFulfillmentRow | undefined;
      if (!order) throw new BusinessRuleError('订单不存在。');
      if (order.payment_status === 'cancelled' || order.payment_status === 'refunded') {
        throw new BusinessRuleError('已取消或已退款的订单不能确认到账。');
      }
      if (order.payment_status === 'paid' && order.fulfillment_status === 'success') {
        this.database.exec('COMMIT');
        return this.getOrder(orderId);
      }

      const timestamp = nowIso();
      if (order.kind === 'membership') {
        const existing = this.database.prepare('SELECT * FROM subscriptions WHERE user_id = ?')
          .get(order.user_id) as SubscriptionRow | undefined;
        const currentExpiry = existing ? Date.parse(existing.expires_at) : 0;
        const base = Math.max(Date.now(), Number.isFinite(currentExpiry) ? currentExpiry : 0);
        const startsAt = existing && currentExpiry > Date.now() ? existing.starts_at : timestamp;
        const expiresAt = addDays(base, order.membership_days);
        const nextTasks = (existing?.skill_task_balance ?? 0) + order.granted_skill_tasks;
        this.database.prepare(`
          INSERT INTO subscriptions (user_id, plan_id, starts_at, expires_at, skill_task_balance, updated_at)
          VALUES (?, ?, ?, ?, ?, ?)
          ON CONFLICT(user_id) DO UPDATE SET
            plan_id = excluded.plan_id,
            starts_at = excluded.starts_at,
            expires_at = excluded.expires_at,
            skill_task_balance = excluded.skill_task_balance,
            updated_at = excluded.updated_at
        `).run(order.user_id, order.product_id, startsAt, expiresAt, nextTasks, timestamp);
      }

      if (order.granted_compute_credits > 0) {
        grantWalletCredits(this.database, {
          userId: order.user_id,
          credits: order.granted_compute_credits,
          kind: order.kind === 'membership' ? 'trial' : 'topup',
          referenceKey: `order:${order.id}:compute`,
          note: `${order.product_name} 到账`,
          orderId: order.id,
        });
      }

      this.database.prepare(`
        UPDATE orders SET payment_status = 'paid', fulfillment_status = 'success',
          admin_note = ?, confirmed_by = ?, paid_at = COALESCE(paid_at, ?),
          fulfilled_at = ?, updated_at = ? WHERE id = ?
      `).run(adminNote.slice(0, 240), adminId, timestamp, timestamp, timestamp, order.id);
      audit(this.database, adminId, 'order.confirmed', 'order', order.id, {
        orderNo: order.order_no,
        productId: order.product_id,
        userId: order.user_id,
      });
      this.database.exec('COMMIT');
      return this.getOrder(orderId);
    } catch (error) {
      this.database.exec('ROLLBACK');
      throw error;
    }
  }

  cancelOrder(orderId: string, adminId: string, note = '') {
    const timestamp = nowIso();
    const result = this.database.prepare(`
      UPDATE orders SET payment_status = 'cancelled', admin_note = ?, updated_at = ?
      WHERE id = ? AND payment_status = 'pending'
    `).run(note.slice(0, 240), timestamp, orderId);
    if (!result.changes) throw new BusinessRuleError('只有待支付订单可以取消。');
    audit(this.database, adminId, 'order.cancelled', 'order', orderId, { note });
    return this.getOrder(orderId);
  }

  adjustWallet(userId: string, amount: number, reason: string, adminId: string) {
    if (!Number.isInteger(amount) || amount === 0) throw new BusinessRuleError('调整数量必须是非零整数。');
    if (reason.trim().length < 2) throw new BusinessRuleError('请填写调账原因。');
    this.database.exec('BEGIN IMMEDIATE');
    try {
      grantWalletCredits(this.database, {
        userId,
        credits: amount,
        kind: 'adjustment',
        referenceKey: `adjustment:${randomUUID()}`,
        note: reason.trim().slice(0, 240),
      });
      audit(this.database, adminId, 'wallet.adjusted', 'user', userId, { amount, reason });
      this.database.exec('COMMIT');
      return this.accountSummary(userId);
    } catch (error) {
      this.database.exec('ROLLBACK');
      throw error;
    }
  }

  updateProduct(
    productId: string,
    patch: Partial<{
      name: string;
      description: string;
      priceCents: number;
      grantedAiPoints: number;
      active: boolean;
    }>,
    adminId: string,
  ) {
    const current = this.database.prepare('SELECT * FROM products WHERE id = ?').get(productId) as ProductRow | undefined;
    if (!current) throw new BusinessRuleError('商品不存在。');
    const next = {
      name: patch.name?.trim() || current.name,
      description: patch.description?.trim() || current.description,
      priceCents: patch.priceCents ?? current.price_cents,
      membershipDays: current.kind === 'membership' ? 0 : current.membership_days,
      grantedSkillTasks: current.granted_skill_tasks,
      grantedComputeCredits: current.granted_compute_credits,
      grantedAiPoints: patch.grantedAiPoints ?? current.granted_ai_points ?? current.granted_compute_credits,
      active: patch.active ?? Boolean(current.active),
    };
    for (const value of [next.priceCents, next.membershipDays, next.grantedSkillTasks, next.grantedComputeCredits, next.grantedAiPoints]) {
      if (!Number.isInteger(value) || value < 0) throw new BusinessRuleError('商品数值必须是非负整数。');
    }
    if (!next.name || !next.description) throw new BusinessRuleError('商品名称和说明不能为空。');
    if (next.priceCents <= 0) throw new BusinessRuleError('商品价格必须大于 0 元。');
    if (current.kind === 'compute' && next.grantedAiPoints <= 0) {
      throw new BusinessRuleError('积分充值包的到账积分必须大于 0。');
    }
    if (current.kind === 'membership' && next.active) {
      const anotherActiveMembership = this.database.prepare(`
        SELECT id FROM products WHERE kind = 'membership' AND active = 1 AND id <> ? LIMIT 1
      `).get(productId);
      if (anotherActiveMembership) throw new BusinessRuleError('只能同时上架一个永久版商品，请先下架现有永久版。');
    }
    const before = productDto(current);
    const timestamp = nowIso();
    this.database.prepare(`
      UPDATE products SET name = ?, description = ?, price_cents = ?, membership_days = ?,
        granted_skill_tasks = ?, granted_compute_credits = ?, granted_ai_points = ?,
        active = ?, updated_at = ? WHERE id = ?
    `).run(
      next.name,
      next.description,
      next.priceCents,
      next.membershipDays,
      next.grantedSkillTasks,
      next.grantedComputeCredits,
      next.grantedAiPoints,
      next.active ? 1 : 0,
      timestamp,
      productId,
    );
    const updated = this.database.prepare('SELECT * FROM products WHERE id = ?').get(productId) as unknown as ProductRow;
    const after = productDto(updated);
    audit(this.database, adminId, 'product.updated', 'product', productId, { before, after });
    return after;
  }
}
