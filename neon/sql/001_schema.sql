-- Layervia Studio on Neon: tables, indexes and default settings.
-- Apply in order with: node scripts/apply-neon-sql.mjs
-- Auth users live in neon_auth.user (Managed Better Auth, id uuid).

create extension if not exists pgcrypto;

-- ---------- profiles ----------
create table if not exists public.profiles (
  id uuid primary key references neon_auth."user" (id) on delete cascade,
  full_name text not null default '' check (char_length(full_name) <= 120),
  business_name text not null default '' check (char_length(business_name) <= 160),
  phone text not null default '' check (char_length(phone) <= 40),
  country text not null default '' check (char_length(country) <= 80),
  role text not null default 'client' check (role in ('client', 'admin')),
  created_at timestamptz not null default now()
);

-- ---------- leads (public quote requests) ----------
create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  email text not null check (char_length(email) between 3 and 254),
  phone text not null default '' check (char_length(phone) <= 40),
  service text not null default '' check (char_length(service) <= 120),
  market text not null default '' check (char_length(market) <= 60),
  message text not null default '' check (char_length(message) <= 5000),
  status text not null default 'new' check (status in ('new', 'contacted', 'quoted', 'won', 'lost')),
  user_id uuid references neon_auth."user" (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists leads_status_created_idx on public.leads (status, created_at desc);

-- ---------- projects ----------
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references neon_auth."user" (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 160),
  service text not null default '' check (char_length(service) <= 120),
  status text not null default 'brief'
    check (status in ('brief', 'quoted', 'design', 'build', 'review', 'launched', 'cancelled')),
  price numeric(12, 2) not null default 0 check (price >= 0),
  currency text not null default 'PKR' check (currency in ('PKR', 'USD')),
  due_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists projects_client_idx on public.projects (client_id, created_at desc);

-- ---------- milestones ----------
create table if not exists public.milestones (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 160),
  status text not null default 'pending' check (status in ('pending', 'in_progress', 'done')),
  due_date date,
  created_at timestamptz not null default now()
);
create index if not exists milestones_project_idx on public.milestones (project_id, created_at);

-- ---------- messages ----------
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  sender_id uuid not null references neon_auth."user" (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 5000),
  created_at timestamptz not null default now()
);
create index if not exists messages_project_idx on public.messages (project_id, created_at);

-- ---------- files (metadata for objects in the private project-files bucket) ----------
create table if not exists public.files (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id) on delete cascade,
  uploader_id uuid not null references neon_auth."user" (id) on delete cascade,
  storage_path text not null unique,
  name text not null check (char_length(name) between 1 and 255),
  size bigint not null check (size > 0 and size <= 5242880),
  created_at timestamptz not null default now()
);
create index if not exists files_project_idx on public.files (project_id, created_at desc);

-- ---------- invoices ----------
create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references neon_auth."user" (id) on delete cascade,
  project_id uuid references public.projects (id) on delete set null,
  number text not null unique check (char_length(number) between 1 and 40),
  amount numeric(12, 2) not null check (amount > 0),
  currency text not null default 'PKR' check (currency in ('PKR', 'USD')),
  due_date date,
  status text not null default 'unpaid'
    check (status in ('unpaid', 'proof_submitted', 'paid', 'rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists invoices_client_idx on public.invoices (client_id, created_at desc);
create index if not exists invoices_project_idx on public.invoices (project_id);

-- ---------- payment proofs ----------
create table if not exists public.payment_proofs (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices (id) on delete cascade,
  method text not null
    check (method in ('JazzCash', 'Easypaisa', 'Bank transfer', 'Wise', 'Payoneer')),
  reference text not null default '' check (char_length(reference) <= 200),
  storage_path text not null,
  reviewed_by uuid references neon_auth."user" (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists payment_proofs_invoice_idx on public.payment_proofs (invoice_id, created_at desc);

-- ---------- settings (key/value; holds payment instructions) ----------
create table if not exists public.settings (
  key text primary key check (char_length(key) between 1 and 80),
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references neon_auth."user" (id) on delete set null
);

insert into public.settings (key, value)
values (
  'payment_instructions',
  '{
    "intro": "Payments are manual for now. Send the invoice amount to one of the accounts below, then submit your payment proof in the portal. Never share card numbers or wallet PINs.",
    "methods": [
      {"name": "JazzCash", "account_title": "[Account title]", "account_number": "[JazzCash number]", "note": "Send the exact invoice amount."},
      {"name": "Easypaisa", "account_title": "[Account title]", "account_number": "[Easypaisa number]", "note": "Send the exact invoice amount."},
      {"name": "Bank transfer", "account_title": "[Account title]", "account_number": "[IBAN]", "note": "[Bank name and branch]"},
      {"name": "Wise", "account_title": "[Account holder name]", "account_number": "[Wise email or tag]", "note": "[Currency]"},
      {"name": "Payoneer", "account_title": "[Account holder name]", "account_number": "[Payoneer email]", "note": "[Currency]"}
    ]
  }'::jsonb
)
on conflict (key) do nothing;

-- ---------- audit log ----------
create table if not exists public.audit_log (
  id bigserial primary key,
  actor uuid references neon_auth."user" (id) on delete set null,
  action text not null check (char_length(action) between 1 and 80),
  record text not null default '' check (char_length(record) <= 200),
  time timestamptz not null default now()
);
create index if not exists audit_log_time_idx on public.audit_log (time desc);

-- ---------- rate limits (used by functions through the owner connection only) ----------
create table if not exists public.rate_limits (
  key text primary key,
  window_start timestamptz not null default now(),
  count integer not null default 0
);

-- ---------- admin two-factor (TOTP) ----------
-- Admin actions need role = 'admin' AND an active row in admin_mfa_sessions.
-- These tables have no grants for the authenticated role; only the admin function
-- (owner connection) reads and writes them.
create table if not exists public.admin_totp (
  user_id uuid primary key references neon_auth."user" (id) on delete cascade,
  secret text not null,
  confirmed_at timestamptz,
  last_used_step bigint,
  created_at timestamptz not null default now()
);

create table if not exists public.admin_mfa_sessions (
  user_id uuid primary key references neon_auth."user" (id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists admin_mfa_sessions_expires_idx on public.admin_mfa_sessions (expires_at);
