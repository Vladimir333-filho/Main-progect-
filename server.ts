import express, { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import nodemailer from 'nodemailer';
import { supabaseRequest } from './server/supabase.ts';
import { createTenantApiRouter } from './server/tenant-api.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_FILE = process.env.VERCEL
  ? path.join('/tmp', 'estoque-pro-store.json')
  : path.join(__dirname, 'data', 'store.json');

interface StoreConfig {
  name: string;
  location: string;
  manager: string;
  conferenceDate: string;
  phone: string;
  email: string;
  mainSupplier: string;
  supplierContact: string;
  defaultProfitMargin: number;
  currency: string;
}

interface Product {
  id: string;
  code: string;
  name: string;
  category: string;
  description: string;
  unit: string;
  quantity: number;
  minQuantity: number;
  costPrice: number;
  profitMargin: number;
  sellingPrice: number;
  totalCost: number;
  totalSale: number;
  status: 'OK' | 'BAIXO' | 'FORA';
  updatedAt: string;
}

interface Category {
  id: string;
  name: string;
  description: string;
}

interface Supplier {
  id: string;
  name: string;
  company: string;
  phone: string;
  email: string;
  address: string;
}

interface Movement {
  id: string;
  date: string;
  type: 'ENTRADA' | 'SAIDA';
  subType: string;
  productId: string;
  productCode: string;
  productName: string;
  category: string;
  quantity: number;
  unitPrice: number;
  totalValue: number;
  responsible: string;
  observation: string;
  reversed?: boolean;
  reversesId?: string;
}

interface AuditLog {
  id: string;
  timestamp: string;
  user: string;
  action: string;
  details: string;
}

interface AppUserRecord {
  id: string;
  name: string;
  email: string;
  password?: string;
  recoveryPin?: string;
  role: 'ADMINISTRADOR' | 'OPERADOR';
  active: boolean;
  emailVerified?: boolean;
  emailVerificationCode?: string;
  emailVerificationExpires?: number;
  emailVerificationAttempts?: number;
}

interface DBData {
  config: StoreConfig;
  products: Product[];
  categories: Category[];
  suppliers: Supplier[];
  movements: Movement[];
  auditLogs: AuditLog[];
  users: AppUserRecord[];
}

interface AuthenticatedRequest extends Request {
  currentUser?: AppUserRecord;
}

const initialData: DBData = {
  config: {
    name: 'Loja Online',
    location: 'Luanda, Angola',
    manager: 'Administrador',
    conferenceDate: new Date().toISOString().split('T')[0],
    phone: '',
    email: '',
    mainSupplier: '',
    supplierContact: '',
    defaultProfitMargin: 30,
    currency: 'Kz',
  },
  categories: [
    { id: 'cat-1', name: 'Geral', description: 'Categoria padrão de produtos' },
  ],
  suppliers: [],
  products: [],
  movements: [],
  auditLogs: [
    {
      id: 'log-1',
      timestamp: new Date().toISOString(),
      user: 'Sistema',
      action: 'SISTEMA INICIALIZADO',
      details: 'Base de dados limpa e pronta para receber dados reais.',
    },
  ],
  users: [],
};

// In-memory short-lived password reset tokens: token -> { email, expiresAt }
const resetTokens = new Map<string, { email: string; expiresAt: number }>();
// In-memory short-lived email recovery codes: identifier -> { email, codeHash, expiresAt, attempts }
const recoveryCodes = new Map<
  string,
  { email: string; codeHash: string; expiresAt: number; attempts: number }
>();

function isValidEmailAddress(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim());
}

// Email delivery stays explicitly disabled until a verified sender domain is configured.
function isEmailConfigured(): boolean {
  const hasProvider = Boolean(
    process.env.RESEND_API_KEY || (process.env.SMTP_USER && process.env.SMTP_PASS)
  );
  return process.env.EMAIL_DELIVERY_ENABLED === 'true' && hasProvider;
}

async function sendTransactionalEmail(params: {
  to: string;
  subject: string;
  text: string;
  html: string;
}): Promise<{ sent: boolean; provider: string; error?: string }> {
  const to = String(params.to || '').trim();
  if (!isEmailConfigured()) {
    return { sent: false, provider: 'disabled', error: 'Envio de email temporariamente desativado até configurar um domínio remetente verificado.' };
  }
  if (!isValidEmailAddress(to)) {
    return { sent: false, provider: 'invalid-email', error: 'Endereço de email inválido.' };
  }

  if (process.env.RESEND_API_KEY) {
    try {
      const from = process.env.SMTP_FROM || 'Gestão de Estoque Pro <onboarding@resend.dev>';
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        },
        body: JSON.stringify({
          from,
          to: [to],
          subject: params.subject,
          text: params.text,
          html: params.html,
        }),
      });
      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        return { sent: false, provider: 'resend', error: errBody || `HTTP ${res.status}` };
      }
      return { sent: true, provider: 'resend' };
    } catch (err: any) {
      return { sent: false, provider: 'resend', error: err?.message || 'Erro ao contactar Resend.' };
    }
  }

  if (process.env.SMTP_USER && process.env.SMTP_PASS) {
    try {
      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST || 'smtp.gmail.com',
        port: Number(process.env.SMTP_PORT || 465),
        secure: process.env.SMTP_SECURE !== 'false',
        auth: {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASS,
        },
      });
      await transporter.sendMail({
        from: process.env.SMTP_FROM || process.env.SMTP_USER,
        to,
        subject: params.subject,
        text: params.text,
        html: params.html,
      });
      return { sent: true, provider: 'smtp' };
    } catch (err: any) {
      return { sent: false, provider: 'smtp', error: err?.message || 'Erro SMTP.' };
    }
  }

  return {
    sent: false,
    provider: 'none',
    error: 'Serviço de email (SMTP ou RESEND_API_KEY) não configurado.',
  };
}

function generateSixDigitCode(): string {
  return String(crypto.randomInt(100000, 999999));
}

function hashSecret(value: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(value, salt, 32).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

function verifySecret(value: string, stored?: string): boolean {
  if (!stored) return false;
  if (stored.startsWith('scrypt:')) {
    const [, salt, hash] = stored.split(':');
    if (!salt || !hash) return false;
    const derived = crypto.scryptSync(value, salt, 32).toString('hex');
    return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(derived, 'hex'));
  }
  // Legacy plaintext compatibility
  return value === stored;
}

function sanitizeUser(u: AppUserRecord) {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    active: u.active,
    emailVerified: u.emailVerified !== false,
  };
}

function readDB(): DBData {
  try {
    if (!fs.existsSync(path.dirname(DATA_FILE))) {
      fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    }
    if (!fs.existsSync(DATA_FILE)) {
      const seed = { ...initialData };
      fs.writeFileSync(DATA_FILE, JSON.stringify(seed, null, 2), 'utf-8');
      return seed;
    }
    const raw = fs.readFileSync(DATA_FILE, 'utf-8');
    const parsed: DBData = JSON.parse(raw);
    if ('secret' in parsed) {
      delete parsed.secret;
      writeDB(parsed);
    }
    return parsed;
  } catch (err) {
    console.error('Error reading DB:', err);
    return { ...initialData };
  }
}

function writeDB(data: DBData) {
  try {
    if (!fs.existsSync(path.dirname(DATA_FILE))) {
      fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    }
    fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), 'utf-8');
  } catch (err) {
    console.error('Error writing DB:', err);
  }
}


let developmentSessionSecret: string | undefined;

function getSessionSecret(): string {
  const configured = process.env.SESSION_SECRET;
  if (configured && Buffer.byteLength(configured, 'utf8') >= 32) return configured;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('SESSION_SECRET é obrigatório em produção e deve ter pelo menos 32 bytes.');
  }
  if (!developmentSessionSecret) developmentSessionSecret = crypto.randomBytes(48).toString('hex');
  return developmentSessionSecret;
}

function createSessionToken(user: AppUserRecord, secret: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      id: user.id,
      role: user.role,
      exp: Date.now() + 1000 * 60 * 60 * 24 * 7, // 7 days
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifySessionToken(token: string, secret: string): { id: string; role: string; exp: number } | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [payload, sig] = parts;
    const expected = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
    if (sig.length !== expected.length) return null;
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8'));
    if (!decoded.id || !decoded.exp || decoded.exp < Date.now()) return null;
    return decoded;
  } catch {
    return null;
  }
}

function calculateProductStatusAndTotals(prod: Partial<Product>, defaultMargin: number): Product {
  const costPrice = Math.max(0, Number(prod.costPrice) || 0);
  const profitMargin = prod.profitMargin !== undefined ? Math.max(0, Number(prod.profitMargin)) : defaultMargin;
  const sellingPrice = costPrice * (1 + profitMargin / 100);
  const quantity = Math.max(0, Number(prod.quantity) || 0);
  const minQuantity = Math.max(0, Number(prod.minQuantity) || 0);

  let status: 'OK' | 'BAIXO' | 'FORA' = 'OK';
  if (quantity <= 0) {
    status = 'FORA';
  } else if (quantity <= minQuantity) {
    status = 'BAIXO';
  }

  return {
    id: prod.id || 'prod-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
    code: String(prod.code || 'REF-000').trim(),
    name: String(prod.name || 'Produto Sem Nome').trim(),
    category: String(prod.category || 'Geral').trim(),
    description: String(prod.description || '').trim(),
    unit: String(prod.unit || 'Un').trim(),
    quantity,
    minQuantity,
    costPrice,
    profitMargin,
    sellingPrice: Number(sellingPrice.toFixed(2)),
    totalCost: Number((quantity * costPrice).toFixed(2)),
    totalSale: Number((quantity * sellingPrice).toFixed(2)),
    status,
    updatedAt: new Date().toISOString(),
  };
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    return res.status(401).json({ error: 'Sessão expirada ou não autenticada.' });
  }
  const db = readDB();
  const decoded = verifySessionToken(token, getSessionSecret());
  if (!decoded) {
    return res.status(401).json({ error: 'Sessão inválida ou expirada. Inicie sessão novamente.' });
  }
  const user = db.users.find((u) => u.id === decoded.id);
  if (!user || !user.active) {
    return res.status(401).json({ error: 'Utilizador inativo ou não encontrado.' });
  }
  req.currentUser = user;
  next();
}

function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (!req.currentUser || req.currentUser.role !== 'ADMINISTRADOR') {
    return res.status(403).json({ error: 'Acesso negado. Operação exclusiva para Administradores.' });
  }
  next();
}

export const app = express();
// Vercel terminates the public request before forwarding it to this Express app.
app.set('trust proxy', 1);
app.use(express.json({ limit: '10mb' }));

// Supabase connectivity probe. Never returns keys, credentials or row contents.
app.get('/api/health/storage', async (_req, res) => {
  try {
    await supabaseRequest<Array<{ id: string }>>('stores', {
      query: { select: 'id', limit: '1' },
    });
    return res.json({ configured: true, connected: true, provider: 'supabase' });
  } catch (error: any) {
    const missingConfig =
      !process.env.SUPABASE_URL ||
      !(process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY);
    return res.status(503).json({
      configured: !missingConfig,
      connected: false,
      provider: 'supabase',
      error: missingConfig
        ? 'Configure SUPABASE_URL e SUPABASE_SECRET_KEY no ambiente do servidor.'
        : 'Não foi possível estabelecer ligação ao armazenamento.',
    });
  }
});

// Multi-tenant Supabase API. Mounted before legacy routes so all migrated endpoints use store-scoped persistence.
app.use(createTenantApiRouter(sendTransactionalEmail, isEmailConfigured));

// Public Bootstrap Info (no sensitive data)
app.get('/api/auth/bootstrap', (_req, res) => {
  const db = readDB();
  res.json({
    hasUsers: db.users.length > 0,
    storeName: db.config.name,
    currency: db.config.currency,
    emailConfigured: isEmailConfigured(),
  });
});

// Current authenticated user
app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ user: sanitizeUser(req.currentUser!) });
});

// Auth Login
app.post('/api/auth/login', (req, res) => {
  const db = readDB();
  if (db.users.length === 0) {
    return res.status(404).json({
      code: 'NO_USERS',
      error: 'Ainda não existe nenhuma conta criada. Clique em "Criar Conta" para registar o Administrador.',
    });
  }
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: 'Preencha o usuário/email e a senha.' });
  }
  const identifier = String(email).trim().toLowerCase();
  const user = db.users.find(
    (u) => u.email.toLowerCase() === identifier || u.name.toLowerCase() === identifier
  );
  if (!user || !verifySecret(String(password), user.password)) {
    return res.status(401).json({ error: 'Credenciais inválidas. Verifique o usuário e a senha.' });
  }
  if (!user.active) {
    return res.status(403).json({ error: 'Esta conta está desativada. Contacte o Administrador.' });
  }
  if (user.emailVerified === false) {
    return res.status(403).json({
      code: 'EMAIL_NOT_VERIFIED',
      email: user.email,
      error: 'O seu email ainda não foi confirmado. Introduza o código enviado para o seu email.',
    });
  }

  // Upgrade legacy plaintext password on successful login
  if (user.password && !user.password.startsWith('scrypt:')) {
    user.password = hashSecret(String(password));
    writeDB(db);
  }

  const token = createSessionToken(user, getSessionSecret());
  res.json({ token, user: sanitizeUser(user) });
});

// Verify Registration Email Code
app.post('/api/auth/verify-email', (req, res) => {
  const db = readDB();
  const { email, code } = req.body;
  if (!email || !code) {
    return res.status(400).json({ error: 'Introduza o email e o código de confirmação.' });
  }
  const identifier = String(email).trim().toLowerCase();
  const userIdx = db.users.findIndex(
    (u) => u.email.toLowerCase() === identifier || u.name.toLowerCase() === identifier
  );
  if (userIdx === -1) {
    return res.status(404).json({ error: 'Conta não encontrada.' });
  }

  const user = db.users[userIdx];
  if (user.emailVerified !== false) {
    const token = createSessionToken(user, getSessionSecret());
    return res.json({ token, user: sanitizeUser(user) });
  }

  if (!user.emailVerificationExpires || user.emailVerificationExpires < Date.now()) {
    return res.status(400).json({ error: 'Código expirado. Solicite o reenvio do código.' });
  }

  const attempts = (user.emailVerificationAttempts || 0) + 1;
  if (attempts > 5) {
    return res.status(429).json({ error: 'Demasiadas tentativas. Solicite um novo código.' });
  }

  if (!verifySecret(String(code).trim(), user.emailVerificationCode)) {
    db.users[userIdx].emailVerificationAttempts = attempts;
    writeDB(db);
    return res.status(401).json({ error: 'Código de confirmação incorreto.' });
  }

  db.users[userIdx].emailVerified = true;
  db.users[userIdx].emailVerificationCode = undefined;
  db.users[userIdx].emailVerificationExpires = undefined;
  db.users[userIdx].emailVerificationAttempts = 0;
  db.auditLogs.unshift({
    id: 'log-' + Date.now(),
    timestamp: new Date().toISOString(),
    user: user.name,
    action: 'CONFIRMAÇÃO DE EMAIL',
    details: `Email confirmado com sucesso: ${user.email}`,
  });
  writeDB(db);

  const token = createSessionToken(db.users[userIdx], getSessionSecret());
  res.json({ token, user: sanitizeUser(db.users[userIdx]) });
});

// Resend Email Verification Code
app.post('/api/auth/resend-verification', async (req, res) => {
  const db = readDB();
  const { email } = req.body;
  if (!email) {
    return res.status(400).json({ error: 'Informe o email da conta.' });
  }
  const identifier = String(email).trim().toLowerCase();
  const userIdx = db.users.findIndex(
    (u) => u.email.toLowerCase() === identifier || u.name.toLowerCase() === identifier
  );
  if (userIdx === -1) {
    return res.status(404).json({ error: 'Conta não encontrada.' });
  }
  const user = db.users[userIdx];
  const code = generateSixDigitCode();
  db.users[userIdx].emailVerificationCode = hashSecret(code);
  db.users[userIdx].emailVerificationExpires = Date.now() + 15 * 60 * 1000;
  db.users[userIdx].emailVerificationAttempts = 0;
  writeDB(db);

  const mailRes = await sendTransactionalEmail({
    to: user.email,
    subject: `Código de Confirmação - ${db.config.name}`,
    text: `Olá ${user.name}, o seu código de confirmação é: ${code}. Válido por 15 minutos.`,
    html: `<div style="font-family:sans-serif;max-width:520px;margin:auto;padding:24px;border:1px solid #e2e8f0;border-radius:16px"><h2 style="color:#0f172a;margin-top:0">${db.config.name}</h2><p>Olá <strong>${user.name}</strong>,</p><p>Utilize o código abaixo para confirmar a sua conta no sistema <strong>Gestão de Estoque Pro</strong>:</p><div style="font-size:28px;font-weight:800;letter-spacing:6px;background:#ecfdf5;color:#065f46;padding:14px 20px;border-radius:12px;text-align:center;margin:20px 0">${code}</div><p style="font-size:12px;color:#64748b">Este código expira em 15 minutos.</p></div>`,
  });

  if (!mailRes.sent) {
    return res.status(400).json({
      emailSent: false,
      emailNotConfigured: !isEmailConfigured(),
      error: isEmailConfigured()
        ? `Não foi possível enviar o email: ${mailRes.error}`
        : 'Serviço de email (SMTP / RESEND_API_KEY) não configurado no servidor.',
    });
  }

  res.json({
    emailSent: true,
    message: `Novo código de confirmação enviado para ${user.email}.`,
  });
});

// Password Recovery Step 1: Supports Email Code OR Recovery PIN
app.post('/api/auth/recover', async (req, res) => {
  const db = readDB();
  const { email, recoveryPin, mode } = req.body;
  if (!email) {
    return res.status(400).json({ error: 'Introduza o usuário ou email da conta.' });
  }
  const identifier = String(email).trim().toLowerCase();
  const user = db.users.find(
    (u) => u.email.toLowerCase() === identifier || u.name.toLowerCase() === identifier
  );
  if (!user) {
    return res.status(404).json({ error: 'Conta não encontrada no sistema.' });
  }

  const useEmailMode = mode === 'email' || (!recoveryPin && mode !== 'pin');

  if (useEmailMode) {
    if (!isEmailConfigured()) {
      return res.status(400).json({
        emailSent: false,
        emailNotConfigured: true,
        error:
          'O envio de email não está configurado no servidor (SMTP / RESEND_API_KEY). Utilize o seu PIN de recuperação.',
      });
    }
    const code = generateSixDigitCode();
    recoveryCodes.set(user.email.toLowerCase(), {
      email: user.email.toLowerCase(),
      codeHash: hashSecret(code),
      expiresAt: Date.now() + 15 * 60 * 1000,
      attempts: 0,
    });

    const mailRes = await sendTransactionalEmail({
      to: user.email,
      subject: `Recuperação de Senha - ${db.config.name}`,
      text: `Olá ${user.name}, o seu código para redefinir a senha é: ${code}. Válido por 15 minutos.`,
      html: `<div style="font-family:sans-serif;max-width:520px;margin:auto;padding:24px;border:1px solid #e2e8f0;border-radius:16px"><h2 style="color:#0f172a;margin-top:0">Recuperação de Senha</h2><p>Olá <strong>${user.name}</strong>,</p><p>Recebemos um pedido para redefinir a senha da sua conta em <strong>${db.config.name}</strong>. Introduza o código abaixo na aplicação:</p><div style="font-size:28px;font-weight:800;letter-spacing:6px;background:#eef2ff;color:#3730a3;padding:14px 20px;border-radius:12px;text-align:center;margin:20px 0">${code}</div><p style="font-size:12px;color:#64748b">Este código expira em 15 minutos. Se não pediu esta alteração, ignore este email.</p></div>`,
    });

    if (!mailRes.sent) {
      return res.status(502).json({
        emailSent: false,
        error: `Falha ao enviar email para ${user.email}: ${mailRes.error}. Pode usar o PIN de recuperação.`,
      });
    }

    return res.json({
      success: true,
      method: 'email',
      emailSent: true,
      email: user.email,
      message: `Enviámos um código de confirmação para ${user.email}.`,
    });
  }

  // PIN Mode
  if (!recoveryPin) {
    return res.status(400).json({ error: 'Introduza o PIN de recuperação.' });
  }
  const pinInput = String(recoveryPin).trim();
  const isValidPin = user.recoveryPin
    ? verifySecret(pinInput, user.recoveryPin)
    : user.name.trim().toLowerCase() === pinInput.toLowerCase();

  if (!isValidPin) {
    return res.status(401).json({ error: 'PIN de recuperação incorreto. Contacte o Administrador.' });
  }

  const resetToken = crypto.randomBytes(24).toString('hex');
  resetTokens.set(resetToken, {
    email: user.email.toLowerCase(),
    expiresAt: Date.now() + 1000 * 60 * 10,
  });

  res.json({
    success: true,
    method: 'pin',
    resetToken,
    message: 'Identidade verificada! Defina a sua nova senha.',
  });
});

// Password Recovery Step 1b: Verify 6-digit email recovery code
app.post('/api/auth/verify-recovery-code', (req, res) => {
  const db = readDB();
  const { email, code } = req.body;
  if (!email || !code) {
    return res.status(400).json({ error: 'Introduza o email e o código recebido.' });
  }
  const identifier = String(email).trim().toLowerCase();
  const user = db.users.find(
    (u) => u.email.toLowerCase() === identifier || u.name.toLowerCase() === identifier
  );
  if (!user) {
    return res.status(404).json({ error: 'Conta não encontrada.' });
  }

  const record = recoveryCodes.get(user.email.toLowerCase());
  if (!record || record.expiresAt < Date.now()) {
    return res.status(400).json({ error: 'Código expirado ou não solicitado. Peça um novo código.' });
  }

  record.attempts += 1;
  if (record.attempts > 5) {
    recoveryCodes.delete(user.email.toLowerCase());
    return res.status(429).json({ error: 'Demasiadas tentativas. Solicite um novo código.' });
  }

  if (!verifySecret(String(code).trim(), record.codeHash)) {
    return res.status(401).json({ error: 'Código de recuperação incorreto.' });
  }

  recoveryCodes.delete(user.email.toLowerCase());
  const resetToken = crypto.randomBytes(24).toString('hex');
  resetTokens.set(resetToken, {
    email: user.email.toLowerCase(),
    expiresAt: Date.now() + 1000 * 60 * 10,
  });

  res.json({
    success: true,
    resetToken,
    message: 'Código confirmado! Defina a sua nova senha.',
  });
});

// Password Recovery Step 2: Reset password with valid resetToken
app.post('/api/auth/reset-password', async (req, res) => {
  const db = readDB();
  const { email, newPassword, resetToken } = req.body;
  if (!resetToken) {
    return res.status(401).json({ error: 'Token de recuperação ausente ou expirado.' });
  }
  const record = resetTokens.get(String(resetToken));
  const inputIdentifier = String(email || '').trim().toLowerCase();
  const targetUser = db.users.find(
    (u) =>
      record &&
      u.email.toLowerCase() === record.email &&
      (u.email.toLowerCase() === inputIdentifier || u.name.toLowerCase() === inputIdentifier)
  );
  if (!record || record.expiresAt < Date.now() || !targetUser) {
    return res.status(401).json({ error: 'Sessão de recuperação expirada. Tente novamente.' });
  }
  if (!newPassword || String(newPassword).length < 4) {
    return res.status(400).json({ error: 'A nova senha deve ter pelo menos 4 caracteres.' });
  }

  const userIdx = db.users.findIndex((u) => u.id === targetUser.id);
  if (userIdx === -1) {
    return res.status(404).json({ error: 'Utilizador não encontrado.' });
  }

  db.users[userIdx].password = hashSecret(String(newPassword));
  db.users[userIdx].emailVerified = true;
  db.auditLogs.unshift({
    id: 'log-' + Date.now(),
    timestamp: new Date().toISOString(),
    user: db.users[userIdx].name,
    action: 'REDEFINIÇÃO DE SENHA',
    details: `Senha redefinida via recuperação para ${db.users[userIdx].email}.`,
  });
  resetTokens.delete(String(resetToken));
  writeDB(db);

  if (isEmailConfigured() && isValidEmailAddress(db.users[userIdx].email)) {
    await sendTransactionalEmail({
      to: db.users[userIdx].email,
      subject: `Senha Alterada - ${db.config.name}`,
      text: `Olá ${db.users[userIdx].name}, a sua senha no sistema Gestão de Estoque Pro foi redefinida com sucesso.`,
      html: `<div style="font-family:sans-serif;max-width:520px;margin:auto;padding:24px;border:1px solid #e2e8f0;border-radius:16px"><h2 style="color:#0f172a;margin-top:0">Senha Redefinida</h2><p>Olá <strong>${db.users[userIdx].name}</strong>,</p><p>Confirmamos que a senha da sua conta em <strong>${db.config.name}</strong> foi alterada com sucesso.</p></div>`,
    });
  }

  res.json({ success: true, message: 'Senha redefinida com sucesso!' });
});

// Store Data (Authenticated)
app.get('/api/store', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = readDB();
  const isAdmin = req.currentUser?.role === 'ADMINISTRADOR';
  res.json({
    config: db.config,
    products: db.products,
    categories: db.categories,
    suppliers: db.suppliers,
    movements: db.movements,
    auditLogs: isAdmin ? db.auditLogs : [],
    users: isAdmin ? db.users.map(sanitizeUser) : [],
  });
});

// Config (Admin Only)
app.put('/api/config', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
  const db = readDB();
  db.config = { ...db.config, ...req.body };
  db.products = db.products.map((p) =>
    calculateProductStatusAndTotals(p, db.config.defaultProfitMargin)
  );
  db.auditLogs.unshift({
    id: 'log-' + Date.now(),
    timestamp: new Date().toISOString(),
    user: `${req.currentUser!.name} (${req.currentUser!.role})`,
    action: 'ATUALIZAR CONFIGURAÇÃO',
    details: `Configuração da loja atualizada: ${db.config.name} (${db.config.currency})`,
  });
  writeDB(db);
  res.json(db.config);
});

// Products CRUD
app.post('/api/products', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = readDB();
  const newProd = calculateProductStatusAndTotals(req.body, db.config.defaultProfitMargin);
  if (db.products.some((p) => p.code.toLowerCase() === newProd.code.toLowerCase())) {
    return res.status(400).json({ error: 'Já existe um produto com este código/referência.' });
  }
  db.products.push(newProd);
  db.auditLogs.unshift({
    id: 'log-' + Date.now(),
    timestamp: new Date().toISOString(),
    user: `${req.currentUser!.name} (${req.currentUser!.role})`,
    action: 'CADASTRAR PRODUTO',
    details: `Produto cadastrado: ${newProd.code} - ${newProd.name} (Qtd: ${newProd.quantity})`,
  });
  writeDB(db);
  res.json(newProd);
});

app.put('/api/products/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = readDB();
  const index = db.products.findIndex((p) => p.id === req.params.id);
  if (index === -1) return res.status(404).json({ error: 'Produto não encontrado' });

  if (
    req.body.code &&
    db.products.some(
      (p) => p.id !== req.params.id && p.code.toLowerCase() === String(req.body.code).trim().toLowerCase()
    )
  ) {
    return res.status(400).json({ error: 'Já existe outro produto com este código/referência.' });
  }

  const updated = calculateProductStatusAndTotals(
    { ...db.products[index], ...req.body, id: req.params.id },
    db.config.defaultProfitMargin
  );
  db.products[index] = updated;
  db.auditLogs.unshift({
    id: 'log-' + Date.now(),
    timestamp: new Date().toISOString(),
    user: `${req.currentUser!.name} (${req.currentUser!.role})`,
    action: 'EDITAR PRODUTO',
    details: `Produto atualizado: ${updated.code} - ${updated.name}`,
  });
  writeDB(db);
  res.json(updated);
});

app.delete('/api/products/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
  const db = readDB();
  const prod = db.products.find((p) => p.id === req.params.id);
  if (!prod) return res.status(404).json({ error: 'Produto não encontrado' });

  db.products = db.products.filter((p) => p.id !== req.params.id);
  db.auditLogs.unshift({
    id: 'log-' + Date.now(),
    timestamp: new Date().toISOString(),
    user: `${req.currentUser!.name} (${req.currentUser!.role})`,
    action: 'ELIMINAR PRODUTO',
    details: `Produto eliminado: ${prod.code} - ${prod.name} (histórico preservado)`,
  });
  writeDB(db);
  res.json({ success: true });
});

// Categories CRUD
app.post('/api/categories', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = readDB();
  const name = String(req.body.name || '').trim();
  if (!name) return res.status(400).json({ error: 'Nome da categoria é obrigatório.' });
  if (db.categories.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
    return res.status(400).json({ error: 'Já existe uma categoria com este nome.' });
  }
  const cat = {
    id: 'cat-' + Date.now(),
    name,
    description: String(req.body.description || '').trim(),
  };
  db.categories.push(cat);
  writeDB(db);
  res.json(cat);
});

app.put('/api/categories/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = readDB();
  const idx = db.categories.findIndex((c) => c.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Categoria não encontrada' });
  const oldName = db.categories[idx].name;
  const newName = String(req.body.name || oldName).trim();
  db.categories[idx] = {
    ...db.categories[idx],
    name: newName,
    description: req.body.description !== undefined ? String(req.body.description).trim() : db.categories[idx].description,
  };
  // Update products referencing renamed category
  if (oldName !== newName) {
    db.products = db.products.map((p) => (p.category === oldName ? { ...p, category: newName } : p));
  }
  writeDB(db);
  res.json(db.categories[idx]);
});

app.delete('/api/categories/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
  const db = readDB();
  const cat = db.categories.find((c) => c.id === req.params.id);
  if (!cat) return res.status(404).json({ error: 'Categoria não encontrada' });
  if (db.products.some((p) => p.category === cat.name)) {
    return res.status(400).json({ error: 'Não é possível eliminar uma categoria que possui produtos associados.' });
  }
  db.categories = db.categories.filter((c) => c.id !== req.params.id);
  writeDB(db);
  res.json({ success: true });
});

// Suppliers CRUD
app.post('/api/suppliers', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = readDB();
  const sup = {
    id: 'sup-' + Date.now(),
    name: String(req.body.name || '').trim(),
    company: String(req.body.company || '').trim(),
    phone: String(req.body.phone || '').trim(),
    email: String(req.body.email || '').trim(),
    address: String(req.body.address || '').trim(),
  };
  db.suppliers.push(sup);
  writeDB(db);
  res.json(sup);
});

app.put('/api/suppliers/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = readDB();
  const idx = db.suppliers.findIndex((s) => s.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Fornecedor não encontrado' });
  db.suppliers[idx] = { ...db.suppliers[idx], ...req.body };
  writeDB(db);
  res.json(db.suppliers[idx]);
});

app.delete('/api/suppliers/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
  const db = readDB();
  db.suppliers = db.suppliers.filter((s) => s.id !== req.params.id);
  writeDB(db);
  res.json({ success: true });
});

// Movements (Entrada / Saída)
app.post('/api/movements', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = readDB();
  const { type, subType, productId, quantity, observation } = req.body;

  const prodIndex = db.products.findIndex((p) => p.id === productId);
  if (prodIndex === -1) return res.status(404).json({ error: 'Produto não encontrado.' });

  const prod = { ...db.products[prodIndex] };
  const qty = Number(quantity);
  if (isNaN(qty) || qty <= 0) {
    return res.status(400).json({ error: 'Quantidade inválida. Deve ser superior a zero.' });
  }

  if (type === 'SAIDA') {
    if (prod.quantity < qty) {
      return res.status(400).json({
        error: `Estoque insuficiente para saída. Disponível atual: ${prod.quantity} ${prod.unit}.`,
      });
    }
    prod.quantity -= qty;
  } else if (type === 'ENTRADA') {
    prod.quantity += qty;
  } else {
    return res.status(400).json({ error: 'Tipo de movimentação inválido.' });
  }

  db.products[prodIndex] = calculateProductStatusAndTotals(prod, db.config.defaultProfitMargin);

  const responsible = `${req.currentUser!.name} (${req.currentUser!.role === 'ADMINISTRADOR' ? 'ADM' : 'Operador'})`;
  const unitPrice = type === 'ENTRADA' ? prod.costPrice : prod.sellingPrice;
  const movement: Movement = {
    id: 'mov-' + Date.now(),
    date: new Date().toISOString(),
    type,
    subType: subType || (type === 'ENTRADA' ? 'Compra de mercadorias' : 'Venda de produtos'),
    productId: prod.id,
    productCode: prod.code,
    productName: prod.name,
    category: prod.category,
    quantity: qty,
    unitPrice,
    totalValue: Number((qty * unitPrice).toFixed(2)),
    responsible,
    observation: String(observation || '').trim(),
  };

  db.movements.unshift(movement);
  db.auditLogs.unshift({
    id: 'log-' + Date.now(),
    timestamp: new Date().toISOString(),
    user: responsible,
    action: `MOVIMENTAÇÃO DE ${type}`,
    details: `${type} de ${qty} ${prod.unit} do produto ${prod.code} - ${prod.name}. Novo estoque: ${db.products[prodIndex].quantity}`,
  });

  writeDB(db);
  res.json({ movement, product: db.products[prodIndex] });
});

// Movement Reversal (Estorno com Auditoria)
app.post('/api/movements/:id/reverse', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = readDB();
  const movIndex = db.movements.findIndex((m) => m.id === req.params.id);
  if (movIndex === -1) return res.status(404).json({ error: 'Movimentação não encontrada.' });

  const original = db.movements[movIndex];
  if (original.reversed || original.reversesId) {
    return res.status(400).json({ error: 'Esta movimentação já foi estornada ou é um estorno.' });
  }

  const prodIndex = db.products.findIndex((p) => p.id === original.productId);
  if (prodIndex === -1) {
    return res.status(400).json({ error: 'O produto desta movimentação foi eliminado; estorno não disponível.' });
  }

  const prod = { ...db.products[prodIndex] };
  const reversalType: 'ENTRADA' | 'SAIDA' = original.type === 'ENTRADA' ? 'SAIDA' : 'ENTRADA';

  if (reversalType === 'SAIDA' && prod.quantity < original.quantity) {
    return res.status(400).json({
      error: `Não é possível estornar esta entrada: estoque atual (${prod.quantity}) é menor que a quantidade (${original.quantity}).`,
    });
  }

  prod.quantity = reversalType === 'ENTRADA' ? prod.quantity + original.quantity : prod.quantity - original.quantity;
  db.products[prodIndex] = calculateProductStatusAndTotals(prod, db.config.defaultProfitMargin);
  db.movements[movIndex] = { ...original, reversed: true };

  const responsible = `${req.currentUser!.name} (${req.currentUser!.role === 'ADMINISTRADOR' ? 'ADM' : 'Operador'})`;
  const reversalMovement: Movement = {
    id: 'mov-' + Date.now(),
    date: new Date().toISOString(),
    type: reversalType,
    subType: `Estorno (${original.subType})`,
    productId: prod.id,
    productCode: prod.code,
    productName: prod.name,
    category: prod.category,
    quantity: original.quantity,
    unitPrice: original.unitPrice,
    totalValue: original.totalValue,
    responsible,
    observation: `Estorno da operação ${original.id}`,
    reversesId: original.id,
  };

  db.movements.unshift(reversalMovement);
  db.auditLogs.unshift({
    id: 'log-' + Date.now(),
    timestamp: new Date().toISOString(),
    user: responsible,
    action: 'ESTORNO DE MOVIMENTAÇÃO',
    details: `Estornada movimentação ${original.id} (${original.type} de ${original.quantity} ${prod.unit} - ${prod.name}).`,
  });

  writeDB(db);
  res.json({ movement: reversalMovement, product: db.products[prodIndex] });
});

// Users CRUD (First user = public ADM creation; subsequent users = ADM only & strictly OPERADOR)
app.post('/api/users', async (req, res) => {
  const db = readDB();
  const { name, email, password, recoveryPin } = req.body;

  if (!name || !email || !password || String(password).length < 4) {
    return res.status(400).json({ error: 'Nome, email e senha (mín. 4 caracteres) são obrigatórios.' });
  }

  const cleanEmail = String(email).trim().toLowerCase();
  if (db.users.some((u) => u.email.toLowerCase() === cleanEmail)) {
    return res.status(400).json({ error: 'Já existe um utilizador com este email.' });
  }

  // Case 1: Initial Administrator setup (when no user exists yet)
  if (db.users.length === 0) {
    if (!recoveryPin || String(recoveryPin).trim().length < 4) {
      return res.status(400).json({ error: 'Defina um PIN de recuperação (mínimo 4 dígitos/caracteres).' });
    }

    const code = generateSixDigitCode();
    const shouldVerifyByEmail = isEmailConfigured() && isValidEmailAddress(String(email).trim());

    const adminUser: AppUserRecord = {
      id: 'usr-' + Date.now(),
      name: String(name).trim(),
      email: String(email).trim(),
      password: hashSecret(String(password)),
      recoveryPin: hashSecret(String(recoveryPin).trim()),
      role: 'ADMINISTRADOR',
      active: true,
      emailVerified: !shouldVerifyByEmail,
      emailVerificationCode: shouldVerifyByEmail ? hashSecret(code) : undefined,
      emailVerificationExpires: shouldVerifyByEmail ? Date.now() + 15 * 60 * 1000 : undefined,
      emailVerificationAttempts: 0,
    };

    let emailSent = false;
    let emailError: string | undefined;

    if (shouldVerifyByEmail) {
      const mailRes = await sendTransactionalEmail({
        to: adminUser.email,
        subject: `Confirme a sua Conta - ${db.config.name}`,
        text: `Olá ${adminUser.name}, bem-vindo ao Gestão de Estoque Pro! O seu código de confirmação é: ${code}.`,
        html: `<div style="font-family:sans-serif;max-width:520px;margin:auto;padding:24px;border:1px solid #e2e8f0;border-radius:16px"><h2 style="color:#0f172a;margin-top:0">${db.config.name}</h2><p>Olá <strong>${adminUser.name}</strong>,</p><p>A sua conta de <strong>Administrador</strong> foi registada! Introduza o código abaixo para confirmar o seu email e ativar o acesso:</p><div style="font-size:28px;font-weight:800;letter-spacing:6px;background:#ecfdf5;color:#065f46;padding:14px 20px;border-radius:12px;text-align:center;margin:20px 0">${code}</div><p style="font-size:12px;color:#64748b">Este código expira em 15 minutos.</p></div>`,
      });
      emailSent = mailRes.sent;
      emailError = mailRes.error;
      if (!emailSent) {
        // Fallback so an invalid/unreachable SMTP server doesn't lock out the initial admin
        adminUser.emailVerified = true;
        adminUser.emailVerificationCode = undefined;
      }
    }

    db.users.push(adminUser);
    db.config.manager = adminUser.name;
    db.auditLogs.unshift({
      id: 'log-' + Date.now(),
      timestamp: new Date().toISOString(),
      user: adminUser.name,
      action: 'CRIAÇÃO DE CONTA ADMINISTRADOR',
      details: `Administrador inicial registado: ${adminUser.email}`,
    });
    writeDB(db);

    if (emailSent) {
      return res.json({
        requiresEmailVerification: true,
        emailSent: true,
        email: adminUser.email,
        user: sanitizeUser(adminUser),
        message: `Conta criada! Enviámos um código de confirmação para ${adminUser.email}.`,
      });
    }

    const token = createSessionToken(adminUser, getSessionSecret());
    return res.json({
      token,
      user: sanitizeUser(adminUser),
      emailSent: false,
      emailNotConfigured: !isEmailConfigured(),
      emailError,
      message: isEmailConfigured()
        ? `Conta criada, mas falhou o envio do email (${emailError}). Acesso liberado.`
        : 'Conta criada! Para envio automático de emails, configure SMTP ou RESEND_API_KEY no servidor.',
    });
  }

  // Case 2: System already has an Admin -> require authenticated Admin and strictly create OPERADOR
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const decoded = token ? verifySessionToken(token, getSessionSecret()) : null;
  const requester = decoded ? db.users.find((u) => u.id === decoded.id) : null;

  if (!requester || !requester.active || requester.role !== 'ADMINISTRADOR') {
    return res.status(403).json({
      error: 'Apenas o Administrador autenticado pode criar novos Operadores de Loja.',
    });
  }

  const operatorUser: AppUserRecord = {
    id: 'usr-' + Date.now(),
    name: String(name).trim(),
    email: String(email).trim(),
    password: hashSecret(String(password)),
    recoveryPin: recoveryPin ? hashSecret(String(recoveryPin).trim()) : undefined,
    role: 'OPERADOR', // Strictly enforced
    active: true,
    emailVerified: true,
  };

  db.users.push(operatorUser);
  db.auditLogs.unshift({
    id: 'log-' + Date.now(),
    timestamp: new Date().toISOString(),
    user: `${requester.name} (ADM)`,
    action: 'CRIAR OPERADOR DE LOJA',
    details: `Novo operador cadastrado: ${operatorUser.name} (${operatorUser.email})`,
  });
  writeDB(db);

  let emailSent = false;
  if (isEmailConfigured() && isValidEmailAddress(operatorUser.email)) {
    const mailRes = await sendTransactionalEmail({
      to: operatorUser.email,
      subject: `Conta de Operador Criada - ${db.config.name}`,
      text: `Olá ${operatorUser.name}, a sua conta de Operador de Loja em ${db.config.name} foi criada pelo Administrador ${requester.name}. Utilize o seu usuário (${operatorUser.email}) e a senha definida para aceder ao sistema.`,
      html: `<div style="font-family:sans-serif;max-width:520px;margin:auto;padding:24px;border:1px solid #e2e8f0;border-radius:16px"><h2 style="color:#0f172a;margin-top:0">${db.config.name}</h2><p>Olá <strong>${operatorUser.name}</strong>,</p><p>A sua conta de <strong>Operador de Loja</strong> foi criada por <strong>${requester.name}</strong>.</p><p>Aceda à aplicação utilizando:</p><ul><li><strong>Usuário / Email:</strong> ${operatorUser.email}</li><li><strong>Senha:</strong> a senha definida pelo Administrador</li></ul></div>`,
    });
    emailSent = mailRes.sent;
  }

  res.json({ user: sanitizeUser(operatorUser), emailSent });
});

app.put('/api/users/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
  const db = readDB();
  const idx = db.users.findIndex((u) => u.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Utilizador não encontrado' });

  const target = db.users[idx];
  if (target.id === req.currentUser!.id && req.body.active === false) {
    return res.status(400).json({ error: 'Não pode desativar a sua própria conta de Administrador.' });
  }

  const updates: Partial<AppUserRecord> = {};
  if (req.body.name !== undefined) updates.name = String(req.body.name).trim();
  if (req.body.active !== undefined) updates.active = Boolean(req.body.active);
  if (req.body.password && String(req.body.password).length >= 4) {
    updates.password = hashSecret(String(req.body.password));
  }
  if (req.body.recoveryPin && String(req.body.recoveryPin).trim().length >= 4) {
    updates.recoveryPin = hashSecret(String(req.body.recoveryPin).trim());
  }

  db.users[idx] = { ...target, ...updates };
  db.auditLogs.unshift({
    id: 'log-' + Date.now(),
    timestamp: new Date().toISOString(),
    user: `${req.currentUser!.name} (ADM)`,
    action: 'ATUALIZAR UTILIZADOR',
    details: `Dados/acesso atualizados para ${db.users[idx].name} (${db.users[idx].email}).`,
  });
  writeDB(db);
  res.json(sanitizeUser(db.users[idx]));
});

app.delete('/api/users/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
  const db = readDB();
  const target = db.users.find((u) => u.id === req.params.id);
  if (!target) return res.status(404).json({ error: 'Utilizador não encontrado' });
  if (target.id === req.currentUser!.id || target.role === 'ADMINISTRADOR') {
    return res.status(400).json({ error: 'A conta de Administrador principal não pode ser eliminada.' });
  }
  db.users = db.users.filter((u) => u.id !== req.params.id);
  db.auditLogs.unshift({
    id: 'log-' + Date.now(),
    timestamp: new Date().toISOString(),
    user: `${req.currentUser!.name} (ADM)`,
    action: 'ELIMINAR OPERADOR',
    details: `Operador eliminado: ${target.name} (${target.email})`,
  });
  writeDB(db);
  res.json({ success: true });
});

// Batch import products
app.post('/api/products/import', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = readDB();
  const items: Partial<Product>[] = req.body.products || [];
  let count = 0;
  for (const item of items) {
    if (!item.code || !item.name) continue;
    const existingIdx = db.products.findIndex(
      (p) => p.code.toLowerCase() === String(item.code).trim().toLowerCase()
    );
    const newProd = calculateProductStatusAndTotals(
      {
        ...(existingIdx >= 0 ? db.products[existingIdx] : {}),
        ...item,
      },
      db.config.defaultProfitMargin
    );

    if (existingIdx >= 0) {
      db.products[existingIdx] = newProd;
    } else {
      db.products.push(newProd);
    }
    count++;
  }

  db.auditLogs.unshift({
    id: 'log-' + Date.now(),
    timestamp: new Date().toISOString(),
    user: `${req.currentUser!.name} (${req.currentUser!.role})`,
    action: 'IMPORTAÇÃO DE PRODUTOS',
    details: `${count} produtos importados/atualizados com sucesso.`,
  });

  writeDB(db);
  res.json({ success: true, count, products: db.products });
});

// Keep API failures in JSON and avoid leaking database details to clients.
app.use((error: any, _req: Request, res: Response, _next: NextFunction) => {
  console.error('API request failed:', error?.message || error);
  if (res.headersSent) return;
  const status = Number(error?.status);
  res.status(status >= 400 && status < 500 ? status : 500).json({
    error: status === 409
      ? 'Este registo já existe ou entrou em conflito com outro dado.'
      : 'Não foi possível concluir a operação. Verifique os dados e tente novamente.',
  });
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  if (!process.env.VERCEL) {
    const port = process.env.PORT || 3000;
    app.listen(port, () => {
      console.log(`Server running on http://localhost:${port}`);
    });
  }
}

startServer();
export default app;
