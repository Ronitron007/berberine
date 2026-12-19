// Unit tests for the data-providers spike: corepack pnpm exec vitest run --root berberine/data-providers
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: { include: ['tests/**/*.spec.ts'] },
})
