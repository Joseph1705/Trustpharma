import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Servie par l'API sous /boutique/ ; en développement, l'API tourne sur le port 4000.
export default defineConfig({
  base: '/boutique/',
  plugins: [react(), tailwindcss()],
  server: { port: 5174, proxy: { '/api': process.env.API_URL ?? 'http://localhost:4000' } },
});
