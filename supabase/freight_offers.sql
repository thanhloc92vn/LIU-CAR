-- ============================================================================
-- Haydixe — Bước 2: chủ xe xem đơn đang mở, nhận theo giá hoặc báo giá khác; chủ hàng chọn xe
-- Chạy SAU freight_orders.sql, carrier_vehicle_details.sql, profile_blocking.sql.
-- Supabase -> SQL Editor -> dán toàn bộ -> Run. Chạy lại nhiều lần không sao.
--
-- Quy tắc:
--   * Chỉ chủ xe ĐÃ DUYỆT (profiles.kind = 'CARRIER', status = 'APPROVED') xem được đơn đang mở, qua
--     list_open_orders(). Hàm này KHÔNG trả tên, số điện thoại, địa chỉ chi tiết hay toạ độ của chủ hàng;
--     số điện thoại lỡ gõ trong mô tả / ghi chú được che.
--   * Mỗi chủ xe có một báo giá cho mỗi đơn (order_offers). Đơn không cho trả giá thì giá báo = giá chủ hàng đặt.
--   * Chủ hàng xem các xe muốn nhận đơn của mình (list_order_offers: tên, xe, đời, màu, ảnh, giá — chưa có số
--     điện thoại) và chọn một xe (select_offer): đơn sang ACCEPTED, các báo giá khác bị từ chối.
--   * Số điện thoại / địa chỉ chỉ mở ở Bước 3, khi hai bên xác nhận chốt.
-- ============================================================================

alter table public.freight_orders add column if not exists carrier_id uuid references public.profiles(user_id);

create table if not exists public.order_offers (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.freight_orders(id) on delete cascade,
  carrier_id uuid not null references public.profiles(user_id) on delete cascade,
  price integer not null check (price between 0 and 500000000),
  note text not null default '',
  status text not null default 'PENDING' check (status in ('PENDING', 'SELECTED', 'DECLINED', 'WITHDRAWN')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (order_id, carrier_id)
);
create index if not exists idx_order_offers_carrier on public.order_offers(carrier_id, updated_at desc);
alter table public.order_offers enable row level security;

-- Đọc trực tiếp: chủ xe thấy báo giá của mình, chủ hàng thấy báo giá trên đơn của mình (để đếm), admin thấy hết.
revoke all on public.order_offers from anon, authenticated;
grant select on public.order_offers to authenticated;
drop policy if exists "read offers" on public.order_offers;
create policy "read offers" on public.order_offers for select to authenticated
  using (
    carrier_id = auth.uid()
    or public.is_admin()
    or exists (select 1 from public.freight_orders o where o.id = order_id and o.shipper_id = auth.uid())
  );

create or replace function public.is_approved_carrier()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where user_id = auth.uid() and kind = 'CARRIER' and status = 'APPROVED');
$$;
revoke all on function public.is_approved_carrier() from public, anon;
grant execute on function public.is_approved_carrier() to authenticated;

-- Che số điện thoại (8+ chữ số, có thể cách bởi dấu chấm, cách, gạch) trong chữ chủ hàng tự gõ
create or replace function public.mask_phones(p text)
returns text language sql immutable as $$
  select regexp_replace(coalesce(p, ''), '\d[\d .-]{6,}\d', '[đã ẩn]', 'g');
$$;

-- 1. Đơn đang mở cho chủ xe đã duyệt (chỉ phần an toàn), kèm báo giá của chính chủ xe và số xe đã báo giá
create or replace function public.list_open_orders()
returns table (
  id uuid, code text, cargo_category text, cargo_description text, weight_kg integer, fragile boolean,
  needs_loading boolean, vehicle_class text, pickup_area text, dropoff_area text, distance_km numeric,
  pickup_at timestamptz, deliver_by timestamptz, price integer, price_negotiable boolean, notes text,
  created_at timestamptz, offer_count bigint, my_offer_id uuid, my_offer_price integer, my_offer_status text
) language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_approved_carrier() then
    raise exception 'Chỉ chủ xe đã được duyệt mới xem được đơn' using errcode = '42501';
  end if;
  return query
    select o.id, o.code, o.cargo_category, public.mask_phones(o.cargo_description), o.weight_kg, o.fragile,
           o.needs_loading, o.vehicle_class, o.pickup_area, o.dropoff_area, o.distance_km,
           o.pickup_at, o.deliver_by, o.price, o.price_negotiable, public.mask_phones(o.notes), o.created_at,
           (select count(*) from public.order_offers x where x.order_id = o.id and x.status = 'PENDING'),
           m.id, m.price, m.status
    from public.freight_orders o
    left join public.order_offers m on m.order_id = o.id and m.carrier_id = auth.uid()
    where o.status = 'OPEN' and o.pickup_at > now() - interval '2 hours'
    order by o.created_at desc
    limit 200;
end $$;
revoke all on function public.list_open_orders() from public, anon;
grant execute on function public.list_open_orders() to authenticated;

-- 2. Chủ xe nhận đơn / báo giá (gửi lại thì cập nhật báo giá cũ)
create or replace function public.make_offer(p_order_id uuid, p_price integer default null, p_note text default '')
returns void language plpgsql security definer set search_path = public as $$
declare o public.freight_orders; v_price integer;
begin
  if not public.is_approved_carrier() then
    raise exception 'Chỉ chủ xe đã được duyệt mới nhận được đơn' using errcode = '42501';
  end if;
  select * into o from public.freight_orders where id = p_order_id for update;
  if o.id is null or o.status <> 'OPEN' then
    raise exception 'Đơn này không còn mở' using errcode = '22023';
  end if;
  v_price := case when o.price_negotiable and p_price is not null then p_price else o.price end;
  if v_price < 0 or v_price > 500000000 then raise exception 'Giá không hợp lệ' using errcode = '22023'; end if;
  if (select count(*) from public.order_offers where carrier_id = auth.uid() and status = 'PENDING') >= 20 then
    raise exception 'Bạn đang có 20 báo giá chờ chủ hàng chọn. Hãy rút bớt trước khi nhận thêm.' using errcode = '22023';
  end if;

  insert into public.order_offers (order_id, carrier_id, price, note)
  values (p_order_id, auth.uid(), v_price, left(trim(coalesce(p_note, '')), 300))
  on conflict (order_id, carrier_id) do update
    set price = excluded.price, note = excluded.note, status = 'PENDING', updated_at = now()
    where public.order_offers.status in ('PENDING', 'WITHDRAWN');
  if not found then raise exception 'Không cập nhật được báo giá cho đơn này' using errcode = '22023'; end if;
end $$;
revoke all on function public.make_offer(uuid, integer, text) from public, anon;
grant execute on function public.make_offer(uuid, integer, text) to authenticated;

-- 3. Chủ xe rút báo giá khi chủ hàng chưa chọn
create or replace function public.withdraw_offer(p_offer_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.order_offers set status = 'WITHDRAWN', updated_at = now()
  where id = p_offer_id and carrier_id = auth.uid() and status = 'PENDING';
  if not found then raise exception 'Không rút được báo giá này' using errcode = '42501'; end if;
end $$;
revoke all on function public.withdraw_offer(uuid) from public, anon;
grant execute on function public.withdraw_offer(uuid) to authenticated;

-- 4. Báo giá của chủ xe, kèm thông tin an toàn của đơn
create or replace function public.list_my_offers()
returns table (
  offer_id uuid, offer_price integer, offer_note text, offer_status text, offer_updated_at timestamptz,
  order_id uuid, code text, cargo_category text, cargo_description text, vehicle_class text,
  pickup_area text, dropoff_area text, distance_km numeric, pickup_at timestamptz, order_price integer, order_status text
) language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from public.profiles where user_id = auth.uid() and kind = 'CARRIER') then
    raise exception 'Chỉ dành cho chủ xe' using errcode = '42501';
  end if;
  return query
    select x.id, x.price, x.note, x.status, x.updated_at,
           o.id, o.code, o.cargo_category, public.mask_phones(o.cargo_description), o.vehicle_class,
           o.pickup_area, o.dropoff_area, o.distance_km, o.pickup_at, o.price, o.status
    from public.order_offers x
    join public.freight_orders o on o.id = x.order_id
    where x.carrier_id = auth.uid()
    order by x.updated_at desc
    limit 100;
end $$;
revoke all on function public.list_my_offers() from public, anon;
grant execute on function public.list_my_offers() to authenticated;

-- 5. Chủ hàng xem các xe muốn nhận đơn của mình (chưa có số điện thoại)
create or replace function public.list_order_offers(p_order_id uuid)
returns table (
  offer_id uuid, price integer, note text, status text, created_at timestamptz,
  carrier_name text, company text, vehicle_info text, vehicle_year integer, vehicle_color text,
  vehicle_images text[], service_area text
) language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from public.freight_orders where id = p_order_id and shipper_id = auth.uid()) then
    raise exception 'Không có quyền với đơn này' using errcode = '42501';
  end if;
  return query
    select x.id, x.price, x.note, x.status, x.created_at,
           c.full_name, c.company, c.vehicle_info, c.vehicle_year, c.vehicle_color, c.vehicle_images, c.service_area
    from public.order_offers x
    join public.profiles c on c.user_id = x.carrier_id
    where x.order_id = p_order_id and x.status in ('PENDING', 'SELECTED') and c.status = 'APPROVED'
    order by x.status = 'SELECTED' desc, x.price asc, x.created_at asc;
end $$;
revoke all on function public.list_order_offers(uuid) from public, anon;
grant execute on function public.list_order_offers(uuid) to authenticated;

-- 6. Chủ hàng chọn một xe
create or replace function public.select_offer(p_offer_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare x public.order_offers; o public.freight_orders;
begin
  select * into x from public.order_offers where id = p_offer_id;
  if x.id is null then raise exception 'Không tìm thấy báo giá' using errcode = 'P0002'; end if;
  select * into o from public.freight_orders where id = x.order_id for update;
  if o.shipper_id is distinct from auth.uid() then raise exception 'Không có quyền với đơn này' using errcode = '42501'; end if;
  if o.status <> 'OPEN' then raise exception 'Đơn đã có xe nhận hoặc đã đóng' using errcode = '22023'; end if;
  if x.status <> 'PENDING' or not exists (select 1 from public.profiles where user_id = x.carrier_id and status = 'APPROVED') then
    raise exception 'Xe này không còn nhận đơn' using errcode = '22023';
  end if;

  update public.order_offers set status = 'SELECTED', updated_at = now() where id = x.id;
  update public.order_offers set status = 'DECLINED', updated_at = now()
  where order_id = o.id and id <> x.id and status = 'PENDING';
  update public.freight_orders set status = 'ACCEPTED', carrier_id = x.carrier_id, price = x.price where id = o.id;
end $$;
revoke all on function public.select_offer(uuid) from public, anon;
grant execute on function public.select_offer(uuid) to authenticated;
