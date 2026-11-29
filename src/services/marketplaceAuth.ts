import {
  api,
  authHeaders,
  getSupabaseCredentials,
  isSignedIn,
  rpc,
  signOutSupabase,
  storeAuth,
  uploadVehicleImage,
} from './supabaseClient';

// Tài khoản chủ hàng / chủ xe của sàn kết nối vận chuyển (trang /dang-ky). Tách khỏi đăng nhập nhân sự.
export const MARKETPLACE_PATH = '/dang-ky';

export type ProfileKind = 'SHIPPER' | 'CARRIER';
export type ProfileStatus = 'ACTIVE' | 'PENDING' | 'APPROVED' | 'REJECTED' | 'BLOCKED';

export interface Profile {
  user_id: string;
  kind: ProfileKind;
  full_name: string;
  phone: string;
  email: string;
  company: string;
  vehicle_info: string;
  service_area: string;
  vehicle_year: number | null;
  vehicle_color: string;
  vehicle_images: string[];
  telegram_chat_id: number | null;
  status: ProfileStatus;
  review_note: string;
  created_at: string;
}

export interface ProfileInput {
  kind: ProfileKind;
  fullName: string;
  phone: string;
  company?: string;
  vehicleInfo?: string;
  serviceArea?: string;
  vehicleYear?: number | null;
  vehicleColor?: string;
  vehicleImages?: string[];
}

export { isSignedIn, signOutSupabase };

// Chuyển sang Google để đăng nhập; xong Supabase đưa người dùng về lại trang này kèm token trên URL
export function startGoogleSignIn() {
  const { url } = getSupabaseCredentials();
  const back = encodeURIComponent(`${window.location.origin}${MARKETPLACE_PATH}`);
  window.location.href = `${url}/auth/v1/authorize?provider=google&redirect_to=${back}`;
}

// Gọi khi trang vừa mở: nếu vừa quay về từ Google thì lưu phiên và xóa token khỏi thanh địa chỉ
export function consumeOAuthRedirect(): { signedIn: boolean; error?: string } {
  const hash = window.location.hash.replace(/^#/, '');
  if (!hash) return { signedIn: false };
  const p = new URLSearchParams(hash);
  const clean = () => window.history.replaceState({}, '', window.location.pathname);
  if (p.get('error_description') || p.get('error')) {
    clean();
    return { signedIn: false, error: p.get('error_description') || 'Đăng nhập Google không thành công' };
  }
  if (p.get('access_token') && p.get('refresh_token')) {
    storeAuth({
      access_token: p.get('access_token'),
      refresh_token: p.get('refresh_token'),
      expires_at: Number(p.get('expires_at')) || undefined,
      expires_in: Number(p.get('expires_in')) || undefined,
    });
    clean();
    return { signedIn: true };
  }
  return { signedIn: false };
}

async function authCall(path: string, email: string, password: string) {
  const { url, anonKey } = getSupabaseCredentials();
  const res = await fetch(`${url}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: anonKey },
    body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
  });
  return { res, data: await res.json().catch(() => null) };
}

export async function signInWithEmail(email: string, password: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const { res, data } = await authCall('/auth/v1/token?grant_type=password', email, password);
    if (res.ok && data?.access_token) {
      storeAuth(data);
      return { ok: true };
    }
    const code = data?.error_code;
    return {
      ok: false,
      error:
        code === 'invalid_credentials'
          ? 'Sai email hoặc mật khẩu'
          : code === 'email_not_confirmed'
          ? 'Bạn chưa xác nhận email. Hãy mở thư xác nhận Supabase đã gửi.'
          : res.status === 429
          ? 'Thử sai quá nhiều lần, vui lòng đợi vài phút'
          : 'Không đăng nhập được',
    };
  } catch {
    return { ok: false, error: 'Lỗi kết nối' };
  }
}

// Đăng ký bằng email. Nếu Supabase bắt xác nhận email thì chưa có phiên: needConfirm = true
export async function signUpWithEmail(
  email: string,
  password: string
): Promise<{ ok: boolean; needConfirm?: boolean; error?: string }> {
  try {
    const { res, data } = await authCall('/auth/v1/signup', email, password);
    if (!res.ok) {
      return {
        ok: false,
        error:
          data?.error_code === 'weak_password'
            ? 'Mật khẩu quá yếu, cần ít nhất 8 ký tự'
            : data?.error_code === 'signup_disabled'
            ? 'Hệ thống đang tắt đăng ký tài khoản mới'
            : res.status === 429
            ? 'Thử quá nhiều lần, vui lòng đợi vài phút'
            : data?.msg || data?.message || 'Không đăng ký được',
      };
    }
    if (data?.access_token) {
      storeAuth(data);
      return { ok: true };
    }
    // Email đã có tài khoản thì Supabase trả user rỗng danh tính: vẫn báo như cần xác nhận để không lộ email nào đã đăng ký
    return { ok: true, needConfirm: true };
  } catch {
    return { ok: false, error: 'Lỗi kết nối' };
  }
}

export async function getMyProfile(): Promise<{ ok: boolean; profile: Profile | null; error?: string }> {
  try {
    const uid = await myUserId();
    if (!uid) return { ok: false, profile: null, error: 'AUTH_EXPIRED' };
    const res = await api(`/rest/v1/profiles?user_id=eq.${uid}&select=*`);
    if (!res.ok) return { ok: false, profile: null, error: 'Chưa đọc được hồ sơ. Đã chạy file marketplace_accounts.sql chưa?' };
    const rows: Profile[] = await res.json();
    return { ok: true, profile: rows[0] || null };
  } catch {
    return { ok: false, profile: null, error: 'AUTH_EXPIRED' };
  }
}

async function myUserId(): Promise<string | null> {
  try {
    const res = await api('/auth/v1/user');
    return res.ok ? (await res.json())?.id || null : null;
  } catch {
    return null;
  }
}

// Thông báo Telegram tùy chọn (api/marketplace-telegram.js). 'link' trả về đường dẫn mở bot.
export async function marketplaceTelegram(
  body: { action: 'link' } | { action: 'unlink' } | { action: 'offer'; orderId: string } | { action: 'selected'; offerId: string }
): Promise<{ ok: boolean; url?: string; error?: string }> {
  try {
    const res = await fetch('/api/marketplace-telegram', {
      method: 'POST',
      headers: { ...(await authHeaders()), 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => null);
    return res.ok ? { ok: true, url: data?.url } : { ok: false, error: data?.error || `Lỗi ${res.status}` };
  } catch {
    return { ok: false, error: 'Lỗi kết nối' };
  }
}

// Ảnh xe của chủ xe: kho `carrier-images`, thư mục riêng <user_id>/ (supabase/carrier_vehicle_details.sql)
export async function uploadCarrierImage(dataUrl: string): Promise<string> {
  const uid = await myUserId();
  if (!uid) throw new Error('Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại');
  return uploadVehicleImage(dataUrl, `${uid}/`, 'carrier-images');
}

export async function registerProfile(input: ProfileInput): Promise<{ ok: boolean; error?: string }> {
  const r = await rpc('register_profile', {
    p_kind: input.kind,
    p_full_name: input.fullName,
    p_phone: input.phone,
    p_company: input.company || '',
    p_vehicle_info: input.vehicleInfo || '',
    p_service_area: input.serviceArea || '',
    p_vehicle_year: input.vehicleYear ?? null,
    p_vehicle_color: input.vehicleColor || '',
    p_vehicle_images: input.vehicleImages || [],
  });
  // Báo nhóm điều hành Telegram; máy chủ tự đọc hồ sơ theo token, lỗi thì bỏ qua (không chặn đăng ký)
  if (r.ok) {
    authHeaders()
      .then((h) => fetch('/api/notify-registration', { method: 'POST', headers: h }))
      .catch(() => {});
  }
  return { ok: r.ok, error: r.error };
}

// ---- Dành cho admin ----

export async function listProfiles(): Promise<Profile[]> {
  try {
    const res = await api('/rest/v1/profiles?select=*&order=created_at.desc');
    return res.ok ? await res.json() : [];
  } catch {
    return [];
  }
}

export async function countPendingCarriers(): Promise<number> {
  try {
    const res = await api('/rest/v1/profiles?kind=eq.CARRIER&status=eq.PENDING&select=user_id');
    return res.ok ? (await res.json()).length : 0;
  } catch {
    return 0;
  }
}

// Khóa vĩnh viễn (kèm số điện thoại) hoặc mở khóa; xem supabase/profile_blocking.sql
export async function setBlocked(userId: string, blocked: boolean, note: string): Promise<{ ok: boolean; error?: string }> {
  const r = await rpc('admin_set_blocked', { p_user_id: userId, p_blocked: blocked, p_note: note });
  return { ok: r.ok, error: r.error };
}

export async function reviewCarrier(userId: string, approve: boolean, note: string): Promise<{ ok: boolean; error?: string }> {
  const r = await rpc('admin_review_carrier', { p_user_id: userId, p_approve: approve, p_note: note });
  return { ok: r.ok, error: r.error };
}
