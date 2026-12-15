// The widget shell page (`widget_mvp.shell`). Electron main serves dist/ at dsh-app://app/,
// so the URL path /widget/<file> maps to dist/widget/<file>.
// The second entry, main.html, is the page of the main widget (`main_widget.widget`). The third entry, dock.html, is
// the page of the dock window of Electron main (`dock.window`). The fourth entry, setup.html, is the page of the setup
// window (`first_run.wizard.window`). The fifth entry, switcher.html, is the page of the widget switcher of Electron main
// (`switcher.window`).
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
