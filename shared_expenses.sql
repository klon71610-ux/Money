-- OFFLINE SAVINGS: shared expenses migration
-- Run in Supabase SQL Editor.
-- This migration is separate from shared_transactions (deposits/withdrawals).

create table if not exists public.shared_expenses (
  id uuid primary key default gen_random_uuid(),
  wallet_id uuid not null references public.shared_wallets(id) on delete cascade,
  created_by uuid not null references auth.users(id),
  paid_by uuid not null references auth.users(id),
  title text not null check (char_length(trim(title)) between 1 and 120),
  category text not null default 'Інше',
  amount numeric(14,2) not null check (amount > 0),
  currency text not null check (currency in ('UAH', 'USD')),
  expense_date date not null default current_date,
  note text,
  created_at timestamptz not null default now()
);

create index if not exists shared_expenses_wallet_date_idx
  on public.shared_expenses(wallet_id, expense_date desc);
create index if not exists shared_expenses_paid_by_idx
  on public.shared_expenses(paid_by);

alter table public.shared_expenses enable row level security;

drop policy if exists "Members can read shared expenses" on public.shared_expenses;
create policy "Members can read shared expenses"
on public.shared_expenses for select to authenticated
using (
  exists (
    select 1 from public.wallet_members wm
    where wm.wallet_id = shared_expenses.wallet_id
      and wm.user_id = auth.uid()
      and wm.left_at is null
  )
);

drop policy if exists "Members can add shared expenses" on public.shared_expenses;
create policy "Members can add shared expenses"
on public.shared_expenses for insert to authenticated
with check (
  created_by = auth.uid()
  and exists (
    select 1 from public.wallet_members wm
    where wm.wallet_id = shared_expenses.wallet_id
      and wm.user_id = auth.uid()
      and wm.left_at is null
  )
  and exists (
    select 1 from public.wallet_members payer
    where payer.wallet_id = shared_expenses.wallet_id
      and payer.user_id = shared_expenses.paid_by
      and payer.left_at is null
  )
);

grant select, insert on public.shared_expenses to authenticated;
