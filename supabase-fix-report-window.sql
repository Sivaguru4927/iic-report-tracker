-- =====================================================================
-- FIX: "function public.report_window(text) does not exist" when submitting a report.
-- The report guard checks each month's deadline with report_window(); this installs it.
-- Reports for a month are accepted during that month and until the 10th of the next month (IST).
-- Run in Supabase -> SQL Editor -> New query -> paste ALL -> Run. Safe to run again.
-- =====================================================================
create or replace function public.report_window(p_month text, out opens date, out closes date)
language sql stable
as $$
  select to_date(p_month || '-01', 'YYYY-MM-DD'),
         (to_date(p_month || '-01', 'YYYY-MM-DD') + interval '1 month' + interval '9 days')::date;   -- 9 = last open day is the 10th
$$;
grant execute on function public.report_window(text) to anon, authenticated;

notify pgrst, 'reload schema';
select 'report_window installed' as result,
       (public.report_window(to_char(now() at time zone 'Asia/Kolkata', 'YYYY-MM'))).closes as this_month_closes_on;
