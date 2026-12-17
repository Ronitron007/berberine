// The specs of @berberine/mcp that need no host: corepack pnpm exec vitest run --root berberine/mcp
// The root vitest.config.ts does not include berberine packages.
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: { include: ['tests/**/*.test.ts'] },
})
