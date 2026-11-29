-- ============================================================================
-- Haydixe — Khóa vĩnh viễn chủ hàng / chủ xe (chạy SAU marketplace_accounts.sql và freight_orders.sql)
-- Supabase -> SQL Editor -> dán toàn bộ -> Run. Chạy lại nhiều lần không sao.
--
--   * Hồ sơ có thêm trạng thái BLOCKED ("Đã khóa"): không gửi lại hồ sơ được, chủ hàng không đăng đơn được,
--     chủ xe không nhận đơn được. Khi khóa, các đơn đang mở của người đó bị hủy.
--   * Số điện thoại của người bị khóa vào danh sách blocked_phones: tài khoản mới (Google khác) dùng lại số đó
--     cũng không đăng ký được.
--   * Chỉ SUPER_ADMIN khóa / mở khóa (admin_set_blocked). Mở khóa: chủ hàng hoạt động lại, chủ xe về "Chờ duyệt".
-- ============================================================================

-- 1. Cho phép trạng thái BLOCKED (bỏ các ràng buộc cũ về status rồi tạo lại)
do $$ declare c text; begin
  for c in select conname from pg_constraint
           where conrelid = 'public.profiles'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%status%'
  loop
    execute format('alter table public.profiles drop constraint %I', c);
  end loop;
end $$;
alter table public.profiles add constraint profiles_status_valid
  check (status in ('ACTIVE', 'PENDING', 'APPROVED', 'REJECTED', 'BLOCKED'));
alter table public.profiles add constraint profiles_kind_status
  check ((kind = 'SHIPPER' and status in ('ACTIVE', 'BLOCKED')) or (kind = 'CARRIER' and status <> 'ACTIVE'));

-- 2. Danh sách số điện thoại bị khóa (chỉ máy chủ và các hàm bên dưới đụng tới)
create table if not exists public.blocked_phones (
  phone_digits text primary key,
  note text not null default '',
  blocked_by uuid,
  blocked_at timestamptz not null default now()
);
alter table public.blocked_phones enable row level security;
revoke all on public.blocked_phones from anon, authenticated;

create or replace function public.phone_digits(p text)
returns text language sql immutable as $$ select regexp_replace(coalesce(p, ''), '\D', '', 'g') $$;

-- 3. Chặn tạo / sửa hồ sơ bằng số điện thoại đã bị khóa
create or replace function public.profiles_block_phone()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (tg_op = 'INSERT' or new.phone is distinct from old.phone) and new.status <> 'BLOCKED'
     and exists (select 1 from public.blocked_phones where phone_digits = public.phone_digits(new.phone)) then
    raise exception 'Số điện thoại này đã bị khóa trên hệ thống. Vui lòng liên hệ hotline.' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists profiles_block_phone on public.profiles;
create trigger profiles_block_phone before insert or update on public.profiles
  for each row execute function public.profiles_block_phone();

-- 4. Chủ hệ thống khóa / mở khóa
create or replace function public.admin_set_blocked(p_user_id uuid, p_blocked boolean, p_note text default '')
returns void language plpgsql security definer set search_path = public as $$
declare prof public.profiles;
begin
  if not public.is_staff(array['SUPER_ADMIN']) then
    raise exception 'Chỉ chủ hệ thống được khóa tài khoản' using errcode = '42501';
  end if;
  select * into prof from public.profiles where user_id = p_user_id;
  if prof.user_id is null then raise exception 'Không tìm thấy hồ sơ' using errcode = 'P0002'; end if;

  if p_blocked then
    update public.profiles
    set status = 'BLOCKED', review_note = left(coalesce(p_note, ''), 300), reviewed_by = auth.uid(), reviewed_at = now()
    where user_id = p_user_id;
    insert into public.blocked_phones (phone_digits, note, blocked_by)
    values (public.phone_digits(prof.phone), left(coalesce(p_note, ''), 300), auth.uid())
    on conflict (phone_digits) do update set note = excluded.note, blocked_by = excluded.blocked_by, blocked_at = now();
    -- Đơn đang mở của người bị khóa: hủy luôn để chủ xe không còn thấy
    update public.freight_orders set status = 'CANCELLED'
    where shipper_id = p_user_id and status in ('OPEN', 'ACCEPTED');
  else
    delete from public.blocked_phones where phone_digits = public.phone_digits(prof.phone);
    update public.profiles
    set status = case when prof.kind = 'SHIPPER' then 'ACTIVE' else 'PENDING' end,
        review_note = '', reviewed_by = auth.uid(), reviewed_at = now()
    where user_id = p_user_id and status = 'BLOCKED';
  end if;
end $$;
revoke all on function public.admin_set_blocked(uuid, boolean, text) from public, anon;
grant execute on function public.admin_set_blocked(uuid, boolean, text) to authenticated;
