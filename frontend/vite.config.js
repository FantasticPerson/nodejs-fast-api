import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';

const frontendDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(frontendDir, '..');

export default defineConfig({
  root: frontendDir,
  base: '/',
  plugins: [vue()],
  server: {
    port: 5173,
    proxy: {
      '/magic/api': 'http://127.0.0.1:3000',
      '/openapi': 'http://127.0.0.1:3000'
    }
  },
  build: {
    outDir: path.resolve(rootDir, 'public'),
    emptyOutDir: true,
    assetsDir: 'assets'
  }
});
