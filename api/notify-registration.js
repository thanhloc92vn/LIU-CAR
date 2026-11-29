// Báo nhóm điều hành Telegram khi có chủ hàng / chủ xe đăng ký trên trang /dang-ky.
// Người gọi gửi token đăng nhập của mình; máy chủ tự đọc hồ sơ của chính người đó (không tin nội dung gửi lên).
// Biến môi trường: SUPABASE_SERVICE_KEY, TELEGRAM_BOT_TOKEN, TELEGRAM_DISPATCH_CHAT_ID.
import { hasServiceKey, headers, limited, sendMessage, supabaseUrl } from './_shared.js';

const PUBLIC_KEY = process.env.SUPABASE_ANON_KEY || 'sb_publishable_hx8j9L2F_gBIQzrPcWOZxA_yyy5qGPo';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_DISPATCH_CHAT_ID;
  if (!hasServiceKey() || !botToken || !chatId) return res.status(200).json({ ok: true, skipped: true });

  try {
    const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (!token) return res.status(401).json({ error: 'unauthorized' });
    const u = await fetch(`${supabaseUrl()}/auth/v1/user`, {
      headers: { apikey: PUBLIC_KEY, Authorization: `Bearer ${token}` },
    });
    const user = u.ok ? await u.json() : null;
    if (!user?.id) return res.status(401).json({ error: 'unauthorized' });

    // Mỗi tài khoản tối đa 3 tin/ngày, tránh dùng endpoint này để spam nhóm
    if (await limited(`regnotify:${user.id}`, 3, 24 * 60 * 60)) return res.status(429).json({ error: 'too_many' });

    const r = await fetch(`${supabaseUrl()}/rest/v1/profiles?user_id=eq.${user.id}&select=*`, { headers: headers() });
    const p = r.ok ? (await r.json())?.[0] : null;
    if (!p) return res.status(404).json({ error: 'no_profile' });

    const carrier = p.kind === 'CARRIER';
    const text = [
      carrier ? 'CHỦ XE ĐĂNG KÝ MỚI (chờ duyệt)' : 'CHỦ HÀNG ĐĂNG KÝ MỚI',
      `Tên: ${p.full_name}`,
      `SĐT: ${p.phone}`,
      `Email: ${p.email}`,
      ...(p.company ? [`Công ty: ${p.company}`] : []),
      ...(carrier
        ? [
            `Xe: ${p.vehicle_info}`,
            `Đời xe: ${p.vehicle_year || '?'} · Màu: ${p.vehicle_color || '?'}`,
            `Khu vực: ${p.service_area}`,
            ...(p.vehicle_images || []).map((u, i) => `Ảnh ${i + 1}: ${u}`),
            'Duyệt tại: /admin → Bảo mật → Thành viên đăng ký',
          ]
        : []),
    ].join('\n');

    await sendMessage(botToken, chatId, text);
    return res.status(200).json({ ok: true });
  } catch {
    return res.status(500).json({ error: 'server_error' });
  }
}
