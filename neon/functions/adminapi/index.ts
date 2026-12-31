// Admin-only actions (Neon Function: adminapi). Every action requires:
//   1. a valid signed-in user,
//   2. role = 'admin' in profiles,
//   3. an active TOTP session in admin_mfa_sessions (created by mfa.verify), except the
//      mfa.status / mfa.enroll / mfa.verify actions themselves.
// The database policies enforce the same rules (is_admin_mfa()), so this is a second lock.
// Mutations run with the owner connection after these checks, write an audit log row,
// and email the affected client when a status changes.

import QRCode from 'qrcode';
import { dateOrNull, fail, isUuid, json, preflight, readJson, siteUrl, str } from '../_shared/http';
import { clientEmail, fmtMoney, sendEmail } from '../_shared/email';
import { requireAdmin, type AuthedUser } from '../_shared/auth';
import { bumpRateLimit, one, q } from '../_shared/db';
import { generateSecret, otpauthUri, verifyTotp } from './totp';

const LEAD_STATUS = ['new', 'contacted', 'quoted', 'won', 'lost'];
const PROJECT_STATUS = ['brief', 'quoted', 'design', 'build', 'review', 'launched', 'cancelled'];
const MILESTONE_STATUS = ['pending', 'in_progress', 'done'];
const CURRENCIES = ['PKR', 'USD'];
const MFA_HOURS = 8;

class ActionError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

type Payload = Record<string, unknown>;
type Row = Record<string, any>;

function idOf(p: Payload, key: string): string {
  const v = str(p[key], 40);
  if (!isUuid(v)) throw new ActionError('Invalid id.', 400);
  return v;
}

function oneOf<T extends string>(value: string, list: readonly T[], label: string): T {
  if (!list.includes(value as T)) throw new ActionError(`Invalid ${label}.`, 400);
  return value as T;
}

function money(value: unknown, label: string, opts: { allowZero?: boolean } = {}): number {
  const n = typeof value === 'string' ? Number(value.replace(/,/g, '')) : Number(value);
  const min = opts.allowZero ? 0 : 0.01;
  if (!Number.isFinite(n) || n < min || n > 999999999) throw new ActionError(`Invalid ${label}.`, 400);
  return Math.round(n * 100) / 100;
}

function cleanInstructions(value: unknown) {
  const src = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const intro = str(src.intro, 1000);
  const raw = Array.isArray(src.methods) ? src.methods.slice(0, 10) : [];
  const methods = raw.map((m) => {
    const row = m && typeof m === 'object' ? (m as Record<string, unknown>) : {};
    return {
      name: str(row.name, 40),
      account_title: str(row.account_title, 120),
      account_number: str(row.account_number, 120),
      note: str(row.note, 240),
    };
  }).filter((m) => m.name.length > 0);
  return { intro, methods };
}

async function audit(actor: string, action: string, record: string) {
  try {
    await one('insert into public.audit_log (actor, action, record) values ($1, $2, $3) returning id', [actor, action, record.slice(0, 200)]);
  } catch (err) {
    console.error('audit log failed:', err instanceof Error ? err.message : String(err));
  }
}

async function getUserEmail(userId: string): Promise<string> {
  try {
    return await clientEmail(userId);
  } catch {
    return '';
  }
}

async function listClients(): Promise<Row[]> {
  const rows = await q(
    `select p.id, p.full_name, p.business_name, p.phone, p.country, p.role, p.created_at, u.email
     from public.profiles p left join neon_auth."user" u on u.id = p.id
     order by p.created_at desc limit 2000`,
  );
  return rows.map((r) => ({ ...r, email: r.email || '' }));
}

// Builds "col = $n" assignments from a whitelisted patch object.
function buildPatch(patch: Record<string, unknown>, startIndex = 1): { sets: string[]; values: unknown[] } {
  const sets: string[] = [];
  const values: unknown[] = [];
  let i = startIndex;
  for (const [key, value] of Object.entries(patch)) {
    sets.push(`${key} = $${i++}`);
    values.push(value);
  }
  return { sets, values };
}

// ---------------- two-factor (TOTP) ----------------

async function mfaStatus(admin: AuthedUser) {
  const totp = await one<{ confirmed_at: string | null }>('select confirmed_at from public.admin_totp where user_id = $1', [admin.id]);
  const sess = await one<{ expires_at: string }>('select expires_at from public.admin_mfa_sessions where user_id = $1 and expires_at > now()', [admin.id]);
  return {
    enrolled: !!(totp && totp.confirmed_at),
    active: !!sess,
    expires_at: sess ? sess.expires_at : null,
  };
}

async function mfaEnroll(admin: AuthedUser) {
  const existing = await one<{ confirmed_at: string | null }>('select confirmed_at from public.admin_totp where user_id = $1', [admin.id]);
  if (existing && existing.confirmed_at) throw new ActionError('Two-factor is already set up for this account.', 409);
  const secret = generateSecret(20);
  const saved = await one(
    `insert into public.admin_totp (user_id, secret, confirmed_at, last_used_step)
     values ($1, $2, null, null)
     on conflict (user_id) do update
       set secret = excluded.secret, confirmed_at = null, last_used_step = null
       where public.admin_totp.confirmed_at is null
     returning user_id`,
    [admin.id, secret],
  );
  if (!saved) throw new ActionError('Two-factor is already set up for this account.', 409);
  const uri = otpauthUri(secret, admin.email || '');
  const qr = await QRCode.toDataURL(uri, { margin: 1, width: 260, errorCorrectionLevel: 'M' });
  return { secret, otpauth: uri, qr };
}

async function mfaVerify(admin: AuthedUser, p: Payload) {
  const code = str(p.code, 12).replace(/\D/g, '');
  if (code.length !== 6) throw new ActionError('Please enter the 6-digit code.', 400);
  try {
    const allowed = await bumpRateLimit('totp:' + admin.id, 10, 600);
    if (!allowed) throw new ActionError('Too many attempts. Please wait a few minutes and try again.', 429);
  } catch (err) {
    if (err instanceof ActionError) throw err;
    console.warn('TOTP rate limit failed:', err instanceof Error ? err.message : String(err));
  }
  const row = await one<{ secret: string; confirmed_at: string | null; last_used_step: string | number | null }>(
    'select secret, confirmed_at, last_used_step from public.admin_totp where user_id = $1',
    [admin.id],
  );
  if (!row) throw new ActionError('Start two-factor setup first.', 400);
  const lastStep = row.last_used_step == null ? null : Number(row.last_used_step);
  const check = verifyTotp(row.secret, code, lastStep);
  if (!check.ok) throw new ActionError('That code is not correct. Check your authenticator app and try again.', 400);

  const firstTime = !row.confirmed_at;
  await one(
    'update public.admin_totp set confirmed_at = coalesce(confirmed_at, now()), last_used_step = $2 where user_id = $1 returning user_id',
    [admin.id, check.step],
  );
  const sess = await one<{ expires_at: string }>(
    `insert into public.admin_mfa_sessions (user_id, expires_at)
     values ($1, now() + make_interval(hours => $2))
     on conflict (user_id) do update set expires_at = excluded.expires_at, created_at = now()
     returning expires_at`,
    [admin.id, MFA_HOURS],
  );
  await audit(admin.id, firstTime ? 'admin.mfa_enabled' : 'admin.mfa_verified', 'admin console');
  return { enrolled: true, active: true, expires_at: sess ? sess.expires_at : null };
}

// ---------------- actions ----------------

async function handleAction(admin: AuthedUser, action: string, p: Payload): Promise<unknown> {
  switch (action) {
    // ---------------- clients ----------------
    case 'clients.list': {
      return { clients: await listClients() };
    }

    // ---------------- leads ----------------
    case 'lead.update_status': {
      const id = idOf(p, 'id');
      const status = oneOf(str(p.status, 20), LEAD_STATUS, 'lead status');
      const data = await one<{ id: string; status: string }>('update public.leads set status = $1 where id = $2 returning id, status', [status, id]);
      if (!data) throw new ActionError('Lead not found.', 404);
      await audit(admin.id, 'lead.status_changed', `${id} -> ${status}`);
      return { lead: data };
    }

    case 'lead.convert': {
      const leadId = idOf(p, 'lead_id');
      const clientId = idOf(p, 'client_id');
      const lead = await one<Row>('select * from public.leads where id = $1', [leadId]);
      if (!lead) throw new ActionError('Lead not found.', 404);

      const client = await one<{ id: string; full_name: string }>('select id, full_name from public.profiles where id = $1', [clientId]);
      if (!client) throw new ActionError('Choose a registered client for this project.', 400);

      const title = str(p.title, 160) || `${lead.service || 'Project'} - ${lead.name}`.slice(0, 160);
      const service = str(p.service, 120) || str(lead.service, 120);
      const price = money(p.price ?? 0, 'price', { allowZero: true });
      const currency = oneOf(str(p.currency, 3) || 'PKR', CURRENCIES, 'currency');
      const dueDate = dateOrNull(p.due_date);
      if (str(p.due_date, 20) && !dueDate) throw new ActionError('Invalid due date.', 400);

      const project = await one<Row>(
        `insert into public.projects (client_id, title, service, status, price, currency, due_date)
         values ($1, $2, $3, 'brief', $4, $5, $6) returning *`,
        [clientId, title, service, price, currency, dueDate],
      );
      if (!project) throw new ActionError('Could not create the project.', 500);

      try {
        await one('update public.leads set status = $1, user_id = $2 where id = $3 returning id', ['won', lead.user_id || clientId, leadId]);
      } catch (err) {
        console.warn('Lead status update after convert failed:', err instanceof Error ? err.message : String(err));
      }

      await audit(admin.id, 'lead.converted', `${leadId} -> project ${project.id}`);

      const email = await getUserEmail(clientId);
      if (email) {
        await sendEmail({
          to: email,
          subject: `Your project has started: ${project.title}`,
          text: [
            `Hello ${client.full_name || ''},`.trim(),
            '',
            `Layervia Studio created a project for you: ${project.title}.`,
            'Status: Brief.',
            '',
            'Log in to your portal to see progress, send messages, upload files and view invoices:',
            `${siteUrl()}/app/`,
            '',
            'Layervia Studio',
          ].join('\n'),
        });
      }
      return { project };
    }

    // ---------------- projects ----------------
    case 'project.create': {
      const clientId = idOf(p, 'client_id');
      const title = str(p.title, 160);
      if (title.length < 2) throw new ActionError('Please enter a project title.', 400);
      const service = str(p.service, 120);
      const status = oneOf(str(p.status, 20) || 'brief', PROJECT_STATUS, 'project status');
      const price = money(p.price ?? 0, 'price', { allowZero: true });
      const currency = oneOf(str(p.currency, 3) || 'PKR', CURRENCIES, 'currency');
      const dueDate = dateOrNull(p.due_date);
      if (str(p.due_date, 20) && !dueDate) throw new ActionError('Invalid due date.', 400);

      const client = await one('select id from public.profiles where id = $1', [clientId]);
      if (!client) throw new ActionError('Choose a registered client.', 400);

      const project = await one<Row>(
        `insert into public.projects (client_id, title, service, status, price, currency, due_date)
         values ($1, $2, $3, $4, $5, $6, $7) returning *`,
        [clientId, title, service, status, price, currency, dueDate],
      );
      if (!project) throw new ActionError('Could not create the project.', 500);
      await audit(admin.id, 'project.created', project.id);

      const email = await getUserEmail(clientId);
      if (email) {
        await sendEmail({
          to: email,
          subject: `New project in your portal: ${project.title}`,
          text: [
            `Layervia Studio added a project to your portal: ${project.title}.`,
            `Status: ${status}.`,
            '',
            `View it here: ${siteUrl()}/app/`,
            '',
            'Layervia Studio',
          ].join('\n'),
        });
      }
      return { project };
    }

    case 'project.update': {
      const id = idOf(p, 'id');
      const existing = await one<Row>('select * from public.projects where id = $1', [id]);
      if (!existing) throw new ActionError('Project not found.', 404);

      const patch: Record<string, unknown> = {};
      if ('title' in p) {
        const title = str(p.title, 160);
        if (title.length < 2) throw new ActionError('Please enter a project title.', 400);
        patch.title = title;
      }
      if ('service' in p) patch.service = str(p.service, 120);
      if ('status' in p) patch.status = oneOf(str(p.status, 20), PROJECT_STATUS, 'project status');
      if ('price' in p) patch.price = money(p.price, 'price', { allowZero: true });
      if ('currency' in p) patch.currency = oneOf(str(p.currency, 3), CURRENCIES, 'currency');
      if ('due_date' in p) {
        const due = dateOrNull(p.due_date);
        if (str(p.due_date, 20) && !due) throw new ActionError('Invalid due date.', 400);
        patch.due_date = due;
      }
      if (Object.keys(patch).length === 0) throw new ActionError('Nothing to update.', 400);

      const { sets, values } = buildPatch(patch);
      const project = await one<Row>(`update public.projects set ${sets.join(', ')} where id = $${values.length + 1} returning *`, [...values, id]);
      if (!project) throw new ActionError('Could not update the project.', 500);
      await audit(admin.id, 'project.updated', `${id} ${Object.keys(patch).join(',')}`);

      const statusChanged = 'status' in patch && patch.status !== existing.status;
      if (statusChanged) {
        const email = await getUserEmail(project.client_id);
        if (email) {
          const label = String(project.status).replace('_', ' ');
          await sendEmail({
            to: email,
            subject: `Project update: ${project.title} is now ${label}`,
            text: [
              'Hello,',
              '',
              `Your project "${project.title}" moved from "${existing.status}" to "${label}".`,
              '',
              `See the details in your portal: ${siteUrl()}/app/project/?id=${project.id}`,
              '',
              'Layervia Studio',
            ].join('\n'),
          });
        }
      }
      return { project };
    }

    // ---------------- milestones ----------------
    case 'milestone.create': {
      const projectId = idOf(p, 'project_id');
      const title = str(p.title, 160);
      if (title.length < 2) throw new ActionError('Please enter a milestone title.', 400);
      const dueDate = dateOrNull(p.due_date);
      if (str(p.due_date, 20) && !dueDate) throw new ActionError('Invalid due date.', 400);
      const project = await one('select id from public.projects where id = $1', [projectId]);
      if (!project) throw new ActionError('Project not found.', 404);

      const milestone = await one<Row>(
        `insert into public.milestones (project_id, title, status, due_date)
         values ($1, $2, 'pending', $3) returning *`,
        [projectId, title, dueDate],
      );
      if (!milestone) throw new ActionError('Could not add the milestone.', 500);
      await audit(admin.id, 'milestone.created', milestone.id);
      return { milestone };
    }

    case 'milestone.update': {
      const id = idOf(p, 'id');
      const patch: Record<string, unknown> = {};
      if ('title' in p) {
        const title = str(p.title, 160);
        if (title.length < 2) throw new ActionError('Please enter a milestone title.', 400);
        patch.title = title;
      }
      if ('status' in p) patch.status = oneOf(str(p.status, 20), MILESTONE_STATUS, 'milestone status');
      if ('due_date' in p) {
        const due = dateOrNull(p.due_date);
        if (str(p.due_date, 20) && !due) throw new ActionError('Invalid due date.', 400);
        patch.due_date = due;
      }
      if (Object.keys(patch).length === 0) throw new ActionError('Nothing to update.', 400);
      const { sets, values } = buildPatch(patch);
      const milestone = await one<Row>(`update public.milestones set ${sets.join(', ')} where id = $${values.length + 1} returning *`, [...values, id]);
      if (!milestone) throw new ActionError('Milestone not found.', 404);
      await audit(admin.id, 'milestone.updated', `${id} ${Object.keys(patch).join(',')}`);
      return { milestone };
    }

    // ---------------- invoices ----------------
    case 'invoice.create': {
      const clientId = idOf(p, 'client_id');
      const projectId = str(p.project_id, 40) ? idOf(p, 'project_id') : null;
      const amount = money(p.amount, 'amount');
      const currency = oneOf(str(p.currency, 3) || 'PKR', CURRENCIES, 'currency');
      const dueDate = dateOrNull(p.due_date);
      if (str(p.due_date, 20) && !dueDate) throw new ActionError('Invalid due date.', 400);

      const client = await one('select id from public.profiles where id = $1', [clientId]);
      if (!client) throw new ActionError('Choose a registered client.', 400);

      if (projectId) {
        const project = await one<{ id: string; client_id: string }>('select id, client_id from public.projects where id = $1', [projectId]);
        if (!project || project.client_id !== clientId) throw new ActionError('The project does not belong to this client.', 400);
      }

      const year = new Date().getFullYear();
      let number = str(p.number, 40);
      if (!number) {
        const start = `${year}-01-01T00:00:00.000Z`;
        const end = `${year + 1}-01-01T00:00:00.000Z`;
        const cnt = await one<{ count: number }>(
          'select count(*)::int as count from public.invoices where created_at >= $1 and created_at < $2',
          [start, end],
        );
        number = `INV-${year}-${String((cnt?.count || 0) + 1).padStart(4, '0')}`;
      }

      let invoice: Row | null = null;
      let lastError = '';
      for (let attempt = 0; attempt < 3 && !invoice; attempt++) {
        const candidate = attempt === 0 ? number : `${number}-${crypto.randomUUID().slice(0, 4).toUpperCase()}`;
        try {
          invoice = await one<Row>(
            `insert into public.invoices (client_id, project_id, number, amount, currency, due_date, status)
             values ($1, $2, $3, $4, $5, $6, 'unpaid') returning *`,
            [clientId, projectId, candidate, amount, currency, dueDate],
          );
        } catch (err: any) {
          lastError = err?.message || 'insert failed';
          if (err?.code !== '23505') break;
        }
      }
      if (!invoice) {
        console.error('Invoice create error:', lastError);
        throw new ActionError('Could not create the invoice. Check the invoice number.', 500);
      }
      await audit(admin.id, 'invoice.created', String(invoice.id));

      const email = await getUserEmail(clientId);
      if (email) {
        await sendEmail({
          to: email,
          subject: `New invoice ${invoice.number}: ${fmtMoney(amount, currency)}`,
          text: [
            'Hello,',
            '',
            `Layervia Studio created invoice ${invoice.number} for ${fmtMoney(amount, currency)}.`,
            dueDate ? `Due date: ${dueDate}.` : null,
            '',
            'Sign in to view the payment details and submit your payment proof:',
            `${siteUrl()}/app/invoices/`,
            '',
            'Layervia Studio',
          ].filter((l) => l !== null).join('\n'),
        });
      }
      return { invoice };
    }

    case 'invoice.mark_paid': {
      const id = idOf(p, 'invoice_id');
      const invoice = await one<Row>('select * from public.invoices where id = $1', [id]);
      if (!invoice) throw new ActionError('Invoice not found.', 404);
      if (invoice.status === 'paid') throw new ActionError('This invoice is already marked as paid.', 409);

      const updated = await one<Row>("update public.invoices set status = 'paid' where id = $1 returning *", [id]);
      if (!updated) throw new ActionError('Could not mark the invoice as paid.', 500);

      await q(
        'update public.payment_proofs set reviewed_by = $1, reviewed_at = $2 where invoice_id = $3 and reviewed_at is null',
        [admin.id, new Date().toISOString(), id],
      );
      await audit(admin.id, 'invoice.marked_paid', id);

      const email = await getUserEmail(invoice.client_id);
      if (email) {
        await sendEmail({
          to: email,
          subject: `Payment received: invoice ${invoice.number}`,
          text: [
            'Hello,',
            '',
            `We marked invoice ${invoice.number} (${fmtMoney(invoice.amount, invoice.currency)}) as paid. Thank you.`,
            '',
            `See your invoices: ${siteUrl()}/app/invoices/`,
            '',
            'Layervia Studio',
          ].join('\n'),
        });
      }
      return { invoice: updated };
    }

    case 'invoice.reject_proof': {
      const id = idOf(p, 'invoice_id');
      const reason = str(p.reason, 500);
      const invoice = await one<Row>('select * from public.invoices where id = $1', [id]);
      if (!invoice) throw new ActionError('Invoice not found.', 404);
      if (invoice.status !== 'proof_submitted') throw new ActionError('Only an invoice waiting for review can be rejected.', 409);

      const updated = await one<Row>("update public.invoices set status = 'rejected' where id = $1 returning *", [id]);
      if (!updated) throw new ActionError('Could not reject the payment proof.', 500);

      await q(
        'update public.payment_proofs set reviewed_by = $1, reviewed_at = $2 where invoice_id = $3 and reviewed_at is null',
        [admin.id, new Date().toISOString(), id],
      );
      await audit(admin.id, 'invoice.proof_rejected', id);

      const email = await getUserEmail(invoice.client_id);
      if (email) {
        await sendEmail({
          to: email,
          subject: `Payment proof needs attention: invoice ${invoice.number}`,
          text: [
            'Hello,',
            '',
            `We could not confirm the payment proof for invoice ${invoice.number} (${fmtMoney(invoice.amount, invoice.currency)}).`,
            reason ? `Reason: ${reason}` : 'Please check the payment details and submit a new proof.',
            '',
            `Submit a new proof in your portal: ${siteUrl()}/app/invoices/`,
            '',
            'Layervia Studio',
          ].join('\n'),
        });
      }
      return { invoice: updated };
    }

    // ---------------- messages ----------------
    case 'message.reply': {
      const projectId = idOf(p, 'project_id');
      const body = str(p.body, 5000);
      if (body.length < 1) throw new ActionError('Please write a message.', 400);
      const project = await one<{ id: string; title: string; client_id: string }>(
        'select id, title, client_id from public.projects where id = $1',
        [projectId],
      );
      if (!project) throw new ActionError('Project not found.', 404);

      const message = await one<Row>(
        'insert into public.messages (project_id, sender_id, body) values ($1, $2, $3) returning *',
        [projectId, admin.id, body],
      );
      if (!message) throw new ActionError('Could not send the message.', 500);
      await audit(admin.id, 'message.replied', projectId);

      const email = await getUserEmail(project.client_id);
      if (email) {
        await sendEmail({
          to: email,
          subject: `New message on your project: ${project.title}`,
          text: [
            'Hello,',
            '',
            `Layervia Studio sent you a message on "${project.title}":`,
            '',
            body,
            '',
            `Reply in your portal: ${siteUrl()}/app/project/?id=${projectId}`,
            '',
            'Layervia Studio',
          ].join('\n'),
        });
      }
      return { message };
    }

    // ---------------- settings ----------------
    case 'settings.update': {
      const instructions = cleanInstructions(p.payment_instructions);
      if (instructions.methods.length === 0) throw new ActionError('Add at least one payment method.', 400);
      const data = await one<Row>(
        `insert into public.settings (key, value, updated_at, updated_by)
         values ('payment_instructions', $1::jsonb, now(), $2)
         on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = excluded.updated_by
         returning key, value, updated_at`,
        [JSON.stringify(instructions), admin.id],
      );
      if (!data) throw new ActionError('Could not save payment settings.', 500);
      await audit(admin.id, 'settings.updated', 'payment_instructions');
      return { settings: data };
    }

    default:
      throw new ActionError('Unknown action.', 400);
  }
}

export default {
  async fetch(req: Request): Promise<Response> {
    if (req.method === 'OPTIONS') return preflight();
    if (req.method !== 'POST') return fail('Method not allowed.', 405);

    let body: Record<string, unknown>;
    try {
      body = await readJson(req, 100000);
    } catch (err: any) {
      return fail(err?.status === 413 ? 'Request is too large.' : 'Invalid request.', err?.status === 413 ? 413 : 400);
    }

    const action = str(body.action, 60);
    const payload = body.payload && typeof body.payload === 'object' && !Array.isArray(body.payload)
      ? (body.payload as Payload)
      : {};

    // MFA setup/check actions work before a TOTP session exists, but still need an admin account.
    const isMfaAction = action === 'mfa.status' || action === 'mfa.enroll' || action === 'mfa.verify';
    const guard = await requireAdmin(req, { allowWithoutMfa: isMfaAction });
    if ('error' in guard) return fail(guard.error, guard.status, guard.code);
    const admin = guard.user;

    try {
      let result: unknown;
      if (action === 'mfa.status') result = await mfaStatus(admin);
      else if (action === 'mfa.enroll') result = await mfaEnroll(admin);
      else if (action === 'mfa.verify') result = await mfaVerify(admin, payload);
      else result = await handleAction(admin, action, payload);
      return json({ ok: true, ...(result as Record<string, unknown>) });
    } catch (err) {
      if (err instanceof ActionError) return fail(err.message, err.status);
      console.error('admin-api error:', action, err instanceof Error ? err.message : String(err));
      return fail('Something went wrong. Please try again.', 500);
    }
  },
};

