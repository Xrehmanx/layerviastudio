import { one } from './db';

export type Mail = {
  to: string;
  subject: string;
  text: string;
  replyTo?: string;
};

// Sends email with Resend when RESEND_API_KEY is set. Without a key the email is skipped
// and logged, so the rest of the action still succeeds.
export async function sendEmail(mail: Mail): Promise<{ sent: boolean; skipped?: boolean; error?: string }> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM || 'Layervia Studio <onboarding@resend.dev>';
  if (!key) {
    console.warn('[email skipped: RESEND_API_KEY is not set]', mail.subject, '->', mail.to);
    return { sent: false, skipped: true };
  }
  if (!mail.to || !mail.to.includes('@')) {
    console.warn('[email skipped: no address]', mail.subject);
    return { sent: false, skipped: true };
  }
  try {
    const body: Record<string, unknown> = {
      from,
      to: [mail.to],
      subject: mail.subject,
      text: mail.text,
    };
    if (mail.replyTo && mail.replyTo.includes('@')) body.reply_to = mail.replyTo;
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      console.error('[email failed]', res.status, detail.slice(0, 300));
      return { sent: false, error: 'Email provider returned an error.' };
    }
    return { sent: true };
  } catch (err) {
    console.error('[email error]', err instanceof Error ? err.message : String(err));
    return { sent: false, error: 'Email request failed.' };
  }
}

export function adminEmail(): string {
  return process.env.ADMIN_EMAIL || '';
}

export function fmtMoney(amount: number | string, currency: string): string {
  const n = Number(amount) || 0;
  const s = n.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  return currency === 'USD' ? `$${s}` : `Rs ${s}`;
}

export async function clientEmail(clientId: string): Promise<string> {
  try {
    const row = await one<{ email: string }>('select email from neon_auth."user" where id = $1', [clientId]);
    return row?.email || '';
  } catch {
    return '';
  }
}
