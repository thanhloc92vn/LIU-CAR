import React, { useEffect, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { PlaceInput } from './PlaceInput';
import TimeSelect24h from './TimeSelect24h';
import { SeatCategory, TRUCK_CLASSES, TruckFareConfig } from '../types/fleet';
import { truckPrice } from '../utils/truck';
import { formatVND } from '../utils/calculations';
import { todayLocal } from '../utils/date';
import { areaOf, CARGO_CATEGORIES, CargoCategory, createOrder } from '../services/freightOrders';

const inputCls =
  'w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none';
const labelCls = 'block text-xs font-bold text-slate-700 mb-1';
const sectionCls = 'space-y-3 rounded-2xl border border-slate-200 p-4';

interface RouteInfo {
  km: number;
  pickup?: [number, number];
}

// Form chủ hàng đăng đơn: hàng hóa, loại xe, điểm lấy/giao, thời gian, giá cước tự đặt
export const FreightOrderForm: React.FC<{ onCreated: (code: string) => void; onCancel: () => void }> = ({
  onCreated,
  onCancel,
}) => {
  const [category, setCategory] = useState<CargoCategory | ''>('');
  const [description, setDescription] = useState('');
  const [weight, setWeight] = useState('');
  const [fragile, setFragile] = useState(false);
  const [needsLoading, setNeedsLoading] = useState(false);
  const [vehicleClass, setVehicleClass] = useState('');
  const [pickup, setPickup] = useState('');
  const [pickupId, setPickupId] = useState<string | null>(null);
  const [dropoff, setDropoff] = useState('');
  const [dropoffId, setDropoffId] = useState<string | null>(null);
  const [route, setRoute] = useState<RouteInfo | null>(null);
  const [date, setDate] = useState(todayLocal());
  const [time, setTime] = useState('');
  const [deliverDate, setDeliverDate] = useState('');
  const [deliverTime, setDeliverTime] = useState('');
  const [price, setPrice] = useState('');
  const [negotiable, setNegotiable] = useState(true);
  const [notes, setNotes] = useState('');
  const [terms, setTerms] = useState(false);
  const [truckFare, setTruckFare] = useState<TruckFareConfig | undefined>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Bảng giá xe tải trong admin (dữ liệu công khai) để gợi ý giá tham khảo
  useEffect(() => {
    fetch('/api/public-catalog')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setTruckFare(d?.tenant?.truckFare))
      .catch(() => {});
  }, []);

  // Chọn cả hai địa chỉ từ gợi ý thì tính quãng đường
  useEffect(() => {
    setRoute(null);
    if (!pickupId || !dropoffId) return;
    const ctrl = new AbortController();
    fetch(`/api/maps?type=route&from=${encodeURIComponent(pickupId)}&to=${encodeURIComponent(dropoffId)}`, { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && typeof d.km === 'number' && setRoute({ km: d.km, pickup: d.pickup }))
      .catch(() => {});
    return () => ctrl.abort();
  }, [pickupId, dropoffId]);

  const refPrice =
    vehicleClass && route ? truckPrice(truckFare, vehicleClass as SeatCategory, route.km) : null;
  const priceNum = Number(price.replace(/\D/g, '')) || 0;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!category) return setError('Vui lòng chọn nhóm hàng');
    if (!time) return setError('Vui lòng chọn giờ lấy hàng');
    if (!priceNum) return setError('Vui lòng nhập giá cước');
    if (deliverDate && !deliverTime) return setError('Vui lòng chọn giờ cho hạn giao');
    setBusy(true);
    const r = await createOrder({
      cargo_category: category,
      cargo_description: description,
      weight_kg: Number(weight) || null,
      fragile,
      needs_loading: needsLoading,
      vehicle_class: vehicleClass,
      pickup_address: pickup,
      pickup_area: areaOf(pickup),
      pickup_lat: route?.pickup?.[0],
      pickup_lng: route?.pickup?.[1],
      dropoff_address: dropoff,
      dropoff_area: areaOf(dropoff),
      distance_km: route?.km ?? null,
      pickup_at: new Date(`${date}T${time}:00`).toISOString(),
      deliver_by: deliverDate ? new Date(`${deliverDate}T${deliverTime}:00`).toISOString() : null,
      price: priceNum,
      price_negotiable: negotiable,
      notes,
      terms_accepted: terms,
    });
    setBusy(false);
    if (r.ok && r.code) onCreated(r.code);
    else setError(r.error || 'Không đăng được đơn');
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-extrabold text-slate-900">Đăng đơn mới</h2>
        <button type="button" onClick={onCancel} className="text-xs font-bold text-slate-500 hover:text-slate-900">
          Hủy
        </button>
      </div>

      {/* 1. Hàng hóa */}
      <div className={sectionCls}>
        <div className="text-sm font-extrabold text-slate-900">1. Hàng hóa</div>
        <div className="grid grid-cols-2 gap-2">
          {CARGO_CATEGORIES.map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => setCategory(c.key)}
              title={c.hint}
              className={`text-left rounded-xl border px-2.5 py-2 text-xs font-bold transition ${
                category === c.key ? 'border-blue-600 bg-blue-50 text-blue-900' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
              }`}
            >
              <span className="mr-1">{c.emoji}</span>
              {c.label}
            </button>
          ))}
        </div>
        {category && <p className="text-xs text-slate-500">Ví dụ: {CARGO_CATEGORIES.find((c) => c.key === category)?.hint}</p>}
        <label className="block">
          <span className={labelCls}>Mô tả hàng *</span>
          <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="VD: 1 tủ lạnh, 1 máy giặt, 10 thùng đồ" className={inputCls} required />
        </label>
        <label className="block">
          <span className={labelCls}>Khối lượng ước tính (kg)</span>
          <input value={weight} onChange={(e) => setWeight(e.target.value.replace(/\D/g, ''))} inputMode="numeric" placeholder="VD: 500" className={inputCls} />
        </label>
        <div className="flex flex-wrap gap-4 text-sm text-slate-700">
          <label className="inline-flex items-center gap-2">
            <input type="checkbox" checked={fragile} onChange={(e) => setFragile(e.target.checked)} /> Dễ vỡ
          </label>
          <label className="inline-flex items-center gap-2">
            <input type="checkbox" checked={needsLoading} onChange={(e) => setNeedsLoading(e.target.checked)} /> Cần bốc xếp
          </label>
        </div>
      </div>

      {/* 2. Loại xe */}
      <div className={sectionCls}>
        <div className="text-sm font-extrabold text-slate-900">2. Loại xe cần</div>
        <select value={vehicleClass} onChange={(e) => setVehicleClass(e.target.value)} className={inputCls}>
          <option value="">Chưa rõ, để chủ xe tư vấn</option>
          {TRUCK_CLASSES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>

      {/* 3. Địa điểm */}
      <div className={sectionCls}>
        <div className="text-sm font-extrabold text-slate-900">3. Điểm lấy và giao hàng</div>
        <label className="block">
          <span className={labelCls}>Điểm lấy hàng *</span>
          <PlaceInput value={pickup} onChange={setPickup} onPick={setPickupId} placeholder="Gõ địa chỉ lấy hàng..." required />
        </label>
        <label className="block">
          <span className={labelCls}>Điểm giao hàng *</span>
          <PlaceInput value={dropoff} onChange={setDropoff} onPick={setDropoffId} placeholder="Gõ địa chỉ giao hàng..." required />
        </label>
        {route && <p className="text-xs font-bold text-blue-700">Quãng đường ước tính: ~{Math.round(route.km)} km</p>}
        <p className="text-xs text-slate-500">Chủ xe chỉ thấy xã/phường và tỉnh. Địa chỉ chi tiết chỉ hiện khi hai bên đã chốt chuyến.</p>
      </div>

      {/* 4. Thời gian */}
      <div className={sectionCls}>
        <div className="text-sm font-extrabold text-slate-900">4. Thời gian</div>
        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className={labelCls}>Ngày lấy hàng *</span>
            <input type="date" value={date} min={todayLocal()} onChange={(e) => setDate(e.target.value)} className={inputCls} required />
          </label>
          <label className="block">
            <span className={labelCls}>Giờ lấy *</span>
            <TimeSelect24h value={time} onChange={setTime} required className={inputCls} />
          </label>
          <label className="block">
            <span className={labelCls}>Giao trước ngày</span>
            <input type="date" value={deliverDate} min={date} onChange={(e) => setDeliverDate(e.target.value)} className={inputCls} />
          </label>
          <label className="block">
            <span className={labelCls}>Giờ</span>
            <TimeSelect24h value={deliverTime} onChange={setDeliverTime} className={inputCls} />
          </label>
        </div>
      </div>

      {/* 5. Giá cước */}
      <div className={sectionCls}>
        <div className="text-sm font-extrabold text-slate-900">5. Giá cước bạn đặt</div>
        <div className="relative">
          <input
            value={price ? Number(price).toLocaleString('vi-VN') : ''}
            onChange={(e) => setPrice(e.target.value.replace(/\D/g, '').slice(0, 9))}
            inputMode="numeric"
            placeholder="VD: 800.000"
            className={`${inputCls} pr-10 font-bold`}
            required
          />
          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-slate-400">đ</span>
        </div>
        {refPrice ? (
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <span>
              Giá tham khảo {vehicleClass}: <b>{formatVND(refPrice)}</b>
            </span>
            <button type="button" onClick={() => setPrice(String(refPrice))} className="font-bold text-blue-700 hover:underline">
              Dùng giá này
            </button>
          </div>
        ) : (
          <p className="text-xs text-slate-500">Chọn loại xe và cả hai địa chỉ từ gợi ý để xem giá tham khảo (nếu có bảng giá).</p>
        )}
        {refPrice && priceNum > 0 && priceNum < refPrice * 0.6 && (
          <p className="text-xs font-semibold text-amber-700">Giá bạn đặt thấp hơn nhiều so với giá tham khảo, có thể khó tìm xe.</p>
        )}
        <label className="inline-flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={negotiable} onChange={(e) => setNegotiable(e.target.checked)} /> Cho phép chủ xe trả giá khác
        </label>
      </div>

      {/* 6. Ghi chú */}
      <label className="block">
        <span className={labelCls}>Ghi chú cho chủ xe</span>
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="VD: nhà trong hẻm xe tải nhỏ vào được, có thang máy..." className={inputCls} />
      </label>

      <label className="flex items-start gap-2 text-xs text-slate-600">
        <input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} className="mt-0.5" required />
        <span>
          Tôi đã đọc và đồng ý{' '}
          <a href="/dieu-khoan" target="_blank" rel="noopener" className="font-bold text-blue-700 underline">
            Điều khoản sử dụng
          </a>
          . Nền tảng chỉ kết nối, không chịu trách nhiệm về sự cố trong chuyến; tôi tự thỏa thuận với chủ xe.
        </span>
      </label>

      {error && (
        <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <button type="submit" disabled={busy} className="w-full h-12 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-extrabold transition">
        {busy ? 'Đang đăng...' : 'Đăng đơn'}
      </button>
    </form>
  );
};
