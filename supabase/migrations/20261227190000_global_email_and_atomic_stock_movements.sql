-- Global email uniqueness and atomic stock movement operations.

create unique index if not exists app_users_email_global_uidx
  on public.app_users (lower(email));

create or replace function public.apply_stock_movement(
  p_store_id text,
  p_product_id text,
  p_type text,
  p_quantity integer,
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
as $$
declare
  v_product public.products%rowtype;
  v_movement public.movements%rowtype;
  v_new_quantity integer;
  v_unit_price numeric;
begin
  if p_quantity is null or p_quantity <= 0 then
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

  v_unit_price := case when p_type = 'ENTRADA'
    then v_product.cost_price else v_product.selling_price end;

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
    product_name, category, quantity, unit_price, total_value,
    responsible, observation, reversed
  )
  values (
    p_movement_id, p_store_id, now(), p_type,
    coalesce(nullif(trim(p_sub_type),''), case when p_type='ENTRADA' then 'Compra de mercadorias' else 'Venda de produtos' end),
    v_product.id, v_product.code, v_product.name, v_product.category,
    p_quantity, v_unit_price, round(p_quantity * v_unit_price, 2),
    p_responsible, coalesce(p_observation,''), false
  )
  returning * into v_movement;

  insert into public.audit_logs(id, store_id, "timestamp", user_name, action, details)
  values (
    p_log_id, p_store_id, now(), p_responsible,
    'MOVIMENTAÇÃO DE ' || p_type,
    p_type || ' de ' || p_quantity || ' ' || v_product.unit || ' do produto ' ||
      v_product.code || ' - ' || v_product.name || '. Novo estoque: ' || v_product.quantity
  );

  return jsonb_build_object('product', to_jsonb(v_product), 'movement', to_jsonb(v_movement));
end;
$$;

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
as $$
declare
  v_original public.movements%rowtype;
  v_product public.products%rowtype;
  v_reversal public.movements%rowtype;
  v_reversal_type text;
  v_new_quantity integer;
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
    product_name, category, quantity, unit_price, total_value,
    responsible, observation, reversed, reverses_id
  )
  values (
    p_reversal_movement_id, p_store_id, now(), v_reversal_type,
    'Estorno (' || v_original.sub_type || ')',
    v_product.id, v_product.code, v_product.name, v_product.category,
    v_original.quantity, v_original.unit_price, v_original.total_value,
    p_responsible, 'Estorno da operação ' || v_original.id, false, v_original.id
  )
  returning * into v_reversal;

  insert into public.audit_logs(id, store_id, "timestamp", user_name, action, details)
  values (
    p_log_id, p_store_id, now(), p_responsible, 'ESTORNO DE MOVIMENTAÇÃO',
    'Estornada movimentação ' || v_original.id || ' (' || v_original.type ||
      ' de ' || v_original.quantity || ' - ' || v_product.name || ').'
  );

  return jsonb_build_object('product', to_jsonb(v_product), 'movement', to_jsonb(v_reversal));
end;
$$;

revoke all on function public.apply_stock_movement(text,text,text,integer,text,text,text,text,text)
  from public, anon, authenticated;
grant execute on function public.apply_stock_movement(text,text,text,integer,text,text,text,text,text)
  to service_role;

revoke all on function public.reverse_stock_movement(text,text,text,text,text)
  from public, anon, authenticated;
grant execute on function public.reverse_stock_movement(text,text,text,text,text)
  to service_role;

