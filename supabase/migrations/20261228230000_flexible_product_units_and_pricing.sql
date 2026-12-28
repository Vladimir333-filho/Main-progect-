-- Flexible product units, fractional stock quantities and manual selling prices.
-- This migration is additive for product metadata; existing products retain their current unit and margin pricing.
alter table public.products
  alter column quantity type numeric(18,6) using quantity::numeric,
  alter column min_quantity type numeric(18,6) using min_quantity::numeric;

alter table public.products
  add column if not exists pricing_mode text not null default 'MARGIN',
  add column if not exists purchase_units jsonb not null default '[]'::jsonb,
  add column if not exists sale_units jsonb not null default '[]'::jsonb;

alter table public.products
  drop constraint if exists products_profit_margin_check,
  add constraint products_pricing_mode_check check (pricing_mode in ('MARGIN', 'MANUAL')),
  add constraint products_purchase_units_array_check check (jsonb_typeof(purchase_units) = 'array'),
  add constraint products_sale_units_array_check check (jsonb_typeof(sale_units) = 'array');

alter table public.movements
  alter column quantity type numeric(18,6) using quantity::numeric,
  add column if not exists transaction_quantity numeric(18,6),
  add column if not exists transaction_unit text;

update public.movements m
set transaction_quantity = m.quantity,
    transaction_unit = coalesce(p.unit, 'Un')
from public.products p
where p.id = m.product_id and p.store_id = m.store_id
  and (m.transaction_quantity is null or m.transaction_unit is null);

alter table public.movements
  alter column transaction_quantity set not null,
  alter column transaction_unit set not null;

-- Replace the previous integer-only RPC with a decimal-safe version that records both
-- the entered package quantity and the converted stock quantity.
drop function if exists public.apply_stock_movement(text, text, text, integer, text, text, text, text, text);

create function public.apply_stock_movement(
  p_store_id text,
  p_product_id text,
  p_type text,
  p_quantity numeric,
  p_transaction_quantity numeric,
  p_transaction_unit text,
  p_unit_price numeric,
  p_sub_type text,
  p_responsible text,
  p_observation text,
  p_movement_id text,
  p_log_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_product public.products%rowtype;
  v_movement public.movements%rowtype;
  v_new_quantity numeric(18,6);
  v_unit_price numeric;
begin
  if p_quantity is null or p_quantity <= 0
     or p_transaction_quantity is null or p_transaction_quantity <= 0 then
    raise exception 'Quantidade inválida. Deve ser superior a zero.';
  end if;
  if p_type not in ('ENTRADA','SAIDA') then
    raise exception 'Tipo de movimentação inválido.';
  end if;

  select * into v_product
  from public.products
  where id = p_product_id and store_id = p_store_id
  for update;

  if not found then
    raise exception 'Produto não encontrado nesta loja.';
  end if;

  v_new_quantity := case when p_type = 'ENTRADA'
    then v_product.quantity + p_quantity
    else v_product.quantity - p_quantity end;

  if v_new_quantity < 0 then
    raise exception 'Estoque insuficiente. Disponível: % %.', v_product.quantity, v_product.unit;
  end if;

  v_unit_price := coalesce(
    p_unit_price,
    case when p_type = 'ENTRADA' then v_product.cost_price else v_product.selling_price end
  );

  update public.products
  set quantity = v_new_quantity,
      total_cost = round(v_new_quantity * cost_price, 2),
      total_sale = round(v_new_quantity * selling_price, 2),
      status = case when v_new_quantity <= 0 then 'FORA'
                    when v_new_quantity <= min_quantity then 'BAIXO'
                    else 'OK' end,
      updated_at = now()
  where id = p_product_id and store_id = p_store_id
  returning * into v_product;

  insert into public.movements(
    id, store_id, date, type, sub_type, product_id, product_code,
    product_name, category, quantity, transaction_quantity, transaction_unit,
    unit_price, total_value, responsible, observation, reversed
  )
  values (
    p_movement_id, p_store_id, now(), p_type,
    coalesce(nullif(trim(p_sub_type),''), case when p_type='ENTRADA' then 'Compra de mercadorias' else 'Venda de produtos' end),
    v_product.id, v_product.code, v_product.name, v_product.category,
    p_quantity, p_transaction_quantity, nullif(trim(coalesce(p_transaction_unit, '')), ''),
    v_unit_price, round(p_transaction_quantity * v_unit_price, 2),
    p_responsible, coalesce(p_observation,''), false
  )
  returning * into v_movement;

  insert into public.audit_logs(id, store_id, "timestamp", user_name, action, details)
  values (
    p_log_id, p_store_id, now(), p_responsible,
    'MOVIMENTAÇÃO DE ' || p_type,
    p_type || ' de ' || p_transaction_quantity || ' ' || coalesce(nullif(trim(p_transaction_unit),''), v_product.unit) ||
      ' (' || p_quantity || ' ' || v_product.unit || ') do produto ' ||
      v_product.code || ' - ' || v_product.name || '. Novo estoque: ' || v_product.quantity
  );

  return jsonb_build_object('product', to_jsonb(v_product), 'movement', to_jsonb(v_movement));
end;
$function$;

revoke all on function public.apply_stock_movement(text,text,text,numeric,numeric,text,numeric,text,text,text,text,text)
  from public, anon, authenticated;
grant execute on function public.apply_stock_movement(text,text,text,numeric,numeric,text,numeric,text,text,text,text,text)
  to service_role;

create or replace function public.reverse_stock_movement(
  p_store_id text,
  p_movement_id text,
  p_reversal_movement_id text,
  p_log_id text,
  p_responsible text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_original public.movements%rowtype;
  v_product public.products%rowtype;
  v_reversal public.movements%rowtype;
  v_reversal_type text;
  v_new_quantity numeric(18,6);
begin
  select * into v_original
  from public.movements
  where id = p_movement_id and store_id = p_store_id
  for update;

  if not found then
    raise exception 'Movimentação não encontrada nesta loja.';
  end if;
  if v_original.reversed or v_original.reverses_id is not null then
    raise exception 'Esta movimentação já foi estornada ou é um estorno.';
  end if;

  select * into v_product
  from public.products
  where id = v_original.product_id and store_id = p_store_id
  for update;

  if not found then
    raise exception 'O produto foi eliminado; estorno não disponível.';
  end if;

  v_reversal_type := case when v_original.type='ENTRADA' then 'SAIDA' else 'ENTRADA' end;
  v_new_quantity := case when v_reversal_type='ENTRADA'
    then v_product.quantity + v_original.quantity
    else v_product.quantity - v_original.quantity end;

  if v_new_quantity < 0 then
    raise exception 'Estorno não permitido: estoque atual insuficiente.';
  end if;

  update public.products
  set quantity = v_new_quantity,
      total_cost = round(v_new_quantity * cost_price, 2),
      total_sale = round(v_new_quantity * selling_price, 2),
      status = case when v_new_quantity <= 0 then 'FORA'
                    when v_new_quantity <= min_quantity then 'BAIXO'
                    else 'OK' end,
      updated_at = now()
  where id = v_product.id and store_id = p_store_id
  returning * into v_product;

  update public.movements
  set reversed = true
  where id = v_original.id and store_id = p_store_id;

  insert into public.movements(
    id, store_id, date, type, sub_type, product_id, product_code,
    product_name, category, quantity, transaction_quantity, transaction_unit,
    unit_price, total_value, responsible, observation, reversed, reverses_id
  )
  values (
    p_reversal_movement_id, p_store_id, now(), v_reversal_type,
    'Estorno (' || v_original.sub_type || ')',
    v_product.id, v_product.code, v_product.name, v_product.category,
    v_original.quantity, v_original.transaction_quantity, v_original.transaction_unit,
    v_original.unit_price, v_original.total_value,
    p_responsible, 'Estorno da operação ' || v_original.id, false, v_original.id
  )
  returning * into v_reversal;

  insert into public.audit_logs(id, store_id, "timestamp", user_name, action, details)
  values (
    p_log_id, p_store_id, now(), p_responsible, 'ESTORNO DE MOVIMENTAÇÃO',
    'Estornada movimentação ' || v_original.id || ' (' || v_original.type ||
      ' de ' || v_original.quantity || ' ' || v_product.unit || ' - ' || v_product.name || ').'
  );

  return jsonb_build_object('product', to_jsonb(v_product), 'movement', to_jsonb(v_reversal));
end;
$function$;

revoke all on function public.reverse_stock_movement(text,text,text,text,text)
  from public, anon, authenticated;
grant execute on function public.reverse_stock_movement(text,text,text,text,text)
  to service_role;
