-- Al-Nahda: count sessions per subscription. Run after 0003_session_packages.sql.
-- Each subscription gets a session allowance (8, or 12 for ladies, per month). The website counts
-- every scheduled class of the student's enrolled classes from the subscription's start date,
-- attended or not, and ends the subscription when the allowance is used or the end date passes,
-- whichever comes first. This file only stores the allowance; it deletes nothing.

alter table public.subscriptions
  add column if not exists sessions_total smallint check (sessions_total between 1 and 400);

-- Allowance = package sessions per month x number of months (30-day blocks, at least 1).
-- The package is the subscription's group, or the student's group when the subscription has none.
create or replace function public.subscription_allowance(p_student uuid, p_category text, p_start date, p_end date)
returns smallint language sql stable security definer set search_path = public as $$
  select (c.sessions_per_month * greatest(1, round((p_end - p_start + 1) / 30.0)))::smallint
    from categories c
   where c.key = coalesce(p_category, (select category from profiles where id = p_student));
$$;
revoke execute on function public.subscription_allowance(uuid, text, date, date) from public, anon;

create or replace function public.set_subscription_sessions() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.sessions_total is null then
    new.sessions_total := public.subscription_allowance(new.student_id, new.category, new.start_date, new.end_date);
  end if;
  return new;
end;
$$;

drop trigger if exists subscriptions_set_sessions on public.subscriptions;
create trigger subscriptions_set_sessions before insert on public.subscriptions
  for each row execute function public.set_subscription_sessions();

-- Existing subscriptions get their allowance too.
update public.subscriptions s
   set sessions_total = public.subscription_allowance(s.student_id, s.category, s.start_date, s.end_date)
 where s.sessions_total is null;

-- Each class belongs to a group. When a student is not enrolled in classes by hand, every class of
-- their subscription's group counts against the allowance.
alter table public.classes
  add column if not exists category text references public.categories (key) on update cascade on delete set null;

-- First guess from the class name; correct any class on the Classes page.
update public.classes c
   set category = g.key
  from (values (1, 'women', '(سيدات|نساء|بنات|ladies|women)'),
               (2, 'kids', '(أطفال|اطفال|صبيان|kids)'),
               (3, 'kickboxing', '(كيك|kick)'),
               (4, 'mma', '(mma|ام ام|إم إم)')) as g(ord, key, pattern)
 where c.category is null
   and c.title ~* g.pattern
   and exists (select 1 from public.categories k where k.key = g.key)
   and not exists (select 1 from (values (1, '(سيدات|نساء|بنات|ladies|women)'), (2, '(أطفال|اطفال|صبيان|kids)'),
                                         (3, '(كيك|kick)'), (4, '(mma|ام ام|إم إم)')) as h(ord, pattern)
                    where h.ord < g.ord and c.title ~* h.pattern);
