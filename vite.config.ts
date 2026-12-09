import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {viteSingleFile} from 'vite-plugin-singlefile';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        // Vite 8 (Rolldown) appends a 32-char hex hash to __VITE_PRELOAD__ markers
        // (e.g. __VITE_PRELOAD__4cb86a...). Older vite-plugin-singlefile replaces only
        // the "__VITE_PRELOAD__" prefix with "void 0", producing invalid JS like
        // "void 04cb86a..." (Uncaught SyntaxError: Invalid or unexpected token).
        // Strip the full hashed marker before singlefile inlines the bundle.
        name: 'fix-vite8-singlefile-preload',
        apply: 'build',
        enforce: 'post',
        generateBundle(_, bundle) {
          for (const chunk of Object.values(bundle)) {
            if (chunk.type === 'chunk' && typeof chunk.code === 'string') {
              chunk.code = chunk.code.replace(
                /["'`]?__VITE_PRELOAD__[0-9a-f]*["'`]?/gi,
                'void 0',
              );
            }
          }
        },
      },
      viteSingleFile({
        removeViteModuleLoader: true,
      }),
      {
        name: 'emit-pdf-toolkit-html',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const indexHtml = path.resolve(distDir, 'index.html');
          if (fs.existsSync(indexHtml)) {
            const toolkitDest = path.resolve(distDir, 'pdf-toolkit.html');
            fs.copyFileSync(indexHtml, toolkitDest);
            // Also copy to /mnt/user-data/outputs if accessible
            try {
              const outDir = '/mnt/user-data/outputs';
              fs.mkdirSync(outDir, {recursive: true});
              fs.copyFileSync(indexHtml, path.join(outDir, 'pdf-toolkit.html'));
            } catch {
              // Ignore if outside writable sandbox
            }
          }
        },
      },
    ],
    build: {
      target: 'es2022',
      modulePreload: false,
      assetsInlineLimit: 100_000_000,
      cssCodeSplit: false,
      chunkSizeWarningLimit: 5000,
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
