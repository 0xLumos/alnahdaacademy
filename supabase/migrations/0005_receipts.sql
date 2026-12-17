-- Al-Nahda: receipts. Every payment gets a receipt number, and a student can read their own
-- payments (and nobody else's) so the receipt shows in the Fighters Portal.
-- Run in the Supabase SQL editor after 0004. Safe to run twice.

create sequence if not exists public.receipt_no_seq;
alter table public.payments add column if not exists receipt_no bigint;

-- Number the payments that exist already, oldest first.
with numbered as (
  select id, row_number() over (order by created_at, id) as n
    from public.payments where receipt_no is null
), base as (
  select coalesce(max(receipt_no), 0) as top from public.payments
)
update public.payments p set receipt_no = base.top + numbered.n
  from numbered, base where p.id = numbered.id;

select setval('public.receipt_no_seq', greatest((select coalesce(max(receipt_no), 0) from public.payments), 1),
              (select count(*) > 0 from public.payments where receipt_no is not null));
alter table public.payments alter column receipt_no set default nextval('public.receipt_no_seq');
alter sequence public.receipt_no_seq owned by public.payments.receipt_no;
-- The admin's insert draws the next number, so the signed-in role needs the sequence. Row-level
-- security on payments still decides who may insert.
grant usage on sequence public.receipt_no_seq to authenticated;
revoke all on sequence public.receipt_no_seq from anon;
create unique index if not exists payments_receipt_no_key on public.payments (receipt_no);

-- A student reads only their own payments. Writing stays admin-only; expenses stay admin-only.
drop policy if exists pay_self_read on public.payments;
create policy pay_self_read on public.payments for select to authenticated
  using (student_id = auth.uid() and public.is_active_student());
