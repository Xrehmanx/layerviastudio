import { neon } from '@neondatabase/serverless';

let cachedUrl = '';
let cachedSql: ReturnType<typeof neon> | null = null;

function getSql() {
  const raw = process.env.DATABASE_URL || '';
  if (!raw) throw new Error('DATABASE_URL is not configured.');
  // The SDK's HTTP driver does not accept connection-string query parameters.
  const u = new URL(raw);
  u.search = '';
  const url = u.toString();
  if (!cachedSql || cachedUrl !== url) {
    cachedUrl = url;
    cachedSql = neon(url);
  }
  return cachedSql;
}

export async function q(text: string, params: unknown[] = []): Promise<Record<string, any>[]> {
  const result = await (getSql() as any).query(text, params);
  if (Array.isArray(result)) return result as Record<string, any>[];
  return (result?.rows || []) as Record<string, any>[];
}

export async function one<T = Record<string, any>>(text: string, params: unknown[] = []): Promise<T | null> {
  const rows = await q(text, params);
  return (rows[0] as T) || null;
}

export async function bumpRateLimit(key: string, limit: number, windowSeconds: number): Promise<boolean> {
  const row = await one<{ allowed: boolean }>(
    'select public.bump_rate_limit($1, $2, $3) as allowed',
    [key, limit, windowSeconds],
  );
  return row?.allowed === true;
}
