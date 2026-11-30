-- Al-Nahda: monthly session packages. Run after 0002_finance_shop.sql.
--   MMA 8, kickboxing 8, kids 8, ladies 12 sessions per month.
--   A package is valid for one month; a missed session still counts (no make-up sessions).

alter table public.categories
  add column if not exists sessions_per_month smallint check (sessions_per_month between 1 and 60);

-- Split the old "youth" group into MMA and kickboxing. Renaming the key carries every student and
-- subscription that used "youth" over to "mma" (the foreign keys are ON UPDATE CASCADE).
update public.categories
   set key = 'mma', label = 'MMA شباب (15 سنة وما فوق)', description = null, sessions_per_month = 8, sort = 1
 where key = 'youth';

-- Kickboxing starts at the same monthly price as MMA; the admin can change it on the Finance page.
insert into public.categories (key, label, description, monthly_price, sessions_per_month, sort)
select 'kickboxing', 'كيك بوكسينغ شباب (15 سنة وما فوق)', null, monthly_price, 8, 2
  from public.categories where key = 'mma'
on conflict (key) do nothing;

update public.categories set sessions_per_month = 8,  sort = 3 where key = 'kids';
update public.categories set sessions_per_month = 12, sort = 4 where key = 'women';
