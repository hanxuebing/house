import { defineConfig, type Plugin } from 'vite';
import vue from '@vitejs/plugin-vue';
import tailwindcss from '@tailwindcss/vite';
import { assetCacheBuild } from './scripts/asset-cache-build.ts';

// The original simulation installs global callbacks once per document. Reload on
// integration edits instead of creating another simulation through component HMR.
function gameReload(): Plugin {
  return {
    name: 'survival-page-lifetime',
    handleHotUpdate(context) {
      if (/[/\\](src|public[/\\]survival)[/\\]/.test(context.file)) {
        context.server.ws.send({ type: 'full-reload' });
        return [];
      }
    }
  };
}

export default defineConfig({
  plugins: [vue(), tailwindcss(), gameReload(), assetCacheBuild()],
  base: '/',
  optimizeDeps: { exclude: ['@district17/survival-engine'] },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: {
      ...(process.env.DISTRICT17_ADMIN === '1' ? Object.fromEntries(
        ['/admin', '/api/content', '/api/player-entry'].map(path => [path, 'http://127.0.0.1:4180'])
      ) : {}),
      '/api': {
        target: 'http://127.0.0.1:4178',
        // Preserve the browser Host + Origin pair checked by the API.
        changeOrigin: false
      }
    }
  },
  build: {
    target: 'es2022',
    outDir: 'dist',
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/phaser/')) return 'phaser';
          if (id.includes('/@vue/') || id.includes('/vue/')) return 'vue';
        }
      }
    }
  }
});
