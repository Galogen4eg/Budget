
import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'url';
import { receiptOcrAssets } from './lib/receiptOcrAssets.js';
import { legacyTelegramMiddleware } from './lib/legacyTelegramViteMiddleware.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, '.', '');
    
    return {
      base: '/', 
      server: {
        port: 3000,
        host: '0.0.0.0',
        proxy: {
          '/api/telegram': {
            target: 'https://api.telegram.org',
            changeOrigin: true,
            rewrite: (path) => path.replace(/^\/api\/telegram/, ''),
            secure: false
          }
        }
      },
      preview: {
        port: 3000,
        host: '0.0.0.0',
        proxy: {
          '/api/telegram': {
            target: 'https://api.telegram.org',
            changeOrigin: true,
            rewrite: (path) => path.replace(/^\/api\/telegram/, ''),
            secure: false
          }
        }
      },
      build: {
        outDir: 'dist',
      },
      plugins: [
        react(),
        receiptOcrAssets(),
        {
          name: 'api-dev-middleware',
          configureServer(server) {
            server.middlewares.use(legacyTelegramMiddleware);
          },
          configurePreviewServer(server) {
            server.middlewares.use(legacyTelegramMiddleware);
          }
        }
      ],
      define: {
        'process.env.API_KEY': JSON.stringify(process.env.GEMINI_API_KEY || env.GEMINI_API_KEY),
        'process.env.GEMINI_API_KEY': JSON.stringify(process.env.GEMINI_API_KEY || env.GEMINI_API_KEY)
      },
      resolve: {
        alias: {
          '@': path.resolve(__dirname, '.'),
        }
      }
    };
});
