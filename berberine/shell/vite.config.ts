import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { OWN_FONT_FILES } from './src/skin/fonts.ts'

const SCROLL_THUMB = 'scroll-thumb'

export default defineConfig({
  base: '/widget/',
  plugins: [react(), tailwindcss()],
  build: {
    outDir: 'dist/widget',
    emptyOutDir: true,
    target: 'chrome140',
    rollupOptions: {
      output: {
        entryFileNames: ({ name }) => name === SCROLL_THUMB ? '[name].js' : 'assets/[name]-[hash].js',
        assetFileNames: ({ names }) => names.includes(`${SCROLL_THUMB}.css`) ? '[name][extname]' : names.some((name) => OWN_FONT_FILES.includes(name)) ? 'assets/[name][extname]' : 'assets/[name]-[hash][extname]',
      },
      input: {
        index: fileURLToPath(new URL('index.html', import.meta.url)),
        main: fileURLToPath(new URL('main.html', import.meta.url)),
        dock: fileURLToPath(new URL('dock.html', import.meta.url)),
        setup: fileURLToPath(new URL('setup.html', import.meta.url)),
        switcher: fileURLToPath(new URL('switcher.html', import.meta.url)),
        [SCROLL_THUMB]: fileURLToPath(new URL('src/scroll-thumb.ts', import.meta.url)),
      },
    },
  },
})
