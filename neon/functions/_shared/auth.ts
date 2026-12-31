import { createRemoteJWKSet, jwtVerify } from 'jose';
import { one } from './db';

export type AuthedUser = { id: string; email: string | null };

let jwksUrl = '';
let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;

function getJwks() {
  const url = process.env.NEON_AUTH_JWKS_URL || '';
  if (!url) throw new Error('NEON_AUTH_JWKS_URL is not configured.');
  if (!jwks || jwksUrl !== url) {
    jwksUrl = url;
    jwks = createRemoteJWKSet(new URL(url));
  }
  return jwks;
}

export function bearer(req: Request): string | null {
  const header = req.headers.get('Authorization') || req.headers.get('authorization') || '';
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

// Verifies the Neon Auth JWT (EdDSA) with the branch JWKS. Returns null when missing or invalid.
export async function requireUser(req: Request): Promise<AuthedUser | null> {
  const token = bearer(req);
  if (!token) return null;
  try {
    const base = process.env.NEON_AUTH_BASE_URL || '';
    const issuer = base ? new URL(base).origin : undefined;
    const { payload } = await jwtVerify(token, getJwks(), issuer ? { issuer } : undefined);
    const sub = typeof payload.sub === 'string' ? payload.sub : '';
    if (!sub) return null;
    const email = typeof payload.email === 'string' ? payload.email : null;
    return { id: sub, email };
  } catch (err) {
    console.warn('[auth] token check failed:', err instanceof Error ? err.message : String(err));
    return null;
  }
}

export async function isAdminRole(userId: string): Promise<boolean> {
  const row = await one<{ role: string }>('select role from public.profiles where id = $1', [userId]);
  return row?.role === 'admin';
}

export async function hasActiveMfa(userId: string): Promise<boolean> {
  const row = await one<{ active: boolean }>(
    'select exists (select 1 from public.admin_mfa_sessions where user_id = $1 and expires_at > now()) as active',
    [userId],
  );
  return row?.active === true;
}

export type AdminGuard =
  | { user: AuthedUser; ok: true }
  | { ok: false; error: string; status: number; code?: string };

export async function requireAdmin(req: Request, opts: { allowWithoutMfa?: boolean } = {}): Promise<AdminGuard> {
  const user = await requireUser(req);
  if (!user) return { ok: false, error: 'Please log in again.', status: 401, code: 'unauthorized' };
  if (!(await isAdminRole(user.id))) return { ok: false, error: 'Admins only.', status: 403, code: 'forbidden' };
  if (!opts.allowWithoutMfa && !(await hasActiveMfa(user.id))) {
    return { ok: false, error: 'Two-factor sign-in is required for admin actions.', status: 403, code: 'mfa_required' };
  }
  return { ok: true, user };
}
