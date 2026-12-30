
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  // Change 'base' to '/your-repo-name/' if deploying to a subfolder on GitHub Pages
  base: './', 
  define: {
    'process.env.API_KEY': JSON.stringify(process.env.API_KEY),
  },
  // Two pages: the site, and the admin page at /admin.
  build: { rollupOptions: { input: ['index.html', 'admin.html'] } },
  server: {
    port: 3000,
  },
});
