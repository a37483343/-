import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/noto-sans-sc';
import App from './App';
import { AppErrorBoundary } from './app/AppErrorBoundary';
import './stores/canvasStoreProjection';
import './styles/index.css';
import { bootstrapAppTheme } from './theme/appTheme';

bootstrapAppTheme();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </StrictMode>,
);
