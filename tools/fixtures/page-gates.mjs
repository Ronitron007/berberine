/**
 * What a check needs to run the page gates of @berberine/mcp with no host: the kit of the app and the lint tools. The
 * checks tools/page-rebuild.mjs and tools/kit-parts.mjs use it.
 */
import { existsSync, realpathSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))

/** The real folder of the package `name` that the package folder `from` resolves. */
export function folder(from, name) {
  const found = (createRequire(join(from, 'package.json')).resolve.paths(name) ?? []).map((path) => join(path, name)).find((path) => existsSync(join(path, 'package.json')))
  if (found === undefined) throw new Error(`no ${name} from ${from}`)
  return realpathSync(found)
}

/** The kit of the page gates as `folders()` of the service `kit` gives it: the core and react-is of the app, no extra. */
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

/** The oxlint and tsgolint of @berberine/mcp, as the host gates resolve them. */
export function gateTools() {
  const mcp = createRequire(join(ROOT, 'berberine/mcp/package.json'))
  const tsgolint = createRequire(mcp.resolve('oxlint-tsgolint/package.json'))
  return {
    oxlint: join(dirname(mcp.resolve('oxlint/package.json')), 'bin', 'oxlint'),
    tsgolint: tsgolint.resolve(`@oxlint-tsgolint/${process.platform}-${process.arch}/tsgolint${process.platform === 'win32' ? '.exe' : ''}`),
  }
}
