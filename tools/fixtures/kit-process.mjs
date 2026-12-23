#!/usr/bin/env node
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { PNPM_ENTRY } from './kit-host.mjs'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const [dir, settingsFile, op, arg] = process.argv.slice(2)
const { KitService } = await import(pathToFileURL(join(ROOT, 'berberine/kit/lib/index.js')).href)
const line = (level) => (...parts) => { process.stderr.write(`[${level}] ${parts.map(String).join(' ')}\n`) }
const ctx = { reflect: { provide: () => () => {} }, logger: { info: line('I'), warn: line('W'), error: line('E') } }
const pnpm = { command: process.execPath, args: [process.env.KIT_PROCESS_PNPM ?? PNPM_ENTRY], env: { OPENUI_TELEMETRY_DISABLED: '1' } }
const kit = new KitService(ctx, { dir, settingsFile, pnpm })
let result
try {
  result = { ok: true, value: op === 'start' ? await kit.read() : await kit[op](arg) }
} catch (error) {
  result = { ok: false, code: error?.code, message: error instanceof Error ? error.message : String(error) }
}
await kit.stop()
process.stdout.write(`RESULT ${JSON.stringify(result)}\n`)
