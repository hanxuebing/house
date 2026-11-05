import { defineConfig, type Plugin } from 'vite';
import vue from '@vitejs/plugin-vue';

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
  plugins: [vue(), gameReload()],
  base: '/',
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: {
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
