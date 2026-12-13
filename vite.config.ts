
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
    // This mode is deliberately not the production command. A production Vercel
    // build stays off even if someone passes the trial mode by mistake.
    const moneyDefaultTrial = mode === 'money-preview'
      && (process.env.VITE_MONEY_PILOT ?? env.VITE_MONEY_PILOT) === '1'
      && (process.env.VERCEL_ENV === undefined || process.env.VERCEL_ENV === 'preview');
    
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
        'import.meta.env.VITE_MONEY_DEFAULT_TRIAL': JSON.stringify(moneyDefaultTrial),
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
