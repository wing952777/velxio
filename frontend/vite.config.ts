import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { aiPlugin, agentBridgePlugin } from './server/aiBridgePlugin.mjs';

const proOverlayPath = path.resolve(__dirname, 'src/__pro_stub__');

function normalizeBase(raw?: string): string {
  const trimmed = (raw || '/').trim();
  const withLeading = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
}

export default defineConfig(() => {
  const base = normalizeBase(process.env.VITE_BASE_URL || '/');
  const outDir = (process.env.VITE_OUT_DIR || 'dist').trim();
  const port = Number(process.env.VITE_PORT || 5174);

  return {
    base,
    plugins: [react(), aiPlugin({ base }), agentBridgePlugin({ base })],
    define: {
      __EXAMPLE_THUMBS_VERSION__: JSON.stringify('yy-1'),
    },
    resolve: {
      alias: {
        '@pro': proOverlayPath,
        '@velxio': path.resolve(__dirname, 'src'),
      },
    },
    server: {
      host: '127.0.0.1',
      port,
      strictPort: true,
      proxy: {
        '/api': {
          target: 'http://127.0.0.1:8001',
          changeOrigin: true,
        },
      },
    },
    preview: {
      host: '127.0.0.1',
      port,
      strictPort: true,
    },
    assetsInclude: ['**/*.wasm'],
    optimizeDeps: {
      include: ['avr8js', 'rp2040js', '@wokwi/elements', 'littlefs'],
    },
    build: {
      outDir,
      emptyOutDir: true,
      manifest: false,
      rollupOptions: {
        output: {
          manualChunks: {
            'spice-wasm': [
              './src/simulation/spice/adapters/NgSpiceWorkerAdapter.ts',
              './src/simulation/spice/wasm/NgSpiceInteractive.ts',
            ],
            'mcu-emulators': ['avr8js', 'rp2040js'],
            'wokwi-elements': ['@wokwi/elements'],
            'three-bench': ['three'],
            'react-vendor': ['react', 'react-dom', 'react-router-dom'],
          },
        },
      },
      chunkSizeWarningLimit: 8000,
    },
  };
});
