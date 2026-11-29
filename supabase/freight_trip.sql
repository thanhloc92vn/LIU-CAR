-- ============================================================================
-- Haydixe — Bước 3: chủ xe xác nhận chốt chuyến, mở liên hệ hai bên, theo dõi đến lúc hoàn thành
-- Chạy SAU freight_offers.sql. Supabase -> SQL Editor -> dán toàn bộ -> Run. Chạy lại nhiều lần không sao.
--
-- Trạng thái đơn:
--   OPEN (chờ xe) -> ACCEPTED (chủ hàng đã chọn xe, chờ chủ xe xác nhận)
--     -> CONFIRMED (đã chốt: hai bên thấy số điện thoại, địa chỉ đầy đủ) -> IN_PROGRESS (đã lấy hàng) -> COMPLETED
--   Chủ xe từ chối ở ACCEPTED -> đơn về OPEN, các báo giá khác được mở lại để chủ hàng chọn xe khác.
--   Hủy sau khi chốt (CONFIRMED): bên nào hủy cũng phải ghi lý do; lưu ai hủy để chủ hệ thống theo dõi.
-- ============================================================================

-- 1. Thêm trạng thái IN_PROGRESS và các cột theo dõi chuyến
do $$ declare c text; begin
  for c in select conname from pg_constraint
           where conrelid = 'public.freight_orders'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%status%'
  loop
    execute format('alter table public.freight_orders drop constraint %I', c);
  end loop;
end $$;
alter table public.freight_orders add constraint freight_orders_status_valid
  check (status in ('OPEN', 'ACCEPTED', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'));

alter table public.freight_orders add column if not exists agreed_price integer;
alter table public.freight_orders add column if not exists confirmed_at timestamptz;
alter table public.freight_orders add column if not exists picked_up_at timestamptz;
alter table public.freight_orders add column if not exists completed_at timestamptz;
alter table public.freight_orders add column if not exists cancelled_at timestamptz;
alter table public.freight_orders add column if not exists cancelled_by text check (cancelled_by in ('SHIPPER', 'CARRIER'));
alter table public.freight_orders add column if not exists cancel_reason text not null default '';

-- 2. Chọn xe: giữ nguyên giá chủ hàng đặt, lưu giá thỏa thuận riêng (để chủ xe từ chối thì đơn mở lại đúng giá cũ)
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
  update public.freight_orders set status = 'ACCEPTED', carrier_id = x.carrier_id, agreed_price = x.price where id = o.id;
end $$;

-- 3. Chủ xe trả lời khi được chọn: xác nhận (chốt) hoặc từ chối (đơn mở lại)
create or replace function public.carrier_respond(p_order_id uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = public as $$
declare o public.freight_orders;
begin
  select * into o from public.freight_orders where id = p_order_id for update;
  if o.id is null or o.carrier_id is distinct from auth.uid() or o.status <> 'ACCEPTED' then
    raise exception 'Không có quyền hoặc đơn không còn chờ bạn xác nhận' using errcode = '42501';
  end if;
  if not public.is_approved_carrier() then raise exception 'Tài khoản chủ xe không còn hoạt động' using errcode = '42501'; end if;

  if p_accept then
    update public.freight_orders set status = 'CONFIRMED', confirmed_at = now() where id = o.id;
  else
    update public.order_offers set status = 'WITHDRAWN', updated_at = now()
    where order_id = o.id and carrier_id = auth.uid();
    -- Mở lại các báo giá bị từ chối lúc chọn xe để chủ hàng chọn xe khác ngay
    update public.order_offers set status = 'PENDING', updated_at = now()
    where order_id = o.id and status = 'DECLINED';
    update public.freight_orders set status = 'OPEN', carrier_id = null, agreed_price = null where id = o.id;
  end if;
end $$;
revoke all on function public.carrier_respond(uuid, boolean) from public, anon;
grant execute on function public.carrier_respond(uuid, boolean) to authenticated;

-- 4. Cập nhật tiến độ: chủ xe "Đã lấy hàng" (CONFIRMED -> IN_PROGRESS); chủ xe hoặc chủ hàng "Đã giao xong" (-> COMPLETED)
create or replace function public.trip_progress(p_order_id uuid, p_status text)
returns void language plpgsql security definer set search_path = public as $$
declare o public.freight_orders; is_carrier boolean; is_shipper boolean;
begin
  select * into o from public.freight_orders where id = p_order_id for update;
  is_carrier := o.carrier_id = auth.uid();
  is_shipper := o.shipper_id = auth.uid();
  if o.id is null or not (is_carrier or is_shipper) then raise exception 'Không có quyền với chuyến này' using errcode = '42501'; end if;

  if p_status = 'IN_PROGRESS' and is_carrier and o.status = 'CONFIRMED' then
    update public.freight_orders set status = 'IN_PROGRESS', picked_up_at = now() where id = o.id;
  elsif p_status = 'COMPLETED' and o.status = 'IN_PROGRESS' then
    update public.freight_orders set status = 'COMPLETED', completed_at = now() where id = o.id;
  else
    raise exception 'Thao tác không hợp lệ với trạng thái hiện tại của chuyến' using errcode = '22023';
  end if;
end $$;
revoke all on function public.trip_progress(uuid, text) from public, anon;
grant execute on function public.trip_progress(uuid, text) to authenticated;

-- 5. Hủy chuyến đã chốt (hoặc chủ hàng hủy khi đang chờ chủ xe xác nhận): bắt buộc ghi lý do
create or replace function public.cancel_trip(p_order_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare o public.freight_orders; who text;
begin
  select * into o from public.freight_orders where id = p_order_id for update;
  who := case when o.shipper_id = auth.uid() then 'SHIPPER' when o.carrier_id = auth.uid() then 'CARRIER' end;
  if o.id is null or who is null then raise exception 'Không có quyền với chuyến này' using errcode = '42501'; end if;
  if not (o.status = 'CONFIRMED' or (o.status = 'ACCEPTED' and who = 'SHIPPER')) then
    raise exception 'Chuyến này không hủy được ở trạng thái hiện tại' using errcode = '22023';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Vui lòng ghi lý do hủy' using errcode = '22023'; end if;

  update public.freight_orders
  set status = 'CANCELLED', cancelled_at = now(), cancelled_by = who, cancel_reason = left(trim(p_reason), 300)
  where id = o.id;
end $$;
revoke all on function public.cancel_trip(uuid, text) from public, anon;
grant execute on function public.cancel_trip(uuid, text) to authenticated;

-- 6. Liên hệ hai bên: chỉ mở khi đã chốt (CONFIRMED / IN_PROGRESS / COMPLETED)
--    Chủ xe nhận: tên, SĐT, công ty chủ hàng + địa chỉ, toạ độ lấy/giao. Chủ hàng nhận: tên, SĐT chủ xe + xe.
create or replace function public.get_trip_contact(p_order_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare o public.freight_orders; s public.profiles; c public.profiles;
begin
  select * into o from public.freight_orders where id = p_order_id;
  if o.id is null or not (o.shipper_id = auth.uid() or o.carrier_id = auth.uid()) then
    raise exception 'Không có quyền với chuyến này' using errcode = '42501';
  end if;
  if o.status not in ('CONFIRMED', 'IN_PROGRESS', 'COMPLETED') then
    raise exception 'Liên hệ chỉ mở khi hai bên đã chốt chuyến' using errcode = '42501';
  end if;
  select * into s from public.profiles where user_id = o.shipper_id;
  select * into c from public.profiles where user_id = o.carrier_id;

  if o.carrier_id = auth.uid() then
    return jsonb_build_object(
      'role', 'CARRIER', 'name', s.full_name, 'phone', s.phone, 'company', s.company,
      'pickup_address', o.pickup_address, 'dropoff_address', o.dropoff_address,
      'pickup_lat', o.pickup_lat, 'pickup_lng', o.pickup_lng);
  end if;
  return jsonb_build_object(
    'role', 'SHIPPER', 'name', c.full_name, 'phone', c.phone, 'company', c.company,
    'vehicle_info', c.vehicle_info, 'vehicle_year', c.vehicle_year, 'vehicle_color', c.vehicle_color);
end $$;
revoke all on function public.get_trip_contact(uuid) from public, anon;
grant execute on function public.get_trip_contact(uuid) to authenticated;

-- 7. Báo giá của chủ xe: thêm giá thỏa thuận, thời điểm chốt và lý do hủy để hiện tiến độ chuyến
drop function if exists public.list_my_offers();
create or replace function public.list_my_offers()
returns table (
  offer_id uuid, offer_price integer, offer_note text, offer_status text, offer_updated_at timestamptz,
  order_id uuid, code text, cargo_category text, cargo_description text, vehicle_class text,
  pickup_area text, dropoff_area text, distance_km numeric, pickup_at timestamptz, order_price integer, order_status text,
  agreed_price integer, cancelled_by text, cancel_reason text
) language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.kind = 'CARRIER') then
    raise exception 'Chỉ dành cho chủ xe' using errcode = '42501';
  end if;
  return query
    select x.id, x.price, x.note, x.status, x.updated_at,
           o.id, o.code, o.cargo_category, public.mask_phones(o.cargo_description), o.vehicle_class,
           o.pickup_area, o.dropoff_area, o.distance_km, o.pickup_at, o.price, o.status,
           o.agreed_price, o.cancelled_by, o.cancel_reason
    from public.order_offers x
    join public.freight_orders o on o.id = x.order_id
    where x.carrier_id = auth.uid()
    order by x.updated_at desc
    limit 100;
end $$;
revoke all on function public.list_my_offers() from public, anon;
grant execute on function public.list_my_offers() to authenticated;
