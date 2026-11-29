// Trang đăng ký / tài khoản chủ hàng và chủ xe: /dang-ky
export function isMarketplaceUrl(): boolean {
  return typeof window !== 'undefined' && window.location.pathname.toLowerCase().startsWith('/dang-ky');
}

// Đường dẫn trang quản trị: /admin, /quan-tri, /login (hoặc #admin, #quan-tri)
export function isAdminUrl(): boolean {
  if (typeof window === 'undefined') return false;
  const path = window.location.pathname.toLowerCase();
  const hash = window.location.hash.toLowerCase();
  return (
    path.startsWith('/admin') ||
    path.startsWith('/quan-tri') ||
    path.startsWith('/login') ||
    hash.includes('admin') ||
    hash.includes('quan-tri')
  );
}
