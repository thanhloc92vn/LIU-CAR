import { api, authHeaders, rpc } from './supabaseClient';

// Đơn hàng chủ hàng đăng trên sàn (bảng freight_orders, xem supabase/freight_orders.sql)

export type CargoCategory =
  | 'MOVING'
  | 'FURNITURE'
  | 'ELECTRONICS'
  | 'CONSTRUCTION'
  | 'PRODUCE'
  | 'FROZEN'
  | 'PARCEL'
  | 'MACHINERY'
  | 'GARMENT'
  | 'OTHER';

// Giữ đúng thứ tự và mã với ràng buộc check trong freight_orders.sql
export const CARGO_CATEGORIES: { key: CargoCategory; emoji: string; label: string; hint: string }[] = [
  { key: 'MOVING', emoji: '🏠', label: 'Chuyển nhà, văn phòng', hint: 'Giường tủ, bàn ghế, đồ gia dụng' },
  { key: 'FURNITURE', emoji: '🛋️', label: 'Nội thất, đồ gỗ', hint: 'Sofa, tủ bếp, cửa gỗ' },
  { key: 'ELECTRONICS', emoji: '📺', label: 'Điện máy, điện tử', hint: 'Tủ lạnh, máy giặt, TV' },
  { key: 'CONSTRUCTION', emoji: '🧱', label: 'Vật liệu xây dựng', hint: 'Xi măng, gạch, sắt thép' },
  { key: 'PRODUCE', emoji: '🍎', label: 'Nông sản, thực phẩm', hint: 'Trái cây, rau củ, gạo' },
  { key: 'FROZEN', emoji: '❄️', label: 'Hàng đông lạnh', hint: 'Thịt cá, kem (cần xe lạnh)' },
  { key: 'PARCEL', emoji: '📦', label: 'Tạp hóa, bưu kiện', hint: 'Thùng carton, hàng shop online' },
  { key: 'MACHINERY', emoji: '🏭', label: 'Máy móc, thiết bị', hint: 'Máy công trình, máy xưởng' },
  { key: 'GARMENT', emoji: '👕', label: 'May mặc, hàng nhẹ', hint: 'Quần áo, vải, giày dép' },
  { key: 'OTHER', emoji: '✏️', label: 'Khác', hint: 'Ghi rõ ở phần mô tả' },
];

export type OrderStatus = 'OPEN' | 'ACCEPTED' | 'CONFIRMED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';

export const ORDER_STATUS: Record<OrderStatus, { label: string; cls: string }> = {
  OPEN: { label: 'Đang chờ xe', cls: 'bg-amber-100 text-amber-800' },
  ACCEPTED: { label: 'Chờ chủ xe xác nhận', cls: 'bg-blue-100 text-blue-800' },
  CONFIRMED: { label: 'Đã chốt', cls: 'bg-indigo-100 text-indigo-800' },
  IN_PROGRESS: { label: 'Đang chở hàng', cls: 'bg-sky-100 text-sky-800' },
  COMPLETED: { label: 'Hoàn thành', cls: 'bg-emerald-100 text-emerald-800' },
  CANCELLED: { label: 'Đã hủy', cls: 'bg-slate-200 text-slate-600' },
};

export interface FreightOrder {
  id: string;
  code: string;
  cargo_category: CargoCategory;
  cargo_description: string;
  weight_kg: number | null;
  fragile: boolean;
  needs_loading: boolean;
  vehicle_class: string;
  pickup_address: string;
  pickup_area: string;
  dropoff_address: string;
  dropoff_area: string;
  distance_km: number | null;
  pickup_at: string;
  deliver_by: string | null;
  price: number;
  price_negotiable: boolean;
  notes: string;
  status: OrderStatus;
  created_at: string;
  agreed_price: number | null;
  cancelled_by: 'SHIPPER' | 'CARRIER' | null;
  cancel_reason: string;
  order_offers?: { status: string }[];
}

export interface NewOrderInput {
  cargo_category: CargoCategory;
  cargo_description: string;
  weight_kg: number | null;
  fragile: boolean;
  needs_loading: boolean;
  vehicle_class: string;
  pickup_address: string;
  pickup_area: string;
  pickup_lat?: number;
  pickup_lng?: number;
  dropoff_address: string;
  dropoff_area: string;
  distance_km: number | null;
  pickup_at: string; // ISO
  deliver_by: string | null; // ISO
  price: number;
  price_negotiable: boolean;
  notes: string;
  terms_accepted: boolean;
}

// Khu vực (2 phần cuối của địa chỉ, thường là quận/huyện và tỉnh): phần chủ xe được thấy trước khi chốt
export function areaOf(address: string): string {
  const parts = address.split(',').map((s) => s.trim()).filter(Boolean);
  return parts.slice(-2).join(', ');
}

export async function createOrder(input: NewOrderInput): Promise<{ ok: boolean; code?: string; error?: string }> {
  const r = await rpc<{ id: string; code: string }>('create_freight_order', { p: input });
  if (!r.ok || !r.data) return { ok: false, error: r.error };
  // Báo nhóm điều hành Telegram; máy chủ tự đọc đơn theo token, lỗi thì bỏ qua (không chặn việc đăng đơn)
  const id = r.data.id;
  authHeaders()
    .then((h) =>
      fetch('/api/notify-order', {
        method: 'POST',
        headers: { ...h, 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      })
    )
    .catch(() => {});
  return { ok: true, code: r.data.code };
}

export async function listMyOrders(userId: string): Promise<FreightOrder[]> {
  try {
    // Kèm trạng thái các báo giá để đếm số xe muốn nhận (RLS cho chủ hàng đọc báo giá trên đơn của mình)
    const res = await api(
      `/rest/v1/freight_orders?shipper_id=eq.${userId}&select=*,order_offers(status)&order=created_at.desc`
    );
    return res.ok ? await res.json() : [];
  } catch {
    return [];
  }
}

// ---- Bước 2: chủ xe báo giá, chủ hàng chọn xe (supabase/freight_offers.sql) ----

export type OfferStatus = 'PENDING' | 'SELECTED' | 'DECLINED' | 'WITHDRAWN';

export const OFFER_STATUS: Record<OfferStatus, { label: string; cls: string }> = {
  PENDING: { label: 'Chờ chủ hàng chọn', cls: 'bg-amber-100 text-amber-800' },
  SELECTED: { label: 'Chủ hàng đã chọn bạn', cls: 'bg-emerald-100 text-emerald-800' },
  DECLINED: { label: 'Chủ hàng chọn xe khác', cls: 'bg-slate-200 text-slate-600' },
  WITHDRAWN: { label: 'Đã rút', cls: 'bg-slate-200 text-slate-600' },
};

// Đơn đang mở, phần chủ xe được thấy (không có tên, SĐT, địa chỉ chi tiết)
export interface OpenOrder {
  id: string;
  code: string;
  cargo_category: CargoCategory;
  cargo_description: string;
  weight_kg: number | null;
  fragile: boolean;
  needs_loading: boolean;
  vehicle_class: string;
  pickup_area: string;
  dropoff_area: string;
  distance_km: number | null;
  pickup_at: string;
  deliver_by: string | null;
  price: number;
  price_negotiable: boolean;
  notes: string;
  created_at: string;
  offer_count: number;
  my_offer_id: string | null;
  my_offer_price: number | null;
  my_offer_status: OfferStatus | null;
}

export interface MyOffer {
  offer_id: string;
  offer_price: number;
  offer_note: string;
  offer_status: OfferStatus;
  offer_updated_at: string;
  order_id: string;
  code: string;
  cargo_category: CargoCategory;
  cargo_description: string;
  vehicle_class: string;
  pickup_area: string;
  dropoff_area: string;
  distance_km: number | null;
  pickup_at: string;
  order_price: number;
  order_status: OrderStatus;
  agreed_price: number | null;
  cancelled_by: 'SHIPPER' | 'CARRIER' | null;
  cancel_reason: string;
}

// ---- Bước 3: chốt chuyến, liên hệ, tiến độ (supabase/freight_trip.sql) ----

export type TripEvent = 'confirmed' | 'declined' | 'picked_up' | 'completed' | 'cancelled';

// Liên hệ bên kia, chỉ có khi đã chốt. Chủ xe nhận địa chỉ đầy đủ; chủ hàng nhận thông tin xe.
export interface TripContact {
  role: 'CARRIER' | 'SHIPPER';
  name: string;
  phone: string;
  company: string;
  pickup_address?: string;
  dropoff_address?: string;
  pickup_lat?: number | null;
  pickup_lng?: number | null;
  vehicle_info?: string;
  vehicle_year?: number | null;
  vehicle_color?: string;
}

const tripNotify = (orderId: string, event: TripEvent) => notifyTelegram({ action: 'trip', orderId, event });

export async function carrierRespond(orderId: string, accept: boolean) {
  const r = await rpc('carrier_respond', { p_order_id: orderId, p_accept: accept });
  if (r.ok) tripNotify(orderId, accept ? 'confirmed' : 'declined');
  return r;
}

export async function tripProgress(orderId: string, status: 'IN_PROGRESS' | 'COMPLETED') {
  const r = await rpc('trip_progress', { p_order_id: orderId, p_status: status });
  if (r.ok) tripNotify(orderId, status === 'IN_PROGRESS' ? 'picked_up' : 'completed');
  return r;
}

export async function cancelTrip(orderId: string, reason: string) {
  const r = await rpc('cancel_trip', { p_order_id: orderId, p_reason: reason });
  if (r.ok) tripNotify(orderId, 'cancelled');
  return r;
}

export async function getTripContact(orderId: string): Promise<{ ok: boolean; data?: TripContact; error?: string }> {
  return rpc<TripContact>('get_trip_contact', { p_order_id: orderId });
}

// Mở Google Maps chỉ đường tới một địa chỉ (ưu tiên toạ độ nếu có)
export const directionsUrl = (address: string, lat?: number | null, lng?: number | null) =>
  `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
    typeof lat === 'number' && typeof lng === 'number' ? `${lat},${lng}` : address
  )}`;

// Xe muốn nhận đơn, phần chủ hàng được thấy trước khi chốt (chưa có SĐT)
export interface OrderOffer {
  offer_id: string;
  price: number;
  note: string;
  status: OfferStatus;
  created_at: string;
  carrier_name: string;
  company: string;
  vehicle_info: string;
  vehicle_year: number | null;
  vehicle_color: string;
  vehicle_images: string[];
  service_area: string;
}

// Tỉnh/thành: phần cuối của khu vực ("Xã Tà Lài, Thành phố Đồng Nai" -> "Thành phố Đồng Nai")
export const provinceOf = (area: string) => area.split(',').map((s) => s.trim()).filter(Boolean).pop() || '';

export async function listOpenOrders(): Promise<{ ok: boolean; data: OpenOrder[]; error?: string }> {
  const r = await rpc<OpenOrder[]>('list_open_orders', {});
  return { ok: r.ok, data: r.data || [], error: r.error };
}

// Báo Telegram cho bên kia nếu họ đã bật (lỗi thì bỏ qua, không chặn thao tác chính)
const notifyTelegram = (body: object) =>
  authHeaders()
    .then((h) =>
      fetch('/api/marketplace-telegram', {
        method: 'POST',
        headers: { ...h, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
    )
    .catch(() => {});

export async function makeOffer(orderId: string, price: number | null, note: string) {
  const r = await rpc('make_offer', { p_order_id: orderId, p_price: price, p_note: note });
  if (r.ok) notifyTelegram({ action: 'offer', orderId });
  return r;
}

export async function withdrawOffer(offerId: string) {
  return rpc('withdraw_offer', { p_offer_id: offerId });
}

export async function listMyOffers(): Promise<MyOffer[]> {
  const r = await rpc<MyOffer[]>('list_my_offers', {});
  return r.data || [];
}

export async function listOrderOffers(orderId: string): Promise<{ ok: boolean; data: OrderOffer[]; error?: string }> {
  const r = await rpc<OrderOffer[]>('list_order_offers', { p_order_id: orderId });
  return { ok: r.ok, data: r.data || [], error: r.error };
}

export async function selectOffer(offerId: string) {
  const r = await rpc('select_offer', { p_offer_id: offerId });
  if (r.ok) notifyTelegram({ action: 'selected', offerId });
  return r;
}

export async function cancelOrder(id: string): Promise<{ ok: boolean; error?: string }> {
  const r = await rpc('cancel_freight_order', { p_id: id });
  return { ok: r.ok, error: r.error };
}
