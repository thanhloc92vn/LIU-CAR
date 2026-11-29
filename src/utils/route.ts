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
