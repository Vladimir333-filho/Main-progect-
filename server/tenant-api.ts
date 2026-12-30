import { Router, type Request, type Response, type NextFunction } from 'express';
import crypto from 'crypto';
import {
  applyStockMovement,
  countUsers,
  createAdditionalStore,
  clearAuthRateLimit,
  consumeAuthRateLimit,
  createAuthChallenge,
  createOperator,
  deleteTenantRow,
  deleteTenantUser,
  findUserByEmail,
  findUserById,
  hasStoreAccess,
  hasStoreAdminAccess,
  listAccessibleStores,
  getLatestAuthChallenge,
  getTenantSnapshot,
  getBillingOverview,
  insertAuditLog,
  isAccountOwner,
  isAuthRateLimited,
  insertTenantRow,
  listTenantRows,
  normalizeUser,
  type TenantUser,
  recordChallengeAttempt,
  registerStoreAdmin,
  reverseStockMovement,
  updateStoreConfig,
  updateTenantRow,
  updateUser,
} from './tenant-repository.ts';
import {
  createId,
  createPasswordResetToken,
  createSessionToken,
  createSlug,
  generateSixDigitCode,
  getSessionSecret,
  hashSecret,
  resolveSessionUser,
  verifyPasswordResetToken,
  verifySecret,
} from './auth-service.ts';
import { createPrivateStorageSignedUrl, deletePrivateStorageObject, supabaseRequest, supabaseRpc, uploadPrivateStorageObject } from './supabase.ts';

type TenantRequest = Request & { currentUser?: TenantUser };
type MailSender = (params: {
  to: string;
  subject: string;
  text: string;
  html: string;
}) => Promise<{ sent: boolean; error?: string }>;

function safeUser(user: TenantUser, accountOwner = false) {
  return {
    id: user.id,
    storeId: user.storeId,
    accountId: user.accountId,
    name: user.name,
    email: user.email,
    role: user.role,
    active: user.active,
    emailVerified: user.emailVerified,
    isAccountOwner: accountOwner,
  };
}

function calculateProduct(input: Record<string, any>, defaultMargin: number) {
  const costPrice = Math.max(0, Number(input.costPrice) || 0);
  const pricingMode = input.pricingMode === 'MANUAL' ? 'MANUAL' : 'MARGIN';
  const requestedMargin = input.profitMargin !== undefined ? Number(input.profitMargin) : defaultMargin;
  const requestedPrice = Math.max(0, Number(input.sellingPrice) || 0);
  const profitMargin = pricingMode === 'MANUAL'
    ? (costPrice > 0 ? ((requestedPrice / costPrice) - 1) * 100 : 0)
    : Math.max(0, requestedMargin);
  const sellingPrice = pricingMode === 'MANUAL'
    ? requestedPrice
    : costPrice * (1 + profitMargin / 100);
  const normalizeUnits = (value: unknown) => Array.isArray(value)
    ? value.map((item: any) => ({
        name: String(item?.name || '').trim(),
        factor: Number(item?.factor),
      })).filter((item: any) => item.name && Number.isFinite(item.factor) && item.factor > 0)
    : [];
  const purchaseUnits = normalizeUnits(input.purchaseUnits);
  const saleUnits = normalizeUnits(input.saleUnits);
  const quantity = Math.max(0, Number(input.quantity) || 0);
  const minQuantity = Math.max(0, Number(input.minQuantity) || 0);
  return {
    id: String(input.id || createId('prod')),
    code: String(input.code || 'REF-000').trim(),
    name: String(input.name || 'Produto Sem Nome').trim(),
    category: String(input.category || 'Geral').trim(),
    description: String(input.description || '').trim(),
    unit: String(input.unit || 'Un').trim(),
    purchaseUnits,
    saleUnits,
    pricingMode,
    quantity,
    minQuantity,
    costPrice,
    profitMargin: Number(profitMargin.toFixed(4)),
    sellingPrice: Number(sellingPrice.toFixed(2)),
    totalCost: Number((quantity * costPrice).toFixed(2)),
    totalSale: Number((quantity * sellingPrice).toFixed(2)),
    status: quantity <= 0 ? 'FORA' : quantity <= minQuantity ? 'BAIXO' : 'OK',
    updatedAt: new Date().toISOString(),
  };
}

function asyncRoute(
  handler: (req: TenantRequest, res: Response, next: NextFunction) => Promise<unknown>
) {
  return (req: Request, res: Response, next: NextFunction) =>
    Promise.resolve(handler(req as TenantRequest, res, next)).catch(next);
}

function authRateLimitKey(req: Request, scope: 'LOGIN' | 'RECOVERY', identifier: string): string {
  const ip = String(req.ip || req.socket.remoteAddress || 'unknown');
  return crypto.createHmac('sha256', getSessionSecret())
    .update(`${scope}\0${identifier.trim().toLowerCase()}\0${ip}`)
    .digest('hex');
}

function registrationRateLimitKey(scope: 'REGISTER_IP' | 'REGISTER_EMAIL', identifier: string): string {
  return crypto.createHmac('sha256', getSessionSecret())
    .update(`${scope}\0${identifier.trim().toLowerCase()}`)
    .digest('hex');
}

async function findUserIdentifier(identifier: string): Promise<TenantUser | null> {
  const normalized = identifier.trim().toLowerCase();
  const byEmail = await findUserByEmail(normalized);
  if (byEmail) return byEmail;
  const rows = await supabaseRequest<Record<string, any>[]>('app_users', {
    query: { select: '*', name: `ilike.${normalized}`, limit: '2' },
  });
  if (rows.length > 1) throw new Error('Nome de utilizador ambíguo. Utilize o email para iniciar sessão.');
  return rows[0] ? normalizeUser(rows[0]) : null;
}

function makeRouter(sendEmail: MailSender, emailConfigured: () => boolean) {
  const router = Router();

  const authenticate = asyncRoute(async (req, res, next) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (!token) return res.status(401).json({ error: 'Sessão expirada ou não autenticada.' });
    const user = await resolveSessionUser(token);
    if (!user) return res.status(401).json({ error: 'Sessão inválida ou expirada. Inicie sessão novamente.' });
    req.currentUser = user;
    next();
  });

  const adminOnly = asyncRoute(async (req: TenantRequest, res: Response, next: NextFunction) => {
    const user = req.currentUser;
    if (!user || user.role !== 'ADMINISTRADOR' ||
        !(await hasStoreAdminAccess(user.accountId, user.id, user.storeId))) {
      return res.status(403).json({ error: 'Operação exclusiva para Administradores desta loja.' });
    }
    next();
  });


  // One-time bootstrap for the initial global platform administrator.
  router.post('/api/platform/bootstrap-admin', asyncRoute(async (req, res) => {
    const expectedToken = String(process.env.PLATFORM_ADMIN_BOOTSTRAP_TOKEN || '');
    const suppliedToken = String(req.body?.setupToken || '');
    const email = String(req.body?.email || '').trim().toLowerCase();
    const name = String(req.body?.name || '').trim();
    const password = String(req.body?.password || '');
    if (!expectedToken || !suppliedToken ||
        Buffer.byteLength(expectedToken) !== Buffer.byteLength(suppliedToken) ||
        !crypto.timingSafeEqual(Buffer.from(expectedToken), Buffer.from(suppliedToken))) {
      return res.status(403).json({ error: 'Código de configuração inválido ou expirado.' });
    }
    const allowedEmails = String(process.env.PLATFORM_ADMIN_EMAILS || '')
      .split(/[;,]/).map((value) => value.trim().toLowerCase()).filter(Boolean);
    if (!allowedEmails.includes(email) || email !== 'vladimirolaurindo@outlook.com') {
      return res.status(403).json({ error: 'Este email não está autorizado para administração global.' });
    }
    if (name.length < 2 || name.length > 100) {
      return res.status(400).json({ error: 'Introduza o nome do administrador (2 a 100 caracteres).' });
    }
    if (password.length < 12 || password.length > 200) {
      return res.status(400).json({ error: 'A senha deve ter entre 12 e 200 caracteres.' });
    }
    const existing = await findUserByEmail(email);
    if (existing) return res.status(409).json({ error: 'O acesso administrativo já existe. Utilize o login normal.' });
    const stores = await supabaseRequest<Record<string, any>[]>('stores', {
      query: { select: 'id,account_id', id: 'eq.store-default', limit: '1' },
    });
    const technicalStore = stores[0];
    if (!technicalStore?.account_id) {
      return res.status(503).json({ error: 'A loja técnica isenta não está disponível. O acesso não foi criado.' });
    }
    const userId = createId('usr');
    await supabaseRequest('app_users', {
      method: 'POST',
      body: {
        id: userId,
        store_id: 'store-default',
        account_id: String(technicalStore.account_id),
        name,
        email,
        password_hash: hashSecret(password),
        recovery_pin_hash: null,
        role: 'ADMINISTRADOR',
        active: true,
        email_verified: true,
        email_verification_attempts: 0,
      },
    });
    // The database trigger trg_sync_new_user_store_membership creates the
    // matching membership atomically when app_users is inserted. Do not insert
    // a second membership here, or the unique constraint will reject setup.
    res.status(201).json({
      success: true,
      email,
      message: 'Acesso de administração global criado. Entre agora com o email e a senha que acabou de definir.',
    });
  }));

  // Platform billing administration is an independent allowlist, never a store role.
  const platformAdminOnly = asyncRoute(async (req: TenantRequest, res: Response, next: NextFunction) => {
    const allowedEmails = String(process.env.PLATFORM_ADMIN_EMAILS || '')
      .split(/[;,]/)
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean);
    const authenticatedEmail = String(req.currentUser?.email || '').trim().toLowerCase();
    if (!authenticatedEmail || !allowedEmails.includes(authenticatedEmail)) {
      return res.status(403).json({ error: 'Acesso reservado à administração global da plataforma.' });
    }
    next();
  });

  const audit = (req: TenantRequest, action: string, details: string) =>
    insertAuditLog(
      req.currentUser!.storeId,
      `${req.currentUser!.name} (${req.currentUser!.role === 'ADMINISTRADOR' ? 'ADM' : 'Operador'})`,
      action,
      details
    );

  const issueResetToken = async (user: TenantUser) => {
    const token = createPasswordResetToken(user);
    await createAuthChallenge({
      id: createId('challenge'),
      storeId: user.storeId,
      userId: user.id,
      purpose: 'PASSWORD_RECOVERY',
      codeHash: hashSecret(token),
      expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    });
    return token;
  };

  router.get('/api/auth/bootstrap', asyncRoute(async (_req, res) => {
    const hasUsers = (await countUsers()) > 0;
    res.json({
      hasUsers,
      storeName: 'Gestão de Estoque Pro',
      currency: 'Kz',
      emailConfigured: emailConfigured(),
    });
  }));

  router.post('/api/auth/login', asyncRoute(async (req, res) => {
    const { email, password } = req.body || {};
    if (!email || !password) return res.status(400).json({ error: 'Preencha o usuário/email e a senha.' });
    const rateKey = authRateLimitKey(req, 'LOGIN', String(email));
    if (await isAuthRateLimited(rateKey, 'LOGIN')) {
      return res.status(429).json({ error: 'Demasiadas tentativas de acesso. Aguarde 15 minutos e tente novamente.' });
    }
    const user = await findUserIdentifier(String(email));
    if (!user || !verifySecret(String(password), user.password)) {
      const allowed = await consumeAuthRateLimit(rateKey, 'LOGIN', 8, 900, 900);
      return res.status(allowed ? 401 : 429).json({
        error: allowed ? 'Credenciais inválidas. Verifique o usuário e a senha.' : 'Demasiadas tentativas de acesso. Aguarde 15 minutos e tente novamente.',
      });
    }
    await clearAuthRateLimit(rateKey, 'LOGIN');
    if (!user.active) return res.status(403).json({ error: 'Esta conta está desativada. Contacte o Administrador.' });
    if (emailConfigured() && !user.emailVerified) {
      return res.status(403).json({
        code: 'EMAIL_NOT_VERIFIED',
        email: user.email,
        error: 'O seu email ainda não foi confirmado. Introduza o código enviado para o seu email.',
      });
    }
    res.json({ token: createSessionToken(user), user: safeUser(user, await isAccountOwner(user.accountId, user.id)) });
  }));

  router.get('/api/auth/me', authenticate, asyncRoute(async (req, res) => {
    res.json({ user: safeUser(req.currentUser!, await isAccountOwner(req.currentUser!.accountId, req.currentUser!.id)) });
  }));

  router.get('/api/account/stores', authenticate, asyncRoute(async (req, res) => {
    const user = req.currentUser!;
    const stores = await listAccessibleStores(user.accountId, user.id);
    res.json({ stores, activeStoreId: user.storeId });
  }));

  router.get('/api/billing/overview', authenticate, asyncRoute(async (req, res, next) => {
    const user = req.currentUser!;
    try {
      const overview = await getBillingOverview(user.accountId, user.id);
      res.json(overview);
    } catch (error) {
      if (error instanceof Error && error.message.includes('apenas ao responsável pela conta')) {
        return res.status(403).json({ error: error.message });
      }
      next(error);
    }
  }));


  router.post('/api/billing/payments', authenticate, asyncRoute(async (req, res) => {
    const user = req.currentUser!;
    if (!(await isAccountOwner(user.accountId, user.id))) {
      return res.status(403).json({ error: 'Apenas o responsável pela conta pode submeter pagamentos.' });
    }
    const paymentType = String(req.body?.paymentType || '').toUpperCase();
    const paymentMethod = String(req.body?.paymentMethod || '').toUpperCase();
    const customerNote = String(req.body?.note || '').trim();
    const encodedFile = String(req.body?.fileBase64 || '').replace(/^data:[^,]+,/, '');
    if (!['ACQUISITION', 'MONTHLY'].includes(paymentType)) {
      return res.status(400).json({ error: 'Tipo de pagamento inválido.' });
    }
    if (!['BANK_TRANSFER', 'MULTICAIXA_EXPRESS'].includes(paymentMethod)) {
      return res.status(400).json({ error: 'Seleccione transferência bancária ou Multicaixa Express.' });
    }
    if (!encodedFile || encodedFile.length > 9800000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encodedFile)) {
      return res.status(400).json({ error: 'Anexe um comprovativo PDF, JPG ou PNG até 7 MB.' });
    }
    if (customerNote.length > 500) {
      return res.status(400).json({ error: 'A observação não pode ultrapassar 500 caracteres.' });
    }
    const fileBytes = Buffer.from(encodedFile, 'base64');
    if (!fileBytes.length || fileBytes.length > 7 * 1024 * 1024) {
      return res.status(400).json({ error: 'O comprovativo deve ter no máximo 7 MB.' });
    }
    let extension = '';
    let contentType = '';
    if (fileBytes.subarray(0, 5).toString('ascii') === '%PDF-') {
      extension = 'pdf'; contentType = 'application/pdf';
    } else if (fileBytes[0] === 0xff && fileBytes[1] === 0xd8 && fileBytes[2] === 0xff) {
      extension = 'jpg'; contentType = 'image/jpeg';
    } else if (fileBytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
      extension = 'png'; contentType = 'image/png';
    } else {
      return res.status(400).json({ error: 'O ficheiro não corresponde a um PDF, JPG ou PNG válido.' });
    }

    const accounts = await supabaseRequest<Record<string, any>[]>('customer_accounts', {
      query: {
        select: 'id,acquisition_fee_kz,acquisition_payment_status,monthly_fee_kz,next_due_at,activated_at',
        id: 'eq.' + user.accountId,
        owner_user_id: 'eq.' + user.id,
        limit: '1',
      },
    });
    const account = accounts[0];
    if (!account) return res.status(404).json({ error: 'Conta de cliente não encontrada.' });
    let amountKz = Number(account.acquisition_fee_kz);
    let periodStart: string | null = null;
    let periodEnd: string | null = null;
    if (paymentType === 'ACQUISITION') {
      if (account.acquisition_payment_status === 'PAID' || account.acquisition_payment_status === 'WAIVED') {
        return res.status(409).json({ error: 'A aquisição desta conta já está regularizada.' });
      }
      const existing = await supabaseRequest<Record<string, any>[]>('billing_payments', {
        query: {
          select: 'id',
          account_id: 'eq.' + user.accountId,
          payment_type: 'eq.ACQUISITION',
          status: 'eq.PENDING',
          limit: '1',
        },
      });
      if (existing.length) return res.status(409).json({ error: 'Já existe um comprovativo de aquisição em análise. Aguarde a revisão.' });
    } else {
      if (account.acquisition_payment_status !== 'PAID') {
        return res.status(409).json({ error: 'A manutenção só fica disponível depois da aprovação do pagamento de aquisição.' });
      }
      if (!account.activated_at || !account.next_due_at) {
        return res.status(409).json({ error: 'A data de início da manutenção ainda não está definida.' });
      }
      const todayLuanda = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Africa/Luanda', year: 'numeric', month: '2-digit', day: '2-digit',
      }).format(new Date());
      periodStart = String(account.next_due_at).slice(0, 10);
      if (todayLuanda < periodStart) {
        return res.status(409).json({ error: 'A manutenção ainda está no período gratuito. Primeiro vencimento: ' + periodStart + '.' });
      }
      const start = new Date(periodStart + 'T00:00:00.000Z');
      const end = new Date(start.getTime() + 29 * 24 * 60 * 60 * 1000);
      periodEnd = end.toISOString().slice(0, 10);
      amountKz = Number(account.monthly_fee_kz);
      const existing = await supabaseRequest<Record<string, any>[]>('billing_payments', {
        query: {
          select: 'id,status',
          account_id: 'eq.' + user.accountId,
          payment_type: 'eq.MONTHLY',
          period_start: 'eq.' + periodStart,
          status: 'in.(PENDING,APPROVED)',
          limit: '1',
        },
      });
      if (existing.length) return res.status(409).json({ error: 'Já existe um pagamento submetido ou aprovado para este período.' });
    }

    const paymentId = createId('pay');
    const storagePath = user.accountId + '/' + paymentId + '.' + extension;
    await uploadPrivateStorageObject('billing-proofs', storagePath, fileBytes, contentType);
    let paymentInserted = false;
    try {
      await supabaseRequest<Record<string, any>[]>('billing_payments', {
        method: 'POST',
        prefer: 'return=representation',
        body: {
          id: paymentId,
          account_id: user.accountId,
          submitted_by_user_id: user.id,
          payment_type: paymentType,
          payment_method: paymentMethod,
          amount_kz: amountKz,
          period_start: periodStart,
          period_end: periodEnd,
          status: 'PENDING',
          proof_storage_path: storagePath,
          customer_note: customerNote,
        },
      });
      paymentInserted = true;
      await supabaseRequest('billing_payment_events', {
        method: 'POST',
        body: {
          id: createId('bevt'),
          payment_id: paymentId,
          actor_user_id: user.id,
          event_type: 'SUBMITTED',
          details: paymentType === 'ACQUISITION' ? 'Comprovativo de aquisição submetido pelo responsável da conta.' : 'Comprovativo de manutenção mensal submetido pelo responsável da conta.',
        },
      });
    } catch (error) {
      // If the payment row was created but its audit event failed, remove the
      // incomplete payment first. Keep the proof if that rollback also fails,
      // so a surviving pending row never points to a deleted file.
      let safeToDeleteProof = !paymentInserted;
      if (paymentInserted) {
        try {
          await supabaseRequest('billing_payments', {
            method: 'DELETE',
            query: { id: 'eq.' + paymentId },
            prefer: 'return=minimal',
          });
          safeToDeleteProof = true;
        } catch { /* preserve proof for any payment row that may still exist */ }
      }
      if (safeToDeleteProof) {
        try { await deletePrivateStorageObject('billing-proofs', storagePath); } catch { /* preserve original error */ }
      }
      // The database partial unique index is the final concurrency guard. If two
      // requests race, return the same safe conflict response as the pre-check.
      const details = error && typeof error === 'object' && 'details' in error
        ? String((error as { details?: unknown }).details || '')
        : '';
      if (paymentType === 'MONTHLY' && /23505|billing_payments_one_active_monthly_period_per_account_idx/i.test(details)) {
        return res.status(409).json({ error: 'Já existe um pagamento submetido ou aprovado para este período. Não é necessário enviar outro comprovativo.' });
      }
      throw error;
    }
    res.status(201).json({ success: true, paymentId, status: 'PENDING', paymentType, amountKz, periodStart, periodEnd });
  }));


  router.get('/api/billing/payments/:id/proof', authenticate, asyncRoute(async (req, res) => {
    const user = req.currentUser!;
    const payments = await supabaseRequest<Record<string, any>[]>('billing_payments', {
      query: {
        select: 'id,account_id,proof_storage_path',
        id: 'eq.' + String(req.params.id),
        limit: '1',
      },
    });
    const payment = payments[0];
    if (!payment || !payment.proof_storage_path) {
      return res.status(404).json({ error: 'Comprovativo não encontrado.' });
    }
    const isOwner = String(payment.account_id) === user.accountId &&
      await isAccountOwner(user.accountId, user.id);
    const allowedEmails = String(process.env.PLATFORM_ADMIN_EMAILS || '')
      .split(/[;,]/).map((email) => email.trim().toLowerCase()).filter(Boolean);
    const isPlatformAdmin = allowedEmails.includes(String(user.email || '').trim().toLowerCase());
    if (!isOwner && !isPlatformAdmin) {
      return res.status(403).json({ error: 'Não tem permissão para consultar este comprovativo.' });
    }
    const signedUrl = await createPrivateStorageSignedUrl('billing-proofs', String(payment.proof_storage_path), 120);
    res.json({ signedUrl, expiresInSeconds: 120 });
  }));

  router.get('/api/platform/billing/customers', authenticate, platformAdminOnly, asyncRoute(async (_req, res) => {
    const accounts = await supabaseRequest<Record<string, any>[]>('customer_accounts', {
      query: { select: 'id,name,owner_user_id,status,acquisition_payment_status,acquisition_fee_kz,monthly_fee_kz,next_due_at,activated_at,owner_phone,owner_address,cancelled_at,cancellation_reason,created_at', id: 'neq.acct-store-default', order: 'created_at.desc', limit: '500' },
    });
    const ownerIds = [...new Set(accounts.map((account) => String(account.owner_user_id || '')).filter(Boolean))];
    const owners = ownerIds.length ? await supabaseRequest<Record<string, any>[]>('app_users', {
      query: { select: 'id,name,email,active', id: 'in.(' + ownerIds.map((id) => JSON.stringify(id)).join(',') + ')' },
    }) : [];
    const ownerMap = new Map(owners.map((owner) => [String(owner.id), owner]));
    const accountIds = accounts.map((account) => String(account.id));
    const memberships = accountIds.length ? await supabaseRequest<Record<string, any>[]>('account_stores', {
      query: { select: 'account_id,store_id', account_id: 'in.(' + accountIds.map((id) => JSON.stringify(id)).join(',') + ')' },
    }) : [];
    const storeIds = [...new Set(memberships.map((item) => String(item.store_id)))];
    const storeConfigs = storeIds.length ? await supabaseRequest<Record<string, any>[]>('store_config', {
      query: { select: 'store_id,phone,location', store_id: 'in.(' + storeIds.map((id) => JSON.stringify(id)).join(',') + ')' },
    }) : [];
    const contactByAccount = new Map<string, any>();
    const configByStore = new Map(storeConfigs.map((config) => [String(config.store_id), config]));
    for (const membership of memberships) {
      const config = configByStore.get(String(membership.store_id));
      if (config && !contactByAccount.has(String(membership.account_id))) contactByAccount.set(String(membership.account_id), config);
    }
    const recentPayments = accountIds.length ? await supabaseRequest<Record<string, any>[]>('billing_payments', {
      query: { select: 'id,account_id,payment_type,amount_kz,status,period_start,period_end,created_at', account_id: 'in.(' + accountIds.map((id) => JSON.stringify(id)).join(',') + ')', order: 'created_at.desc', limit: '1000' },
    }) : [];
    const paymentsByAccount = new Map<string, any[]>();
    for (const payment of recentPayments) {
      const key = String(payment.account_id);
      paymentsByAccount.set(key, [...(paymentsByAccount.get(key) || []), payment]);
    }
    res.json({ customers: accounts.map((account) => {
      const owner = ownerMap.get(String(account.owner_user_id || ''));
      return {
        accountId: String(account.id), companyName: String(account.name || ''),
        customerName: String(owner?.name || 'Responsável não identificado'),
        email: String(owner?.email || ''), phone: String(account.owner_phone || contactByAccount.get(String(account.id))?.phone || ''),
        address: String(account.owner_address || contactByAccount.get(String(account.id))?.location || ''), accountStatus: String(account.status || ''),
        ownerActive: Boolean(owner?.active), acquisitionPaymentStatus: String(account.acquisition_payment_status || ''),
        acquisitionFeeKz: Number(account.acquisition_fee_kz || 0), monthlyFeeKz: Number(account.monthly_fee_kz || 0),
        nextDueAt: account.next_due_at || null, activatedAt: account.activated_at || null,
        cancelledAt: account.cancelled_at || null, cancellationReason: String(account.cancellation_reason || ''),
        payments: (paymentsByAccount.get(String(account.id)) || []).slice(0, 5).map((payment) => ({
          id: String(payment.id), type: String(payment.payment_type), amountKz: Number(payment.amount_kz),
          status: String(payment.status), periodStart: payment.period_start || null,
          periodEnd: payment.period_end || null, createdAt: String(payment.created_at),
        })),
      };
    }) });
  }));

  router.patch('/api/platform/billing/customers/:id/contact', authenticate, platformAdminOnly, asyncRoute(async (req, res) => {
    const accountId = String(req.params.id || '');
    const phone = String(req.body?.phone || '').trim();
    const address = String(req.body?.address || '').trim();
    if (!/^\+?[0-9\s().-]{6,24}$/.test(phone)) return res.status(400).json({ error: 'Introduza um número de telefone válido.' });
    if (address.length < 5 || address.length > 250) return res.status(400).json({ error: 'O endereço deve ter entre 5 e 250 caracteres.' });
    const updated = await supabaseRequest<Record<string, any>[]>('customer_accounts', {
      method: 'PATCH',
      query: { id: 'eq.' + accountId, select: 'id' },
      body: { owner_phone: phone, owner_address: address, updated_at: new Date().toISOString() },
      prefer: 'return=representation',
    });
    if (!updated.length) return res.status(404).json({ error: 'Conta de cliente não encontrada.' });
    res.json({ success: true, accountId, phone, address });
  }));

  router.post('/api/platform/billing/customers/:id/cancel', authenticate, platformAdminOnly, asyncRoute(async (req, res) => {
    const accountId = String(req.params.id || '');
    const reason = String(req.body?.reason || '').trim();
    if (accountId === 'acct-store-default') return res.status(400).json({ error: 'A conta técnica da plataforma não pode ser cancelada.' });
    if (reason.length < 5 || reason.length > 500) return res.status(400).json({ error: 'Indique o motivo do cancelamento (5 a 500 caracteres).' });
    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Luanda', year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(new Date());
    const result = await supabaseRpc<Record<string, any>>('platform_cancel_customer_account', {
      p_account_id: accountId,
      p_actor_user_id: req.currentUser!.id,
      p_reason: reason,
      p_today: today,
    });
    if (!result?.success) {
      const messages: Record<string, string> = {
        NOT_FOUND: 'Conta de cliente não encontrada.',
        ALREADY_CANCELLED: 'Esta conta já está cancelada.',
        NOT_ELIGIBLE: 'O cancelamento por falta de pagamento só é permitido quando existe uma cobrança vencida e não regularizada.',
        PENDING_PAYMENT: 'Existe um comprovativo em análise. Reveja o pagamento antes de cancelar a conta.',
      };
      const code = String(result?.code || 'INVALID_REQUEST');
      return res.status(code === 'NOT_FOUND' ? 404 : 409).json({ error: messages[code] || 'Não foi possível cancelar esta conta.' });
    }
    res.json({ success: true, accountId, status: 'CANCELLED', message: 'Conta cancelada. Os dados e o histórico foram preservados.' });
  }));

  // Private support chat: customers only see conversations belonging to their account.
  const isPlatformAdminUser = (user: TenantUser) => {
    const allowedEmails = String(process.env.PLATFORM_ADMIN_EMAILS || '')
      .split(/[;,]/).map((email) => email.trim().toLowerCase()).filter(Boolean);
    return allowedEmails.includes(String(user.email || '').trim().toLowerCase());
  };

  router.get('/api/support/conversations', authenticate, asyncRoute(async (req, res) => {
    const user = req.currentUser!;
    const isPlatformAdmin = isPlatformAdminUser(user);
    const conversations = await supabaseRequest<Record<string, any>[]>('support_conversations', {
      query: {
        select: 'id,account_id,created_by_user_id,subject,status,created_at,updated_at,last_message_at',
        ...(isPlatformAdmin ? {} : { account_id: 'eq.' + user.accountId }),
        order: 'last_message_at.desc',
        limit: '300',
      },
    });
    const accountIds = [...new Set(conversations.map((item) => String(item.account_id)))];
    const accounts = accountIds.length ? await supabaseRequest<Record<string, any>[]>('customer_accounts', {
      query: { select: 'id,name,owner_user_id', id: 'in.(' + accountIds.map((id) => JSON.stringify(id)).join(',') + ')' },
    }) : [];
    const owners = accounts.length ? await supabaseRequest<Record<string, any>[]>('app_users', {
      query: { select: 'id,name,email', id: 'in.(' + [...new Set(accounts.map((item) => String(item.owner_user_id)))].map((id) => JSON.stringify(id)).join(',') + ')' },
    }) : [];
    const ownerById = new Map(owners.map((owner) => [String(owner.id), owner]));
    const accountById = new Map(accounts.map((account) => [String(account.id), account]));
    res.json({
      conversations: conversations.map((item) => {
        const account = accountById.get(String(item.account_id));
        const owner = account ? ownerById.get(String(account.owner_user_id)) : null;
        return {
          id: String(item.id),
          accountId: String(item.account_id),
          subject: String(item.subject),
          status: String(item.status),
          createdAt: String(item.created_at),
          updatedAt: String(item.updated_at),
          lastMessageAt: String(item.last_message_at),
          companyName: String(account?.name || 'Cliente'),
          customerName: String(owner?.name || 'Utilizador'),
          customerEmail: String(owner?.email || ''),
        };
      }),
    });
  }));

  router.post('/api/support/conversations', authenticate, asyncRoute(async (req, res) => {
    const user = req.currentUser!;
    if (isPlatformAdminUser(user)) return res.status(403).json({ error: 'A administração global responde às conversas existentes.' });
    const subject = String(req.body?.subject || '').trim();
    const body = String(req.body?.body || '').trim();
    if (subject.length < 4 || subject.length > 120) return res.status(400).json({ error: 'O assunto deve ter entre 4 e 120 caracteres.' });
    if (body.length < 1 || body.length > 5000) return res.status(400).json({ error: 'A mensagem deve ter entre 1 e 5.000 caracteres.' });
    if (!user.accountId || user.accountId === 'acct-store-default') return res.status(403).json({ error: 'Esta conta não pode abrir pedidos de suporte.' });
    const conversationId = createId('support');
    await supabaseRpc('create_support_conversation_with_message', {
      p_conversation_id: conversationId,
      p_message_id: createId('message'),
      p_account_id: user.accountId,
      p_user_id: user.id,
      p_subject: subject,
      p_body: body,
    });
    res.status(201).json({ success: true, conversationId });
  }));

  router.get('/api/support/conversations/:id/messages', authenticate, asyncRoute(async (req, res) => {
    const conversationId = String(req.params.id || '');
    if (!/^support-[0-9a-f-]{36}$/i.test(conversationId)) return res.status(400).json({ error: 'Identificador de conversa inválido.' });
    const user = req.currentUser!;
    const rows = await supabaseRequest<Record<string, any>[]>('support_conversations', {
      query: { select: 'id,account_id,status', id: 'eq.' + conversationId, limit: '1' },
    });
    const conversation = rows[0];
    if (!conversation) return res.status(404).json({ error: 'Conversa não encontrada.' });
    if (!isPlatformAdminUser(user) && String(conversation.account_id) !== user.accountId) {
      return res.status(403).json({ error: 'Não tem permissão para consultar esta conversa.' });
    }
    const messages = await supabaseRequest<Record<string, any>[]>('support_messages', {
      query: { select: 'id,conversation_id,sender_user_id,sender_role,body,created_at', conversation_id: 'eq.' + conversationId, order: 'created_at.asc', limit: '1000' },
    });
    const senderIds = [...new Set(messages.map((item) => String(item.sender_user_id)))];
    const senders = senderIds.length ? await supabaseRequest<Record<string, any>[]>('app_users', {
      query: { select: 'id,name,email', id: 'in.(' + senderIds.map((id) => JSON.stringify(id)).join(',') + ')' },
    }) : [];
    const senderById = new Map(senders.map((item) => [String(item.id), item]));
    res.json({
      status: String(conversation.status),
      messages: messages.map((item) => ({
        id: String(item.id),
        senderUserId: String(item.sender_user_id),
        senderRole: String(item.sender_role),
        senderName: String(senderById.get(String(item.sender_user_id))?.name || (item.sender_role === 'ADMIN' ? 'Suporte Gestão de Estoque Pro' : 'Cliente')),
        body: String(item.body),
        createdAt: String(item.created_at),
      })),
    });
  }));

  router.post('/api/support/conversations/:id/messages', authenticate, asyncRoute(async (req, res) => {
    const conversationId = String(req.params.id || '');
    if (!/^support-[0-9a-f-]{36}$/i.test(conversationId)) return res.status(400).json({ error: 'Identificador de conversa inválido.' });
    const user = req.currentUser!;
    const body = String(req.body?.body || '').trim();
    if (body.length < 1 || body.length > 5000) return res.status(400).json({ error: 'A mensagem deve ter entre 1 e 5.000 caracteres.' });
    const rows = await supabaseRequest<Record<string, any>[]>('support_conversations', {
      query: { select: 'id,account_id,status', id: 'eq.' + conversationId, limit: '1' },
    });
    const conversation = rows[0];
    if (!conversation) return res.status(404).json({ error: 'Conversa não encontrada.' });
    const isPlatformAdmin = isPlatformAdminUser(user);
    if (!isPlatformAdmin && String(conversation.account_id) !== user.accountId) {
      return res.status(403).json({ error: 'Não tem permissão para responder a esta conversa.' });
    }
    if (String(conversation.status) === 'CLOSED') return res.status(409).json({ error: 'Esta conversa está encerrada. Peça ao suporte para reabri-la.' });
    const result = await supabaseRpc<Record<string, any>>('append_support_message', {
      p_message_id: createId('message'),
      p_conversation_id: conversationId,
      p_user_id: user.id,
      p_sender_role: isPlatformAdmin ? 'ADMIN' : 'CUSTOMER',
      p_body: body,
    });
    if (!result?.success) return res.status(409).json({ error: 'Esta conversa está encerrada. Peça ao suporte para reabri-la.' });
    res.status(201).json({ success: true });
  }));

  router.patch('/api/support/conversations/:id/status', authenticate, platformAdminOnly, asyncRoute(async (req, res) => {
    const conversationId = String(req.params.id || '');
    if (!/^support-[0-9a-f-]{36}$/i.test(conversationId)) return res.status(400).json({ error: 'Identificador de conversa inválido.' });
    const status = String(req.body?.status || '').toUpperCase();
    if (!['OPEN', 'CLOSED'].includes(status)) return res.status(400).json({ error: 'Estado de conversa inválido.' });
    const rows = await supabaseRequest<Record<string, any>[]>('support_conversations', {
      query: { select: 'id', id: 'eq.' + conversationId, limit: '1' },
    });
    if (!rows[0]) return res.status(404).json({ error: 'Conversa não encontrada.' });
    await supabaseRequest('support_conversations', {
      method: 'PATCH',
      query: { id: 'eq.' + conversationId },
      body: { status, updated_at: new Date().toISOString() },
      prefer: 'return=minimal',
    });
    res.json({ success: true, status });
  }));

  router.get('/api/platform/billing/payments', authenticate, platformAdminOnly, asyncRoute(async (req, res) => {
    const requestedStatus = String(req.query.status || 'PENDING').toUpperCase();
    if (!['PENDING', 'APPROVED', 'REJECTED', 'ALL'].includes(requestedStatus)) {
      return res.status(400).json({ error: 'Filtro de estado inválido.' });
    }
    const payments = await supabaseRequest<Record<string, any>[]>('billing_payments', {
      query: {
        select: 'id,account_id,submitted_by_user_id,payment_type,payment_method,amount_kz,period_start,period_end,status,customer_note,admin_note,created_at,reviewed_at,proof_storage_path',
        ...(requestedStatus === 'ALL' ? {} : { status: 'eq.' + requestedStatus }),
        order: 'created_at.desc',
        limit: '200',
      },
    });
    const accountIds = [...new Set(payments.map((payment) => String(payment.account_id)))];
    const accounts = accountIds.length
      ? await supabaseRequest<Record<string, any>[]>('customer_accounts', {
          query: { select: 'id,name,status', id: 'in.(' + accountIds.map((id) => JSON.stringify(id)).join(',') + ')' },
        })
      : [];
    const accountNames = new Map(accounts.map((account) => [String(account.id), String(account.name)]));
    res.json({
      payments: payments.map((payment) => ({
        id: String(payment.id),
        accountId: String(payment.account_id),
        accountName: accountNames.get(String(payment.account_id)) || 'Conta sem nome',
        submittedByUserId: String(payment.submitted_by_user_id),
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
        proofAvailable: Boolean(payment.proof_storage_path),
      })),
    });
  }));

  router.post('/api/platform/billing/payments/:id/review', authenticate, platformAdminOnly, asyncRoute(async (req, res) => {
    const decision = String(req.body?.decision || '').toUpperCase();
    const note = String(req.body?.note || '').trim();
    if (!['APPROVED', 'REJECTED'].includes(decision)) {
      return res.status(400).json({ error: 'Escolha aprovar ou rejeitar o pagamento.' });
    }
    if (decision === 'REJECTED' && note.length < 3) {
      return res.status(400).json({ error: 'Indique o motivo da rejeição.' });
    }
    if (note.length > 1000) {
      return res.status(400).json({ error: 'A nota não pode ultrapassar 1000 caracteres.' });
    }
    const result = await supabaseRpc<Record<string, any>>('platform_review_billing_payment', {
      p_payment_id: String(req.params.id),
      p_actor_user_id: req.currentUser!.id,
      p_decision: decision,
      p_admin_note: note,
    });
    res.json({ success: true, payment: result });
  }));

  router.post('/api/auth/switch-store', authenticate, asyncRoute(async (req, res) => {
    const user = req.currentUser!;
    const requestedStoreId = String(req.body?.storeId || '').trim();
    if (!requestedStoreId) return res.status(400).json({ error: 'Selecione uma loja válida.' });
    const allowed = await hasStoreAccess(user.accountId, user.id, requestedStoreId);
    if (!allowed) return res.status(403).json({ error: 'Não tem permissão para aceder a esta loja.' });
    const switchedUser = { ...user, storeId: requestedStoreId };
    res.json({
      token: createSessionToken(switchedUser),
      user: safeUser(switchedUser, await isAccountOwner(switchedUser.accountId, switchedUser.id)),
    });
  }));

  router.post('/api/account/stores', authenticate, adminOnly, asyncRoute(async (req, res) => {
    const user = req.currentUser!;
    if (!(await isAccountOwner(user.accountId, user.id))) {
      return res.status(403).json({ error: 'Apenas o responsável pela conta pode adicionar lojas.' });
    }
    const storeName = String(req.body?.name || '').trim();
    if (storeName.length < 2 || storeName.length > 120) {
      return res.status(400).json({ error: 'O nome da loja deve ter entre 2 e 120 caracteres.' });
    }
    const storeId = createId('store');
    const result = await createAdditionalStore({
      accountId: user.accountId,
      storeId,
      storeName,
      storeSlug: `${createSlug(storeName)}-${storeId.slice(-8)}`,
      ownerUserId: user.id,
    });
    await insertAuditLog(user.storeId, user.name, 'CRIAR LOJA NA CONTA', `Nova loja criada: ${storeName}.`);
    res.status(201).json({ store: { id: result.store_id, name: storeName } });
  }));

  router.post('/api/users', asyncRoute(async (req, res) => {
    const { name, email, password, recoveryPin, storeName, phone, address } = req.body || {};
    if (!name || !email || !password || String(password).length < 8) {
      return res.status(400).json({ error: 'Nome, email e senha (mín. 8 caracteres) são obrigatórios.' });
    }
    const cleanEmail = String(email).trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ error: 'Introduza um endereço de email válido.' });
    }

    // A non-empty storeName identifies public registration of a new, independent store.
    if (String(storeName || '').trim()) {
      if (String(storeName).trim().length < 2 || String(storeName).trim().length > 120) {
        return res.status(400).json({ error: 'O nome da loja deve ter entre 2 e 120 caracteres.' });
      }
      if (!recoveryPin || String(recoveryPin).trim().length < 8) {
        return res.status(400).json({ error: 'Defina um PIN de recuperação com pelo menos 8 caracteres.' });
      }
      if (!phone || !/^\+?[0-9\s().-]{6,24}$/.test(String(phone).trim())) return res.status(400).json({ error: 'Introduza um número de telefone válido para contacto.' });
      if (!address || String(address).trim().length < 5 || String(address).trim().length > 250) return res.status(400).json({ error: 'Introduza o endereço completo (5 a 250 caracteres).' });
      if (await findUserByEmail(cleanEmail)) {
        return res.status(409).json({ error: 'Já existe uma conta registada com este email.' });
      }
      const registrationIp = String(req.ip || req.socket.remoteAddress || 'unknown');
      const ipAllowed = await consumeAuthRateLimit(
        registrationRateLimitKey('REGISTER_IP', registrationIp), 'REGISTER_IP', 5, 3600, 3600
      );
      if (!ipAllowed) return res.status(429).json({ error: 'Foram efectuados demasiados registos a partir desta ligação. Tente novamente mais tarde.' });
      const emailAllowed = await consumeAuthRateLimit(
        registrationRateLimitKey('REGISTER_EMAIL', cleanEmail), 'REGISTER_EMAIL', 3, 3600, 3600
      );
      if (!emailAllowed) return res.status(429).json({ error: 'Este email atingiu o limite de tentativas de registo. Tente novamente mais tarde.' });
      const code = generateSixDigitCode();
      const shouldVerify = emailConfigured();
      const user: TenantUser = {
        id: createId('usr'),
        storeId: createId('store'),
        accountId: '',
        name: String(name).trim(),
        email: cleanEmail,
        password: hashSecret(String(password)),
        recoveryPin: hashSecret(String(recoveryPin).trim()),
        role: 'ADMINISTRADOR',
        active: true,
        emailVerified: !shouldVerify,
      };
      user.accountId = `acct-${user.storeId}`;
      await registerStoreAdmin({
        storeId: user.storeId,
        storeName: String(storeName).trim(),
        storeSlug: `${createSlug(String(storeName))}-${user.storeId.slice(-8)}`,
        userId: user.id,
        userName: user.name,
        email: user.email,
        passwordHash: user.password!,
        recoveryPinHash: user.recoveryPin!,
        emailVerified: !shouldVerify,
        emailVerificationCodeHash: shouldVerify ? hashSecret(code) : null,
        emailVerificationExpires: shouldVerify ? Date.now() + 15 * 60 * 1000 : null,
        ownerPhone: String(phone).trim(),
        ownerAddress: String(address).trim(),
      });
      if (shouldVerify) {
        const mail = await sendEmail({
          to: user.email,
          subject: `Confirme a sua conta - ${String(storeName).trim()}`,
          text: `Olá ${user.name}, o seu código de confirmação é ${code}. Válido por 15 minutos.`,
          html: `<p>Olá <strong>${user.name}</strong>,</p><p>Confirme a sua conta de ${String(storeName).trim()} com o código:</p><h2>${code}</h2><p>Válido por 15 minutos.</p>`,
        });
        return res.json({
          requiresEmailVerification: true,
          emailSent: mail.sent,
          email: user.email,
          user: safeUser(user),
          message: mail.sent
            ? `Loja criada! Enviámos um código de confirmação para ${user.email}.`
            : 'Loja criada, mas o envio do código falhou. Utilize Reenviar Código.',
        });
      }
      return res.json({
        token: createSessionToken(user),
        user: safeUser(user),
        emailSent: false,
        message: 'Loja e conta de Administrador criadas com sucesso.',
      });
    }

    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const requester = token ? await resolveSessionUser(token) : null;
    if (!requester || requester.role !== 'ADMINISTRADOR' ||
        !(await hasStoreAdminAccess(requester.accountId, requester.id, requester.storeId))) {
      return res.status(403).json({ error: 'Para criar um operador, é necessário ser Administrador desta loja.' });
    }
    const operator = await createOperator({
      storeId: requester.storeId,
      accountId: requester.accountId,
      userId: createId('usr'),
      name: String(name),
      email: cleanEmail,
      passwordHash: hashSecret(String(password)),
      recoveryPinHash: recoveryPin ? hashSecret(String(recoveryPin).trim()) : null,
    });
    await insertAuditLog(requester.storeId, requester.name, 'CRIAR OPERADOR DE LOJA', `Novo operador: ${operator.name} (${operator.email})`);
    let emailSent = false;
    if (emailConfigured()) {
      const mail = await sendEmail({
        to: operator.email,
        subject: 'Conta de Operador criada',
        text: `Olá ${operator.name}, a sua conta de operador foi criada.`,
        html: `<p>Olá <strong>${operator.name}</strong>, a sua conta de operador foi criada.</p>`,
      });
      emailSent = mail.sent;
    }
    res.json({ user: safeUser(operator), emailSent });
  }));

  router.post('/api/auth/verify-email', asyncRoute(async (req, res) => {
    const { email, code } = req.body || {};
    if (!email || !code) return res.status(400).json({ error: 'Introduza o email e o código de confirmação.' });
    const user = await findUserByEmail(String(email));
    if (!user) return res.status(404).json({ error: 'Conta não encontrada.' });
    // A public verification endpoint must never issue a session for an already verified address.
    // Verified users must authenticate with their password through /api/auth/login.
    if (user.emailVerified) {
      return res.status(409).json({ error: 'Este email já está confirmado. Inicie sessão com a sua senha.' });
    }
    const challenge = await getLatestAuthChallenge(user.storeId, user.id, 'EMAIL_VERIFICATION');
    if (!challenge) return res.status(400).json({ error: 'Código expirado ou não solicitado. Peça um novo código.' });
    const valid = verifySecret(String(code).trim(), String(challenge.code_hash));
    const result = await recordChallengeAttempt(challenge, valid);
    if (result !== 'VERIFIED') {
      return res.status(result === 'LOCKED' ? 429 : 401).json({
        error: result === 'EXPIRED' ? 'Código expirado. Solicite outro.' :
          result === 'LOCKED' ? 'Demasiadas tentativas. Solicite outro código.' :
          'Código de confirmação incorreto.',
      });
    }
    const verified = await updateUser(user.storeId, user.id, {
      emailVerified: true,
      emailVerificationCode: null,
      emailVerificationExpires: null,
      emailVerificationAttempts: 0,
    });
    await insertAuditLog(user.storeId, user.name, 'CONFIRMAÇÃO DE EMAIL', `Email confirmado: ${user.email}`);
    res.json({ token: createSessionToken(verified), user: safeUser(verified) });
  }));

  router.post('/api/auth/resend-verification', asyncRoute(async (req, res) => {
    const user = await findUserByEmail(String(req.body?.email || ''));
    if (!user) return res.status(404).json({ error: 'Conta não encontrada.' });
    if (user.emailVerified) return res.status(409).json({ error: 'Este email já está confirmado.' });
    if (!emailConfigured()) return res.status(400).json({ emailNotConfigured: true, error: 'Serviço de email não configurado.' });
    const code = generateSixDigitCode();
    await createAuthChallenge({
      id: createId('challenge'), storeId: user.storeId, userId: user.id,
      purpose: 'EMAIL_VERIFICATION', codeHash: hashSecret(code),
      expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
    });
    await updateUser(user.storeId, user.id, {
      emailVerificationCode: hashSecret(code),
      emailVerificationExpires: Date.now() + 15 * 60 * 1000,
      emailVerificationAttempts: 0,
    });
    const config = await getTenantSnapshot(user.storeId);
    const mail = await sendEmail({
      to: user.email,
      subject: `Código de confirmação - ${config.config.name}`,
      text: `Olá ${user.name}, o seu código é ${code}. Válido por 15 minutos.`,
      html: `<p>Olá <strong>${user.name}</strong>, o seu código de confirmação é <strong>${code}</strong>. Válido por 15 minutos.</p>`,
    });
    if (!mail.sent) return res.status(502).json({ emailSent: false, error: 'Não foi possível enviar o email. Tente novamente.' });
    res.json({ emailSent: true, message: `Novo código enviado para ${user.email}.` });
  }));

  router.post('/api/auth/recover', asyncRoute(async (req, res) => {
    const { email, recoveryPin, mode } = req.body || {};
    if (!email) return res.status(400).json({ error: 'Introduza o usuário ou email da conta.' });
    const rateKey = authRateLimitKey(req, 'RECOVERY', String(email));
    if (await isAuthRateLimited(rateKey, 'RECOVERY')) {
      return res.status(429).json({ error: 'Demasiadas tentativas de recuperação. Aguarde 30 minutos e tente novamente.' });
    }
    const user = await findUserIdentifier(String(email));
    if (!user) return res.status(404).json({ error: 'Conta não encontrada no sistema.' });
    const useEmail = mode === 'email' || (!recoveryPin && mode !== 'pin');
    if (useEmail) {
      const allowed = await consumeAuthRateLimit(rateKey, 'RECOVERY', 6, 900, 1800);
      if (!allowed) return res.status(429).json({ error: 'Demasiadas tentativas de recuperação. Aguarde 30 minutos e tente novamente.' });
      if (!emailConfigured()) return res.status(400).json({ emailNotConfigured: true, error: 'Serviço de email não configurado. Utilize o PIN de recuperação.' });
      const code = generateSixDigitCode();
      await createAuthChallenge({
        id: createId('challenge'), storeId: user.storeId, userId: user.id,
        purpose: 'PASSWORD_RECOVERY', codeHash: hashSecret(code),
        expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
      });
      const config = await getTenantSnapshot(user.storeId);
      const mail = await sendEmail({
        to: user.email,
        subject: `Recuperação de senha - ${config.config.name}`,
        text: `Olá ${user.name}, o código de recuperação é ${code}. Válido por 15 minutos.`,
        html: `<p>Olá <strong>${user.name}</strong>, o código de recuperação é <strong>${code}</strong>. Válido por 15 minutos.</p>`,
      });
      if (!mail.sent) return res.status(502).json({ emailSent: false, error: 'Não foi possível enviar o email. Utilize o PIN de recuperação.' });
      return res.json({ success: true, method: 'email', emailSent: true, email: user.email, message: `Enviámos um código para ${user.email}.` });
    }
    if (!user.recoveryPin || !verifySecret(String(recoveryPin || '').trim(), user.recoveryPin)) {
      const allowed = await consumeAuthRateLimit(rateKey, 'RECOVERY', 5, 900, 1800);
      return res.status(allowed ? 401 : 429).json({
        error: allowed ? 'PIN de recuperação incorreto.' : 'Demasiadas tentativas de recuperação. Aguarde 30 minutos e tente novamente.',
      });
    }
    await clearAuthRateLimit(rateKey, 'RECOVERY');
    const resetToken = await issueResetToken(user);
    res.json({ success: true, method: 'pin', resetToken, email: user.email, message: 'Identidade verificada. Defina a nova senha.' });
  }));

  router.post('/api/auth/verify-recovery-code', asyncRoute(async (req, res) => {
    const { email, code } = req.body || {};
    if (!email || !code) return res.status(400).json({ error: 'Introduza o email e o código recebido.' });
    const user = await findUserIdentifier(String(email));
    if (!user) return res.status(404).json({ error: 'Conta não encontrada.' });
    const challenge = await getLatestAuthChallenge(user.storeId, user.id, 'PASSWORD_RECOVERY');
    if (!challenge) return res.status(400).json({ error: 'Código expirado ou não solicitado.' });
    const valid = verifySecret(String(code).trim(), String(challenge.code_hash));
    const result = await recordChallengeAttempt(challenge, valid);
    if (result !== 'VERIFIED') {
      return res.status(result === 'LOCKED' ? 429 : 401).json({ error: result === 'EXPIRED' ? 'Código expirado.' : result === 'LOCKED' ? 'Demasiadas tentativas. Solicite outro código.' : 'Código incorreto.' });
    }
    const resetToken = await issueResetToken(user);
    res.json({ success: true, resetToken, message: 'Código confirmado. Defina a nova senha.' });
  }));

  router.post('/api/auth/reset-password', asyncRoute(async (req, res) => {
    const { email, newPassword, resetToken } = req.body || {};
    if (!resetToken) return res.status(401).json({ error: 'Token de recuperação ausente ou expirado.' });
    if (!newPassword || String(newPassword).length < 8) return res.status(400).json({ error: 'A nova senha deve ter pelo menos 8 caracteres.' });
    const identity = verifyPasswordResetToken(String(resetToken));
    if (!identity) return res.status(401).json({ error: 'Sessão de recuperação inválida. Tente novamente.' });
    const user = await findUserById(identity.storeId, identity.id);
    if (!user) return res.status(404).json({ error: 'Utilizador não encontrado.' });
    const identifier = String(email || '').trim().toLowerCase();
    if (identifier && identifier !== user.email.toLowerCase() && identifier !== user.name.trim().toLowerCase()) {
      return res.status(401).json({ error: 'A conta indicada não corresponde ao token de recuperação.' });
    }
    const challenge = await getLatestAuthChallenge(user.storeId, user.id, 'PASSWORD_RECOVERY');
    if (!challenge || !verifySecret(String(resetToken), String(challenge.code_hash))) {
      return res.status(401).json({ error: 'Token de recuperação expirado ou já utilizado.' });
    }
    const result = await recordChallengeAttempt(challenge, true);
    if (result !== 'VERIFIED') return res.status(401).json({ error: 'Token de recuperação expirado ou já utilizado.' });
    await updateUser(user.storeId, user.id, { password: hashSecret(String(newPassword)), emailVerified: true });
    await insertAuditLog(user.storeId, user.name, 'REDEFINIÇÃO DE SENHA', `Senha redefinida para ${user.email}.`);
    res.json({ success: true, message: 'Senha redefinida com sucesso!' });
  }));

  router.get('/api/store', authenticate, asyncRoute(async (req, res) => {
    const user = req.currentUser!;
    const snapshot = await getTenantSnapshot(user.storeId);
    const movementIds = snapshot.movements
      .filter((movement) => movement.type === 'SAIDA' && !movement.reversesId)
      .map((movement) => String(movement.id));
    const allocationRows: Record<string, any>[] = [];
    for (let offset = 0; offset < movementIds.length; offset += 100) {
      const batch = movementIds.slice(offset, offset + 100);
      const rows = await supabaseRequest<Record<string, any>[]>('movement_lot_allocations', {
        query: {
          select: 'movement_id,total_cost',
          store_id: 'eq.' + user.storeId,
          movement_id: 'in.(' + batch.map((id) => JSON.stringify(id)).join(',') + ')',
          limit: '10000',
        },
      });
      allocationRows.push(...rows);
    }
    const costByMovement = new Map<string, number>();
    for (const allocation of allocationRows) {
      const id = String(allocation.movement_id);
      costByMovement.set(id, (costByMovement.get(id) || 0) + Number(allocation.total_cost || 0));
    }
    const movements = snapshot.movements.map((movement) => ({
      ...movement,
      costOfGoodsSold: costByMovement.has(String(movement.id))
        ? Number(costByMovement.get(String(movement.id))!.toFixed(2))
        : null,
    }));
    const canManageStore = user.role === 'ADMINISTRADOR' &&
      await hasStoreAdminAccess(user.accountId, user.id, user.storeId);
    res.json({
      ...snapshot,
      products: snapshot.products.filter((product) => !product.archivedAt),
      movements,
      auditLogs: canManageStore ? snapshot.auditLogs : [],
      users: canManageStore ? snapshot.users.map((user) => safeUser(user)) : [],
    });
  }));

  router.put('/api/config', authenticate, adminOnly, asyncRoute(async (req, res) => {
    const storeId = req.currentUser!.storeId;
    if (req.body?.inventoryCostMethod !== undefined &&
        !['FIFO', 'LIFO'].includes(String(req.body.inventoryCostMethod))) {
      return res.status(400).json({ error: 'O método de custeio deve ser FIFO ou LIFO.' });
    }
    const before = await getTenantSnapshot(storeId);
    const config = await updateStoreConfig(storeId, req.body || {});
    if (req.body?.defaultProfitMargin !== undefined) {
      const products = await listTenantRows('products', storeId);
      for (const product of products.filter((item) => !item.archivedAt)) {
        await updateTenantRow('products', storeId, String(product.id), calculateProduct(product, Number(config.defaultProfitMargin)));
      }
    }
    await audit(req, 'ATUALIZAR CONFIGURAÇÃO', `Configuração actualizada: ${config.name} (${config.currency}); custeio ${config.inventoryCostMethod || 'FIFO'}. Anterior: ${before.config.name}.`);
    res.json(config);
  }));

  router.post('/api/products', authenticate, asyncRoute(async (req, res) => {
    const storeId = req.currentUser!.storeId;
    const snapshot = await getTenantSnapshot(storeId);
    if (Number(req.body?.quantity || 0) > 0) {
      return res.status(409).json({ error: 'O stock inicial deve ser registado como movimento de abertura, para preservar o histórico e a valorização. Cadastre o produto com quantidade zero e registe a entrada no módulo de Movimentos.' });
    }
    const product = calculateProduct({ ...(req.body || {}), quantity: 0 }, Number(snapshot.config.defaultProfitMargin));
    const safeProduct = { ...product } as Record<string, any>;
    delete safeProduct.archivedAt;
    delete safeProduct.archivedByUserId;
    const products = await listTenantRows('products', storeId);
    if (products.some((item) => String(item.code).toLowerCase() === product.code.toLowerCase())) {
      return res.status(400).json({ error: 'Já existe um produto com este código/referência.' });
    }
    const saved = await insertTenantRow('products', storeId, safeProduct);
    await audit(req, 'CADASTRAR PRODUTO', `Produto cadastrado: ${product.code} - ${product.name} (Qtd: ${product.quantity}).`);
    res.json(saved);
  }));

  router.put('/api/products/:id', authenticate, asyncRoute(async (req, res) => {
    const storeId = req.currentUser!.storeId;
    const products = await listTenantRows('products', storeId);
    const current = products.find((item) => item.id === req.params.id);
    if (!current) return res.status(404).json({ error: 'Produto não encontrado.' });
    if (current.archivedAt) return res.status(409).json({ error: 'Este produto está arquivado e não pode ser editado.' });
    if (req.body?.code && products.some((item) => item.id !== current.id && String(item.code).toLowerCase() === String(req.body.code).trim().toLowerCase())) {
      return res.status(400).json({ error: 'Já existe outro produto com este código/referência.' });
    }
    for (const field of ['quantity', 'costPrice', 'totalCost', 'totalSale']) {
      if (req.body?.[field] !== undefined && Number(req.body[field]) !== Number(current[field] || 0)) {
        return res.status(409).json({ error: 'Quantidade e custo de stock não podem ser alterados na edição do produto. Utilize o módulo de Movimentos para registar entradas, saídas ou ajustes auditáveis.' });
      }
    }
    const config = await getTenantSnapshot(storeId);
    const updated = calculateProduct({
      ...current,
      ...req.body,
      quantity: current.quantity,
      costPrice: current.costPrice,
      totalCost: current.totalCost,
      id: current.id,
    }, Number(config.config.defaultProfitMargin));
    const safeUpdated = { ...updated } as Record<string, any>;
    delete safeUpdated.archivedAt;
    delete safeUpdated.archivedByUserId;
    const saved = await updateTenantRow('products', storeId, String(current.id), safeUpdated);
    await audit(req, 'EDITAR PRODUTO', `Produto atualizado: ${updated.code} - ${updated.name}.`);
    res.json(saved);
  }));

  router.delete('/api/products/:id', authenticate, adminOnly, asyncRoute(async (req, res) => {
    const storeId = req.currentUser!.storeId;
    const products = await listTenantRows('products', storeId);
    const product = products.find((item) => item.id === req.params.id);
    if (!product) return res.status(404).json({ error: 'Produto não encontrado.' });
    if (product.archivedAt) return res.status(409).json({ error: 'Este produto já está arquivado.' });
    if (Number(product.quantity) > 0) {
      return res.status(409).json({ error: 'Não é possível arquivar um produto com stock disponível. Registe primeiro a saída ou o ajuste auditável das unidades restantes.' });
    }
    const archivedAt = new Date().toISOString();
    await updateTenantRow('products', storeId, String(product.id), {
      archivedAt,
      archivedByUserId: req.currentUser!.id,
      updatedAt: archivedAt,
    });
    await audit(req, 'ARQUIVAR PRODUTO', `Produto arquivado; histórico preservado: ${product.code} - ${product.name}.`);
    res.json({ success: true, archivedAt, message: 'Produto arquivado. O histórico de movimentos e relatórios foi preservado.' });
  }));

  router.post('/api/categories', authenticate, asyncRoute(async (req, res) => {
    const storeId = req.currentUser!.storeId;
    const name = String(req.body?.name || '').trim();
    if (!name) return res.status(400).json({ error: 'Nome da categoria é obrigatório.' });
    const categories = await listTenantRows('categories', storeId);
    if (categories.some((item) => String(item.name).toLowerCase() === name.toLowerCase())) {
      return res.status(400).json({ error: 'Já existe uma categoria com este nome.' });
    }
    const saved = await insertTenantRow('categories', storeId, {
      id: createId('cat'), name, description: String(req.body?.description || '').trim(),
    });
    res.json(saved);
  }));

  router.put('/api/categories/:id', authenticate, asyncRoute(async (req, res) => {
    const storeId = req.currentUser!.storeId;
    const categories = await listTenantRows('categories', storeId);
    const current = categories.find((item) => item.id === req.params.id);
    if (!current) return res.status(404).json({ error: 'Categoria não encontrada.' });
    const name = String(req.body?.name || current.name).trim();
    const saved = await updateTenantRow('categories', storeId, String(current.id), {
      name,
      description: req.body?.description !== undefined ? String(req.body.description).trim() : current.description,
    });
    if (name !== current.name) {
      const products = await listTenantRows('products', storeId);
      for (const product of products.filter((item) => !item.archivedAt && item.category === current.name)) {
        await updateTenantRow('products', storeId, String(product.id), { category: name });
      }
    }
    res.json(saved);
  }));

  router.delete('/api/categories/:id', authenticate, adminOnly, asyncRoute(async (req, res) => {
    const storeId = req.currentUser!.storeId;
    const categories = await listTenantRows('categories', storeId);
    const category = categories.find((item) => item.id === req.params.id);
    if (!category) return res.status(404).json({ error: 'Categoria não encontrada.' });
    const products = await listTenantRows('products', storeId);
    if (products.some((item) => item.category === category.name)) {
      return res.status(400).json({ error: 'Não é possível eliminar uma categoria que possui produtos associados.' });
    }
    await deleteTenantRow('categories', storeId, String(category.id));
    res.json({ success: true });
  }));

  router.post('/api/suppliers', authenticate, asyncRoute(async (req, res) => {
    const storeId = req.currentUser!.storeId;
    const supplier = {
      id: createId('sup'),
      name: String(req.body?.name || '').trim(),
      company: String(req.body?.company || '').trim(),
      phone: String(req.body?.phone || '').trim(),
      email: String(req.body?.email || '').trim(),
      address: String(req.body?.address || '').trim(),
    };
    if (!supplier.name) return res.status(400).json({ error: 'Nome do fornecedor é obrigatório.' });
    res.json(await insertTenantRow('suppliers', storeId, supplier));
  }));

  router.put('/api/suppliers/:id', authenticate, asyncRoute(async (req, res) => {
    const saved = await updateTenantRow('suppliers', req.currentUser!.storeId, req.params.id, req.body || {});
    res.json(saved);
  }));

  router.delete('/api/suppliers/:id', authenticate, adminOnly, asyncRoute(async (req, res) => {
    await deleteTenantRow('suppliers', req.currentUser!.storeId, req.params.id);
    res.json({ success: true });
  }));


  router.post('/api/products/import', authenticate, asyncRoute(async (req, res) => {
    const storeId = req.currentUser!.storeId;
    const snapshot = await getTenantSnapshot(storeId);
    const items: Record<string, any>[] = Array.isArray(req.body?.products) ? req.body.products : [];
    const current = await listTenantRows('products', storeId);
    // Validate the complete import before writing anything: stock quantities must
    // enter through audited movements, never through a catalogue import.
    const archivedMatches = items.filter((item) => current.some((product) =>
      String(product.code).trim().toLowerCase() === String(item.code || '').trim().toLowerCase() && Boolean(product.archivedAt)
    ));
    if (archivedMatches.length) {
      return res.status(409).json({ error: 'A importação contém códigos de produtos arquivados. O histórico desses produtos foi preservado; não reutilize os mesmos códigos.' });
    }
    const openingStockRows = items.filter((item) => {
      const code = String(item.code || '').trim().toLowerCase();
      const exists = current.some((product) => String(product.code).trim().toLowerCase() === code);
      return !exists && Number(item.quantity || 0) > 0;
    });
    if (openingStockRows.length) {
      return res.status(409).json({ error: 'A importação contém produtos novos com quantidade inicial. Importe primeiro o catálogo sem stock e registe as quantidades pelo módulo de Movimentos, para manter o histórico auditável.' });
    }
    let count = 0;
    for (const item of items) {
      if (!item.code || !item.name) continue;
      const code = String(item.code).trim().toLowerCase();
      const existing = current.find((product) => String(product.code).trim().toLowerCase() === code);
      const next = calculateProduct({
        ...(existing || {}),
        ...item,
        ...(existing ? { quantity: existing.quantity, costPrice: existing.costPrice, totalCost: existing.totalCost } : { quantity: 0 }),
        id: existing?.id || createId('prod'),
      }, Number(snapshot.config.defaultProfitMargin));
      delete (next as Record<string, any>).archivedAt;
      delete (next as Record<string, any>).archivedByUserId;
      if (existing) {
        await updateTenantRow('products', storeId, String(existing.id), next);
        Object.assign(existing, next);
      } else {
        const saved = await insertTenantRow('products', storeId, next);
        current.push(saved);
      }
      count += 1;
    }
    await audit(req, 'IMPORTAÇÃO DE PRODUTOS', `${count} produtos importados/atualizados.`);
    res.json({ success: true, count, products: (await listTenantRows('products', storeId)).filter((product) => !product.archivedAt) });
  }));

  router.post('/api/movements', authenticate, asyncRoute(async (req, res) => {
    const { type, subType, productId, quantity, transactionQuantity, transactionUnit, observation } = req.body || {};
    const qty = Number(quantity);
    const transactionQty = Number(transactionQuantity ?? quantity);
    if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(transactionQty) || transactionQty <= 0) {
      return res.status(400).json({ error: 'Quantidade inválida. Deve ser superior a zero.' });
    }
    if (type !== 'ENTRADA' && type !== 'SAIDA') return res.status(400).json({ error: 'Tipo de movimentação inválido.' });

    const storeId = req.currentUser!.storeId;
    const products = await listTenantRows('products', storeId);
    const product = products.find((item) => String(item.id) === String(productId || ''));
    if (!product) return res.status(404).json({ error: 'Produto não encontrado nesta loja.' });
    if (product.archivedAt) return res.status(409).json({ error: 'Este produto está arquivado e não pode receber movimentos.' });

    const baseUnit = String(product.unit || 'Un');
    const requestedUnit = String(transactionUnit || baseUnit).trim();
    const configuredUnits = type === 'ENTRADA' ? product.purchaseUnits : product.saleUnits;
    const unitOptions = [{ name: baseUnit, factor: 1 }, ...(Array.isArray(configuredUnits) ? configuredUnits : [])];
    const selectedUnit = unitOptions.find((item: any) => String(item.name).trim() === requestedUnit);
    if (!selectedUnit || !Number.isFinite(Number(selectedUnit.factor)) || Number(selectedUnit.factor) <= 0) {
      return res.status(400).json({ error: 'Formato de compra/venda não configurado para este produto.' });
    }
    const factor = Number(selectedUnit.factor);
    const expectedStockQuantity = transactionQty * factor;
    if (Math.abs(qty - expectedStockQuantity) > 0.000001) {
      return res.status(400).json({ error: 'A conversão da embalagem não corresponde à quantidade de stock.' });
    }
    const suppliedEntryUnitPrice = req.body?.unitPrice;
    if (type === 'ENTRADA' && suppliedEntryUnitPrice !== undefined &&
        (!Number.isFinite(Number(suppliedEntryUnitPrice)) || Number(suppliedEntryUnitPrice) < 0)) {
      return res.status(400).json({ error: 'O custo de aquisição deve ser um valor numérico igual ou superior a zero.' });
    }
    const basePrice = type === 'ENTRADA' ? Number(product.costPrice) : Number(product.sellingPrice);
    const packageUnitPrice = type === 'ENTRADA' && suppliedEntryUnitPrice !== undefined
      ? Number(Number(suppliedEntryUnitPrice).toFixed(2))
      : Number((basePrice * factor).toFixed(2));
    const responsible = `${req.currentUser!.name} (${req.currentUser!.role === 'ADMINISTRADOR' ? 'ADM' : 'Operador'})`;
    const result = await applyStockMovement({
      storeId,
      productId: String(productId || ''),
      type,
      quantity: qty,
      transactionQuantity: transactionQty,
      transactionUnit: requestedUnit,
      unitPrice: packageUnitPrice,
      subType: String(subType || ''),
      responsible,
      observation: String(observation || '').trim(),
      movementId: createId('mov'),
      logId: createId('log'),
    });
    res.json(result);
  }));

  router.post('/api/movements/:id/reverse', authenticate, asyncRoute(async (req, res) => {
    const responsible = `${req.currentUser!.name} (${req.currentUser!.role === 'ADMINISTRADOR' ? 'ADM' : 'Operador'})`;
    const result = await reverseStockMovement({
      storeId: req.currentUser!.storeId,
      movementId: req.params.id,
      reversalMovementId: createId('mov'),
      logId: createId('log'),
      responsible,
    });
    res.json(result);
  }));

  router.put('/api/users/:id', authenticate, adminOnly, asyncRoute(async (req, res) => {
    const storeId = req.currentUser!.storeId;
    if (req.params.id === req.currentUser!.id && req.body?.active === false) {
      return res.status(400).json({ error: 'Não pode desativar a sua própria conta de Administrador.' });
    }
    const updates: Record<string, unknown> = {};
    if (req.body?.name !== undefined) updates.name = String(req.body.name).trim();
    if (req.body?.active !== undefined) updates.active = Boolean(req.body.active);
    if (req.body?.password && String(req.body.password).length >= 4) updates.password = hashSecret(String(req.body.password));
    if (req.body?.recoveryPin && String(req.body.recoveryPin).trim().length >= 4) updates.recoveryPin = hashSecret(String(req.body.recoveryPin).trim());
    const saved = await updateUser(storeId, req.params.id, updates);
    await audit(req, 'ATUALIZAR UTILIZADOR', `Dados/acesso atualizados para ${saved.name} (${saved.email}).`);
    res.json(safeUser(saved));
  }));

  router.delete('/api/users/:id', authenticate, adminOnly, asyncRoute(async (req, res) => {
    if (req.params.id === req.currentUser!.id) return res.status(400).json({ error: 'Não pode eliminar a sua própria conta.' });
    const target = await findUserById(req.currentUser!.storeId, req.params.id);
    if (!target) return res.status(404).json({ error: 'Utilizador não encontrado nesta loja.' });
    await deleteTenantUser(req.currentUser!.storeId, target.id);
    await audit(req, 'ELIMINAR UTILIZADOR', `Utilizador removido: ${target.name} (${target.email}).`);
    res.json({ success: true });
  }));

  return router;
}

export { makeRouter as createTenantApiRouter };
