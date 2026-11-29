// Thông báo Telegram (tùy chọn) cho chủ hàng / chủ xe của sàn kết nối vận chuyển. Gom nhiều việc vào một endpoint
// vì gói Vercel Hobby giới hạn 12 serverless function mỗi lần deploy.
//   POST { action: 'link' }                -> { url }  mở t.me/<bot>?start=m_<mã> (mã 1 lần, hạn 15 phút)
//   POST { action: 'unlink' }              -> tắt thông báo
//   POST { action: 'offer', orderId }      -> báo chủ hàng: có xe vừa nhận / báo giá đơn (người gọi là chủ xe đó)
//   POST { action: 'selected', offerId }   -> báo chủ xe: chủ hàng đã chọn xe của bạn (người gọi là chủ hàng đơn đó)
// Người gọi gửi token đăng nhập; máy chủ tự kiểm tra quyền trên dữ liệu, không tin nội dung gửi lên.
// Biến môi trường: SUPABASE_SERVICE_KEY, TELEGRAM_BOT_TOKEN, SITE_URL (không bắt buộc).
import { randomBytes } from 'node:crypto';
import { hasServiceKey, headers, limited, sendMessage, signedInUser, supabaseUrl } from './_shared.js';

const SITE = (process.env.SITE_URL || 'https://www.thuexenha.com').replace(/\/$/, '');
const ACCOUNT_URL = `${SITE}/tai-khoan`;
const money = (n) => `${Number(n).toLocaleString('vi-VN')}đ`;
const vnTime = (iso) => new Date(iso).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour12: false });

let botUsername = '';
async function getBotUsername(token) {
  if (botUsername) return botUsername;
  const r = await fetch(`https://api.telegram.org/bot${token}/getMe`);
  botUsername = r.ok ? (await r.json())?.result?.username || '' : '';
  return botUsername;
}

async function rest(path, init = {}) {
  const r = await fetch(`${supabaseUrl()}/rest/v1/${path}`, {
    ...init,
    headers: headers({ 'Content-Type': 'application/json', ...(init.headers || {}) }),
  });
  return r.ok ? r.json().catch(() => null) : null;
}

const first = async (path) => (await rest(path))?.[0] || null;

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  if (!hasServiceKey() || !botToken) return res.status(503).json({ error: 'Máy chủ chưa cấu hình Telegram' });

  try {
    const user = await signedInUser(req);
    if (!user) return res.status(401).json({ error: 'unauthorized' });
    if (await limited(`mkt-tg:${user.id}`, 60, 60 * 60)) return res.status(429).json({ error: 'too_many' });
    const b = req.body || {};

    if (b.action === 'link') {
      const me = await first(`profiles?user_id=eq.${user.id}&select=user_id`);
      if (!me) return res.status(404).json({ error: 'Bạn cần tạo hồ sơ trước' });
      const code = randomBytes(18).toString('base64url').replace(/[-_]/g, '').slice(0, 24);
      const saved = await rest(`profiles?user_id=eq.${user.id}`, {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({
          telegram_link_code: code,
          telegram_link_expires: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
        }),
      });
      const bot = await getBotUsername(botToken);
      if (!saved?.length || !bot) return res.status(502).json({ error: 'Chưa tạo được liên kết, thử lại sau' });
      return res.status(200).json({ url: `https://t.me/${bot}?start=m_${code}` });
    }

    if (b.action === 'unlink') {
      await rest(`profiles?user_id=eq.${user.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ telegram_chat_id: null, telegram_link_code: null, telegram_link_expires: null }),
      });
      return res.status(200).json({ ok: true });
    }

    if (b.action === 'offer') {
      const orderId = String(b.orderId || '');
      if (!/^[0-9a-f-]{36}$/i.test(orderId)) return res.status(400).json({ error: 'bad_id' });
      const offer = await first(
        `order_offers?order_id=eq.${orderId}&carrier_id=eq.${user.id}&status=eq.PENDING&select=price,note,profiles(full_name,vehicle_info,vehicle_year,vehicle_color)`
      );
      const order = offer && (await first(`freight_orders?id=eq.${orderId}&status=eq.OPEN&select=code,price,shipper_id`));
      if (!order) return res.status(404).json({ error: 'not_found' });
      const shipper = await first(`profiles?user_id=eq.${order.shipper_id}&select=telegram_chat_id`);
      if (!shipper?.telegram_chat_id) return res.status(200).json({ ok: true, skipped: 'not_linked' });
      const c = offer.profiles || {};
      const text = [
        `Có xe muốn nhận đơn ${order.code}`,
        `Xe: ${c.vehicle_info || ''}${c.vehicle_year ? ` · đời ${c.vehicle_year}` : ''}${c.vehicle_color ? ` · màu ${c.vehicle_color}` : ''}`,
        `Chủ xe: ${c.full_name || ''}`,
        `Giá báo: ${money(offer.price)}${offer.price !== order.price ? ` (bạn đặt ${money(order.price)})` : ''}`,
        ...(offer.note ? [`Lời nhắn: ${offer.note}`] : []),
        `Xem ảnh xe và chọn xe: ${ACCOUNT_URL}`,
      ].join('\n');
      await sendMessage(botToken, shipper.telegram_chat_id, text);
      return res.status(200).json({ ok: true });
    }

    if (b.action === 'selected') {
      const offerId = String(b.offerId || '');
      if (!/^[0-9a-f-]{36}$/i.test(offerId)) return res.status(400).json({ error: 'bad_id' });
      const offer = await first(`order_offers?id=eq.${offerId}&status=eq.SELECTED&select=price,carrier_id,order_id`);
      const order =
        offer &&
        (await first(
          `freight_orders?id=eq.${offer.order_id}&shipper_id=eq.${user.id}&select=code,pickup_area,dropoff_area,pickup_at`
        ));
      if (!order) return res.status(404).json({ error: 'not_found' });
      const carrier = await first(`profiles?user_id=eq.${offer.carrier_id}&select=telegram_chat_id`);
      if (!carrier?.telegram_chat_id) return res.status(200).json({ ok: true, skipped: 'not_linked' });
      const text = [
        `Chủ hàng đã chọn xe của bạn cho đơn ${order.code}`,
        `Tuyến: ${order.pickup_area} → ${order.dropoff_area}`,
        `Lấy hàng: ${vnTime(order.pickup_at)}`,
        `Giá: ${money(offer.price)}`,
        `Xem chi tiết: ${ACCOUNT_URL}`,
      ].join('\n');
      await sendMessage(botToken, carrier.telegram_chat_id, text);
      return res.status(200).json({ ok: true });
    }

    return res.status(400).json({ error: 'Thao tác không hợp lệ' });
  } catch {
    return res.status(500).json({ error: 'server_error' });
  }
}
