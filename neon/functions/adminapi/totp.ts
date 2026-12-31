// Minimal RFC 6238 TOTP (SHA-1, 6 digits, 30 seconds) with base32 secrets.
// No external dependency so the admin function stays small.

import crypto from 'node:crypto';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function generateSecret(bytes = 20): string {
  const buf = crypto.randomBytes(bytes);
  let bits = 0;
  let value = 0;
  let out = '';
  for (const b of buf) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

function base32Decode(input: string): Buffer {
  const clean = input.toUpperCase().replace(/=+$/, '').replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const idx = ALPHABET.indexOf(ch);
    if (idx < 0) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function totpCode(secret: string, step: number): string {
  const key = base32Decode(secret);
  const msg = Buffer.alloc(8);
  msg.writeUInt32BE(Math.floor(step / 0x100000000), 0);
  msg.writeUInt32BE(step >>> 0, 4);
  const hmac = crypto.createHmac('sha1', key).update(msg).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary = ((hmac[offset] & 0x7f) << 24)
    | ((hmac[offset + 1] & 0xff) << 16)
    | ((hmac[offset + 2] & 0xff) << 8)
    | (hmac[offset + 3] & 0xff);
  return String(binary % 1000000).padStart(6, '0');
}

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

export function currentStep(): number {
  return Math.floor(Date.now() / 30000);
}

// Accepts the current 30-second step and one step either side.
// A code can be used only once: the step must be newer than lastUsedStep.
export function verifyTotp(secret: string, code: string, lastUsedStep: number | null): { ok: boolean; step: number } {
  const clean = String(code || '').replace(/\D/g, '');
  if (clean.length !== 6) return { ok: false, step: 0 };
  const now = currentStep();
  const minStep = typeof lastUsedStep === 'number' && lastUsedStep > 0 ? lastUsedStep : 0;
  for (const step of [now - 1, now, now + 1]) {
    if (step <= minStep) continue;
    if (safeEqual(totpCode(secret, step), clean)) return { ok: true, step };
  }
  return { ok: false, step: 0 };
}

export function otpauthUri(secret: string, email: string): string {
  const issuer = 'Layervia Studio';
  const label = encodeURIComponent(`${issuer}:${email || 'admin'}`);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}
