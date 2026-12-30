import crypto from 'crypto';
import {
  assertStoreId,
  dbColumns,
  fromDatabaseRow,
  supabaseRequest,
  supabaseRpc,
  toDatabaseRow,
} from './supabase.ts';

export interface TenantUser {
  id: string;
  storeId: string;
  accountId: string;
  name: string;
  email: string;
  password?: string;
  recoveryPin?: string;
  role: 'ADMINISTRADOR' | 'OPERADOR';
  active: boolean;
  emailVerified: boolean;
  createdAt?: string;
}

export interface TenantSnapshot {
  config: Record<string, any>;
  products: Record<string, any>[];
  categories: Record<string, any>[];
  suppliers: Record<string, any>[];
  movements: Record<string, any>[];
  auditLogs: Record<string, any>[];
  users: TenantUser[];
}

const maps: Record<string, Record<string, string>> = {
  config: { ...dbColumns.storeConfig },
  user: { ...dbColumns.appUser },
  product: { ...dbColumns.product },
  movement: { ...dbColumns.movement },
  audit: { ...dbColumns.auditLog },
  challenge: { ...dbColumns.authChallenge },
};
const filter = (value: string) => `eq.${value}`;

export function normalizeUser(row: Record<string, any>): TenantUser {
  const user = fromDatabaseRow<TenantUser & Record<string, unknown>>(row, maps.user);
  return {
    ...user,
    storeId: String(user.storeId || row.store_id || ''),
    accountId: String(user.accountId || row.account_id || ''),
    email: String(user.email || '').toLowerCase(),
    emailVerified: user.emailVerified !== false,
    active: user.active !== false,
  };
}

export async function findUserByEmail(email: string): Promise<TenantUser | null> {
  const rows = await supabaseRequest<Record<string, any>[]>('app_users', {
    query: { select: '*', email: filter(email.trim().toLowerCase()), limit: '2' },
  });
  if (rows.length > 1) throw new Error('Foram encontrados utilizadores duplicados para este email.');
  return rows[0] ? normalizeUser(rows[0]) : null;
}

export async function findUserById(storeId: string, userId: string): Promise<TenantUser | null> {
  assertStoreId(storeId);
  const rows = await supabaseRequest<Record<string, any>[]>('app_users', {
    query: { select: '*', store_id: filter(storeId), id: filter(userId), limit: '1' },
  });
  return rows[0] ? normalizeUser(rows[0]) : null;
}

export async function countUsers(): Promise<number> {
  const rows = await supabaseRequest<{ id: string }[]>('app_users', {
    query: { select: 'id' },
  });
  return rows.length;
}

export async function getStoreConfig(storeId: string): Promise<Record<string, any> | null> {
  assertStoreId(storeId);
  const rows = await supabaseRequest<Record<string, any>[]>('store_config', {
    query: { select: '*', store_id: filter(storeId), limit: '1' },
  });
  return rows[0] ? fromDatabaseRow(rows[0], maps.config) : null;
}

export async function registerStoreAdmin(input: {
  storeId: string;
  storeName: string;
  storeSlug: string;
  userId: string;
  userName: string;
  email: string;
  passwordHash: string;
  recoveryPinHash: string;
  emailVerified: boolean;
  emailVerificationCodeHash?: string | null;
  emailVerificationExpires?: number | null;
  ownerPhone: string;
  ownerAddress: string;
}): Promise<void> {
  await supabaseRpc('register_store_admin_v2', {
    p_store_id: input.storeId,
    p_store_name: input.storeName,
    p_store_slug: input.storeSlug,
    p_user_id: input.userId,
    p_user_name: input.userName,
    p_email: input.email.trim().toLowerCase(),
    p_password_hash: input.passwordHash,
    p_recovery_pin_hash: input.recoveryPinHash,
    p_email_verified: input.emailVerified,
    p_email_verification_code_hash: input.emailVerificationCodeHash || null,
    p_email_verification_expires: input.emailVerificationExpires ?? null,
    p_owner_phone: input.ownerPhone,
    p_owner_address: input.ownerAddress,
  });
}

export async function updateUser(
  storeId: string,
  userId: string,
  updates: Record<string, unknown>
): Promise<TenantUser> {
  assertStoreId(storeId);
  const body = toDatabaseRow(updates, maps.user);
  const rows = await supabaseRequest<Record<string, any>[]>('app_users', {
    method: 'PATCH',
    query: { store_id: filter(storeId), id: filter(userId), select: '*' },
    body: body as any,
    prefer: 'return=representation',
  });
  if (!rows[0]) throw new Error('Utilizador não encontrado nesta loja.');
  return normalizeUser(rows[0]);
}

export async function createOperator(input: {
  storeId: string;
  accountId: string;
  userId: string;
  name: string;
  email: string;
  passwordHash: string;
  recoveryPinHash?: string | null;
}): Promise<TenantUser> {
  assertStoreId(input.storeId);
  const rows = await supabaseRequest<Record<string, any>[]>('app_users', {
    method: 'POST',
    query: { select: '*' },
    body: {
      id: input.userId,
      store_id: input.storeId,
      account_id: input.accountId,
      name: input.name.trim(),
      email: input.email.trim().toLowerCase(),
      password_hash: input.passwordHash,
      recovery_pin_hash: input.recoveryPinHash || null,
      role: 'OPERADOR',
      active: true,
      email_verified: true,
      email_verification_attempts: 0,
    },
    prefer: 'return=representation',
  });
  if (!rows[0]) throw new Error('Não foi possível criar o operador.');
  return normalizeUser(rows[0]);
}


export async function deleteTenantUser(storeId: string, userId: string): Promise<void> {
  assertStoreId(storeId);
  await supabaseRequest('app_users', {
    method: 'DELETE',
    query: { store_id: filter(storeId), id: filter(userId) },
    prefer: 'return=minimal',
  });
}

export async function createAuthChallenge(input: {
  id: string;
  storeId: string;
  userId: string;
  purpose: 'EMAIL_VERIFICATION' | 'PASSWORD_RECOVERY';
  codeHash: string;
  expiresAt: string;
}): Promise<void> {
  assertStoreId(input.storeId);
  // Consume any previous outstanding challenge of the same purpose first.
  await supabaseRequest('auth_challenges', {
    method: 'PATCH',
    query: {
      store_id: filter(input.storeId),
      user_id: filter(input.userId),
      purpose: filter(input.purpose),
      consumed_at: 'is.null',
    },
    body: { consumed_at: new Date().toISOString() },
    prefer: 'return=minimal',
  });
  await supabaseRequest('auth_challenges', {
    method: 'POST',
    body: {
      id: input.id,
      store_id: input.storeId,
      user_id: input.userId,
      purpose: input.purpose,
      code_hash: input.codeHash,
      expires_at: input.expiresAt,
      attempts: 0,
    },
    prefer: 'return=minimal',
  });
}

export async function getLatestAuthChallenge(
  storeId: string,
  userId: string,
  purpose: 'EMAIL_VERIFICATION' | 'PASSWORD_RECOVERY'
): Promise<Record<string, any> | null> {
  assertStoreId(storeId);
  const rows = await supabaseRequest<Record<string, any>[]>('auth_challenges', {
    query: {
      select: '*',
      store_id: filter(storeId),
      user_id: filter(userId),
      purpose: filter(purpose),
      consumed_at: 'is.null',
      order: 'created_at.desc',
      limit: '1',
    },
  });
  return rows[0] || null;
}

export async function recordChallengeAttempt(
  challenge: Record<string, any>,
  valid: boolean
): Promise<'NOT_FOUND' | 'CONSUMED' | 'EXPIRED' | 'LOCKED' | 'VERIFIED' | 'INVALID'> {
  return supabaseRpc('record_auth_challenge_attempt', {
    p_challenge_id: String(challenge.id),
    p_store_id: String(challenge.store_id),
    p_user_id: String(challenge.user_id),
    p_purpose: String(challenge.purpose),
    p_valid: valid,
  });
}

export async function getTenantSnapshot(storeId: string): Promise<TenantSnapshot> {
  assertStoreId(storeId);
  const scoped = { select: '*', store_id: filter(storeId) };
  const [configs, products, categories, suppliers, movements, auditLogs, users] = await Promise.all([
    supabaseRequest<Record<string, any>[]>('store_config', { query: { ...scoped, limit: '1' } }),
    supabaseRequest<Record<string, any>[]>('products', { query: scoped }),
    supabaseRequest<Record<string, any>[]>('categories', { query: scoped }),
    supabaseRequest<Record<string, any>[]>('suppliers', { query: scoped }),
    supabaseRequest<Record<string, any>[]>('movements', { query: { ...scoped, order: 'date.desc' } }),
    supabaseRequest<Record<string, any>[]>('audit_logs', { query: { ...scoped, order: 'timestamp.desc' } }),
    supabaseRequest<Record<string, any>[]>('app_users', { query: scoped }),
  ]);
  if (!configs[0]) throw new Error('Configuração da loja não encontrada.');
  return {
    config: fromDatabaseRow(configs[0], maps.config),
    products: products.map((row) => fromDatabaseRow(row, maps.product)),
    categories: categories.map((row) => row),
    suppliers: suppliers.map((row) => row),
    movements: movements.map((row) => fromDatabaseRow(row, maps.movement)),
    auditLogs: auditLogs.map((row) => fromDatabaseRow(row, maps.audit)),
    users: users.map(normalizeUser),
  };
}


const tenantTables = new Set(['products', 'categories', 'suppliers', 'movements', 'audit_logs']);
const tableMaps: Record<string, Record<string, string>> = {
  products: maps.product,
  categories: {},
  suppliers: {},
  movements: maps.movement,
  audit_logs: maps.audit,
};

export async function listTenantRows(
  table: 'products' | 'categories' | 'suppliers' | 'movements' | 'audit_logs',
  storeId: string,
  order?: string
): Promise<Record<string, any>[]> {
  assertStoreId(storeId);
  if (!tenantTables.has(table)) throw new Error('Tabela não autorizada para consulta multi-loja.');
  const query: Record<string, string> = { select: '*', store_id: filter(storeId) };
  if (order) query.order = order;
  const rows = await supabaseRequest<Record<string, any>[]>(table, { query });
  return rows.map((row) => fromDatabaseRow(row, tableMaps[table]));
}

export async function insertTenantRow(
  table: 'products' | 'categories' | 'suppliers' | 'audit_logs',
  storeId: string,
  row: Record<string, unknown>
): Promise<Record<string, any>> {
  assertStoreId(storeId);
  if (!tenantTables.has(table)) throw new Error('Tabela não autorizada para inserção multi-loja.');
  const rows = await supabaseRequest<Record<string, any>[]>(table, {
    method: 'POST',
    query: { select: '*' },
    body: { ...toDatabaseRow(row, tableMaps[table]), store_id: storeId } as any,
    prefer: 'return=representation',
  });
  if (!rows[0]) throw new Error('A gravação não devolveu o registo criado.');
  return fromDatabaseRow(rows[0], tableMaps[table]);
}

export async function updateTenantRow(
  table: 'products' | 'categories' | 'suppliers',
  storeId: string,
  id: string,
  updates: Record<string, unknown>
): Promise<Record<string, any>> {
  assertStoreId(storeId);
  if (!tenantTables.has(table)) throw new Error('Tabela não autorizada para atualização multi-loja.');
  const safeUpdates = toDatabaseRow(updates, tableMaps[table]);
  delete safeUpdates.id;
  delete safeUpdates.store_id;
  const rows = await supabaseRequest<Record<string, any>[]>(table, {
    method: 'PATCH',
    query: { store_id: filter(storeId), id: filter(id), select: '*' },
    body: safeUpdates as any,
    prefer: 'return=representation',
  });
  if (!rows[0]) throw new Error('Registo não encontrado nesta loja.');
  return fromDatabaseRow(rows[0], tableMaps[table]);
}

export async function deleteTenantRow(
  table: 'categories' | 'suppliers',
  storeId: string,
  id: string
): Promise<void> {
  assertStoreId(storeId);
  if (!tenantTables.has(table)) throw new Error('Tabela não autorizada para eliminação multi-loja.');
  await supabaseRequest(table, {
    method: 'DELETE',
    query: { store_id: filter(storeId), id: filter(id) },
    prefer: 'return=minimal',
  });
}

export async function updateStoreConfig(
  storeId: string,
  updates: Record<string, unknown>
): Promise<Record<string, any>> {
  assertStoreId(storeId);
  const safeUpdates = toDatabaseRow(updates, maps.config);
  delete safeUpdates.store_id;
  delete safeUpdates.id;
  const rows = await supabaseRequest<Record<string, any>[]>('store_config', {
    method: 'PATCH',
    query: { store_id: filter(storeId), select: '*' },
    body: safeUpdates as any,
    prefer: 'return=representation',
  });
  if (!rows[0]) throw new Error('Configuração da loja não encontrada.');
  return fromDatabaseRow(rows[0], maps.config);
}


export async function applyStockMovement(input: {
  storeId: string;
  productId: string;
  type: 'ENTRADA' | 'SAIDA';
  quantity: number;
  transactionQuantity?: number;
  transactionUnit?: string;
  unitPrice?: number;
  subType: string;
  responsible: string;
  observation: string;
  movementId: string;
  logId: string;
}): Promise<{ product: Record<string, any>; movement: Record<string, any> }> {
  assertStoreId(input.storeId);
  const result = await supabaseRpc<{
    product: Record<string, any>;
    movement: Record<string, any>;
  }>('apply_stock_movement', {
    p_store_id: input.storeId,
    p_product_id: input.productId,
    p_type: input.type,
    p_quantity: input.quantity,
    p_transaction_quantity: input.transactionQuantity ?? input.quantity,
    p_transaction_unit: input.transactionUnit || '',
    p_unit_price: input.unitPrice ?? null,
    p_sub_type: input.subType,
    p_responsible: input.responsible,
    p_observation: input.observation,
    p_movement_id: input.movementId,
    p_log_id: input.logId,
  });
  return {
    product: fromDatabaseRow(result.product, maps.product),
    movement: fromDatabaseRow(result.movement, maps.movement),
  };
}

export async function reverseStockMovement(input: {
  storeId: string;
  movementId: string;
  reversalMovementId: string;
  logId: string;
  responsible: string;
}): Promise<{ product: Record<string, any>; movement: Record<string, any> }> {
  assertStoreId(input.storeId);
  const result = await supabaseRpc<{
    product: Record<string, any>;
    movement: Record<string, any>;
  }>('reverse_stock_movement', {
    p_store_id: input.storeId,
    p_movement_id: input.movementId,
    p_reversal_movement_id: input.reversalMovementId,
    p_log_id: input.logId,
    p_responsible: input.responsible,
  });
  return {
    product: fromDatabaseRow(result.product, maps.product),
    movement: fromDatabaseRow(result.movement, maps.movement),
  };
}

export async function insertAuditLog(
  storeId: string,
  user: string,
  action: string,
  details: string
): Promise<void> {
  assertStoreId(storeId);
  await supabaseRequest('audit_logs', {
    method: 'POST',
    body: {
      id: `log-${crypto.randomUUID()}`,
      store_id: storeId,
      user_name: user,
      action,
      details,
      timestamp: new Date().toISOString(),
    },
    prefer: 'return=minimal',
  });
}


export async function isAuthRateLimited(keyHash: string, scope: 'LOGIN' | 'RECOVERY'): Promise<boolean> {
  return supabaseRpc<boolean>('is_auth_rate_limited', {
    p_key_hash: keyHash,
    p_scope: scope,
  });
}

export async function consumeAuthRateLimit(
  keyHash: string,
  scope: 'LOGIN' | 'RECOVERY' | 'REGISTER_IP' | 'REGISTER_EMAIL',
  maxAttempts: number,
  windowSeconds: number,
  blockSeconds: number
): Promise<boolean> {
  return supabaseRpc<boolean>('consume_auth_rate_limit', {
    p_key_hash: keyHash,
    p_scope: scope,
    p_max_attempts: maxAttempts,
    p_window_seconds: windowSeconds,
    p_block_seconds: blockSeconds,
  });
}

export async function clearAuthRateLimit(keyHash: string, scope: 'LOGIN' | 'RECOVERY'): Promise<void> {
  await supabaseRpc<void>('clear_auth_rate_limit', {
    p_key_hash: keyHash,
    p_scope: scope,
  });
}


export async function findUserByIdGlobal(userId: string): Promise<TenantUser | null> {
  const rows = await supabaseRequest<Record<string, any>[]>('app_users', {
    query: { select: '*', id: filter(userId), limit: '1' },
  });
  return rows[0] ? normalizeUser(rows[0]) : null;
}

export async function hasStoreAccess(accountId: string, userId: string, storeId: string): Promise<boolean> {
  if (!accountId || !userId || !storeId) return false;
  const rows = await supabaseRequest<Record<string, any>[]>('account_store_memberships', {
    query: {
      select: 'id',
      account_id: filter(accountId),
      user_id: filter(userId),
      store_id: filter(storeId),
      active: 'eq.true',
      limit: '1',
    },
  });
  return rows.length === 1;
}

export async function hasStoreAdminAccess(accountId: string, userId: string, storeId: string): Promise<boolean> {
  if (!accountId || !userId || !storeId) return false;
  const rows = await supabaseRequest<Record<string, any>[]>('account_store_memberships', {
    query: {
      select: 'id',
      account_id: filter(accountId),
      user_id: filter(userId),
      store_id: filter(storeId),
      role: 'eq.ADMINISTRADOR',
      active: 'eq.true',
      limit: '1',
    },
  });
  return rows.length === 1;
}

export async function listAccessibleStores(accountId: string, userId: string): Promise<Array<{ id: string; name: string; role: TenantUser['role'] }>> {
  if (!accountId || !userId) return [];
  // One PostgREST relationship query avoids one additional request per store.
  // The inner join also ensures a membership cannot expose a store from another account.
  const memberships = await supabaseRequest<Record<string, any>[]>('account_store_memberships', {
    query: {
      select: 'role,stores!inner(id,name,account_id)',
      account_id: filter(accountId),
      user_id: filter(userId),
      active: 'eq.true',
      'stores.account_id': filter(accountId),
      order: 'created_at.asc',
    },
  });
  return memberships.flatMap((membership) => {
    const store = Array.isArray(membership.stores) ? membership.stores[0] : membership.stores;
    if (!store?.id || !store?.name) return [];
    return [{
      id: String(store.id),
      name: String(store.name),
      role: String(membership.role) as TenantUser['role'],
    }];
  });
}


export async function createAdditionalStore(input: {
  accountId: string;
  storeId: string;
  storeName: string;
  storeSlug: string;
  ownerUserId: string;
}): Promise<{ account_id: string; store_id: string }> {
  return supabaseRpc('create_account_store', {
    p_account_id: input.accountId,
    p_store_id: input.storeId,
    p_store_name: input.storeName,
    p_store_slug: input.storeSlug,
    p_owner_user_id: input.ownerUserId,
  });
}

export interface BillingOverview {
  account: {
    id: string;
    name: string;
    status: 'PENDING_PAYMENT' | 'ACTIVE' | 'SUSPENDED';
    acquisitionFeeKz: number;
    acquisitionPaymentStatus: 'PENDING' | 'PAID' | 'WAIVED';
    monthlyFeeKz: number;
    activatedAt: string | null;
    nextDueAt: string | null;
    graceUntil: string | null;
  };
  paymentInstructions: {
    bankName: string;
    bankAccountNumber: string;
    accountHolder: string;
    expressPhone: string;
  };
  payments: Array<{
    id: string;
    paymentType: 'ACQUISITION' | 'MONTHLY';
    paymentMethod: 'BANK_TRANSFER' | 'MULTICAIXA_EXPRESS';
    amountKz: number;
    periodStart: string | null;
    periodEnd: string | null;
    status: 'PENDING' | 'APPROVED' | 'REJECTED';
    customerNote: string;
    adminNote: string;
    createdAt: string;
    reviewedAt: string | null;
  }>;
}

export async function isAccountOwner(accountId: string, userId: string): Promise<boolean> {
  if (!accountId || !userId) return false;
  const rows = await supabaseRequest<Record<string, any>[]>('customer_accounts', {
    query: {
      select: 'id',
      id: filter(accountId),
      owner_user_id: filter(userId),
      limit: '1',
    },
  });
  return rows.length === 1;
}

export async function getBillingOverview(accountId: string, userId: string): Promise<BillingOverview> {
  if (!accountId || !userId) throw new Error('Conta de cliente inválida.');
  const [accounts, instructions, payments] = await Promise.all([
    supabaseRequest<Record<string, any>[]>('customer_accounts', {
      query: {
        select: 'id,name,owner_user_id,status,acquisition_fee_kz,acquisition_payment_status,monthly_fee_kz,activated_at,next_due_at,grace_until',
        id: filter(accountId),
        limit: '1',
      },
    }),
    supabaseRequest<Record<string, any>[]>('billing_payment_instructions', {
      query: { select: 'bank_name,bank_account_number,account_holder,express_phone', id: 'eq.default', limit: '1' },
    }),
    supabaseRequest<Record<string, any>[]>('billing_payments', {
      query: {
        select: 'id,payment_type,payment_method,amount_kz,period_start,period_end,status,customer_note,admin_note,created_at,reviewed_at',
        account_id: filter(accountId),
        order: 'created_at.desc',
        limit: '100',
      },
    }),
  ]);
  const account = accounts[0];
  const instruction = instructions[0];
  if (!account || String(account.owner_user_id || '') !== userId) throw new Error('A consulta de cobrança está disponível apenas ao responsável pela conta.');
  if (!instruction) throw new Error('As instruções de pagamento ainda não estão configuradas.');
  return {
    account: {
      id: String(account.id),
      name: String(account.name),
      status: account.status,
      acquisitionFeeKz: Number(account.acquisition_fee_kz),
      acquisitionPaymentStatus: account.acquisition_payment_status,
      monthlyFeeKz: Number(account.monthly_fee_kz),
      activatedAt: account.activated_at || null,
      nextDueAt: account.next_due_at || null,
      graceUntil: account.grace_until || null,
    },
    paymentInstructions: {
      bankName: String(instruction.bank_name),
      bankAccountNumber: String(instruction.bank_account_number),
      accountHolder: String(instruction.account_holder),
      expressPhone: String(instruction.express_phone),
    },
    payments: payments.map((payment) => ({
      id: String(payment.id),
      paymentType: payment.payment_type,
      paymentMethod: payment.payment_method,
      amountKz: Number(payment.amount_kz),
      periodStart: payment.period_start || null,
      periodEnd: payment.period_end || null,
      status: payment.status,
      customerNote: String(payment.customer_note || ''),
      adminNote: String(payment.admin_note || ''),
      createdAt: String(payment.created_at),
      reviewedAt: payment.reviewed_at || null,
    })),
  };
}
