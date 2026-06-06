import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/__gemini': {
        target: 'https://generativelanguage.googleapis.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/__gemini/, ''),
      },
      '/__geeknow': {
        target: 'https://www.geeknow.top',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/__geeknow/, ''),
      },
    },
  },
});
