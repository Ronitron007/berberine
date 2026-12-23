#!/usr/bin/env node
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
export const PNPM_ENTRY = join(ROOT, 'apps/desktop/node_modules/pnpm/bin/pnpm.mjs')

if (import.meta.main) {
  const { runCli } = await import(pathToFileURL(join(ROOT, 'apps/cli/lib/bin.js')).href)
  await runCli({ packageManager: { command: process.execPath, args: [process.env.KIT_HOST_PNPM ?? PNPM_ENTRY], env: {} } })
}
