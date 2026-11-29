-- ============================================================================
-- Haydixe — Tài khoản chủ hàng (SHIPPER) và chủ xe (CARRIER) cho sàn kết nối vận chuyển
-- Chạy SAU auth_rls.sql. Supabase -> SQL Editor -> dán toàn bộ -> Run. Chạy lại nhiều lần không sao.
--
-- Quy tắc:
--   * Ai đăng nhập (Google hoặc email) cũng có thể tạo hồ sơ của chính mình qua register_profile().
--   * Chủ hàng dùng được ngay (ACTIVE). Chủ xe phải chờ chủ hệ thống duyệt (PENDING -> APPROVED / REJECTED).
--   * Người dùng chỉ đọc được hồ sơ của mình; admin đọc được tất cả. Không ai ghi trực tiếp vào bảng.
--   * Chỉ SUPER_ADMIN được duyệt chủ xe (admin_review_carrier).
--   * Người đăng ký mới KHÔNG có dòng trong bảng staff nên mọi chính sách của app quản trị vẫn chặn họ.
--
-- Cần bật trong Supabase: Authentication -> Sign In / Providers -> Google, và "Allow new users to sign up".
-- ============================================================================

create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  kind text not null check (kind in ('SHIPPER', 'CARRIER')),
  full_name text not null,
  phone text not null,
  email text not null default '',
  company text not null default '',
  vehicle_info text not null default '',
  service_area text not null default '',
  status text not null check (status in ('ACTIVE', 'PENDING', 'APPROVED', 'REJECTED')),
  review_note text not null default '',
  reviewed_by uuid,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  check ((kind = 'SHIPPER' and status = 'ACTIVE') or (kind = 'CARRIER' and status <> 'ACTIVE'))
);
alter table public.profiles enable row level security;

revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
drop policy if exists "own or admin read profiles" on public.profiles;
create policy "own or admin read profiles" on public.profiles for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- Tạo hồ sơ cho chính mình. Chủ hàng: dùng ngay. Chủ xe: chờ duyệt. Chủ xe bị từ chối được gửi lại.
create or replace function public.register_profile(
  p_kind text, p_full_name text, p_phone text,
  p_company text default '', p_vehicle_info text default '', p_service_area text default ''
) returns void language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  mail text;
  st text;
begin
  if uid is null then raise exception 'Chưa đăng nhập' using errcode = '42501'; end if;
  if p_kind not in ('SHIPPER', 'CARRIER') then raise exception 'Loại tài khoản không hợp lệ' using errcode = '22023'; end if;
  if length(trim(coalesce(p_full_name, ''))) < 2 then raise exception 'Vui lòng nhập họ tên' using errcode = '22023'; end if;
  if coalesce(p_phone, '') !~ '^[0-9+ .-]{8,20}$' then raise exception 'Số điện thoại không hợp lệ' using errcode = '22023'; end if;
  if p_kind = 'CARRIER' and (length(trim(coalesce(p_vehicle_info, ''))) < 3 or length(trim(coalesce(p_service_area, ''))) < 2) then
    raise exception 'Chủ xe cần khai loại xe, biển số và khu vực hoạt động' using errcode = '22023';
  end if;

  select email into mail from auth.users where id = uid;
  st := case when p_kind = 'SHIPPER' then 'ACTIVE' else 'PENDING' end;

  insert into public.profiles (user_id, kind, full_name, phone, email, company, vehicle_info, service_area, status)
  values (uid, p_kind, left(trim(p_full_name), 100), trim(p_phone), coalesce(mail, ''),
          left(trim(coalesce(p_company, '')), 150), left(trim(coalesce(p_vehicle_info, '')), 300),
          left(trim(coalesce(p_service_area, '')), 200), st)
  on conflict (user_id) do update set
    full_name = excluded.full_name, phone = excluded.phone, company = excluded.company,
    vehicle_info = excluded.vehicle_info, service_area = excluded.service_area,
    status = 'PENDING', review_note = '', reviewed_by = null, reviewed_at = null
  where public.profiles.kind = 'CARRIER' and public.profiles.status = 'REJECTED' and excluded.kind = 'CARRIER';

  if not found then raise exception 'Tài khoản này đã có hồ sơ' using errcode = '23505'; end if;
end $$;
revoke all on function public.register_profile(text, text, text, text, text, text) from public, anon;
grant execute on function public.register_profile(text, text, text, text, text, text) to authenticated;

-- Chủ hệ thống duyệt hoặc từ chối chủ xe
create or replace function public.admin_review_carrier(p_user_id uuid, p_approve boolean, p_note text default '')
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff(array['SUPER_ADMIN']) then
    raise exception 'Chỉ chủ hệ thống được duyệt chủ xe' using errcode = '42501';
  end if;
  update public.profiles
  set status = case when p_approve then 'APPROVED' else 'REJECTED' end,
      review_note = left(coalesce(p_note, ''), 300),
      reviewed_by = auth.uid(),
      reviewed_at = now()
  where user_id = p_user_id and kind = 'CARRIER';
  if not found then raise exception 'Không tìm thấy hồ sơ chủ xe' using errcode = 'P0002'; end if;
end $$;
revoke all on function public.admin_review_carrier(uuid, boolean, text) from public, anon;
grant execute on function public.admin_review_carrier(uuid, boolean, text) to authenticated;
