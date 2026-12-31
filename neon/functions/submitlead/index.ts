// Public quote form endpoint (Neon Function: submitlead).
// Validates input, checks Cloudflare Turnstile, rate limits by IP, saves a lead
// and emails the studio. Leads are never readable by the public.

import { clientIp, fail, isEmail, json, preflight, readJson, sha256Hex, str } from '../_shared/http';
import { adminEmail, sendEmail } from '../_shared/email';
import { requireUser } from '../_shared/auth';
import { bumpRateLimit, one } from '../_shared/db';

const RATE_LIMIT = 5;
const RATE_WINDOW_SECONDS = 600;

async function verifyTurnstile(token: string, ip: string): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET;
  if (!secret) {
    console.warn('TURNSTILE_SECRET is not set: Turnstile check skipped.');
    return true;
  }
  if (!token || token.length > 2048) return false;
  try {
    const form = new URLSearchParams({ secret, response: token });
    if (ip && ip !== 'unknown') form.set('remoteip', ip);
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(8000),
    });
    const data = await res.json().catch(() => ({}));
    return (data as any)?.success === true;
  } catch (err) {
    console.error('Turnstile verify error:', err instanceof Error ? err.message : String(err));
    return false;
  }
}

export default {
  async fetch(req: Request): Promise<Response> {
    if (req.method === 'OPTIONS') return preflight();
    if (req.method !== 'POST') return fail('Method not allowed.', 405);

    let body: Record<string, unknown>;
    try {
      body = await readJson(req, 20000);
    } catch (err: any) {
      return fail(err?.status === 413 ? 'Request is too large.' : 'Invalid request.', err?.status === 413 ? 413 : 400);
    }

    // Honeypot: real visitors never fill this hidden field.
    if (str(body.website, 200)) return json({ ok: true, id: null });

    const name = str(body.name, 120);
    const email = str(body.email, 254).toLowerCase();
    const phone = str(body.phone, 40);
    const service = str(body.service, 120);
    const market = str(body.market, 60);
    const message = str(body.message, 5000);
    const turnstileToken = str(body.turnstileToken, 2048);

    if (name.length < 2) return fail('Please enter your name.', 400);
    if (!isEmail(email)) return fail('Please enter a valid email address.', 400);
    if (service.length < 1) return fail('Please choose what you need.', 400);
    if (market.length < 1) return fail('Please choose your market.', 400);
    if (message.length < 1) return fail('Please add a short project note.', 400);

    const ip = clientIp(req);

    // Rate limit before any other work.
    try {
      const allowed = await bumpRateLimit('lead:' + (await sha256Hex(ip)), RATE_LIMIT, RATE_WINDOW_SECONDS);
      if (!allowed) {
        return fail('Too many requests. Please wait a few minutes or message us on WhatsApp.', 429, 'rate_limited');
      }
    } catch (err) {
      console.error('Rate limit error:', err instanceof Error ? err.message : String(err));
      return fail('The form is busy right now. Please try again in a minute.', 503);
    }

    const human = await verifyTurnstile(turnstileToken, ip);
    if (!human) return fail('Verification failed. Please complete the check and try again.', 400, 'turnstile_failed');

    // Optional: link the lead to a signed-in visitor.
    let userId: string | null = null;
    try {
      const user = await requireUser(req);
      if (user) userId = user.id;
    } catch {
      userId = null;
    }

    let lead: { id: string } | null = null;
    try {
      lead = await one<{ id: string }>(
        `insert into public.leads (name, email, phone, service, market, message, user_id)
         values ($1, $2, $3, $4, $5, $6, $7) returning id`,
        [name, email, phone, service, market, message, userId],
      );
    } catch (err) {
      console.error('Lead insert error:', err instanceof Error ? err.message : String(err));
    }
    if (!lead) {
      return fail('Could not save your request right now. Please try WhatsApp or email.', 500);
    }

    const summary = [
      `New quote request #${lead.id}`,
      '',
      `Name: ${name}`,
      `Email: ${email}`,
      phone ? `Phone: ${phone}` : null,
      `Needs: ${service}`,
      `Market: ${market}`,
      userId ? `Signed-in account: ${userId}` : 'Not signed in',
      '',
      'Project details:',
      message,
    ].filter((line) => line !== null).join('\n');

    const to = adminEmail();
    if (to) {
      const result = await sendEmail({
        to,
        subject: `New lead: ${name} (${service})`,
        text: summary,
        replyTo: email,
      });
      if (!result.sent && !result.skipped) console.warn('Lead saved but admin email failed.');
    } else {
      console.warn('ADMIN_EMAIL is not set: admin email skipped.');
    }

    try {
      await one(
        'insert into public.audit_log (actor, action, record) values ($1, $2, $3) returning id',
        [userId, 'lead.created', lead.id],
      );
    } catch (err) {
      console.warn('Audit log failed:', err instanceof Error ? err.message : String(err));
    }

    return json({ ok: true, id: lead.id });
  },
};
