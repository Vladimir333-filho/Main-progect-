-- Use wall-clock timestamps so same-transaction receipts still have a deterministic FIFO/LIFO order.
alter table public.inventory_lots alter column created_at set default clock_timestamp();
