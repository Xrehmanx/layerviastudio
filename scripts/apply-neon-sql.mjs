// Applies the Layervia SQL files to the linked Neon branch.
// Usage: node scripts/apply-neon-sql.mjs            (all files, in order)
//        node scripts/apply-neon-sql.mjs --admin you@example.com
// Reads DATABASE_URL_UNPOOLED (or DATABASE_URL) from the environment or .env.local.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function loadEnvFile(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const i = line.indexOf('=');
    if (i < 1 || line.trim().startsWith('#')) continue;
    const key = line.slice(0, i).trim();
    const value = line.slice(i + 1).trim().replace(/^["']|["']$/g, '');
    if (!(key in process.env)) process.env[key] = value;
  }
}
loadEnvFile(path.join(root, '.env.local'));
loadEnvFile(path.join(root, '.env'));

const args = process.argv.slice(2);
const adminIndex = args.indexOf('--admin');
const adminEmail = adminIndex >= 0 ? (args[adminIndex + 1] || '').trim().toLowerCase() : '';

const connectionString = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!connectionString) {
  console.error('DATABASE_URL_UNPOOLED / DATABASE_URL is not set. Run "neon env pull" first.');
  process.exit(1);
}

const client = new pg.Client({ connectionString });
await client.connect();

try {
  if (adminEmail) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(adminEmail)) {
      throw new Error('Enter a valid email after --admin.');
    }
    const res = await client.query(
      'update public.profiles p set role = \'admin\' from neon_auth."user" u where u.id = p.id and lower(u.email) = $1',
      [adminEmail],
    );
    console.log(res.rowCount === 1 ? `Admin enabled for ${adminEmail}.` : `No profile found for ${adminEmail}. Sign up in the portal first.`);
  } else {
    const dir = path.join(root, 'neon', 'sql');
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
    for (const file of files) {
      const sql = fs.readFileSync(path.join(dir, file), 'utf8');
      await client.query('begin');
      try {
        await client.query(sql);
        await client.query('commit');
        console.log(`Applied ${file}`);
      } catch (err) {
        await client.query('rollback');
        throw new Error(`${file}: ${err.message}`);
      }
    }
    console.log('All SQL files applied.');
  }
} finally {
  await client.end();
}
