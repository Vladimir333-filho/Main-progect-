-- Support efficient FK checks when a stock movement is reversed.
-- This index is deliberately separate from the application rollout migration.
create index if not exists movements_store_reverses_idx
  on public.movements (store_id, reverses_id);
