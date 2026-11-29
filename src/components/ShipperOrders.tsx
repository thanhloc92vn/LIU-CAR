import React, { useEffect, useState } from 'react';
import { CheckCircle2, Plus } from 'lucide-react';
import { FreightOrderForm } from './FreightOrderForm';
import { useConfirm } from './ConfirmDialog';
import { formatVND } from '../utils/calculations';
import { cancelOrder, CARGO_CATEGORIES, FreightOrder, listMyOrders, ORDER_STATUS } from '../services/freightOrders';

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
  useEffect(() => {
    refresh();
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
                <span className="ml-auto font-extrabold text-slate-900">{formatVND(o.price)}</span>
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
