import React, { useEffect, useState } from 'react';
import { MapPin, Phone } from 'lucide-react';
import { useConfirm } from './ConfirmDialog';
import {
  cancelTrip,
  carrierRespond,
  directionsUrl,
  getTripContact,
  OrderStatus,
  TripContact,
  tripProgress,
} from '../services/freightOrders';

const OPEN_CONTACT: OrderStatus[] = ['CONFIRMED', 'IN_PROGRESS', 'COMPLETED'];
const btn = 'flex-1 py-2 rounded-lg font-bold text-xs transition';

// Khối chuyến đi sau khi chủ hàng chọn xe: chủ xe xác nhận / từ chối; khi đã chốt hiện liên hệ bên kia,
// nút tiến độ (đã lấy hàng, đã giao xong) và hủy chuyến có lý do.
export const TripPanel: React.FC<{
  orderId: string;
  status: OrderStatus;
  role: 'SHIPPER' | 'CARRIER';
  onChanged: () => void;
}> = ({ orderId, status, role, onChanged }) => {
  const confirm = useConfirm();
  const [contact, setContact] = useState<TripContact | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (!OPEN_CONTACT.includes(status)) return setContact(null);
    getTripContact(orderId).then((r) => (r.ok && r.data ? setContact(r.data) : setError(r.error || null)));
  }, [orderId, status]);

  const run = async (fn: () => Promise<{ ok: boolean; error?: string }>) => {
    setBusy(true);
    setError(null);
    const r = await fn();
    setBusy(false);
    if (r.ok) {
      setCancelling(false);
      onChanged();
    } else setError(r.error || 'Không thực hiện được');
  };

  const respond = async (accept: boolean) => {
    const ok = await confirm(
      accept
        ? { title: 'Xác nhận chạy chuyến này?', message: 'Hai bên sẽ thấy số điện thoại và địa chỉ đầy đủ của nhau.', confirmLabel: 'Xác nhận' }
        : { title: 'Từ chối chuyến này?', message: 'Đơn sẽ mở lại để chủ hàng chọn xe khác.', confirmLabel: 'Từ chối' }
    );
    if (ok) run(() => carrierRespond(orderId, accept));
  };

  const progress = async (next: 'IN_PROGRESS' | 'COMPLETED') => {
    const ok = await confirm(
      next === 'IN_PROGRESS'
        ? { title: 'Đã lấy hàng?', message: 'Chủ hàng sẽ thấy chuyến đang chở.', confirmLabel: 'Đã lấy hàng' }
        : { title: 'Đã giao xong?', message: 'Chuyến sẽ chuyển sang Hoàn thành.', confirmLabel: 'Hoàn thành' }
    );
    if (ok) run(() => tripProgress(orderId, next));
  };

  const canCancel = status === 'CONFIRMED' || (status === 'ACCEPTED' && role === 'SHIPPER');

  return (
    <div className="space-y-2 pt-1">
      {/* Chủ xe được chọn: xác nhận hoặc từ chối */}
      {role === 'CARRIER' && status === 'ACCEPTED' && (
        <div className="space-y-2">
          <div className="font-bold text-emerald-700">Chủ hàng đã chọn xe của bạn. Xác nhận để chốt chuyến.</div>
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={() => respond(true)} className={`${btn} bg-emerald-600 hover:bg-emerald-700 text-white`}>
              Xác nhận chạy
            </button>
            <button type="button" disabled={busy} onClick={() => respond(false)} className={`${btn} bg-slate-100 hover:bg-slate-200 text-slate-700`}>
              Từ chối
            </button>
          </div>
        </div>
      )}
      {role === 'SHIPPER' && status === 'ACCEPTED' && (
        <div className="font-semibold text-blue-700">Đang chờ chủ xe xác nhận. Số điện thoại hai bên sẽ hiện khi chủ xe xác nhận.</div>
      )}

      {/* Đã chốt: liên hệ bên kia */}
      {contact && (
        <div className="rounded-lg border border-indigo-200 bg-indigo-50/60 p-2.5 space-y-1.5 text-slate-700">
          <div className="font-extrabold text-slate-900">
            {contact.role === 'CARRIER' ? 'Chủ hàng' : 'Chủ xe'}: {contact.name}
            {contact.company ? ` · ${contact.company}` : ''}
          </div>
          {contact.vehicle_info && (
            <div>
              {contact.vehicle_info}
              {contact.vehicle_year ? ` · Đời ${contact.vehicle_year}` : ''}
              {contact.vehicle_color ? ` · Màu ${contact.vehicle_color}` : ''}
            </div>
          )}
          <a href={`tel:${contact.phone.replace(/[^\d+]/g, '')}`} className="flex items-center justify-center gap-1.5 w-full py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold">
            <Phone className="w-3.5 h-3.5" /> Gọi {contact.phone}
          </a>
          {contact.pickup_address && (
            <AddressRow label="Lấy hàng" address={contact.pickup_address} lat={contact.pickup_lat} lng={contact.pickup_lng} />
          )}
          {contact.dropoff_address && <AddressRow label="Giao hàng" address={contact.dropoff_address} />}
        </div>
      )}

      {/* Tiến độ */}
      {role === 'CARRIER' && status === 'CONFIRMED' && (
        <button type="button" disabled={busy} onClick={() => progress('IN_PROGRESS')} className={`${btn} w-full bg-sky-600 hover:bg-sky-700 text-white`}>
          Đã lấy hàng
        </button>
      )}
      {status === 'IN_PROGRESS' && (
        <button type="button" disabled={busy} onClick={() => progress('COMPLETED')} className={`${btn} w-full bg-emerald-600 hover:bg-emerald-700 text-white`}>
          {role === 'CARRIER' ? 'Đã giao xong' : 'Đã nhận hàng'}
        </button>
      )}
      {status === 'COMPLETED' && <div className="font-bold text-emerald-700">Chuyến đã hoàn thành.</div>}

      {/* Hủy có lý do */}
      {canCancel &&
        (cancelling ? (
          <div className="space-y-2">
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Lý do hủy (bắt buộc), bên kia sẽ thấy"
              className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5"
            />
            <div className="flex gap-2">
              <button
                type="button"
                disabled={busy || reason.trim().length < 3}
                onClick={() => run(() => cancelTrip(orderId, reason))}
                className={`${btn} bg-rose-600 hover:bg-rose-700 text-white`}
              >
                Hủy chuyến
              </button>
              <button type="button" onClick={() => setCancelling(false)} className={`${btn} bg-slate-100 text-slate-700`}>
                Thôi
              </button>
            </div>
          </div>
        ) : (
          <div className="text-right">
            <button type="button" onClick={() => setCancelling(true)} className="font-bold text-rose-600 hover:underline">
              Hủy chuyến
            </button>
          </div>
        ))}

      {error && <div className="font-semibold text-rose-700">{error}</div>}
    </div>
  );
};

const AddressRow: React.FC<{ label: string; address: string; lat?: number | null; lng?: number | null }> = ({
  label,
  address,
  lat,
  lng,
}) => (
  <div className="flex items-start gap-2">
    <MapPin className="w-3.5 h-3.5 text-indigo-600 shrink-0 mt-0.5" />
    <span className="flex-1">
      <b>{label}:</b> {address}
    </span>
    <a href={directionsUrl(address, lat, lng)} target="_blank" rel="noreferrer" className="shrink-0 font-bold text-indigo-700 hover:underline">
      Chỉ đường
    </a>
  </div>
);
