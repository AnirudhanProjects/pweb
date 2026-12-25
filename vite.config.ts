import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const api = `http://localhost:${process.env.PORT ?? 8787}`;

export default defineConfig({
  root: 'web',
  plugins: [react()],
  define: {
    // Set by create-cloudinary-react, which this project started from.
    'process.env.CLOUDINARY_SOURCE': '"cli"',
    'process.env.CLD_CLI': '"true"',
  },
  build: { outDir: '../dist', emptyOutDir: true },
  server: { port: 5173, host: true, proxy: { '/api': api } },
});
