-- Review only. Run after archive schema in an isolated transaction, not production.
begin;
create table public.rental_receipt_number_reservations (
 identity text primary key check (identity ~ '^[a-f0-9]{64}$'),
 group_id uuid not null references public.rental_order_groups(id),
 kind text not null check (kind in ('payment','deposit','deposit_refund')),
 event_id text not null check (length(event_id) between 1 and 200),
 document_number bigint generated always as identity unique,
 created_at timestamptz not null default now(),
 unique(group_id,kind,event_id)
);
alter table public.rental_receipt_number_reservations enable row level security;
revoke all on public.rental_receipt_number_reservations from public,anon,authenticated,service_role;
-- Trusted caller only; no execution grants in this draft.
create function public.draft_reserve_rental_receipt_number(p_identity text,p_group uuid,p_kind text,p_event text)
returns bigint language plpgsql security invoker set search_path = pg_catalog,public as $$
declare n bigint;
begin
 insert into public.rental_receipt_number_reservations(identity,group_id,kind,event_id)
 values(p_identity,p_group,p_kind,p_event)
 on conflict(identity) do nothing;
 select document_number into strict n from public.rental_receipt_number_reservations
 where identity=p_identity and group_id=p_group and kind=p_kind and event_id=p_event;
 return n;
end;
$$;
revoke all on function public.draft_reserve_rental_receipt_number(text,uuid,text,text) from public,anon,authenticated,service_role;
-- Before activation: archive must reference this reservation and use its number,
-- not allocate an independent identity. Verify trusted evidence and concurrent replay.
rollback;
