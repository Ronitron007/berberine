import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

const KIT_LIMIT_MS = 180_000

export const code = (answer) => answer.body?.error?.code

export function filesOf(dir) {
  const files = readdirSync(dir, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile())
  return Object.fromEntries(files.map((entry) => join(entry.parentPath, entry.name)).sort().map((file) => [relative(dir, file), readFileSync(file, 'utf8')]))
}

export async function whenKitReady(install) {
  for (const until = Date.now() + KIT_LIMIT_MS; ; await sleep(1_000)) {
    const answer = await install()
    if (code(answer) !== 'kit-unavailable' || Date.now() > until) return answer
  }
}
