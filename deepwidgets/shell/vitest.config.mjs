// The specs of the shell (unit react19.move). They run in jsdom with the React 19 and the recharts of the shell:
// corepack pnpm exec vitest run --root deepwidgets/shell
// The root vitest.config.ts does not include them, because the DSH specs run with React 18.
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: { include: ['tests/**/*.spec.mjs'], environment: 'jsdom' },
})
