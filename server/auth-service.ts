import crypto from 'crypto';
import { findUserById, findUserByIdGlobal, hasStoreAccess, type TenantUser } from './tenant-repository.ts';

let developmentSessionSecret: string | undefined;

export function getSessionSecret(): string {
  const configured = process.env.SESSION_SECRET;
  if (configured && Buffer.byteLength(configured, 'utf8') >= 32) return configured;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('SESSION_SECRET é obrigatório em produção e deve ter pelo menos 32 bytes.');
  }
  if (!developmentSessionSecret) developmentSessionSecret = crypto.randomBytes(48).toString('hex');
  return developmentSessionSecret;
}

export function hashSecret(value: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(value, salt, 32).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifySecret(value: string, stored?: string): boolean {
  if (!stored || !stored.startsWith('scrypt:')) return false;
  const [, salt, hash] = stored.split(':');
  if (!salt || !hash || !/^[a-f0-9]{64}$/i.test(hash)) return false;
  const derived = crypto.scryptSync(value, salt, 32).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(derived, 'hex'));
}

export function createSessionToken(user: TenantUser): string {
  const payload = Buffer.from(JSON.stringify({
    id: user.id,
    storeId: user.storeId,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
  })).toString('base64url');
  const signature = crypto.createHmac('sha256', getSessionSecret()).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}

export function verifySignedToken(token: string): Record<string, any> | null {
  try {
    const [payload, signature, extra] = token.split('.');
    if (!payload || !signature || extra !== undefined) return null;
    const expected = crypto.createHmac('sha256', getSessionSecret()).update(payload).digest('base64url');
    if (signature.length !== expected.length ||
        !crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return null;
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!decoded.id || !decoded.storeId || !decoded.exp || decoded.exp < Date.now()) return null;
    return decoded;
  } catch {
    return null;
  }
}

export async function resolveSessionUser(token: string): Promise<TenantUser | null> {
  const decoded = verifySignedToken(token);
  if (!decoded) return null;
  const user = await findUserByIdGlobal(String(decoded.id));
  if (!user || !user.active || !user.accountId) return null;
  const allowed = await hasStoreAccess(user.accountId, user.id, String(decoded.storeId));
  if (!allowed) return null;
  return { ...user, storeId: String(decoded.storeId) };
}

export function createPasswordResetToken(user: TenantUser): string {
  const payload = Buffer.from(JSON.stringify({
    id: user.id,
    storeId: user.storeId,
    purpose: 'PASSWORD_RESET',
    exp: Date.now() + 10 * 60 * 1000,
  })).toString('base64url');
  const signature = crypto.createHmac('sha256', getSessionSecret()).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}

export function verifyPasswordResetToken(token: string): { id: string; storeId: string } | null {
  const decoded = verifySignedToken(token);
  if (!decoded || decoded.purpose !== 'PASSWORD_RESET') return null;
  return { id: String(decoded.id), storeId: String(decoded.storeId) };
}

export function createId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID()}`;
}

export function createSlug(value: string): string {
  const slug = value.normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return slug || `loja-${crypto.randomUUID().slice(0, 8)}`;
}

export function generateSixDigitCode(): string {
  return String(crypto.randomInt(100000, 1000000));
}
