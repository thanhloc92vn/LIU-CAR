// Báo nhóm điều hành Telegram khi chủ hàng đăng đơn mới trên trang tài khoản.
// Người gọi gửi token đăng nhập và id đơn; máy chủ chỉ đọc đơn đó nếu đúng là đơn của người gọi.
// Biến môi trường: SUPABASE_SERVICE_KEY, TELEGRAM_BOT_TOKEN, TELEGRAM_DISPATCH_CHAT_ID.
import { hasServiceKey, headers, limited, sendMessage, signedInUser, supabaseUrl } from './_shared.js';

const CATEGORY = {
  MOVING: 'Chuyển nhà, văn phòng',
  FURNITURE: 'Nội thất, đồ gỗ',
  ELECTRONICS: 'Điện máy, điện tử',
  CONSTRUCTION: 'Vật liệu xây dựng',
  PRODUCE: 'Nông sản, thực phẩm',
  FROZEN: 'Hàng đông lạnh',
  PARCEL: 'Tạp hóa, bưu kiện',
  MACHINERY: 'Máy móc, thiết bị',
  GARMENT: 'May mặc, hàng nhẹ',
  OTHER: 'Khác',
};

const vnTime = (iso) => new Date(iso).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour12: false });
const money = (n) => `${Number(n).toLocaleString('vi-VN')}đ`;

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_DISPATCH_CHAT_ID;
  if (!hasServiceKey() || !botToken || !chatId) return res.status(200).json({ ok: true, skipped: true });

  try {
    const user = await signedInUser(req);
    if (!user) return res.status(401).json({ error: 'unauthorized' });
    const id = String(req.body?.id || '');
    if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(400).json({ error: 'bad_id' });
    if (await limited(`ordernotify:${user.id}`, 10, 60 * 60)) return res.status(429).json({ error: 'too_many' });

    const r = await fetch(
      // freight_orders có 2 khóa tới profiles (shipper_id, carrier_id): ghi rõ lấy hồ sơ chủ hàng
      `${supabaseUrl()}/rest/v1/freight_orders?id=eq.${id}&shipper_id=eq.${user.id}&select=*,shipper:profiles!shipper_id(full_name,phone)`,
      { headers: headers() }
    );
    const o = r.ok ? (await r.json())?.[0] : null;
    if (!o) return res.status(404).json({ error: 'not_found' });

    const text = [
      `ĐƠN HÀNG MỚI #${o.code}`,
      `Hàng: ${CATEGORY[o.cargo_category] || o.cargo_category} - ${o.cargo_description}${o.weight_kg ? ` (~${o.weight_kg} kg)` : ''}`,
      ...(o.fragile || o.needs_loading
        ? [[o.fragile && 'Dễ vỡ', o.needs_loading && 'Cần bốc xếp'].filter(Boolean).join(', ')]
        : []),
      `Xe cần: ${o.vehicle_class || 'Chưa rõ, chủ xe tư vấn'}`,
      `Lấy: ${o.pickup_address}`,
      `Giao: ${o.dropoff_address}`,
      ...(o.distance_km ? [`Quãng đường: ~${Math.round(o.distance_km)} km`] : []),
      `Lấy hàng: ${vnTime(o.pickup_at)}${o.deliver_by ? ` · Giao trước: ${vnTime(o.deliver_by)}` : ''}`,
      `Giá chủ hàng đặt: ${money(o.price)}${o.price_negotiable ? ' (cho trả giá)' : ''}`,
      `Chủ hàng: ${o.shipper?.full_name || ''} (${o.shipper?.phone || ''})`,
      ...(o.notes ? [`Ghi chú: ${o.notes}`] : []),
    ].join('\n');

    await sendMessage(botToken, chatId, text);
    return res.status(200).json({ ok: true });
  } catch {
    return res.status(500).json({ error: 'server_error' });
  }
}
