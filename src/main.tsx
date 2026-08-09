import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/noto-sans-sc';
import App from './App';
import './stores/canvasStoreProjection';
import './styles/index.css';
import { bootstrapAppTheme } from './theme/appTheme';

bootstrapAppTheme();

const LazyBusinessAuthProvider = lazy(async () => {
  const module = await import('./features/business/BusinessAuthContext');
  return { default: module.BusinessAuthProvider };
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Suspense fallback={<main className="business-loading" aria-busy="true" />}>
      <LazyBusinessAuthProvider>
        <App />
      </LazyBusinessAuthProvider>
    </Suspense>
  </StrictMode>,
);
