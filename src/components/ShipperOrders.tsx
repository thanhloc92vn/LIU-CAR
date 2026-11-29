import React, { useEffect, useState } from 'react';
import { CheckCircle2, Plus } from 'lucide-react';
import { FreightOrderForm } from './FreightOrderForm';
import { useConfirm } from './ConfirmDialog';
import { TripPanel } from './TripPanel';
import { formatVND } from '../utils/calculations';
import {
  cancelOrder,
  CARGO_CATEGORIES,
  FreightOrder,
  listMyOrders,
  listOrderOffers,
  ORDER_STATUS,
  OrderOffer,
  selectOffer,
} from '../services/freightOrders';

// Xe muốn nhận một đơn: chủ hàng xem ảnh xe, đời, màu, giá báo rồi chọn một xe. Đơn đã có xe thì hiện xe đã chọn.
const OrderOffersPanel: React.FC<{ order: FreightOrder; pendingCount: number; onChanged: () => void }> = ({
  order,
  pendingCount,
  onChanged,
}) => {
  const confirm = useConfirm();
  const accepted = order.status === 'ACCEPTED';
  const [open, setOpen] = useState(accepted);
  const [offers, setOffers] = useState<OrderOffer[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    listOrderOffers(order.id).then((r) => {
      setOffers(r.data);
      setError(r.ok ? null : r.error || 'Không tải được danh sách xe');
    });
  }, [open, order.id, order.status, pendingCount]);

  const choose = async (x: OrderOffer) => {
    const ok = await confirm({
      title: `Chọn xe của ${x.carrier_name}?`,
      message: `Giá ${formatVND(x.price)}. Các xe khác sẽ được báo là đơn đã có xe nhận.`,
      confirmLabel: 'Chọn xe này',
    });
    if (!ok) return;
    setBusy(true);
    const r = await selectOffer(x.offer_id);
    setBusy(false);
    if (r.ok) onChanged();
    else setError(r.error || 'Không chọn được xe');
  };

  if (!accepted && pendingCount === 0) return <div className="text-slate-400">Chưa có xe nào nhận đơn.</div>;

  return (
    <div className="pt-1 space-y-2">
      {!accepted && (
        <button type="button" onClick={() => setOpen(!open)} className="font-bold text-blue-700 hover:underline">
          {pendingCount} xe muốn nhận · {open ? 'Ẩn' : 'Xem và chọn xe'}
        </button>
      )}
      {error && <div className="font-semibold text-rose-700">{error}</div>}
      {open && offers === null && <div className="text-slate-400">Đang tải...</div>}
      {open &&
        offers
          ?.filter((x) => (accepted ? x.status === 'SELECTED' : x.status === 'PENDING'))
          .map((x) => (
            <div key={x.offer_id} className={`rounded-lg border p-2.5 space-y-1.5 ${accepted ? 'border-emerald-300 bg-emerald-50/50' : 'border-slate-200 bg-slate-50'}`}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-extrabold text-slate-900">{x.carrier_name}</span>
                {x.company && <span className="text-slate-500">{x.company}</span>}
                <span className="ml-auto font-extrabold text-slate-900">{formatVND(x.price)}</span>
              </div>
              <div>
                {x.vehicle_info}
                {x.vehicle_year ? ` · Đời ${x.vehicle_year}` : ''}
                {x.vehicle_color ? ` · Màu ${x.vehicle_color}` : ''} · {x.service_area}
              </div>
              {x.note && <div className="text-slate-500">Lời nhắn: {x.note}</div>}
              {x.vehicle_images?.length > 0 && (
                <div className="flex gap-1.5">
                  {x.vehicle_images.map((src) => (
                    <a key={src} href={src} target="_blank" rel="noreferrer">
                      <img src={src} alt="Ảnh xe" className="w-16 h-16 rounded-md object-cover border border-slate-200" />
                    </a>
                  ))}
                </div>
              )}
              {accepted ? (
                <div className="font-bold text-emerald-700">Bạn đã chọn xe này.</div>
              ) : (
                <button type="button" disabled={busy} onClick={() => choose(x)} className="w-full py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold">
                  Chọn xe này
                </button>
              )}
            </div>
          ))}
    </div>
  );
};

const when = (iso: string) =>
  new Date(iso).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', hour12: false });

// Khu vực chủ hàng: nút đăng đơn mới và danh sách "Đơn của tôi"
export const ShipperOrders: React.FC<{ userId: string }> = ({ userId }) => {
  const confirm = useConfirm();
  const [orders, setOrders] = useState<FreightOrder[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const refresh = () => listMyOrders(userId).then(setOrders);
  // Tự làm mới mỗi phút để thấy xe mới muốn nhận đơn
  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 60_000);
    return () => clearInterval(t);
  }, [userId]);

  if (creating) {
    return (
      <FreightOrderForm
        onCancel={() => setCreating(false)}
        onCreated={(code) => {
          setCreating(false);
          setNotice(`Đã đăng đơn ${code}. Đơn đang chờ chủ xe nhận.`);
          refresh();
        }}
      />
    );
  }

  const cancel = async (o: FreightOrder) => {
    const ok = await confirm({ title: `Hủy đơn ${o.code}?`, message: 'Chủ xe sẽ không thấy đơn này nữa.', confirmLabel: 'Hủy đơn' });
    if (!ok) return;
    setBusyId(o.id);
    const r = await cancelOrder(o.id);
    setBusyId(null);
    if (r.ok) refresh();
    else setNotice(r.error || 'Không hủy được đơn');
  };

  return (
    <div className="space-y-4">
      {notice && (
        <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800 flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{notice}</span>
        </div>
      )}
      <button
        type="button"
        onClick={() => {
          setNotice(null);
          setCreating(true);
        }}
        className="w-full h-12 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-sm font-extrabold inline-flex items-center justify-center gap-2 transition"
      >
        <Plus className="w-4 h-4" /> Đăng đơn mới
      </button>

      <div className="space-y-2">
        <h3 className="text-sm font-extrabold text-slate-900">Đơn của tôi</h3>
        {orders === null && <p className="text-xs text-slate-500">Đang tải...</p>}
        {orders?.length === 0 && <p className="text-xs text-slate-500">Bạn chưa có đơn nào. Bấm "Đăng đơn mới" để bắt đầu.</p>}
        {orders?.map((o) => {
          const cat = CARGO_CATEGORIES.find((c) => c.key === o.cargo_category);
          const st = ORDER_STATUS[o.status];
          return (
            <div key={o.id} className="rounded-xl border border-slate-200 p-3 space-y-1 text-xs text-slate-600">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-extrabold text-sm text-slate-900">{o.code}</span>
                <span className={`px-2 py-0.5 rounded-full font-bold ${st.cls}`}>{st.label}</span>
                <span className="ml-auto font-extrabold text-slate-900">{formatVND(o.agreed_price ?? o.price)}</span>
              </div>
              <div>
                {cat?.emoji} {cat?.label} · {o.cargo_description}
              </div>
              <div>
                {o.pickup_area || o.pickup_address} → {o.dropoff_area || o.dropoff_address}
                {o.distance_km ? ` (~${Math.round(o.distance_km)} km)` : ''}
              </div>
              <div>Lấy hàng: {when(o.pickup_at)}</div>
              {(o.status === 'OPEN' || o.status === 'ACCEPTED') && (
                <OrderOffersPanel
                  order={o}
                  pendingCount={(o.order_offers || []).filter((x) => x.status === 'PENDING').length}
                  onChanged={refresh}
                />
              )}
              {o.status !== 'OPEN' && o.status !== 'CANCELLED' && (
                <TripPanel orderId={o.id} status={o.status} role="SHIPPER" onChanged={refresh} />
              )}
              {o.status === 'CANCELLED' && o.cancel_reason && (
                <div className="text-slate-500">
                  Hủy bởi {o.cancelled_by === 'CARRIER' ? 'chủ xe' : 'bạn'}: {o.cancel_reason}
                </div>
              )}
              {o.status === 'OPEN' && (
                <div className="pt-1 text-right">
                  <button
                    type="button"
                    disabled={busyId === o.id}
                    onClick={() => cancel(o)}
                    className="font-bold text-rose-600 hover:underline"
                  >
                    Hủy đơn
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
