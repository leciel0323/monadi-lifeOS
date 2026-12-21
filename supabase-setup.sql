-- Supabase SQL Editor: execute once if the table has not been set up.
create table if not exists public.life_log_data (
  user_id uuid primary key references auth.users(id) on delete cascade,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.life_log_data enable row level security;
drop policy if exists "Read own life log" on public.life_log_data;
drop policy if exists "Insert own life log" on public.life_log_data;
drop policy if exists "Update own life log" on public.life_log_data;
create policy "Read own life log" on public.life_log_data for select to authenticated using ((select auth.uid()) = user_id);
create policy "Insert own life log" on public.life_log_data for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Update own life log" on public.life_log_data for update to authenticated
 using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
