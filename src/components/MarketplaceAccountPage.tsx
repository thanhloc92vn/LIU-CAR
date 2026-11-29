import React, { useEffect, useState } from 'react';
import { AlertCircle, Camera, CheckCircle2, Clock, LogOut, Package, Truck, X } from 'lucide-react';
import { fileToCompressedDataUrl, MAX_VEHICLE_IMAGES } from '../utils/image';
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
  uploadCarrierImage,
} from '../services/marketplaceAuth';
import { ShipperOrders } from './ShipperOrders';

const inputCls =
  'w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-blue-600 focus:outline-none';

// Logo chữ G nhiều màu của Google (dùng cho nút đăng nhập Google)
const GoogleG = () => (
  <svg viewBox="0 0 48 48" className="w-5 h-5" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </svg>
);

const BENEFITS: { title: string; Icon: typeof Package; items: string[] }[] = [
  {
    title: 'Cho chủ hàng',
    Icon: Package,
    items: [
      'Tự đặt giá cước, không bị ép giá',
      'Chỉ chủ xe đã duyệt hồ sơ mới được nhận đơn',
      'Số điện thoại chỉ hiện khi hai bên chốt chuyến',
    ],
  },
  {
    title: 'Cho chủ xe',
    Icon: Truck,
    items: [
      'Tìm hàng chiều về, bớt chạy xe rỗng',
      'Chọn đơn đúng tuyến, đúng ngày mình chạy',
      'Nhận đủ cước, nền tảng không thu phí',
    ],
  },
];

const STEPS = ['Đăng đơn', 'Chủ xe nhận', 'Xác nhận & liên hệ'];

const Shell: React.FC<{ children: React.ReactNode; onSignOut?: () => void }> = ({ children, onSignOut }) => {
  // Hotline lấy từ dữ liệu công ty công khai (cùng nguồn với trang chủ)
  const [hotline, setHotline] = useState('');
  useEffect(() => {
    fetch('/api/public-catalog')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setHotline(d?.tenant?.hotline || ''))
      .catch(() => {});
  }, []);

  return (
  <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50 to-emerald-50 flex items-center justify-center p-4 sm:p-6">
    <div className="w-full max-w-4xl bg-white rounded-3xl shadow-xl shadow-slate-300/40 border border-slate-200 overflow-hidden">
      <div className="flex h-1.5" aria-hidden="true">
        <span className="flex-1 bg-[#4285F4]" />
        <span className="flex-1 bg-[#EA4335]" />
        <span className="flex-1 bg-[#FBBC05]" />
        <span className="flex-1 bg-[#34A853]" />
      </div>
      <div className="grid md:grid-cols-2">
        <aside className="bg-gradient-to-br from-blue-600 to-indigo-700 text-white p-6 sm:p-8 flex flex-col gap-6">
          <a href="/" className="inline-flex items-center gap-2.5 self-start">
            <span className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center">
              <Truck className="w-5 h-5" />
            </span>
            <span className="font-extrabold tracking-tight">Thuê xe nhà</span>
          </a>
          <div className="space-y-2">
            <h1 className="text-2xl sm:text-3xl font-extrabold leading-tight">Gửi hàng nhanh. Xe về không rỗng.</h1>
            <p className="text-sm text-blue-100">
              Chủ hàng đăng đơn, chủ xe gần đó nhận chuyến. Không qua trung gian, miễn phí kết nối.
            </p>
          </div>
          <div className="hidden md:flex flex-col gap-4">
            {BENEFITS.map(({ title, Icon, items }) => (
              <div key={title} className="rounded-2xl bg-white/10 p-4 space-y-2">
                <div className="flex items-center gap-2 text-sm font-extrabold">
                  <Icon className="w-4 h-4" /> {title}
                </div>
                <ul className="space-y-1.5 text-sm text-blue-50">
                  {items.map((t) => (
                    <li key={t} className="flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-300" />
                      <span>{t}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <ol className="hidden md:flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs font-bold text-blue-50 whitespace-nowrap">
            {STEPS.map((s, i) => (
              <React.Fragment key={s}>
                {i > 0 && <span className="text-blue-300">→</span>}
                <li className="inline-flex items-center gap-1.5">
                  <span className="w-5 h-5 rounded-full bg-white text-blue-700 flex items-center justify-center text-[11px]">{i + 1}</span>
                  {s}
                </li>
              </React.Fragment>
            ))}
          </ol>
          <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-blue-100">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-400" /> Miễn phí kết nối
            </span>
            {hotline && (
              <a href={`tel:${hotline.replace(/\D/g, '')}`} className="font-bold text-white hover:underline">
                Hotline {hotline}
              </a>
            )}
          </div>
        </aside>
        <main className="p-6 sm:p-8 flex flex-col gap-5">
          {onSignOut && (
            <div className="flex justify-end -mb-2">
              <button type="button" onClick={onSignOut} className="inline-flex items-center gap-1 text-xs font-bold text-slate-500 hover:text-rose-600">
                <LogOut className="w-3.5 h-3.5" /> Đăng xuất
              </button>
            </div>
          )}
          {children}
          <div className="mt-auto pt-4 border-t border-slate-100 text-center">
            <a href="/" className="text-xs font-bold text-slate-500 hover:text-blue-600">← Về trang đặt xe</a>
          </div>
        </main>
      </div>
    </div>
  </div>
  );
};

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

  if (profile?.status === 'BLOCKED') {
    return (
      <Shell onSignOut={logout}>
        <ErrorBox
          msg={`Tài khoản đã bị khóa${profile.review_note ? `: ${profile.review_note}` : ''}. Vui lòng liên hệ hotline nếu bạn cho rằng đây là nhầm lẫn.`}
        />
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
            {profile.kind === 'SHIPPER'
              ? 'Chủ hàng'
              : `Chủ xe · ${profile.vehicle_info}${profile.vehicle_year ? ` · đời ${profile.vehicle_year}` : ''}${
                  profile.vehicle_color ? ` · màu ${profile.vehicle_color}` : ''
                } · ${profile.service_area}`}
          </div>
        </div>
        {profile.kind === 'SHIPPER' ? (
          <ShipperOrders userId={profile.user_id} />
        ) : profile.status === 'PENDING' ? (
          <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-900 flex items-start gap-2">
            <Clock className="w-4 h-4 shrink-0 mt-0.5" />
            <span>Hồ sơ chủ xe đang chờ duyệt. Chúng tôi sẽ liên hệ qua số điện thoại bạn đã khai.</span>
          </div>
        ) : (
          <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900 flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>Hồ sơ chủ xe đã được duyệt. Tính năng nhận đơn sẽ có ở bước tiếp theo.</span>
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
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-extrabold text-slate-900">{mode === 'IN' ? 'Chào mừng bạn' : 'Tạo tài khoản mới'}</h2>
        <p className="text-sm text-slate-500">Đăng nhập để đăng đơn hàng (chủ hàng) hoặc nhận chuyến (chủ xe).</p>
      </div>
      {error && <ErrorBox msg={error} />}
      {info && <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800">{info}</div>}
      <button
        type="button"
        onClick={startGoogleSignIn}
        className="w-full h-12 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 hover:shadow-sm inline-flex items-center justify-center gap-3 text-sm font-semibold text-slate-700 transition"
      >
        <GoogleG />
        Tiếp tục với Google
      </button>
      <div className="flex items-center gap-3 text-xs text-slate-400">
        <span className="h-px flex-1 bg-slate-200" />
        hoặc dùng email
        <span className="h-px flex-1 bg-slate-200" />
      </div>
      <form onSubmit={submit} className="space-y-3">
        <label className="block">
          <span className="block text-xs font-bold text-slate-700 mb-1">Email</span>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="ban@email.com" autoComplete="email" className={inputCls} required />
        </label>
        <label className="block">
          <span className="block text-xs font-bold text-slate-700 mb-1">Mật khẩu</span>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Ít nhất 8 ký tự"
            autoComplete={mode === 'IN' ? 'current-password' : 'new-password'}
            minLength={8}
            className={inputCls}
            required
          />
        </label>
        <button type="submit" disabled={busy} className="w-full h-12 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-extrabold transition">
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
      <p className="text-xs text-slate-400 text-center">
        Bằng việc tiếp tục, bạn đồng ý với{' '}
        <a href="/dieu-khoan" target="_blank" rel="noopener" className="underline hover:text-blue-600">
          Điều khoản sử dụng
        </a>
        .
      </p>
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
  const [vehicleYear, setVehicleYear] = useState('');
  const [vehicleColor, setVehicleColor] = useState('');
  const [images, setImages] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Chủ xe bị từ chối chỉ gửi lại được với vai trò chủ xe
  const effectiveKind: ProfileKind = resubmit ? 'CARRIER' : kind;
  const carrier = effectiveKind === 'CARRIER';

  const addImages = async (files: FileList | null) => {
    if (!files?.length) return;
    setError(null);
    const room = MAX_VEHICLE_IMAGES - images.length;
    setUploading(true);
    const added: string[] = [];
    for (const f of Array.from(files).slice(0, room)) {
      try {
        added.push(await uploadCarrierImage(await fileToCompressedDataUrl(f)));
      } catch (err: any) {
        setError(err.message);
      }
    }
    setUploading(false);
    setImages((prev) => [...prev, ...added]);
    if (files.length > room) setError(`Chỉ được tối đa ${MAX_VEHICLE_IMAGES} ảnh`);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (carrier && images.length === 0) return setError('Vui lòng tải lên ít nhất 1 ảnh xe');
    setBusy(true);
    const r = await registerProfile({
      kind: effectiveKind,
      fullName,
      phone,
      company,
      vehicleInfo,
      serviceArea,
      vehicleYear: Number(vehicleYear) || null,
      vehicleColor,
      vehicleImages: images,
    });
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
          <div className="grid grid-cols-2 gap-2">
            <input
              value={vehicleYear}
              onChange={(e) => setVehicleYear(e.target.value.replace(/\D/g, '').slice(0, 4))}
              placeholder="Đời xe (năm) *"
              inputMode="numeric"
              className={inputCls}
              required
            />
            <input value={vehicleColor} onChange={(e) => setVehicleColor(e.target.value)} placeholder="Màu xe *" className={inputCls} required />
          </div>
          <input value={serviceArea} onChange={(e) => setServiceArea(e.target.value)} placeholder="Khu vực / tuyến hoạt động *" className={inputCls} required />
          <div className="space-y-2">
            <div className="text-xs font-bold text-slate-700">
              Ảnh xe * ({images.length}/{MAX_VEHICLE_IMAGES}) — nên có 1 ảnh thấy rõ biển số
            </div>
            <p className="text-[11px] text-slate-500">Tối đa {MAX_VEHICLE_IMAGES} ảnh. Ảnh tự nén nhỏ (dưới 2MB) trước khi tải lên.</p>
            <div className="flex flex-wrap gap-2">
              {images.map((src) => (
                <div key={src} className="relative w-20 h-20 rounded-xl overflow-hidden border border-slate-200">
                  <img src={src} alt="Ảnh xe" className="w-full h-full object-cover" />
                  <button
                    type="button"
                    onClick={() => setImages((prev) => prev.filter((x) => x !== src))}
                    className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/60 text-white flex items-center justify-center"
                    aria-label="Bỏ ảnh"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
              {images.length < MAX_VEHICLE_IMAGES && (
                <label className="w-20 h-20 rounded-xl border-2 border-dashed border-slate-300 hover:border-blue-500 text-slate-500 flex flex-col items-center justify-center gap-1 text-[11px] font-bold cursor-pointer">
                  <Camera className="w-5 h-5" />
                  {uploading ? 'Đang tải...' : 'Thêm ảnh'}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    multiple
                    disabled={uploading}
                    onChange={(e) => {
                      addImages(e.target.files);
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                </label>
              )}
            </div>
          </div>
          <p className="text-xs text-slate-500">Hồ sơ chủ xe cần được duyệt trước khi nhận chuyến.</p>
        </>
      )}
      <p className="text-xs text-slate-500">Số điện thoại chỉ hiện cho bên kia sau khi hai bên xác nhận chuyến.</p>
      <button type="submit" disabled={busy || uploading} className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-extrabold transition">
        {busy ? 'Đang lưu...' : carrier ? 'Gửi hồ sơ chờ duyệt' : 'Hoàn tất đăng ký'}
      </button>
    </form>
  );
};
