import React, { useEffect, useState } from 'react';
import { Check, Lock, LockOpen, Package, Truck, X } from 'lucide-react';
import { listProfiles, Profile, ProfileKind, reviewCarrier, setBlocked } from '../services/marketplaceAuth';
import { useConfirm } from './ConfirmDialog';

const STATUS_LABEL: Record<string, string> = {
  ACTIVE: 'Đang hoạt động',
  PENDING: 'Chờ duyệt',
  APPROVED: 'Đã duyệt',
  REJECTED: 'Từ chối',
  BLOCKED: 'Đã khóa',
};

// Chủ hệ thống xem chủ hàng / chủ xe đăng ký từ trang /dang-ky và duyệt hồ sơ chủ xe
export const CarrierApprovals: React.FC<{ showToast: (msg: string) => void; onChanged?: () => void }> = ({
  showToast,
  onChanged,
}) => {
  const confirm = useConfirm();
  const [rows, setRows] = useState<Profile[]>([]);
  const [tab, setTab] = useState<ProfileKind>('CARRIER');
  const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState<Record<string, string>>({});

  const refresh = () => listProfiles().then(setRows);
  useEffect(() => {
    refresh();
  }, []);

  const review = async (p: Profile, approve: boolean) => {
    setBusy(true);
    const r = await reviewCarrier(p.user_id, approve, notes[p.user_id] || '');
    setBusy(false);
    showToast(r.ok ? `${approve ? 'Đã duyệt' : 'Đã từ chối'} chủ xe ${p.full_name}` : r.error || 'Không lưu được');
    if (r.ok) {
      refresh();
      onChanged?.();
    }
  };

  const block = async (p: Profile, blocked: boolean) => {
    const ok = await confirm(
      blocked
        ? {
            title: `Khóa ${p.full_name}?`,
            message: `Người này không gửi lại hồ sơ được, đơn đang mở bị hủy, và số ${p.phone} không đăng ký lại được bằng tài khoản khác.`,
            confirmLabel: 'Khóa vĩnh viễn',
          }
        : {
            title: `Mở khóa ${p.full_name}?`,
            message: p.kind === 'CARRIER' ? 'Hồ sơ chủ xe sẽ quay về "Chờ duyệt".' : 'Chủ hàng sẽ đăng đơn lại được.',
            confirmLabel: 'Mở khóa',
          }
    );
    if (!ok) return;
    setBusy(true);
    const r = await setBlocked(p.user_id, blocked, notes[p.user_id] || '');
    setBusy(false);
    showToast(r.ok ? `${blocked ? 'Đã khóa' : 'Đã mở khóa'} ${p.full_name}` : r.error || 'Không lưu được');
    if (r.ok) {
      refresh();
      onChanged?.();
    }
  };

  const shippers = rows.filter((r) => r.kind === 'SHIPPER');
  const carriers = rows.filter((r) => r.kind === 'CARRIER');
  const pending = carriers.filter((r) => r.status === 'PENDING').length;
  const shown = tab === 'SHIPPER' ? shippers : carriers;

  const tabBtn = (k: ProfileKind, label: string, Icon: typeof Truck) => (
    <button
      type="button"
      onClick={() => setTab(k)}
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full font-bold transition ${
        tab === k ? 'bg-amber-500 text-white' : 'bg-white text-amber-900 border border-amber-200 hover:bg-amber-100'
      }`}
    >
      <Icon className="w-3.5 h-3.5" /> {label}
    </button>
  );

  return (
    <div className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
      <div>
        <h4 className="text-sm font-bold text-amber-900 flex items-center gap-2">
          <Package className="w-4 h-4 text-amber-600" />
          Thành viên đăng ký
        </h4>
        <p className="text-amber-800/80">Chủ hàng và chủ xe tự đăng ký ở trang /dang-ky. Không vào được trang quản trị.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {tabBtn('CARRIER', `Chủ xe (${carriers.length}${pending ? `, ${pending} chờ duyệt` : ''})`, Truck)}
        {tabBtn('SHIPPER', `Chủ hàng (${shippers.length})`, Package)}
      </div>
      {shown.length === 0 && <p className="text-slate-500">Chưa có ai đăng ký.</p>}
      {shown.map((p) => (
        <div key={p.user_id} className="p-3.5 rounded-xl border border-amber-100 bg-white space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-extrabold text-sm text-slate-900">{p.full_name}</span>
            <span
              className={`px-2 py-0.5 rounded font-bold text-xs ${
                p.status === 'BLOCKED' ? 'bg-slate-900 text-white' : 'bg-blue-100 text-blue-800'
              }`}
            >
              {STATUS_LABEL[p.status] || p.status}
            </span>
            <span className="text-slate-400">{new Date(p.created_at).toLocaleDateString('vi-VN')}</span>
          </div>
          <div className="text-slate-600">
            {p.phone} · {p.email}
            {p.company ? ` · ${p.company}` : ''}
          </div>
          {p.kind === 'CARRIER' && (
            <>
              <div className="text-slate-600">
                Xe: {p.vehicle_info}
                {p.vehicle_year ? ` · Đời ${p.vehicle_year}` : ''}
                {p.vehicle_color ? ` · Màu ${p.vehicle_color}` : ''} · Khu vực: {p.service_area}
              </div>
              {p.vehicle_images?.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {p.vehicle_images.map((src) => (
                    <a key={src} href={src} target="_blank" rel="noreferrer" title="Mở ảnh lớn">
                      <img src={src} alt="Ảnh xe" className="w-24 h-24 rounded-lg object-cover border border-amber-100 hover:opacity-90" />
                    </a>
                  ))}
                </div>
              ) : (
                <div className="text-slate-400">Chưa có ảnh xe (hồ sơ đăng ký trước khi có mục ảnh)</div>
              )}
            </>
          )}
          {p.review_note && <div className="text-slate-500">Ghi chú: {p.review_note}</div>}
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={notes[p.user_id] || ''}
              onChange={(e) => setNotes({ ...notes, [p.user_id]: e.target.value })}
              placeholder={p.kind === 'CARRIER' ? 'Ghi chú (hiện cho người dùng nếu từ chối / khóa)' : 'Lý do (nếu khóa)'}
              className="flex-1 min-w-[10rem] rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
            />
            {p.kind === 'CARRIER' && p.status !== 'BLOCKED' && p.status !== 'APPROVED' && (
              <button type="button" disabled={busy} onClick={() => review(p, true)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold">
                <Check className="w-3.5 h-3.5" /> Duyệt
              </button>
            )}
            {p.kind === 'CARRIER' && p.status !== 'BLOCKED' && p.status !== 'REJECTED' && (
              <button type="button" disabled={busy} onClick={() => review(p, false)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-100 hover:bg-rose-200 text-rose-700 font-bold">
                <X className="w-3.5 h-3.5" /> {p.status === 'APPROVED' ? 'Thu hồi' : 'Từ chối'}
              </button>
            )}
            {p.status === 'BLOCKED' ? (
              <button type="button" disabled={busy} onClick={() => block(p, false)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold">
                <LockOpen className="w-3.5 h-3.5" /> Mở khóa
              </button>
            ) : (
              <button type="button" disabled={busy} onClick={() => block(p, true)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-black text-white font-bold">
                <Lock className="w-3.5 h-3.5" /> Khóa
              </button>
            )}
          </div>
        </div>
      ))}
    </div>
  );
};
