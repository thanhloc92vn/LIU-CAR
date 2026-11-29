-- ============================================================================
-- Haydixe — Chủ hàng / chủ xe tự bật nhận thông báo qua Telegram (tùy chọn). Chạy SAU marketplace_accounts.sql.
-- Supabase -> SQL Editor -> dán toàn bộ -> Run. Chạy lại nhiều lần không sao.
--
--   * Người dùng bấm "Nhận thông báo qua Telegram" -> máy chủ (api/marketplace-telegram.js) tạo mã liên kết
--     dùng 1 lần, hạn 15 phút, rồi mở t.me/<bot>?start=m_<mã>. Bấm Start trong Telegram -> webhook lưu chat_id.
--   * Chỉ máy chủ (khóa dịch vụ) ghi các cột này; người dùng chỉ đọc được hồ sơ của mình như cũ.
-- ============================================================================

alter table public.profiles add column if not exists telegram_chat_id bigint;
alter table public.profiles add column if not exists telegram_link_code text;
alter table public.profiles add column if not exists telegram_link_expires timestamptz;
create unique index if not exists idx_profiles_telegram_link_code on public.profiles(telegram_link_code)
  where telegram_link_code is not null;
