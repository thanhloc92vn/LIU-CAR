-- ============================================================================
-- Haydixe — Chủ xe khai thêm đời xe, màu xe và ảnh xe khi đăng ký (chạy SAU marketplace_accounts.sql)
-- Supabase -> SQL Editor -> dán toàn bộ -> Run. Chạy lại nhiều lần không sao.
--
--   * profiles có thêm vehicle_year, vehicle_color, vehicle_images (danh sách link ảnh).
--   * Kho ảnh `carrier-images` (công khai, tên file ngẫu nhiên): mỗi người chỉ tải ảnh vào thư mục
--     <user_id>/ của chính mình; chủ hệ thống xem khi duyệt.
--   * register_profile nhận thêm 3 tham số trên; chủ xe bắt buộc có đời xe, màu xe và 1–3 ảnh.
-- ============================================================================

alter table public.profiles add column if not exists vehicle_year integer;
alter table public.profiles add column if not exists vehicle_color text not null default '';
alter table public.profiles add column if not exists vehicle_images text[] not null default '{}';

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('carrier-images', 'carrier-images', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = true,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "own upload carrier images" on storage.objects;
create policy "own upload carrier images" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'carrier-images' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "own or admin delete carrier images" on storage.objects;
create policy "own or admin delete carrier images" on storage.objects
  for delete to authenticated
  using (bucket_id = 'carrier-images' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

-- Thay hàm đăng ký cũ (6 tham số) bằng bản có thêm đời xe, màu xe, ảnh xe
drop function if exists public.register_profile(text, text, text, text, text, text);

create or replace function public.register_profile(
  p_kind text, p_full_name text, p_phone text,
  p_company text default '', p_vehicle_info text default '', p_service_area text default '',
  p_vehicle_year integer default null, p_vehicle_color text default '', p_vehicle_images text[] default '{}'
) returns void language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  mail text;
  st text;
  carrier boolean := p_kind = 'CARRIER';
  imgs text[] := coalesce(p_vehicle_images, '{}');
  img text;
begin
  if uid is null then raise exception 'Chưa đăng nhập' using errcode = '42501'; end if;
  if p_kind not in ('SHIPPER', 'CARRIER') then raise exception 'Loại tài khoản không hợp lệ' using errcode = '22023'; end if;
  if length(trim(coalesce(p_full_name, ''))) < 2 then raise exception 'Vui lòng nhập họ tên' using errcode = '22023'; end if;
  if coalesce(p_phone, '') !~ '^[0-9+ .-]{8,20}$' then raise exception 'Số điện thoại không hợp lệ' using errcode = '22023'; end if;

  if carrier then
    if length(trim(coalesce(p_vehicle_info, ''))) < 3 or length(trim(coalesce(p_service_area, ''))) < 2 then
      raise exception 'Chủ xe cần khai loại xe, biển số và khu vực hoạt động' using errcode = '22023';
    end if;
    if p_vehicle_year is null or p_vehicle_year < 1980 or p_vehicle_year > extract(year from now())::int + 1 then
      raise exception 'Đời xe không hợp lệ' using errcode = '22023';
    end if;
    if length(trim(coalesce(p_vehicle_color, ''))) < 2 then raise exception 'Vui lòng nhập màu xe' using errcode = '22023'; end if;
    if coalesce(array_length(imgs, 1), 0) not between 1 and 3 then
      raise exception 'Vui lòng tải lên từ 1 đến 3 ảnh xe' using errcode = '22023';
    end if;
    -- Chỉ nhận ảnh nằm trong thư mục của chính người đăng ký trên kho carrier-images
    foreach img in array imgs loop
      if img not like 'https://%/storage/v1/object/public/carrier-images/' || uid::text || '/%' then
        raise exception 'Ảnh xe không hợp lệ' using errcode = '22023';
      end if;
    end loop;
  else
    imgs := '{}';
  end if;

  select email into mail from auth.users where id = uid;
  st := case when carrier then 'PENDING' else 'ACTIVE' end;

  insert into public.profiles (user_id, kind, full_name, phone, email, company, vehicle_info, service_area,
                               vehicle_year, vehicle_color, vehicle_images, status)
  values (uid, p_kind, left(trim(p_full_name), 100), trim(p_phone), coalesce(mail, ''),
          left(trim(coalesce(p_company, '')), 150), left(trim(coalesce(p_vehicle_info, '')), 300),
          left(trim(coalesce(p_service_area, '')), 200),
          case when carrier then p_vehicle_year end, case when carrier then left(trim(p_vehicle_color), 50) else '' end,
          imgs, st)
  on conflict (user_id) do update set
    full_name = excluded.full_name, phone = excluded.phone, company = excluded.company,
    vehicle_info = excluded.vehicle_info, service_area = excluded.service_area,
    vehicle_year = excluded.vehicle_year, vehicle_color = excluded.vehicle_color, vehicle_images = excluded.vehicle_images,
    status = 'PENDING', review_note = '', reviewed_by = null, reviewed_at = null
  where public.profiles.kind = 'CARRIER' and public.profiles.status = 'REJECTED' and excluded.kind = 'CARRIER';

  if not found then raise exception 'Tài khoản này đã có hồ sơ' using errcode = '23505'; end if;
end $$;
revoke all on function public.register_profile(text, text, text, text, text, text, integer, text, text[]) from public, anon;
grant execute on function public.register_profile(text, text, text, text, text, text, integer, text, text[]) to authenticated;
