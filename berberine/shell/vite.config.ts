import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  base: '/widget/',
  plugins: [react(), tailwindcss()],
  build: {
    outDir: 'dist/widget',
    emptyOutDir: true,
    target: 'chrome140',
    rollupOptions: {
      input: {
        index: fileURLToPath(new URL('index.html', import.meta.url)),
        main: fileURLToPath(new URL('main.html', import.meta.url)),
        dock: fileURLToPath(new URL('dock.html', import.meta.url)),
        setup: fileURLToPath(new URL('setup.html', import.meta.url)),
        switcher: fileURLToPath(new URL('switcher.html', import.meta.url)),
      },
    },
  },
})
