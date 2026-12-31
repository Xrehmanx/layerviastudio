// Client endpoint: submit payment proof for an invoice (Neon Function: paymentproof).
// Only the invoice owner can call it, and only an invoice in 'unpaid' or 'rejected'
// can move to 'proof_submitted'. The client cannot write invoices or payment_proofs directly.
//
// Request: multipart/form-data with invoice_id, method, reference and file.
// Allowed files: jpg, png, webp, pdf. Maximum 5 MB.

import { fail, isUuid, json, preflight, str } from '../_shared/http';
import { adminEmail, fmtMoney, sendEmail } from '../_shared/email';
import { requireUser } from '../_shared/auth';
import { one, q } from '../_shared/db';
import { deleteObject, looksLikeAllowed, MAX_BYTES, MIME_EXT, putObject } from '../_shared/storage';

const METHODS = ['JazzCash', 'Easypaisa', 'Bank transfer', 'Wise', 'Payoneer'] as const;

export default {
  async fetch(req: Request): Promise<Response> {
    if (req.method === 'OPTIONS') return preflight();
    if (req.method !== 'POST') return fail('Method not allowed.', 405);

    const user = await requireUser(req);
    if (!user) return fail('Please log in again.', 401, 'unauthorized');

    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      return fail('Invalid form data.', 400);
    }

    const invoiceId = str(form.get('invoice_id'), 40);
    const method = str(form.get('method'), 40);
    const reference = str(form.get('reference'), 200);
    const file = form.get('file');

    if (!isUuid(invoiceId)) return fail('Invoice not found.', 404);
    if (!METHODS.includes(method as (typeof METHODS)[number])) {
      return fail('Please choose a valid payment method.', 400);
    }
    if (reference.length > 200) return fail('Reference is too long.', 400);
    if (!file || typeof file === 'string') return fail('Please attach a payment screenshot or PDF.', 400);
    const upload = file as File;
    if (upload.size <= 0) return fail('The file is empty.', 400);
    if (upload.size > MAX_BYTES) return fail('The file is larger than 5 MB.', 413);
    const ext = MIME_EXT[upload.type];
    if (!ext) return fail('Only jpg, png, webp or pdf files are allowed.', 415);

    const bytes = new Uint8Array(await upload.arrayBuffer());
    if (bytes.length > MAX_BYTES) return fail('The file is larger than 5 MB.', 413);
    if (!looksLikeAllowed(bytes, upload.type)) return fail('The file content does not match its type.', 415);

    type Invoice = { id: string; client_id: string; project_id: string | null; number: string; amount: string; currency: string; status: string };
    let invoice: Invoice | null = null;
    try {
      invoice = await one<Invoice>(
        'select id, client_id, project_id, number, amount, currency, status from public.invoices where id = $1',
        [invoiceId],
      );
    } catch (err) {
      console.error('Invoice lookup error:', err instanceof Error ? err.message : String(err));
      return fail('Could not check the invoice right now.', 500);
    }
    if (!invoice || invoice.client_id !== user.id) return fail('Invoice not found.', 404);
    if (invoice.status !== 'unpaid' && invoice.status !== 'rejected') {
      return fail(
        invoice.status === 'proof_submitted'
          ? 'Payment proof for this invoice is already under review.'
          : 'This invoice is already marked as paid.',
        409,
        'invalid_status',
      );
    }

    const bucket = 'payment-proofs';
    const path = `${user.id}/${invoice.id}/${crypto.randomUUID()}.${ext}`;
    try {
      await putObject(bucket, path, bytes, upload.type);
    } catch (err) {
      console.error('Proof upload error:', err instanceof Error ? err.message : String(err));
      return fail('Could not store the file. Please try again.', 500);
    }

    let proof: { id: string } | null = null;
    try {
      proof = await one<{ id: string }>(
        'insert into public.payment_proofs (invoice_id, method, reference, storage_path) values ($1, $2, $3, $4) returning id',
        [invoice.id, method, reference, path],
      );
    } catch (err) {
      console.error('Proof insert error:', err instanceof Error ? err.message : String(err));
    }
    if (!proof) {
      await deleteObject(bucket, path);
      return fail('Could not save the payment proof. Please try again.', 500);
    }

    // Conditional move: only unpaid/rejected -> proof_submitted, only once.
    let updated: { id: string }[] = [];
    try {
      updated = await q(
        `update public.invoices set status = 'proof_submitted'
         where id = $1 and client_id = $2 and status in ('unpaid', 'rejected') returning id`,
        [invoice.id, user.id],
      );
    } catch (err) {
      console.error('Invoice status update error:', err instanceof Error ? err.message : String(err));
    }

    if (updated.length !== 1) {
      try {
        await q('delete from public.payment_proofs where id = $1', [proof.id]);
      } catch { /* best effort */ }
      await deleteObject(bucket, path);
      return fail('This invoice is no longer waiting for payment proof. Please refresh the page.', 409, 'invalid_status');
    }

    try {
      await one(
        'insert into public.audit_log (actor, action, record) values ($1, $2, $3) returning id',
        [user.id, 'payment_proof.submitted', invoice.id],
      );
    } catch { /* best effort */ }

    const amount = fmtMoney(invoice.amount, invoice.currency);
    const to = adminEmail();
    if (to) {
      await sendEmail({
        to,
        subject: `Payment proof submitted: invoice ${invoice.number}`,
        text: [
          `Payment proof submitted for invoice ${invoice.number}.`,
          '',
          `Client: ${user.email || user.id}`,
          `Amount: ${amount}`,
          `Method: ${method}`,
          reference ? `Reference: ${reference}` : null,
          `Invoice ID: ${invoice.id}`,
          '',
          'Open the admin portal to review the proof and mark the invoice paid or rejected.',
        ].filter((l) => l !== null).join('\n'),
      });
    }

    return json({ ok: true, invoice_id: invoice.id });
  },
};
