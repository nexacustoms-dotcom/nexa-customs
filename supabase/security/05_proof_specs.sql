-- PROOF ITEM SPECIFICATIONS — run once in Supabase → SQL Editor (after 04_proofs.sql).
-- Lets the proof page show the order details (item, quantity, options) next to the proof.
-- Safe to run more than once. Until you run it, the proof page still works — it just
-- hides the specifications panel.

alter table public.proofs add column if not exists specs jsonb;

create or replace function public.get_proof(p_token text)
returns json
language sql
security definer
set search_path = public
as $$
  select json_build_object(
    'order_number',  p.order_number,
    'customer_name', p.customer_name,
    'file_url',      p.file_url,
    'file_name',     p.file_name,
    'version',       p.version,
    'status',        p.status,
    'note',          p.note,
    'decided_name',  p.decided_name,
    'decided_at',    p.decided_at,
    'sent_at',       p.created_at,
    'specs',         p.specs
  )
  from public.proofs p
  where p.token = p_token
  limit 1;
$$;

revoke all on function public.get_proof(text) from public;
grant execute on function public.get_proof(text) to anon, authenticated;
