import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Приложение живёт в подкаталоге app/, а SQL-скрипты — в ../postgres и ../mysql.
// Поэтому dev-серверу разрешён доступ к родительскому каталогу проекта.
export default defineConfig({
    plugins: [react()],
    base: './',
    server: {
        host: '127.0.0.1',
        port: 5173,
        strictPort: true,
        fs: { allow: ['..'] }
    },
    preview: { host: '127.0.0.1', port: 4173, strictPort: true },
    // PGlite поставляет .wasm и собственный worker — их нельзя оптимизировать как CJS
    optimizeDeps: { exclude: ['@electric-sql/pglite'] },
    build: { target: 'esnext', chunkSizeWarningLimit: 4096 }
});
