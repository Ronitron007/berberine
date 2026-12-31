import { existsSync, realpathSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { PAGE_CATALOG, writePageWidget } from './page-widget.mjs'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))

export function folder(from, name) {
  const found = (createRequire(join(from, 'package.json')).resolve.paths(name) ?? []).map((path) => join(path, name)).find((path) => existsSync(join(path, 'package.json')))
  if (found === undefined) throw new Error(`no ${name} from ${from}`)
  return realpathSync(found)
}

export function appKit() {
  const kit = realpathSync(join(ROOT, 'berberine/widget-kit'))
  const shell = realpathSync(join(ROOT, 'berberine/shell'))
  const lang = folder(kit, '@openuidev/react-lang')
  return {
    version: 1,
    core: {
      'react': folder(kit, 'react'),
      'react-dom': folder(kit, 'react-dom'),
      '@types/react': folder(kit, '@types/react'),
      '@types/react-dom': folder(kit, '@types/react-dom'),
      '@openuidev/react-lang': lang,
      'zod': folder(lang, 'zod'),
      '@berberine/widget-kit': kit,
      '@berberine/shell': shell,
    },
    extras: {},
    reactIs: folder(shell, 'react-is'),
  }
}

export function gateTools() {
  const mcp = createRequire(join(ROOT, 'berberine/mcp/package.json'))
  const tsgolint = createRequire(mcp.resolve('oxlint-tsgolint/package.json'))
  return {
    oxlint: join(dirname(mcp.resolve('oxlint/package.json')), 'bin', 'oxlint'),
    tsgolint: tsgolint.resolve(`@oxlint-tsgolint/${process.platform}-${process.arch}/tsgolint${process.platform === 'win32' ? '.exe' : ''}`),
  }
}

export async function gatePage(work, slug, files, kit = appKit()) {
  const { runPageGates } = await import(pathToFileURL(join(ROOT, 'berberine/mcp/lib/index.js')).href)
  return runPageGates(
    writePageWidget(join(work, slug), slug, files),
    { slug, program: '', catalog: PAGE_CATALOG, answers: {} },
    gateTools(),
    () => Promise.resolve({ ok: true, diagnostics: [], warnings: [] }),
    { slugDir: join(work, 'profile', slug), stagingRoot: join(work, 'profile', '.page-staging') },
    kit,
  )
}
