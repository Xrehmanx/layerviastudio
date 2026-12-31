-- Layervia Studio on Neon: helper functions and triggers.

-- ---------- updated_at ----------
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists projects_touch_updated_at on public.projects;
create trigger projects_touch_updated_at
  before update on public.projects
  for each row execute function public.touch_updated_at();

drop trigger if exists invoices_touch_updated_at on public.invoices;
create trigger invoices_touch_updated_at
  before update on public.invoices
  for each row execute function public.touch_updated_at();

-- Profiles are created lazily by the portal (insert-own RLS policy), because
-- neon_auth is managed by Neon and has no trigger for public.profiles.

-- ---------- profiles: role, id and created_at can never be changed by a signed-in user ----------
create or replace function public.protect_profile_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.id is distinct from old.id or new.created_at is distinct from old.created_at then
    raise exception 'Profile id and created_at cannot be changed.';
  end if;
  if new.role is distinct from old.role then
    -- Only a direct owner connection (functions or the SQL editor) may change roles.
    if current_user <> 'neondb_owner' then
      raise exception 'You cannot change a role.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_protect_fields on public.profiles;
create trigger profiles_protect_fields
  before update on public.profiles
  for each row execute function public.protect_profile_fields();

-- ---------- invoices: status only changes through allowed places ----------
-- Client proof submission and admin reviews run through functions (owner connection).
-- Data API users can only change status when they are an admin with TOTP completed.
create or replace function public.guard_invoice_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user = 'neondb_owner' then
    return new;
  end if;
  if old.status is distinct from new.status then
    if not public.is_admin_mfa() then
      raise exception 'Only an admin with two-factor sign-in can change an invoice status.';
    end if;
    if new.status = 'proof_submitted' then
      raise exception 'Payment proof must be submitted through the portal.';
    end if;
  end if;
  if not public.is_admin_mfa() then
    if new.amount is distinct from old.amount
       or new.currency is distinct from old.currency
       or new.client_id is distinct from old.client_id
       or new.number is distinct from old.number then
      raise exception 'Only an admin can change invoice details.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists invoices_guard_update on public.invoices;
create trigger invoices_guard_update
  before update on public.invoices
  for each row execute function public.guard_invoice_update();

-- ---------- role helpers used by RLS ----------
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin'
  );
$$;

-- Admin role AND a TOTP session created by the admin function (see admin_mfa_sessions).
create or replace function public.is_admin_mfa()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_admin()
    and exists (
      select 1 from public.admin_mfa_sessions s
      where s.user_id = auth.uid() and s.expires_at > now()
    );
$$;

create or replace function public.owns_project(p_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.projects p
    where p.id = p_project_id and p.client_id = auth.uid()
  );
$$;

create or replace function public.owns_invoice(p_invoice_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.invoices i
    where i.id = p_invoice_id and i.client_id = auth.uid()
  );
$$;

revoke all on function public.touch_updated_at() from public;
revoke all on function public.protect_profile_fields() from public;
revoke all on function public.guard_invoice_update() from public;
revoke all on function public.is_admin() from public;
revoke all on function public.is_admin_mfa() from public;
revoke all on function public.owns_project(uuid) from public;
revoke all on function public.owns_invoice(uuid) from public;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_admin_mfa() to authenticated;
grant execute on function public.owns_project(uuid) to authenticated;
grant execute on function public.owns_invoice(uuid) to authenticated;

-- ---------- simple atomic rate limiter (called by functions through the owner connection) ----------
create or replace function public.bump_rate_limit(p_key text, p_limit integer, p_window_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  insert into public.rate_limits as rl (key, window_start, count)
  values (p_key, now(), 1)
  on conflict (key) do update
    set count = case
          when rl.window_start < now() - make_interval(secs => p_window_seconds) then 1
          else rl.count + 1
        end,
        window_start = case
          when rl.window_start < now() - make_interval(secs => p_window_seconds) then now()
          else rl.window_start
        end
  returning rl.count into v_count;

  -- Keep the table small.
  delete from public.rate_limits
  where window_start < now() - interval '1 day';

  return v_count <= p_limit;
end;
$$;

revoke all on function public.bump_rate_limit(text, integer, integer) from public;
