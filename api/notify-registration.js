// Báo nhóm điều hành Telegram khi có chủ hàng / chủ xe đăng ký trên trang /dang-ky.
// Người gọi gửi token đăng nhập của mình; máy chủ tự đọc hồ sơ của chính người đó (không tin nội dung gửi lên).
// Biến môi trường: SUPABASE_SERVICE_KEY, TELEGRAM_BOT_TOKEN, TELEGRAM_DISPATCH_CHAT_ID.
import { hasServiceKey, headers, limited, sendMessage, supabaseUrl } from './_shared.js';

const PUBLIC_KEY = process.env.SUPABASE_ANON_KEY || 'sb_publishable_hx8j9L2F_gBIQzrPcWOZxA_yyy5qGPo';

// Gửi 1 ảnh (sendPhoto) hoặc album 2–10 ảnh (sendMediaGroup), chú thích nằm ở ảnh đầu. Trả true nếu Telegram nhận.
async function sendPhotos(botToken, chatId, urls, caption) {
  const api = `https://api.telegram.org/bot${botToken}`;
  const res =
    urls.length === 1
      ? await fetch(`${api}/sendPhoto`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chat_id: chatId, photo: urls[0], caption }),
        })
      : await fetch(`${api}/sendMediaGroup`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: chatId,
            media: urls.map((u, i) => ({ type: 'photo', media: u, ...(i === 0 && { caption }) })),
          }),
        });
  return res.ok;
}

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
    const images = carrier ? (p.vehicle_images || []).slice(0, 3) : [];
    const lines = [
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
          ]
        : []),
    ];
    const footer = carrier ? ['Duyệt tại: /admin → Bảo mật → Thành viên đăng ký'] : [];

    // Có ảnh xe: gửi ảnh (1 ảnh) hoặc album (2–3 ảnh) kèm chú thích; Telegram không tải được ảnh thì gửi chữ kèm link
    const caption = [...lines, ...footer].join('\n').slice(0, 1024);
    const sentPhotos = images.length > 0 && (await sendPhotos(botToken, chatId, images, caption).catch(() => false));
    if (!sentPhotos) {
      await sendMessage(botToken, chatId, [...lines, ...images.map((u, i) => `Ảnh ${i + 1}: ${u}`), ...footer].join('\n'));
    }
    return res.status(200).json({ ok: true });
  } catch {
    return res.status(500).json({ error: 'server_error' });
  }
}
