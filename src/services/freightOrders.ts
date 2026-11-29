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

export type OrderStatus = 'OPEN' | 'ACCEPTED' | 'CONFIRMED' | 'COMPLETED' | 'CANCELLED';

export const ORDER_STATUS: Record<OrderStatus, { label: string; cls: string }> = {
  OPEN: { label: 'Đang chờ xe', cls: 'bg-amber-100 text-amber-800' },
  ACCEPTED: { label: 'Đã có xe nhận', cls: 'bg-blue-100 text-blue-800' },
  CONFIRMED: { label: 'Đã chốt', cls: 'bg-indigo-100 text-indigo-800' },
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
    const res = await api(`/rest/v1/freight_orders?shipper_id=eq.${userId}&select=*&order=created_at.desc`);
    return res.ok ? await res.json() : [];
  } catch {
    return [];
  }
}

export async function cancelOrder(id: string): Promise<{ ok: boolean; error?: string }> {
  const r = await rpc('cancel_freight_order', { p_id: id });
  return { ok: r.ok, error: r.error };
}
