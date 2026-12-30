-- Lot-based inventory costing with per-store FIFO/LIFO selection.
-- Existing stock is represented by one opening lot per stocked product; no historical purchases are fabricated.

alter table public.store_config
  add column if not exists inventory_cost_method text not null default 'FIFO',
  add column if not exists inventory_lot_tracking_started_at timestamptz not null default now();

alter table public.store_config
  drop constraint if exists store_config_inventory_cost_method_check,
  add constraint store_config_inventory_cost_method_check
    check (inventory_cost_method in ('FIFO', 'LIFO'));

create table if not exists public.inventory_lots (
  id text primary key,
  store_id text not null,
  product_id text not null,
  source_movement_id text,
  source_type text not null check (source_type in ('OPENING', 'PURCHASE', 'RETURN', 'ADJUSTMENT')),
  original_quantity numeric(18,6) not null check (original_quantity > 0),
  remaining_quantity numeric(18,6) not null check (remaining_quantity >= 0 and remaining_quantity <= original_quantity),
  unit_cost numeric(18,6) not null check (unit_cost >= 0),
  created_at timestamptz not null default now(),
  constraint inventory_lots_store_id_id_uidx unique (store_id, id),
  constraint inventory_lots_store_product_fkey
    foreign key (store_id, product_id) references public.products(store_id, id) on delete restrict,
  constraint inventory_lots_store_movement_fkey
    foreign key (store_id, source_movement_id) references public.movements(store_id, id) on delete restrict
);

create unique index if not exists inventory_lots_store_source_movement_uidx
  on public.inventory_lots(store_id, source_movement_id)
  where source_movement_id is not null;
create index if not exists inventory_lots_store_product_order_idx
  on public.inventory_lots(store_id, product_id, created_at, id);
create index if not exists inventory_lots_available_idx
  on public.inventory_lots(store_id, product_id, created_at, id)
  where remaining_quantity > 0;

create table if not exists public.movement_lot_allocations (
  id text primary key,
  store_id text not null,
  movement_id text not null,
  lot_id text not null,
  quantity numeric(18,6) not null check (quantity > 0),
  unit_cost numeric(18,6) not null check (unit_cost >= 0),
  total_cost numeric(18,2) not null check (total_cost >= 0),
  created_at timestamptz not null default now(),
  constraint movement_lot_allocations_store_movement_lot_uidx unique (store_id, movement_id, lot_id),
  constraint movement_lot_allocations_store_movement_fkey
    foreign key (store_id, movement_id) references public.movements(store_id, id) on delete restrict,
  constraint movement_lot_allocations_store_lot_fkey
    foreign key (store_id, lot_id) references public.inventory_lots(store_id, id) on delete restrict
);
create index if not exists movement_lot_allocations_store_movement_idx
  on public.movement_lot_allocations(store_id, movement_id);
create index if not exists movement_lot_allocations_store_lot_idx
  on public.movement_lot_allocations(store_id, lot_id);

alter table public.inventory_lots enable row level security;
alter table public.movement_lot_allocations enable row level security;
revoke all on public.inventory_lots, public.movement_lot_allocations from public, anon, authenticated;
grant select, insert, update, delete on public.inventory_lots, public.movement_lot_allocations to service_role;

-- Snapshot only the current on-hand stock. Historical receipts and COGS remain unknown.
insert into public.inventory_lots(
  id, store_id, product_id, source_movement_id, source_type,
  original_quantity, remaining_quantity, unit_cost, created_at
)
select
  'opening-' || md5(p.store_id || ':' || p.id),
  p.store_id,
  p.id,
  null,
  'OPENING',
  p.quantity,
  p.quantity,
  p.cost_price,
  coalesce(c.inventory_lot_tracking_started_at, now())
from public.products p
left join public.store_config c on c.store_id = p.store_id
where p.quantity > 0
on conflict (store_id, id) do nothing;

-- Fail the migration rather than silently starting lot tracking with a partial snapshot.
do $snapshot$
declare
  v_product_count bigint;
  v_lot_count bigint;
  v_product_quantity numeric;
  v_lot_quantity numeric;
  v_product_value numeric;
  v_lot_value numeric;
begin
  select count(*), coalesce(sum(quantity),0), coalesce(sum(quantity * cost_price),0)
  into v_product_count, v_product_quantity, v_product_value
  from public.products
  where quantity > 0;

  select count(*), coalesce(sum(remaining_quantity),0), coalesce(sum(remaining_quantity * unit_cost),0)
  into v_lot_count, v_lot_quantity, v_lot_value
  from public.inventory_lots
  where source_type='OPENING';

  if v_product_count <> v_lot_count
     or v_product_quantity <> v_lot_quantity
     or round(v_product_value,2) <> round(v_lot_value,2) then
    raise exception 'Snapshot de abertura incompleto: produtos %, lotes %, stock %/% e valor %/%.',
      v_product_count, v_lot_count, v_product_quantity, v_lot_quantity, v_product_value, v_lot_value;
  end if;
end;
$snapshot$;

create or replace function public.apply_stock_movement(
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
  v_lot public.inventory_lots%rowtype;
  v_method text;
  v_unit_price numeric(18,6);
  v_unit_cost numeric(18,6);
  v_remaining numeric(18,6);
  v_take numeric(18,6);
  v_stock numeric(18,6);
  v_stock_value numeric(18,2);
begin
  if p_quantity is null or p_quantity <= 0
     or p_transaction_quantity is null or p_transaction_quantity <= 0
     or p_type not in ('ENTRADA','SAIDA')
     or p_unit_price < 0 then
    raise exception 'Dados da movimentação inválidos.';
  end if;

  select * into v_product
  from public.products
  where id = p_product_id and store_id = p_store_id
  for update;
  if not found then raise exception 'Produto não encontrado nesta loja.'; end if;

  select coalesce(inventory_cost_method, 'FIFO')
  into v_method
  from public.store_config
  where store_id = p_store_id
  limit 1;
  v_method := coalesce(v_method, 'FIFO');
  if v_method not in ('FIFO','LIFO') then raise exception 'Método de custeio inválido.'; end if;

  if p_type = 'ENTRADA' then
    v_unit_price := coalesce(p_unit_price, v_product.cost_price * p_quantity / p_transaction_quantity);
    v_unit_cost := case when p_unit_price is null
      then v_product.cost_price
      else (p_unit_price * p_transaction_quantity / p_quantity) end;
  else
    v_unit_price := coalesce(p_unit_price, v_product.selling_price);
  end if;

  insert into public.movements(
    id, store_id, date, type, sub_type, product_id, product_code, product_name,
    category, quantity, transaction_quantity, transaction_unit, unit_price,
    total_value, responsible, observation, reversed
  )
  values (
    p_movement_id, p_store_id, now(), p_type,
    coalesce(nullif(trim(p_sub_type),''), case when p_type='ENTRADA' then 'Compra de mercadorias' else 'Venda de produtos' end),
    v_product.id, v_product.code, v_product.name, v_product.category,
    p_quantity, p_transaction_quantity, coalesce(nullif(trim(p_transaction_unit),''), v_product.unit),
    v_unit_price, round(p_transaction_quantity * v_unit_price, 2),
    p_responsible, coalesce(p_observation,''), false
  )
  returning * into v_movement;

  if p_type = 'ENTRADA' then
    insert into public.inventory_lots(
      id, store_id, product_id, source_movement_id, source_type,
      original_quantity, remaining_quantity, unit_cost
    )
    values (
      'lot-' || p_movement_id, p_store_id, p_product_id, p_movement_id,
      case when lower(coalesce(p_sub_type,'')) like '%devolu%' then 'RETURN' else 'PURCHASE' end,
      p_quantity, p_quantity, v_unit_cost
    );
  else
    v_remaining := p_quantity;
    for v_lot in
      select *
      from public.inventory_lots
      where store_id = p_store_id and product_id = p_product_id and remaining_quantity > 0
      order by
        case when v_method = 'FIFO' then created_at end asc,
        case when v_method = 'LIFO' then created_at end desc,
        id asc
      for update
    loop
      exit when v_remaining <= 0;
      v_take := least(v_lot.remaining_quantity, v_remaining);
      update public.inventory_lots
      set remaining_quantity = remaining_quantity - v_take
      where store_id = p_store_id and id = v_lot.id;
      insert into public.movement_lot_allocations(
        id, store_id, movement_id, lot_id, quantity, unit_cost, total_cost
      )
      values (
        'alloc-' || md5(p_store_id || ':' || p_movement_id || ':' || v_lot.id),
        p_store_id, p_movement_id, v_lot.id, v_take, v_lot.unit_cost,
        round(v_take * v_lot.unit_cost, 2)
      );
      v_remaining := v_remaining - v_take;
    end loop;
    if v_remaining > 0 then
      raise exception 'Estoque insuficiente nos lotes disponíveis. Faltam % unidades.', v_remaining;
    end if;
  end if;

  select coalesce(sum(remaining_quantity),0), coalesce(sum(remaining_quantity * unit_cost),0)
  into v_stock, v_stock_value
  from public.inventory_lots
  where store_id = p_store_id and product_id = p_product_id;

  update public.products
  set quantity = v_stock,
      cost_price = case when v_stock > 0 then round(v_stock_value / v_stock, 6) else cost_price end,
      total_cost = round(v_stock_value, 2),
      total_sale = round(v_stock * selling_price, 2),
      status = case when v_stock <= 0 then 'FORA'
                    when v_stock <= min_quantity then 'BAIXO'
                    else 'OK' end,
      updated_at = now()
  where id = p_product_id and store_id = p_store_id
  returning * into v_product;

  insert into public.audit_logs(id, store_id, "timestamp", user_name, action, details)
  values (
    p_log_id, p_store_id, now(), p_responsible, 'MOVIMENTAÇÃO DE ' || p_type,
    p_type || ' de ' || p_transaction_quantity || ' ' || coalesce(nullif(trim(p_transaction_unit),''), v_product.unit) ||
    ' (' || p_quantity || ' ' || v_product.unit || ') do produto ' || v_product.code ||
    ' - ' || v_product.name || '. Novo estoque: ' || v_product.quantity ||
    '. Custeio: ' || v_method || '.'
  );

  return jsonb_build_object('product', to_jsonb(v_product), 'movement', to_jsonb(v_movement));
end;
$function$;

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
  v_lot public.inventory_lots%rowtype;
  v_allocation public.movement_lot_allocations%rowtype;
  v_reversal_type text;
  v_stock numeric(18,6);
  v_stock_value numeric(18,2);
  v_allocated numeric(18,6);
  v_tracking_started timestamptz;
begin
  select * into v_original
  from public.movements
  where id = p_movement_id and store_id = p_store_id
  for update;
  if not found then raise exception 'Movimentação não encontrada nesta loja.'; end if;
  if v_original.reversed or v_original.reverses_id is not null
     or exists(select 1 from public.movements where store_id=p_store_id and reverses_id=v_original.id) then
    raise exception 'Esta movimentação já foi estornada ou é um estorno.';
  end if;

  select inventory_lot_tracking_started_at into v_tracking_started
  from public.store_config where store_id=p_store_id limit 1;
  if v_tracking_started is not null and v_original.date < v_tracking_started then
    raise exception 'Esta movimentação é anterior ao rastreio por lotes. Não pode ser estornada automaticamente; registe um movimento compensatório.';
  end if;

  select * into v_product
  from public.products
  where id=v_original.product_id and store_id=p_store_id
  for update;
  if not found then raise exception 'Produto não encontrado; estorno não disponível.'; end if;

  v_reversal_type := case when v_original.type='ENTRADA' then 'SAIDA' else 'ENTRADA' end;
  insert into public.movements(
    id, store_id, date, type, sub_type, product_id, product_code, product_name,
    category, quantity, transaction_quantity, transaction_unit, unit_price,
    total_value, responsible, observation, reversed, reverses_id
  )
  values (
    p_reversal_movement_id, p_store_id, now(), v_reversal_type,
    'Estorno (' || v_original.sub_type || ')', v_product.id, v_product.code,
    v_product.name, v_product.category, v_original.quantity,
    v_original.transaction_quantity, v_original.transaction_unit,
    v_original.unit_price, v_original.total_value, p_responsible,
    'Estorno da operação ' || v_original.id, false, v_original.id
  )
  returning * into v_reversal;

  if v_original.type='SAIDA' then
    select coalesce(sum(quantity),0) into v_allocated
    from public.movement_lot_allocations
    where store_id=p_store_id and movement_id=v_original.id;
    if v_allocated <> v_original.quantity then
      raise exception 'A saída histórica não possui alocações completas de lotes; use um movimento compensatório.';
    end if;
    for v_allocation in
      select * from public.movement_lot_allocations
      where store_id=p_store_id and movement_id=v_original.id
      order by id
      for update
    loop
      update public.inventory_lots
      set remaining_quantity = remaining_quantity + v_allocation.quantity
      where store_id=p_store_id and id=v_allocation.lot_id
        and remaining_quantity + v_allocation.quantity <= original_quantity;
      if not found then raise exception 'Não foi possível restaurar exactamente o lote %.', v_allocation.lot_id; end if;
      insert into public.movement_lot_allocations(
        id, store_id, movement_id, lot_id, quantity, unit_cost, total_cost
      )
      values (
        'alloc-' || md5(p_store_id || ':' || p_reversal_movement_id || ':' || v_allocation.lot_id),
        p_store_id, p_reversal_movement_id, v_allocation.lot_id,
        v_allocation.quantity, v_allocation.unit_cost, v_allocation.total_cost
      );
    end loop;
  else
    select * into v_lot
    from public.inventory_lots
    where store_id=p_store_id and source_movement_id=v_original.id
    for update;
    if not found or v_lot.remaining_quantity <> v_lot.original_quantity then
      raise exception 'A entrada já foi consumida total ou parcialmente; registe um movimento compensatório.';
    end if;
    update public.inventory_lots set remaining_quantity=0
    where store_id=p_store_id and id=v_lot.id;
    insert into public.movement_lot_allocations(
      id, store_id, movement_id, lot_id, quantity, unit_cost, total_cost
    )
    values (
      'alloc-' || md5(p_store_id || ':' || p_reversal_movement_id || ':' || v_lot.id),
      p_store_id, p_reversal_movement_id, v_lot.id,
      v_lot.original_quantity, v_lot.unit_cost,
      round(v_lot.original_quantity * v_lot.unit_cost, 2)
    );
  end if;

  select coalesce(sum(remaining_quantity),0), coalesce(sum(remaining_quantity * unit_cost),0)
  into v_stock, v_stock_value
  from public.inventory_lots
  where store_id=p_store_id and product_id=v_product.id;

  update public.products
  set quantity=v_stock,
      cost_price=case when v_stock>0 then round(v_stock_value/v_stock,6) else cost_price end,
      total_cost=round(v_stock_value,2),
      total_sale=round(v_stock*selling_price,2),
      status=case when v_stock<=0 then 'FORA' when v_stock<=min_quantity then 'BAIXO' else 'OK' end,
      updated_at=now()
  where id=v_product.id and store_id=p_store_id
  returning * into v_product;

  update public.movements set reversed=true where id=v_original.id and store_id=p_store_id;

  insert into public.audit_logs(id, store_id, "timestamp", user_name, action, details)
  values (
    p_log_id, p_store_id, now(), p_responsible, 'ESTORNO DE MOVIMENTAÇÃO',
    'Estornada movimentação ' || v_original.id || ' com restauração exacta dos lotes associados.'
  );

  return jsonb_build_object('product',to_jsonb(v_product),'movement',to_jsonb(v_reversal));
end;
$function$;

revoke all on function public.apply_stock_movement(text,text,text,numeric,numeric,text,numeric,text,text,text,text,text)
  from public, anon, authenticated;
grant execute on function public.apply_stock_movement(text,text,text,numeric,numeric,text,numeric,text,text,text,text,text)
  to service_role;
revoke all on function public.reverse_stock_movement(text,text,text,text,text)
  from public, anon, authenticated;
grant execute on function public.reverse_stock_movement(text,text,text,text,text)
  to service_role;
