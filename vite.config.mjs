import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  publicDir: false,
  plugins: [
    tailwindcss(),
    {
      name: 'undertone-development-preview',
      apply: 'serve',
      transformIndexHtml(html) {
        return html.replace('window.UNDERTONE_PREVIEW=false;', 'window.UNDERTONE_PREVIEW=true;');
      },
    },
  ],
  server: {
    host: '127.0.0.1', port: 4178, strictPort: true,
    watch: { ignored: ['**/dist/**', '**/.visual-review/**'] },
  },
  build: {
    outDir: 'vendor',
    emptyOutDir: false,
    rolldownOptions: {
      input: 'undertone.css',
      output: { assetFileNames: '[name][extname]' },
    },
  },
});
