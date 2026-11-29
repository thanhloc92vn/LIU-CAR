import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { TRUCK_CLASSES } from '../types/fleet';
import { TripPanel } from './TripPanel';
import { formatVND } from '../utils/calculations';
import {
  CARGO_CATEGORIES,
  listMyOffers,
  listOpenOrders,
  makeOffer,
  MyOffer,
  OFFER_STATUS,
  OpenOrder,
  ORDER_STATUS,
  provinceOf,
  withdrawOffer,
} from '../services/freightOrders';

const selectCls = 'w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-800';
const when = (iso: string) =>
  new Date(iso).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', hour12: false });
const localDay = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const REFRESH_MS = 60_000;

// Bảng đơn cho chủ xe đã duyệt: xem đơn đang mở (đã ẩn thông tin chủ hàng), nhận theo giá hoặc báo giá khác
export const CarrierBoard: React.FC = () => {
  const [tab, setTab] = useState<'OPEN' | 'MINE'>('OPEN');
  const [orders, setOrders] = useState<OpenOrder[] | null>(null);
  const [mine, setMine] = useState<MyOffer[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fromProv, setFromProv] = useState('');
  const [toProv, setToProv] = useState('');
  const [day, setDay] = useState('');
  const [vClass, setVClass] = useState('');
  const [cat, setCat] = useState('');

  const refresh = async () => {
    const r = await listOpenOrders();
    if (r.ok) {
      setOrders(r.data);
      setError(null);
    } else setError(r.error || 'Không tải được đơn');
    setMine(await listMyOffers());
  };

  // Tự làm mới mỗi phút để thấy đơn mới
  useEffect(() => {
    refresh();
    const t = setInterval(refresh, REFRESH_MS);
    return () => clearInterval(t);
  }, []);

  const provinces = useMemo(() => {
    const s = new Set<string>();
    (orders || []).forEach((o) => {
      [provinceOf(o.pickup_area), provinceOf(o.dropoff_area)].forEach((p) => p && s.add(p));
    });
    return Array.from(s).sort();
  }, [orders]);

  const shown = (orders || []).filter(
    (o) =>
      (!fromProv || provinceOf(o.pickup_area) === fromProv) &&
      (!toProv || provinceOf(o.dropoff_area) === toProv) &&
      (!day || localDay(o.pickup_at) === day) &&
      (!vClass || o.vehicle_class === vClass || !o.vehicle_class) &&
      (!cat || o.cargo_category === cat)
  );

  const tabBtn = (k: 'OPEN' | 'MINE', label: string) => (
    <button
      type="button"
      onClick={() => setTab(k)}
      className={`flex-1 py-2 rounded-xl text-xs font-extrabold transition ${
        tab === k ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
      }`}
    >
      {label}
    </button>
  );

  const pendingMine = (mine || []).filter((m) => m.offer_status === 'PENDING' || m.offer_status === 'SELECTED').length;

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        {tabBtn('OPEN', `Đơn đang mở (${orders?.length ?? '…'})`)}
        {tabBtn('MINE', `Đơn tôi đã nhận (${pendingMine})`)}
      </div>

      {error && (
        <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {tab === 'OPEN' ? (
        <>
          <div className="grid grid-cols-2 gap-2 rounded-2xl border border-slate-200 p-3">
            <select value={fromProv} onChange={(e) => setFromProv(e.target.value)} className={selectCls}>
              <option value="">Lấy hàng: mọi tỉnh</option>
              {provinces.map((p) => (
                <option key={p} value={p}>
                  Lấy: {p}
                </option>
              ))}
            </select>
            <select value={toProv} onChange={(e) => setToProv(e.target.value)} className={selectCls}>
              <option value="">Giao hàng: mọi tỉnh</option>
              {provinces.map((p) => (
                <option key={p} value={p}>
                  Giao: {p}
                </option>
              ))}
            </select>
            <input type="date" value={day} onChange={(e) => setDay(e.target.value)} className={selectCls} title="Ngày lấy hàng" />
            <select value={vClass} onChange={(e) => setVClass(e.target.value)} className={selectCls}>
              <option value="">Mọi loại xe</option>
              {TRUCK_CLASSES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select value={cat} onChange={(e) => setCat(e.target.value)} className={`${selectCls} col-span-2`}>
              <option value="">Mọi nhóm hàng</option>
              {CARGO_CATEGORIES.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.emoji} {c.label}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>
              {shown.length} đơn phù hợp · tự làm mới mỗi phút
            </span>
            <button type="button" onClick={refresh} className="inline-flex items-center gap-1 font-bold text-blue-700 hover:underline">
              <RefreshCw className="w-3.5 h-3.5" /> Làm mới
            </button>
          </div>
          {orders === null && <p className="text-xs text-slate-500">Đang tải...</p>}
          {orders && shown.length === 0 && (
            <p className="text-xs text-slate-500">Chưa có đơn nào phù hợp. Thử bỏ bớt bộ lọc hoặc quay lại sau.</p>
          )}
          {shown.map((o) => (
            <OpenOrderCard key={o.id} o={o} onChanged={refresh} />
          ))}
        </>
      ) : (
        <MyOffersList mine={mine} onChanged={refresh} />
      )}
    </div>
  );
};

const OpenOrderCard: React.FC<{ o: OpenOrder; onChanged: () => void }> = ({ o, onChanged }) => {
  const cat = CARGO_CATEGORIES.find((c) => c.key === o.cargo_category);
  const [mode, setMode] = useState<'NONE' | 'COUNTER'>('NONE');
  const [price, setPrice] = useState(String(o.my_offer_price ?? o.price));
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const offered = o.my_offer_status === 'PENDING';

  const send = async (p: number | null) => {
    setBusy(true);
    setMsg(null);
    const r = await makeOffer(o.id, p, note);
    setBusy(false);
    if (r.ok) {
      setMode('NONE');
      onChanged();
    } else setMsg(r.error || 'Không gửi được');
  };

  return (
    <div className={`rounded-xl border p-3 space-y-1.5 text-xs text-slate-600 ${offered ? 'border-emerald-300 bg-emerald-50/40' : 'border-slate-200'}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-extrabold text-sm text-slate-900">
          {cat?.emoji} {cat?.label}
        </span>
        <span className="ml-auto font-extrabold text-sm text-slate-900">{formatVND(o.price)}</span>
      </div>
      <div className="text-slate-800">
        {o.cargo_description}
        {o.weight_kg ? ` · ~${o.weight_kg} kg` : ''}
        {o.fragile ? ' · Dễ vỡ' : ''}
        {o.needs_loading ? ' · Cần bốc xếp' : ''}
      </div>
      <div>
        <b>{o.pickup_area || '?'}</b> → <b>{o.dropoff_area || '?'}</b>
        {o.distance_km ? ` (~${Math.round(o.distance_km)} km)` : ''}
      </div>
      <div>
        Lấy hàng: {when(o.pickup_at)}
        {o.deliver_by ? ` · Giao trước ${when(o.deliver_by)}` : ''} · Xe: {o.vehicle_class || 'chưa rõ'}
      </div>
      {o.notes && <div className="text-slate-500">Ghi chú: {o.notes}</div>}
      <div className="text-slate-400">
        {o.code} · {o.offer_count} xe đang chờ chọn · {o.price_negotiable ? 'Cho trả giá' : 'Giá cố định'}
      </div>

      {offered && (
        <div className="font-bold text-emerald-700">Bạn đã nhận đơn với giá {formatVND(o.my_offer_price || 0)}. Chờ chủ hàng chọn.</div>
      )}
      {msg && <div className="font-semibold text-rose-700">{msg}</div>}

      {mode === 'COUNTER' ? (
        <div className="space-y-2 pt-1">
          <div className="relative">
            <input
              value={price ? Number(price).toLocaleString('vi-VN') : ''}
              onChange={(e) => setPrice(e.target.value.replace(/\D/g, '').slice(0, 9))}
              inputMode="numeric"
              className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 pr-8 text-sm font-bold"
            />
            <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400">đ</span>
          </div>
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Lời nhắn cho chủ hàng (không ghi số điện thoại)"
            className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5"
          />
          <div className="flex gap-2">
            <button type="button" disabled={busy || !Number(price)} onClick={() => send(Number(price))} className="flex-1 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold">
              Gửi báo giá
            </button>
            <button type="button" onClick={() => setMode('NONE')} className="px-3 py-2 rounded-lg bg-slate-100 font-bold text-slate-700">
              Thôi
            </button>
          </div>
        </div>
      ) : (
        <div className="flex gap-2 pt-1">
          {!offered && (
            <button type="button" disabled={busy} onClick={() => send(null)} className="flex-1 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold">
              Nhận đơn {formatVND(o.price)}
            </button>
          )}
          {o.price_negotiable && (
            <button type="button" onClick={() => setMode('COUNTER')} className="flex-1 py-2 rounded-lg border border-blue-600 text-blue-700 hover:bg-blue-50 font-bold">
              {offered ? 'Sửa báo giá' : 'Báo giá khác'}
            </button>
          )}
        </div>
      )}
    </div>
  );
};

const MyOffersList: React.FC<{ mine: MyOffer[] | null; onChanged: () => void }> = ({ mine, onChanged }) => {
  const [busyId, setBusyId] = useState<string | null>(null);
  if (mine === null) return <p className="text-xs text-slate-500">Đang tải...</p>;
  if (mine.length === 0) return <p className="text-xs text-slate-500">Bạn chưa nhận đơn nào. Xem tab "Đơn đang mở".</p>;

  const withdraw = async (id: string) => {
    setBusyId(id);
    await withdrawOffer(id);
    setBusyId(null);
    onChanged();
  };

  return (
    <div className="space-y-2">
      {mine.map((m) => {
        const cat = CARGO_CATEGORIES.find((c) => c.key === m.cargo_category);
        const st = OFFER_STATUS[m.offer_status];
        return (
          <div key={m.offer_id} className="rounded-xl border border-slate-200 p-3 space-y-1 text-xs text-slate-600">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-extrabold text-sm text-slate-900">{m.code}</span>
              <span className={`px-2 py-0.5 rounded-full font-bold ${st.cls}`}>{st.label}</span>
              <span className="ml-auto font-extrabold text-slate-900">{formatVND(m.agreed_price ?? m.offer_price)}</span>
            </div>
            <div>
              {cat?.emoji} {cat?.label} · {m.cargo_description}
            </div>
            <div>
              {m.pickup_area} → {m.dropoff_area}
              {m.distance_km ? ` (~${Math.round(m.distance_km)} km)` : ''} · Lấy: {when(m.pickup_at)}
            </div>
            {m.offer_status === 'SELECTED' && m.order_status !== 'CANCELLED' && (
              <TripPanel orderId={m.order_id} status={m.order_status} role="CARRIER" onChanged={onChanged} />
            )}
            {m.offer_status === 'PENDING' && m.order_status === 'OPEN' && (
              <div className="text-right">
                <button type="button" disabled={busyId === m.offer_id} onClick={() => withdraw(m.offer_id)} className="font-bold text-rose-600 hover:underline">
                  Rút báo giá
                </button>
              </div>
            )}
            {m.order_status === 'CANCELLED' && (
              <div className="text-slate-500">
                {ORDER_STATUS.CANCELLED.label}
                {m.cancelled_by ? ` bởi ${m.cancelled_by === 'CARRIER' ? 'bạn' : 'chủ hàng'}` : ''}
                {m.cancel_reason ? `: ${m.cancel_reason}` : ''}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
