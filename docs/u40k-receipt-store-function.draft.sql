-- Review only; requires integrated archive schema and verified server evidence.
begin;
create function public.draft_store_rental_receipt(p_identity text,p_group uuid,p_kind text,p_event text,p_number bigint,p_amount bigint,p_reference text,p_confirmed timestamptz,p_bytes bytea,p_digest text)
returns table(inserted boolean, receipt public.rental_receipt_archive)
language plpgsql security invoker set search_path=pg_catalog,public as $$
declare saved public.rental_receipt_archive; was_inserted boolean;
begin
 if p_bytes is null or p_digest is distinct from encode(sha256(p_bytes),'hex') then
  raise exception 'Receipt digest mismatch';
 end if;
 insert into public.rental_receipt_archive(identity,group_id,kind,event_id,document_number,amount_ore,currency,payment_reference,confirmed_at,document_bytes,document_digest)
 values(p_identity,p_group,p_kind,p_event,p_number,p_amount,'NOK',p_reference,p_confirmed,p_bytes,p_digest)
 on conflict(identity) do nothing returning * into saved;
 was_inserted := found;
 if not was_inserted then
  select * into strict saved from public.rental_receipt_archive a where a.identity=p_identity;
 end if;
 if saved.group_id is distinct from p_group or saved.kind is distinct from p_kind or saved.event_id is distinct from p_event or saved.document_number is distinct from p_number or saved.amount_ore is distinct from p_amount or saved.payment_reference is distinct from p_reference or saved.confirmed_at is distinct from p_confirmed or saved.document_digest is distinct from encode(sha256(saved.document_bytes),'hex') then
  raise exception 'Receipt replay mismatch';
 end if;
 return query select was_inserted,saved;
end;
$$;
revoke all on function public.draft_store_rental_receipt(text,uuid,text,text,bigint,bigint,text,timestamptz,bytea,text) from public,anon,authenticated,service_role;
-- No execution grants until isolated tests and evidence authorization pass.
rollback;
