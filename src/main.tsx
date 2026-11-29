import React, { lazy, Suspense } from 'react';
import ReactDOM from 'react-dom/client';
import { Analytics } from '@vercel/analytics/react';
import { ConfirmProvider } from './components/ConfirmDialog';
import { isAdminUrl, isMarketplaceUrl } from './utils/route';
import './index.css';

// Tách gói: khách vào trang công khai chỉ tải code trang đặt xe, không tải phần quản trị (và ngược lại)
const App = lazy(() => import('./App'));
const PublicCustomerBookingPortal = lazy(() =>
  import('./components/PublicCustomerBookingPortal').then((m) => ({ default: m.PublicCustomerBookingPortal }))
);
const TermsPage = lazy(() => import('./components/TermsPage').then((m) => ({ default: m.TermsPage })));
const MarketplaceAccountPage = lazy(() =>
  import('./components/MarketplaceAccountPage').then((m) => ({ default: m.MarketplaceAccountPage }))
);

const Root = () => {
  if (isAdminUrl()) return <App />;
  if (window.location.pathname.toLowerCase().startsWith('/dieu-khoan')) return <TermsPage />;
  if (isMarketplaceUrl()) return <MarketplaceAccountPage />;
  return <PublicCustomerBookingPortal />;
};

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ConfirmProvider>
      <Suspense fallback={<div className="min-h-screen bg-slate-50" />}>
        <Root />
      </Suspense>
    </ConfirmProvider>
    <Analytics />
  </React.StrictMode>
);
