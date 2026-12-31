// Private file access for the portal (Neon Function: files).
// - action=upload (multipart): project owner uploads a file to the private project-files bucket.
// - JSON { action: 'sign', bucket, paths: [...] }: short-lived download links (300 seconds).
// Files are never public. Access is checked against the database on every call.

import { fail, isUuid, json, preflight, readJson, str } from '../_shared/http';
import { hasActiveMfa, isAdminRole, requireUser } from '../_shared/auth';
import { one, q } from '../_shared/db';
import { deleteObject, looksLikeAllowed, MAX_BYTES, MIME_EXT, putObject, signedDownloadUrl } from '../_shared/storage';

const BUCKETS = ['project-files', 'payment-proofs'];
const MAX_SIGN = 50;

async function canRead(bucket: string, path: string, userId: string, adminMfa: boolean): Promise<boolean> {
  if (adminMfa) return true;
  if (bucket === 'payment-proofs') {
    // Path format: {client_id}/{invoice_id}/{file}
    return path.split('/')[0] === userId;
  }
  if (bucket === 'project-files') {
    // Path format: {project_id}/{uploader_id}/{file}
    const projectId = path.split('/')[0];
    if (!isUuid(projectId)) return false;
    const row = await one('select 1 as ok from public.projects where id = $1 and client_id = $2', [projectId, userId]);
    return !!row;
  }
  return false;
}

export default {
  async fetch(req: Request): Promise<Response> {
    if (req.method === 'OPTIONS') return preflight();
    if (req.method !== 'POST') return fail('Method not allowed.', 405);

    const user = await requireUser(req);
    if (!user) return fail('Please log in again.', 401, 'unauthorized');

    const contentType = req.headers.get('content-type') || '';

    // ---------- multipart upload ----------
    if (contentType.includes('multipart/form-data')) {
      let form: FormData;
      try {
        form = await req.formData();
      } catch {
        return fail('Invalid form data.', 400);
      }
      const projectId = str(form.get('project_id'), 40);
      const file = form.get('file');
      if (!isUuid(projectId)) return fail('Project not found.', 404);
      if (!file || typeof file === 'string') return fail('Please choose a file first.', 400);
      const upload = file as File;
      if (upload.size <= 0) return fail('The file is empty.', 400);
      if (upload.size > MAX_BYTES) return fail('The file is larger than 5 MB.', 413);
      const ext = MIME_EXT[upload.type];
      if (!ext) return fail('Only jpg, png, webp or pdf files are allowed.', 415);
      const bytes = new Uint8Array(await upload.arrayBuffer());
      if (bytes.length > MAX_BYTES) return fail('The file is larger than 5 MB.', 413);
      if (!looksLikeAllowed(bytes, upload.type)) return fail('The file content does not match its type.', 415);

      const owned = await one('select 1 as ok from public.projects where id = $1 and client_id = $2', [projectId, user.id]);
      const admin = !owned && (await isAdminRole(user.id)) && (await hasActiveMfa(user.id));
      if (!owned && !admin) return fail('Project not found.', 404);

      const bucket = 'project-files';
      const safeName = str(upload.name || 'file', 255) || 'file';
      const storagePath = `${projectId}/${user.id}/${crypto.randomUUID()}.${ext}`;
      try {
        await putObject(bucket, storagePath, bytes, upload.type);
      } catch (err) {
        console.error('[files] upload error:', err instanceof Error ? err.message : String(err));
        return fail('Could not upload the file. Please try again.', 500);
      }

      let row: Record<string, any> | null = null;
      try {
        row = await one(
          `insert into public.files (project_id, uploader_id, storage_path, name, size)
           values ($1, $2, $3, $4, $5)
           returning id, name, size, storage_path, uploader_id, created_at`,
          [projectId, user.id, storagePath, safeName.slice(0, 255), upload.size],
        );
      } catch (err) {
        console.error('[files] insert error:', err instanceof Error ? err.message : String(err));
      }
      if (!row) {
        await deleteObject(bucket, storagePath);
        return fail('Could not save the file details. Please try again.', 500);
      }
      return json({ ok: true, file: row });
    }

    // ---------- JSON download links ----------
    let body: Record<string, unknown>;
    try {
      body = await readJson(req, 20000);
    } catch {
      return fail('Invalid request.', 400);
    }
    if (str(body.action, 20) !== 'sign') return fail('Unknown action.', 400);
    const bucket = str(body.bucket, 40);
    if (!BUCKETS.includes(bucket)) return fail('Unknown bucket.', 400);
    const rawPaths = Array.isArray(body.paths) ? body.paths.slice(0, MAX_SIGN) : [];
    const paths = rawPaths.map((p) => str(p, 500)).filter((p) => p.length > 0 && !p.includes('..'));
    if (!paths.length) return json({ ok: true, urls: {} });

    const adminMfa = (await isAdminRole(user.id)) && (await hasActiveMfa(user.id));
    const urls: Record<string, string> = {};
    for (const path of paths) {
      try {
        if (!(await canRead(bucket, path, user.id, adminMfa))) continue;
        urls[path] = await signedDownloadUrl(bucket, path, 300);
      } catch (err) {
        console.warn('[files] sign failed:', err instanceof Error ? err.message : String(err));
      }
    }
    return json({ ok: true, urls });
  },
};
