import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { OWN_FONT_FILES } from './src/skin/fonts.ts'

export default defineConfig({
  base: '/widget/',
  plugins: [react(), tailwindcss()],
  build: {
    outDir: 'dist/widget',
    emptyOutDir: true,
    target: 'chrome140',
    rollupOptions: {
      output: { assetFileNames: ({ names }) => names.some((name) => OWN_FONT_FILES.includes(name)) ? 'assets/[name][extname]' : 'assets/[name]-[hash][extname]' },
      input: {
        index: fileURLToPath(new URL('index.html', import.meta.url)),
        main: fileURLToPath(new URL('main.html', import.meta.url)),
        back: fileURLToPath(new URL('back.html', import.meta.url)),
        flip: fileURLToPath(new URL('flip.html', import.meta.url)),
        dock: fileURLToPath(new URL('dock.html', import.meta.url)),
        setup: fileURLToPath(new URL('setup.html', import.meta.url)),
        switcher: fileURLToPath(new URL('switcher.html', import.meta.url)),
      },
    },
  },
})
