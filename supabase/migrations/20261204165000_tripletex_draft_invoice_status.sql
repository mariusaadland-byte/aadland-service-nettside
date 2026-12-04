alter table public.invoice_drafts
  add column tripletex_invoice_number bigint,
  add column tripletex_invoice_date date,
  add constraint invoice_tripletex_issued_state check (
    (tripletex_invoice_number is null and tripletex_invoice_date is null)
    or (tripletex_order_id is not null and tripletex_invoice_number is not null
      and tripletex_invoice_number > 0 and tripletex_invoice_date is not null)
  );
