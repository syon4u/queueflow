import React from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ErrorBoundary } from './components/ErrorBoundary';

// A full-document demo link starts a fresh JS context. Loading the portal
// here would also start Supabase's session recovery and token refresh.
const Demo = React.lazy(() => import('./pages/DemoPage'));
const App = React.lazy(() => import('./App'));

export default function AppRouter() {
  const { t } = useTranslation();
  return (
    // Keep the trailing slash for document links to a static subdirectory.
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <ErrorBoundary>
        <React.Suspense fallback={<div role="status" className="p-8 text-center">{t('common.loading')}</div>}>
          <Routes>
            <Route path="/demo" element={<Demo />} />
            <Route path="*" element={<App />} />
          </Routes>
        </React.Suspense>
      </ErrorBoundary>
    </BrowserRouter>
  );
}
