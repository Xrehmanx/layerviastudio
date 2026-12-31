-- Layervia Studio on Neon: row level security and table grants for the Data API.
-- Rules:
--  * Clients read only their own records.
--  * Clients can send messages and add file records on their own projects.
--  * Clients cannot edit projects, milestones, prices, statuses, invoices or proofs.
--  * Admin access needs role = 'admin' AND an active TOTP session (is_admin_mfa()).
--  * Public quote form, payment proofs and admin writes go through Neon Functions.

alter table public.profiles enable row level security;
alter table public.leads enable row level security;
alter table public.projects enable row level security;
alter table public.milestones enable row level security;
alter table public.messages enable row level security;
alter table public.files enable row level security;
alter table public.invoices enable row level security;
alter table public.payment_proofs enable row level security;
alter table public.settings enable row level security;
alter table public.audit_log enable row level security;
alter table public.rate_limits enable row level security;
alter table public.admin_totp enable row level security;
alter table public.admin_mfa_sessions enable row level security;

-- ---------- grants ----------
revoke all on public.profiles, public.leads, public.projects, public.milestones, public.messages,
  public.files, public.invoices, public.payment_proofs, public.settings, public.audit_log,
  public.rate_limits, public.admin_totp, public.admin_mfa_sessions
  from authenticated;
revoke all on all sequences in schema public from authenticated;
grant usage on schema public to authenticated;

-- profiles: read own, create own, update only safe columns
grant select on public.profiles to authenticated;
grant insert (id, full_name, business_name, phone, country) on public.profiles to authenticated;
grant update (full_name, business_name, phone, country) on public.profiles to authenticated;

-- leads: admin only (all data from the public arrives through the submit-lead function)
grant select, insert, update, delete on public.leads to authenticated;

-- projects: clients read, admins manage
grant select, insert, update, delete on public.projects to authenticated;

-- milestones: clients read, admins manage
grant select, insert, update, delete on public.milestones to authenticated;

-- messages: clients read + insert their own, admins read + insert + manage
grant select, insert, update, delete on public.messages to authenticated;

-- files: clients read + insert their own, admins read + manage
grant select, insert, update, delete on public.files to authenticated;

-- invoices: clients read, admins manage
grant select, insert, update, delete on public.invoices to authenticated;

-- payment proofs: clients read their own invoices' proofs, admins manage
grant select, insert, update, delete on public.payment_proofs to authenticated;

-- settings: any signed-in user reads, admins manage
grant select, insert, update, delete on public.settings to authenticated;

-- audit log: admins read and append
grant select, insert on public.audit_log to authenticated;
grant usage, select on sequence public.audit_log_id_seq to authenticated;

-- rate_limits, admin_totp, admin_mfa_sessions have no grants: only the owner connection touches them.

-- ============================================================
-- profiles
-- ============================================================
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or public.is_admin_mfa());

drop policy if exists profiles_insert_own on public.profiles;
create policy profiles_insert_own on public.profiles
  for insert to authenticated
  with check (id = (select auth.uid()) and role = 'client');

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()) and role = 'client');

-- ============================================================
-- leads
-- ============================================================
drop policy if exists leads_admin_all on public.leads;
create policy leads_admin_all on public.leads
  for all to authenticated
  using (public.is_admin_mfa())
  with check (public.is_admin_mfa());

-- ============================================================
-- projects
-- ============================================================
drop policy if exists projects_select on public.projects;
create policy projects_select on public.projects
  for select to authenticated
  using (client_id = (select auth.uid()) or public.is_admin_mfa());

drop policy if exists projects_admin_write on public.projects;
create policy projects_admin_write on public.projects
  for all to authenticated
  using (public.is_admin_mfa())
  with check (public.is_admin_mfa());

-- ============================================================
-- milestones
-- ============================================================
drop policy if exists milestones_select on public.milestones;
create policy milestones_select on public.milestones
  for select to authenticated
  using (public.owns_project(project_id) or public.is_admin_mfa());

drop policy if exists milestones_admin_write on public.milestones;
create policy milestones_admin_write on public.milestones
  for all to authenticated
  using (public.is_admin_mfa())
  with check (public.is_admin_mfa());

-- ============================================================
-- messages
-- ============================================================
drop policy if exists messages_select on public.messages;
create policy messages_select on public.messages
  for select to authenticated
  using (public.owns_project(project_id) or public.is_admin_mfa());

drop policy if exists messages_insert_client on public.messages;
create policy messages_insert_client on public.messages
  for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and public.owns_project(project_id)
    and char_length(body) between 1 and 5000
  );

drop policy if exists messages_insert_admin on public.messages;
create policy messages_insert_admin on public.messages
  for insert to authenticated
  with check (
    public.is_admin_mfa()
    and sender_id = (select auth.uid())
    and char_length(body) between 1 and 5000
  );

drop policy if exists messages_admin_manage on public.messages;
create policy messages_admin_manage on public.messages
  for update to authenticated
  using (public.is_admin_mfa())
  with check (public.is_admin_mfa());

drop policy if exists messages_admin_delete on public.messages;
create policy messages_admin_delete on public.messages
  for delete to authenticated
  using (public.is_admin_mfa());

-- ============================================================
-- files
-- ============================================================
drop policy if exists files_select on public.files;
create policy files_select on public.files
  for select to authenticated
  using (public.owns_project(project_id) or public.is_admin_mfa());

drop policy if exists files_insert_client on public.files;
create policy files_insert_client on public.files
  for insert to authenticated
  with check (
    uploader_id = (select auth.uid())
    and public.owns_project(project_id)
    and storage_path like (project_id::text || '/%')
  );

drop policy if exists files_insert_admin on public.files;
create policy files_insert_admin on public.files
  for insert to authenticated
  with check (
    public.is_admin_mfa()
    and uploader_id = (select auth.uid())
    and storage_path like (project_id::text || '/%')
  );

drop policy if exists files_admin_manage on public.files;
create policy files_admin_manage on public.files
  for update to authenticated
  using (public.is_admin_mfa())
  with check (public.is_admin_mfa());

drop policy if exists files_admin_delete on public.files;
create policy files_admin_delete on public.files
  for delete to authenticated
  using (public.is_admin_mfa());

-- ============================================================
-- invoices (clients read only; writes need admin + TOTP)
-- ============================================================
drop policy if exists invoices_select on public.invoices;
create policy invoices_select on public.invoices
  for select to authenticated
  using (client_id = (select auth.uid()) or public.is_admin_mfa());

drop policy if exists invoices_admin_write on public.invoices;
create policy invoices_admin_write on public.invoices
  for all to authenticated
  using (public.is_admin_mfa())
  with check (public.is_admin_mfa());

-- ============================================================
-- payment proofs (clients read only on their invoices; writes need admin + TOTP)
-- ============================================================
drop policy if exists payment_proofs_select on public.payment_proofs;
create policy payment_proofs_select on public.payment_proofs
  for select to authenticated
  using (public.owns_invoice(invoice_id) or public.is_admin_mfa());

drop policy if exists payment_proofs_admin_write on public.payment_proofs;
create policy payment_proofs_admin_write on public.payment_proofs
  for all to authenticated
  using (public.is_admin_mfa())
  with check (public.is_admin_mfa());

-- ============================================================
-- settings (any signed-in client reads payment details; admins edit)
-- ============================================================
drop policy if exists settings_select_signed_in on public.settings;
create policy settings_select_signed_in on public.settings
  for select to authenticated
  using (true);

drop policy if exists settings_admin_write on public.settings;
create policy settings_admin_write on public.settings
  for all to authenticated
  using (public.is_admin_mfa())
  with check (public.is_admin_mfa());

-- ============================================================
-- audit log
-- ============================================================
drop policy if exists audit_log_admin_select on public.audit_log;
create policy audit_log_admin_select on public.audit_log
  for select to authenticated
  using (public.is_admin_mfa());

drop policy if exists audit_log_admin_insert on public.audit_log;
create policy audit_log_admin_insert on public.audit_log
  for insert to authenticated
  with check (public.is_admin_mfa() and actor = (select auth.uid()));

-- ============================================================
-- rate_limits, admin_totp, admin_mfa_sessions: RLS on, no policies, no grants
-- ============================================================
