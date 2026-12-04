alter table public.invoice_drafts
  add column tripletex_order_started_at timestamptz,
  add column tripletex_order_id bigint,
  add column tripletex_order_number text,
  add constraint invoice_tripletex_order_state check (
    (tripletex_order_id is null and tripletex_order_number is null)
    or (tripletex_order_started_at is not null and tripletex_order_id is not null and tripletex_order_id > 0)
  );

create function public.protect_tripletex_order_draft()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.tripletex_order_started_at is null then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    raise exception 'Kladden er reservert for fakturering i Tripletex.';
  end if;

  if new.status is distinct from old.status
    or new.invoice_number is distinct from old.invoice_number
    or new.line_items is distinct from old.line_items
    or new.title is distinct from old.title
    or new.notes is distinct from old.notes
    or new.due_date is distinct from old.due_date
    or new.due_date_mode is distinct from old.due_date_mode
    or new.pricing_model is distinct from old.pricing_model
    or (new.customer->>'contactId') is distinct from (old.customer->>'contactId')
    or new.automatic_send is distinct from old.automatic_send
    or new.auto_send_state is distinct from old.auto_send_state
    or new.split_group_id is distinct from old.split_group_id
    or new.planned_send_on is distinct from old.planned_send_on then
    raise exception 'Kladden er reservert for fakturering i Tripletex.';
  end if;

  return new;
end;
$$;

create trigger protect_tripletex_order_draft
before update or delete on public.invoice_drafts
for each row execute function public.protect_tripletex_order_draft();
