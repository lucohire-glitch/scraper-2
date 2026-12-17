import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { defineConfig, type Plugin } from 'vite';

function deferMainStylesheet(): Plugin {
  return {
    name: 'defer-main-stylesheet',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace(
        /<link\b[^>]*rel=["']stylesheet["'][^>]*href=["'](\/assets\/[^"']+\.css)["'][^>]*>/gi,
        (_m, href) =>
          `<link rel="preload" as="style" crossorigin href="${href}" />\n    <link id="luco-main-css" rel="stylesheet" crossorigin href="${href}" media="print" />\n    <noscript><link rel="stylesheet" crossorigin href="${href}" /></noscript>`
      );
    },
  };
}

function precompressGzip(): Plugin {
  return {
    name: 'precompress-gzip',
    apply: 'build',
    closeBundle() {
      const distDir = path.resolve(import.meta.dirname || process.cwd(), 'dist');
      if (!fs.existsSync(distDir)) return;
      const walk = (dir: string) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            walk(full);
          } else if (/\.(js|css|svg|json|txt|xml)$/i.test(entry.name)) {
            const raw = fs.readFileSync(full);
            if (raw.length > 256) {
              fs.writeFileSync(`${full}.gz`, zlib.gzipSync(raw, { level: 9 }));
            }
          }
        }
      };
      walk(distDir);
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss(), deferMainStylesheet(), precompressGzip()],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname || process.cwd(), '.'),
      },
    },
    build: {
      cssCodeSplit: true,
      sourcemap: false,
      rollupOptions: {
        output: {
          manualChunks(id) {
            const norm = id.replace(/\\/g, '/');
            if (norm.includes('/node_modules/react-dom/')) {
              return 'vendor-react-dom';
            }
            if (norm.includes('/node_modules/react/') || norm.includes('/node_modules/scheduler/')) {
              return 'vendor-react-core';
            }
            if (norm.includes('/node_modules/@tiptap')) {
              return 'vendor-tiptap';
            }
          },
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch:
        process.env.DISABLE_HMR === 'true'
          ? null
          : {
              ignored: [
                '**/backend/**',
                '**/scraper-vps-service/**',
                '**/dist/**',
                '**/uploads/**',
                '**/*.db',
                '**/*.db-wal',
                '**/*.db-shm',
                '**/*.sqlite*',
              ],
            },
      proxy: {
        '/api': {
          target: 'http://127.0.0.1:5000',
          changeOrigin: true,
          configure(proxy) {
            proxy.on('error', (_err, _req, res) => {
              if (res && !(res as any).headersSent && typeof (res as any).writeHead === 'function') {
                (res as any).writeHead(503, { 'Content-Type': 'application/json' });
                (res as any).end(JSON.stringify({ error: 'Local API server restarting, please retry in a moment.' }));
              }
            });
          },
        },
      },
    },
  };
});
