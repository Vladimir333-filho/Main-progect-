/**
 * Server-only Supabase REST adapter for Gestão de Estoque Pro.
 *
 * Do not import this module from browser code. It deliberately uses the
 * server-side secret key and never exposes it through an API response.
 */
type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SECRET_KEY =
  process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

export class SupabaseConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SupabaseConfigurationError';
  }
}

export class SupabaseRequestError extends Error {
  status: number;
  details: string;

  constructor(status: number, details: string) {
    super(`Supabase request failed (${status}): ${details}`);
    this.name = 'SupabaseRequestError';
    this.status = status;
    this.details = details;
  }
}

function getConfig() {
  if (!SUPABASE_URL || !/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(SUPABASE_URL)) {
    throw new SupabaseConfigurationError('SUPABASE_URL não está configurada corretamente no servidor.');
  }
  if (!SUPABASE_SECRET_KEY || !SUPABASE_SECRET_KEY.startsWith('sb_secret_') &&
      !SUPABASE_SECRET_KEY.startsWith('eyJ')) {
    throw new SupabaseConfigurationError(
      'Configure SUPABASE_SECRET_KEY (ou SUPABASE_SERVICE_ROLE_KEY legado) apenas no ambiente do servidor.'
    );
  }
  return { url: SUPABASE_URL.replace(/\/$/, ''), key: SUPABASE_SECRET_KEY };
}

export async function supabaseRequest<T>(
  tableOrPath: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    query?: Record<string, string>;
    body?: Json | Json[];
    prefer?: string;
    headers?: Record<string, string>;
  } = {}
): Promise<T> {
  const { url, key } = getConfig();
  const path = tableOrPath.startsWith('/') ? tableOrPath : `/rest/v1/${tableOrPath}`;
  const query = new URLSearchParams(options.query || {});
  const queryString = query.toString();
  const endpoint = `${url}${path}${queryString ? `?${queryString}` : ''}`;

  const response = await fetch(endpoint, {
    method: options.method || 'GET',
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...(options.prefer ? { Prefer: options.prefer } : {}),
      ...(options.headers || {}),
    },
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
    cache: 'no-store',
  });

  const raw = await response.text();
  if (!response.ok) {
    throw new SupabaseRequestError(response.status, raw || response.statusText);
  }
  if (!raw) return undefined as T;
  return JSON.parse(raw) as T;
}




/** Creates a short-lived URL for an object in a private bucket. */
export async function createPrivateStorageSignedUrl(
  bucket: string,
  objectPath: string,
  expiresInSeconds = 120
): Promise<string> {
  const { url, key } = getConfig();
  const safeBucket = encodeURIComponent(bucket);
  const safePath = objectPath.split('/').map(encodeURIComponent).join('/');
  const response = await fetch(`${url}/storage/v1/object/sign/${safeBucket}/${safePath}`, {
    method: 'POST',
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ expiresIn: Math.max(30, Math.min(300, expiresInSeconds)) }),
    cache: 'no-store',
  });
  const raw = await response.text();
  if (!response.ok) throw new SupabaseRequestError(response.status, raw || 'Falha ao gerar acesso temporário ao comprovativo.');
  const parsed = raw ? JSON.parse(raw) as { signedURL?: string } : {};
  if (!parsed.signedURL) throw new Error('O Supabase não devolveu o endereço temporário do comprovativo.');
  if (/^https:\/\//i.test(parsed.signedURL)) return parsed.signedURL;
  return `${url}/storage/v1${parsed.signedURL.startsWith('/') ? '' : '/'}${parsed.signedURL}`;
}

export async function deletePrivateStorageObject(bucket: string, objectPath: string): Promise<void> {
  const { url, key } = getConfig();
  const safeBucket = encodeURIComponent(bucket);
  const safePath = objectPath.split('/').map(encodeURIComponent).join('/');
  const response = await fetch(`${url}/storage/v1/object/${safeBucket}/${safePath}`, {
    method: 'DELETE',
    headers: { apikey: key, Authorization: `Bearer ${key}` },
    cache: 'no-store',
  });
  if (!response.ok && response.status !== 404) {
    const details = await response.text();
    throw new SupabaseRequestError(response.status, details || 'Falha ao remover comprovativo temporário.');
  }
}

/** Uploads a private object using the server-only Supabase credential. */
export async function uploadPrivateStorageObject(
  bucket: string,
  objectPath: string,
  bytes: Uint8Array,
  contentType: string
): Promise<void> {
  const { url, key } = getConfig();
  const safeBucket = encodeURIComponent(bucket);
  const safePath = objectPath.split('/').map(encodeURIComponent).join('/');
  const uploadBody = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(uploadBody).set(bytes);
  const response = await fetch(`${url}/storage/v1/object/${safeBucket}/${safePath}`, {
    method: 'POST',
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': contentType,
      'x-upsert': 'false',
    },
    body: uploadBody,
    cache: 'no-store',
  });
  if (!response.ok) {
    const details = await response.text();
    throw new SupabaseRequestError(response.status, details || 'Falha ao guardar comprovativo.');
  }
}

export const dbColumns = {
  storeConfig: {
    conferenceDate: 'conference_date',
    mainSupplier: 'main_supplier',
    supplierContact: 'supplier_contact',
    defaultProfitMargin: 'default_profit_margin',
    inventoryCostMethod: 'inventory_cost_method',
  },
  appUser: {
    storeId: 'store_id',
    accountId: 'account_id',
    createdAt: 'created_at',
    password: 'password_hash',
    recoveryPin: 'recovery_pin_hash',
    emailVerified: 'email_verified',
    emailVerificationCode: 'email_verification_code_hash',
    emailVerificationExpires: 'email_verification_expires',
    emailVerificationAttempts: 'email_verification_attempts',
  },
  product: {
    minQuantity: 'min_quantity',
    purchaseUnits: 'purchase_units',
    saleUnits: 'sale_units',
    pricingMode: 'pricing_mode',
    costPrice: 'cost_price',
    profitMargin: 'profit_margin',
    sellingPrice: 'selling_price',
    totalCost: 'total_cost',
    totalSale: 'total_sale',
    updatedAt: 'updated_at',
    archivedAt: 'archived_at',
    archivedByUserId: 'archived_by_user_id',
  },
  movement: {
    subType: 'sub_type',
    productId: 'product_id',
    productCode: 'product_code',
    productName: 'product_name',
    unitPrice: 'unit_price',
    totalValue: 'total_value',
    reversesId: 'reverses_id',
    transactionQuantity: 'transaction_quantity',
    transactionUnit: 'transaction_unit',
  },
  auditLog: {
    timestamp: 'timestamp',
    user: 'user_name',
  },
  authChallenge: {
    storeId: 'store_id',
    userId: 'user_id',
    codeHash: 'code_hash',
    expiresAt: 'expires_at',
    consumedAt: 'consumed_at',
    createdAt: 'created_at',
  },
} as const;

export function toDatabaseRow(value: Record<string, unknown>, mapping: Record<string, string>) {
  const result: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    if (item === undefined) continue;
    result[mapping[key] || key] = item;
  }
  return result;
}

export function fromDatabaseRow<T extends Record<string, unknown>>(
  value: Record<string, unknown>,
  mapping: Record<string, string>
): T {
  const reverse = Object.fromEntries(Object.entries(mapping).map(([key, column]) => [column, key]));
  const result: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    result[reverse[key] || key] = item;
  }
  return result as T;
}

export function assertStoreId(storeId: unknown): asserts storeId is string {
  if (typeof storeId !== 'string' || !storeId.trim()) {
    throw new Error('Sessão sem identificação de loja. Inicie sessão novamente.');
  }
}

/**
 * Calls a PostgREST RPC using the server-only Supabase credential.
 * Function names are restricted to safe SQL identifiers; arguments are
 * serialized as JSON and never accepted from a URL path.
 */
export async function supabaseRpc<T>(
  functionName: string,
  args: Record<string, Json>
): Promise<T> {
  if (!/^[a-z][a-z0-9_]*$/i.test(functionName)) {
    throw new Error('Nome de função RPC inválido.');
  }
  return supabaseRequest<T>(`/rest/v1/rpc/${functionName}`, {
    method: 'POST',
    body: args,
  });
}
