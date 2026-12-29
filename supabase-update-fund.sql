-- IIC Report Tracker: fund utilisation
-- Run once in Supabase → SQL Editor. Safe to run again.
-- 1. Each report says whether funds were utilised, and if so how much and why (fields 10, 10a, 10b of the submission page)
alter table public.reports add column if not exists fund_used   boolean not null default false;
alter table public.reports add column if not exists fund_amount numeric(12,2);
alter table public.reports add column if not exists fund_reason text;
alter table public.reports drop constraint if exists reports_fund_check;
alter table public.reports add constraint reports_fund_check check (
  (not fund_used and fund_amount is null and fund_reason is null)
  or (fund_used and fund_amount > 0 and fund_amount <= 10000000 and length(trim(coalesce(fund_reason, ''))) between 3 and 500));

-- 2. Fund allocated to each department for an IIC year (typed by the coordinator in the Fund utilisation tab).
--    Fund utilised and the balance are not stored: the tracker adds them up from the reports, so they can't be edited.
create table if not exists public.dept_funds (
  id         text primary key,                 -- '<IIC year>|<Aided or SF>|<department>', e.g. '2026|SF|Computer Science'
  year       integer not null,
  type       text not null check (type in ('Aided', 'SF')),
  dept       text not null check (length(dept) between 1 and 150),
  allocated  numeric(12,2) not null default 0 check (allocated >= 0 and allocated <= 100000000),
  updated_at timestamptz not null default now()
);
alter table public.dept_funds enable row level security;
drop policy if exists "admins manage dept funds" on public.dept_funds;
create policy "admins manage dept funds" on public.dept_funds
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

notify pgrst, 'reload schema';
select 'fund utilisation installed' as result;
