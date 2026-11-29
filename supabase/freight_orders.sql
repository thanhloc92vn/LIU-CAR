-- ============================================================================
-- Haydixe — Đơn hàng của chủ hàng trên sàn kết nối vận chuyển (Bước 1)
-- Chạy SAU marketplace_accounts.sql. Supabase -> SQL Editor -> dán toàn bộ -> Run. Chạy lại nhiều lần không sao.
--
-- Quy tắc:
--   * Chỉ chủ hàng (profiles.kind = 'SHIPPER', status = 'ACTIVE') tạo được đơn, qua create_freight_order().
--   * Chủ hàng chỉ đọc được đơn của mình; admin đọc được tất cả. Không ai ghi trực tiếp vào bảng.
--   * Chủ hàng hủy được đơn của mình khi đơn chưa chốt (cancel_freight_order).
--   * Chủ xe CHƯA xem được đơn ở bước này. Bước 2 sẽ thêm hàm cho chủ xe đã duyệt xem đơn đang mở,
--     chỉ thấy khu vực (pickup_area / dropoff_area), không thấy địa chỉ chi tiết hay số điện thoại.
-- ============================================================================

create table if not exists public.freight_orders (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  shipper_id uuid not null references public.profiles(user_id) on delete cascade,
  cargo_category text not null check (cargo_category in (
    'MOVING', 'FURNITURE', 'ELECTRONICS', 'CONSTRUCTION', 'PRODUCE',
    'FROZEN', 'PARCEL', 'MACHINERY', 'GARMENT', 'OTHER')),
  cargo_description text not null,
  weight_kg integer check (weight_kg is null or weight_kg between 1 and 50000),
  fragile boolean not null default false,
  needs_loading boolean not null default false,
  vehicle_class text not null default '',          -- '' = chưa rõ, để chủ xe tư vấn
  pickup_address text not null,
  pickup_area text not null default '',             -- quận/huyện, tỉnh: phần chủ xe được thấy ở Bước 2
  pickup_lat double precision,
  pickup_lng double precision,
  dropoff_address text not null,
  dropoff_area text not null default '',
  distance_km numeric,
  pickup_at timestamptz not null,
  deliver_by timestamptz,
  price integer not null check (price >= 0),        -- giá cước chủ hàng tự đặt (đồng)
  price_negotiable boolean not null default true,
  notes text not null default '',
  status text not null default 'OPEN' check (status in ('OPEN', 'ACCEPTED', 'CONFIRMED', 'COMPLETED', 'CANCELLED')),
  terms_accepted_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists idx_freight_orders_shipper on public.freight_orders(shipper_id, created_at desc);
create index if not exists idx_freight_orders_open on public.freight_orders(status, pickup_at);
alter table public.freight_orders enable row level security;

revoke all on public.freight_orders from anon, authenticated;
grant select on public.freight_orders to authenticated;
drop policy if exists "own or admin read orders" on public.freight_orders;
create policy "own or admin read orders" on public.freight_orders for select to authenticated
  using (shipper_id = auth.uid() or public.is_admin());

-- Chủ hàng tạo đơn. p là JSON các trường của form; trả về { id, code }
create or replace function public.create_freight_order(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  chars text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  new_code text;
  new_id uuid;
  pick timestamptz;
  deliver timestamptz;
  w integer;
  price_v integer;
begin
  if uid is null then raise exception 'Chưa đăng nhập' using errcode = '42501'; end if;
  if not exists (select 1 from public.profiles where user_id = uid and kind = 'SHIPPER' and status = 'ACTIVE') then
    raise exception 'Chỉ tài khoản chủ hàng mới đăng được đơn' using errcode = '42501';
  end if;
  if (select count(*) from public.freight_orders where shipper_id = uid and status in ('OPEN', 'ACCEPTED')) >= 10 then
    raise exception 'Bạn đang có 10 đơn chưa chốt. Hãy chốt hoặc hủy bớt trước khi đăng thêm.' using errcode = '22023';
  end if;
  if (select count(*) from public.freight_orders where shipper_id = uid and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'Bạn đăng quá nhiều đơn trong 1 giờ, vui lòng thử lại sau.' using errcode = '22023';
  end if;

  if length(trim(coalesce(p->>'cargo_description', ''))) < 3 then
    raise exception 'Vui lòng mô tả hàng hóa' using errcode = '22023';
  end if;
  if length(trim(coalesce(p->>'pickup_address', ''))) < 5 or length(trim(coalesce(p->>'dropoff_address', ''))) < 5 then
    raise exception 'Vui lòng nhập điểm lấy hàng và điểm giao hàng' using errcode = '22023';
  end if;
  if (p->>'terms_accepted')::boolean is distinct from true then
    raise exception 'Vui lòng đồng ý Điều khoản sử dụng' using errcode = '22023';
  end if;

  pick := (p->>'pickup_at')::timestamptz;
  deliver := nullif(p->>'deliver_by', '')::timestamptz;
  if pick is null or pick < now() - interval '1 hour' or pick > now() + interval '90 days' then
    raise exception 'Thời gian lấy hàng không hợp lệ' using errcode = '22023';
  end if;
  if deliver is not null and deliver < pick then
    raise exception 'Hạn giao phải sau thời gian lấy hàng' using errcode = '22023';
  end if;
  w := nullif(p->>'weight_kg', '')::integer;
  price_v := coalesce(nullif(p->>'price', '')::integer, -1);
  if price_v < 0 or price_v > 500000000 then raise exception 'Giá cước không hợp lệ' using errcode = '22023'; end if;

  loop
    new_code := 'DH-' || (select string_agg(substr(chars, 1 + floor(random() * length(chars))::int, 1), '')
                          from generate_series(1, 6));
    exit when not exists (select 1 from public.freight_orders where code = new_code);
  end loop;

  insert into public.freight_orders (
    code, shipper_id, cargo_category, cargo_description, weight_kg, fragile, needs_loading, vehicle_class,
    pickup_address, pickup_area, pickup_lat, pickup_lng, dropoff_address, dropoff_area, distance_km,
    pickup_at, deliver_by, price, price_negotiable, notes, terms_accepted_at)
  values (
    new_code, uid, p->>'cargo_category', left(trim(p->>'cargo_description'), 300), w,
    coalesce((p->>'fragile')::boolean, false), coalesce((p->>'needs_loading')::boolean, false),
    left(coalesce(p->>'vehicle_class', ''), 40),
    left(trim(p->>'pickup_address'), 300), left(trim(coalesce(p->>'pickup_area', '')), 150),
    case when (p->>'pickup_lat')::double precision between 7 and 24 then (p->>'pickup_lat')::double precision end,
    case when (p->>'pickup_lng')::double precision between 101 and 118 then (p->>'pickup_lng')::double precision end,
    left(trim(p->>'dropoff_address'), 300), left(trim(coalesce(p->>'dropoff_area', '')), 150),
    nullif(p->>'distance_km', '')::numeric,
    pick, deliver, price_v, coalesce((p->>'price_negotiable')::boolean, true),
    left(trim(coalesce(p->>'notes', '')), 500), now())
  returning id into new_id;

  return jsonb_build_object('id', new_id, 'code', new_code);
end $$;
revoke all on function public.create_freight_order(jsonb) from public, anon;
grant execute on function public.create_freight_order(jsonb) to authenticated;

-- Chủ hàng hủy đơn của mình khi đơn chưa chốt
create or replace function public.cancel_freight_order(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.freight_orders set status = 'CANCELLED'
  where id = p_id and shipper_id = auth.uid() and status in ('OPEN', 'ACCEPTED');
  if not found then raise exception 'Không hủy được đơn này' using errcode = '42501'; end if;
end $$;
revoke all on function public.cancel_freight_order(uuid) from public, anon;
grant execute on function public.cancel_freight_order(uuid) to authenticated;
