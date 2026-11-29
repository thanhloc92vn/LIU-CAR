import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Clock, LogOut, Package, Truck } from 'lucide-react';
import {
  consumeOAuthRedirect,
  getMyProfile,
  isSignedIn,
  Profile,
  ProfileKind,
  registerProfile,
  signInWithEmail,
  signOutSupabase,
  signUpWithEmail,
  startGoogleSignIn,
} from '../services/marketplaceAuth';

const inputCls =
  'w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-blue-600 focus:outline-none';

const Shell: React.FC<{ children: React.ReactNode; onSignOut?: () => void }> = ({ children, onSignOut }) => (
  <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
    <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-200 p-6 space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-extrabold text-slate-900">Kết nối vận chuyển</h1>
        {onSignOut && (
          <button type="button" onClick={onSignOut} className="inline-flex items-center gap-1 text-xs font-bold text-slate-500 hover:text-rose-600">
            <LogOut className="w-3.5 h-3.5" /> Đăng xuất
          </button>
        )}
      </div>
      {children}
      <div className="pt-3 border-t border-slate-200 text-center">
        <a href="/" className="text-xs font-bold text-slate-500 hover:text-blue-600">← Về trang đặt xe</a>
      </div>
    </div>
  </div>
);

const ErrorBox: React.FC<{ msg: string }> = ({ msg }) => (
  <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800 flex items-start gap-2">
    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
    <span>{msg}</span>
  </div>
);

// Trang /dang-ky: chủ hàng và chủ xe đăng nhập (Google hoặc email), khai hồ sơ; chủ xe chờ chủ hệ thống duyệt
export const MarketplaceAccountPage: React.FC = () => {
  const [signedIn, setSignedIn] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const logout = () => {
    signOutSupabase();
    setSignedIn(false);
    setProfile(null);
    setError(null);
  };

  const loadProfile = async () => {
    setLoading(true);
    const r = await getMyProfile();
    if (r.ok) {
      setProfile(r.profile);
      setError(null);
    } else if (r.error === 'AUTH_EXPIRED') logout();
    else setError(r.error || 'Không tải được hồ sơ');
    setLoading(false);
  };

  useEffect(() => {
    const back = consumeOAuthRedirect();
    if (back.error) setError(back.error);
    if (back.signedIn || isSignedIn()) {
      setSignedIn(true);
      loadProfile();
    } else setLoading(false);
  }, []);

  if (loading) {
    return (
      <Shell>
        <p className="text-sm text-slate-600 text-center py-6">Đang tải...</p>
      </Shell>
    );
  }

  if (!signedIn) {
    return (
      <Shell>
        <LoginForm
          initialError={error}
          onDone={() => {
            setSignedIn(true);
            loadProfile();
          }}
        />
      </Shell>
    );
  }

  if (error && !profile) {
    return (
      <Shell onSignOut={logout}>
        <ErrorBox msg={error} />
      </Shell>
    );
  }

  if (!profile || profile.status === 'REJECTED') {
    return (
      <Shell onSignOut={logout}>
        {profile?.status === 'REJECTED' && (
          <ErrorBox msg={`Hồ sơ chủ xe chưa được duyệt${profile.review_note ? `: ${profile.review_note}` : ''}. Bạn có thể chỉnh và gửi lại.`} />
        )}
        <ProfileForm resubmit={profile?.status === 'REJECTED'} onDone={loadProfile} />
      </Shell>
    );
  }

  return (
    <Shell onSignOut={logout}>
      <div className="space-y-3">
        <div className="text-sm text-slate-700">
          <div className="font-extrabold text-slate-900">{profile.full_name}</div>
          <div>{profile.phone} · {profile.email}</div>
          <div className="text-xs text-slate-500">
            {profile.kind === 'SHIPPER' ? 'Chủ hàng' : `Chủ xe · ${profile.vehicle_info} · ${profile.service_area}`}
          </div>
        </div>
        {profile.status === 'PENDING' ? (
          <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-900 flex items-start gap-2">
            <Clock className="w-4 h-4 shrink-0 mt-0.5" />
            <span>Hồ sơ chủ xe đang chờ duyệt. Chúng tôi sẽ liên hệ qua số điện thoại bạn đã khai.</span>
          </div>
        ) : (
          <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900 flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              {profile.kind === 'SHIPPER'
                ? 'Tài khoản chủ hàng đã sẵn sàng. Tính năng đăng đơn sẽ có ở bước tiếp theo.'
                : 'Hồ sơ chủ xe đã được duyệt. Tính năng nhận đơn sẽ có ở bước tiếp theo.'}
            </span>
          </div>
        )}
      </div>
    </Shell>
  );
};

const LoginForm: React.FC<{ initialError: string | null; onDone: () => void }> = ({ initialError, onDone }) => {
  const [mode, setMode] = useState<'IN' | 'UP'>('IN');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(initialError);
  const [info, setInfo] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setBusy(true);
    if (mode === 'IN') {
      const r = await signInWithEmail(email, password);
      setBusy(false);
      if (r.ok) onDone();
      else setError(r.error || 'Không đăng nhập được');
      return;
    }
    const r = await signUpWithEmail(email, password);
    setBusy(false);
    if (!r.ok) setError(r.error || 'Không đăng ký được');
    else if (r.needConfirm) setInfo('Đã gửi thư xác nhận. Hãy mở email, bấm xác nhận rồi quay lại đăng nhập.');
    else onDone();
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600">Đăng nhập để đăng đơn hàng (chủ hàng) hoặc nhận chuyến (chủ xe).</p>
      {error && <ErrorBox msg={error} />}
      {info && <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800">{info}</div>}
      <button
        type="button"
        onClick={startGoogleSignIn}
        className="w-full py-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-sm font-extrabold text-slate-800 transition"
      >
        Tiếp tục với Google
      </button>
      <div className="text-center text-xs text-slate-400">hoặc dùng email</div>
      <form onSubmit={submit} className="space-y-3">
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" autoComplete="email" className={inputCls} required />
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Mật khẩu (ít nhất 8 ký tự)"
          autoComplete={mode === 'IN' ? 'current-password' : 'new-password'}
          minLength={8}
          className={inputCls}
          required
        />
        <button type="submit" disabled={busy} className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-extrabold transition">
          {busy ? 'Đang xử lý...' : mode === 'IN' ? 'Đăng nhập' : 'Tạo tài khoản'}
        </button>
      </form>
      <button
        type="button"
        onClick={() => {
          setMode(mode === 'IN' ? 'UP' : 'IN');
          setError(null);
          setInfo(null);
        }}
        className="w-full text-xs font-bold text-slate-500 hover:text-blue-600"
      >
        {mode === 'IN' ? 'Chưa có tài khoản? Đăng ký bằng email' : 'Đã có tài khoản? Đăng nhập'}
      </button>
    </div>
  );
};

const ProfileForm: React.FC<{ resubmit: boolean; onDone: () => void }> = ({ resubmit, onDone }) => {
  const [kind, setKind] = useState<ProfileKind>('SHIPPER');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [company, setCompany] = useState('');
  const [vehicleInfo, setVehicleInfo] = useState('');
  const [serviceArea, setServiceArea] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Chủ xe bị từ chối chỉ gửi lại được với vai trò chủ xe
  const effectiveKind: ProfileKind = resubmit ? 'CARRIER' : kind;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const r = await registerProfile({ kind: effectiveKind, fullName, phone, company, vehicleInfo, serviceArea });
    setBusy(false);
    if (r.ok) onDone();
    else setError(r.error || 'Không lưu được hồ sơ');
  };

  const tab = (k: ProfileKind, label: string, Icon: typeof Package, activeCls: string) => (
    <button
      type="button"
      onClick={() => setKind(k)}
      className={`flex-1 py-2.5 rounded-xl border text-sm font-extrabold inline-flex items-center justify-center gap-1.5 transition ${
        effectiveKind === k ? activeCls : 'bg-white border-slate-300 text-slate-700'
      }`}
    >
      <Icon className="w-4 h-4" /> {label}
    </button>
  );

  return (
    <form onSubmit={submit} className="space-y-3">
      {!resubmit && (
        <>
          <p className="text-sm text-slate-600">Bạn tham gia với vai trò nào?</p>
          <div className="flex gap-2">
            {tab('SHIPPER', 'Chủ hàng', Package, 'bg-amber-500 border-amber-500 text-white')}
            {tab('CARRIER', 'Chủ xe', Truck, 'bg-blue-600 border-blue-600 text-white')}
          </div>
        </>
      )}
      {error && <ErrorBox msg={error} />}
      <input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Họ và tên *" className={inputCls} required />
      <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Số điện thoại *" inputMode="tel" className={inputCls} required />
      <input value={company} onChange={(e) => setCompany(e.target.value)} placeholder="Tên công ty / cửa hàng (nếu có)" className={inputCls} />
      {effectiveKind === 'CARRIER' && (
        <>
          <input value={vehicleInfo} onChange={(e) => setVehicleInfo(e.target.value)} placeholder="Loại xe, tải trọng, biển số *" className={inputCls} required />
          <input value={serviceArea} onChange={(e) => setServiceArea(e.target.value)} placeholder="Khu vực / tuyến hoạt động *" className={inputCls} required />
          <p className="text-xs text-slate-500">Hồ sơ chủ xe cần được duyệt trước khi nhận chuyến.</p>
        </>
      )}
      <p className="text-xs text-slate-500">Số điện thoại chỉ hiện cho bên kia sau khi hai bên xác nhận chuyến.</p>
      <button type="submit" disabled={busy} className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-extrabold transition">
        {busy ? 'Đang lưu...' : effectiveKind === 'CARRIER' ? 'Gửi hồ sơ chờ duyệt' : 'Hoàn tất đăng ký'}
      </button>
    </form>
  );
};
