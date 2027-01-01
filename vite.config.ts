import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { API_PORT, DEV_UI_PORT } from './src/shared/config.ts';

export default defineConfig({
  root: 'src/web',
  plugins: [react()],
  build: {
    outDir: '../../dist/web',
    emptyOutDir: true,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name(moduleId) {
                return /[\\/]node_modules[\\/]/.test(moduleId) ? 'react-vendor' : null;
              },
            },
          ],
        },
      },
    },
  },
  server: {
    host: '127.0.0.1',
    port: DEV_UI_PORT,
    strictPort: true,
    proxy: {
      '/api': `http://127.0.0.1:${API_PORT}`,
      '/mcp': `http://127.0.0.1:${API_PORT}`,
      '/uploads': `http://127.0.0.1:${API_PORT}`,
    },
  },
});
