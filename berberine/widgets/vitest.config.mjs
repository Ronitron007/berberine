// The specs of the widget runtime that need no host: corepack pnpm exec vitest run --root berberine/widgets
// The root vitest.config.ts does not include berberine packages.
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: { include: ['tests/**/*.spec.ts'] },
})
