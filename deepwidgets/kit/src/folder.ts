/**
 * The files of one kit version (`kit.folder`), and the real folders of the core in the app.
 *
 * Each kit version is a pnpm project at `<kit>/versions/<n>`. pnpm 11 reads its settings and `overrides` only from
 * `pnpm-workspace.yaml`, not from `package.json`, so the overrides of the core links are in that file
 * (`kit.checked.core_link`). The store and the metadata cache are `<kit>/store` and `<kit>/cache`: each version
 * names them by the same relative path, because each version has the same depth.
 * @module @deepwidgets/kit/folder
 */
import { existsSync, realpathSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

const require = createRequire(import.meta.url)

/** The core of `kit.terms`: the packages that each page needs. The kit links them to the copies of the app. */
export const CORE = [
  'react',
  'react-dom',
  '@types/react',
  '@types/react-dom',
  '@openuidev/react-lang',
  'zod',
  '@deepwidgets/widget-kit',
  '@deepwidgets/shell',
  // The 2D board of the widget `canvas` (`canvas.kit`). The app carries it, so the seed install of the canvas needs no network.
  '@quickdrawjs/core',
  '@quickdrawjs/react',
] as const

export type CoreName = (typeof CORE)[number]

const CORE_NAMES: ReadonlySet<string> = new Set(CORE)

/** True when `name` is a core package. */
export const isCore = (name: string): boolean => CORE_NAMES.has(name)

/**
 * The package `react-is`, which the overrides also link to the copy of the app, through `core/react-is` (`kit.folder`).
 * Its major version must match the major version of React. It is not a core package and not an allowed page import:
 * no `package.json` of a kit version names it, so `folders()` gives no extra for it. Without the link, an extra can get
 * another copy: under React 19, `recharts` with `prop-types` got `react-is` 16.13.1, and its chart cells lost their fill.
 */
export const REACT_IS = 'react-is'

/** The packages that the kit links to the app through `core/<name>`: the core, and `react-is`. */
const LINKED = [...CORE, REACT_IS] as const

/** True for a core package and for `react-is`: the kit links each one to the app, and `add` and `remove` refuse it. */
export const isLinked = (name: string): boolean => isCore(name) || name === REACT_IS

/** The dependency spec of a core package or of `react-is` in a kit version: a link to `core/<name>` in the version. */
export const coreSpec = (name: (typeof LINKED)[number]): string => `link:./core/${name}`

/**
 * Map an `app.asar` virtual path to its physical `app.asar.unpacked` folder on disk (`packaged_app.paths`).
 * External tools (`pnpm`, `tsgolint`, `vite`) cannot follow symlinks into an ASAR archive, so every core package
 * in `CORE`, and `react-is`, is unpacked by `electron-builder` and resolved to its physical path here.
 */
function physicalFolder(path: string): string {
  const unpacked = path.replace(/([\\/])app\.asar(?=[\\/])/u, '$1app.asar.unpacked')
  if (unpacked !== path && !existsSync(unpacked)) {
    throw new Error(`the core package folder ${path} is missing from app.asar.unpacked at ${unpacked}`)
  }
  return realpathSync(unpacked)
}

/** The real folder of the package `name` that `from` resolves, in `app.asar.unpacked` when packaged. */
function resolvedFolder(from: NodeJS.Require, name: string): string {
  // A package can leave `package.json` out of its exports, so the folder comes from the node_modules lookup paths.
  const found = (from.resolve.paths(name) ?? []).map((base) => join(base, name)).find((path) => existsSync(join(path, 'package.json')))
  if (found === undefined) throw new Error(`the package ${name} of the kit does not resolve from the app`)
  return physicalFolder(found)
}

/**
 * The real folder of `react-is` in the app (`kit.folder`): the copy that `@deepwidgets/shell` depends on, which has the
 * major version of React. In the packaged app, it is in `app.asar.unpacked`.
 * @throws {Error} when `react-is` does not resolve from the shell.
 */
export function appReactIsFolder(): string {
  const shell = physicalFolder(dirname(require.resolve('@deepwidgets/shell/package.json')))
  return resolvedFolder(createRequire(join(shell, 'package.json')), REACT_IS)
}

/**
 * The real folder of each core package in the app. `@deepwidgets/widget-kit` resolves React, its types, and OpenUI,
 * and OpenUI resolves zod, so the page and the core share one copy of each.
 * @throws {Error} when a core package does not resolve from the app.
 */
export function appCoreFolders(): Record<CoreName, string> {
  const kit = physicalFolder(dirname(require.resolve('@deepwidgets/widget-kit/package.json')))
  const kitRequire = createRequire(join(kit, 'package.json'))
  const lang = resolvedFolder(kitRequire, '@openuidev/react-lang')
  return {
    'react': resolvedFolder(kitRequire, 'react'),
    'react-dom': resolvedFolder(kitRequire, 'react-dom'),
    '@types/react': resolvedFolder(kitRequire, '@types/react'),
    '@types/react-dom': resolvedFolder(kitRequire, '@types/react-dom'),
    '@openuidev/react-lang': lang,
    'zod': resolvedFolder(createRequire(join(lang, 'package.json')), 'zod'),
    '@deepwidgets/widget-kit': kit,
    '@deepwidgets/shell': physicalFolder(dirname(require.resolve('@deepwidgets/shell/package.json'))),
    '@quickdrawjs/core': resolvedFolder(kitRequire, '@quickdrawjs/core'),
    '@quickdrawjs/react': resolvedFolder(kitRequire, '@quickdrawjs/react'),
  }
}

/**
 * The pnpm of the repository, for a host whose profile has no package manager (a CLI host): the package `pnpm` that this
 * package depends on, 11.28.5, run by the Node of the host. The kit runs only pnpm 11 (`kit.folder`), and the `pnpm` on
 * the PATH can be another version.
 * @throws {Error} when the package `pnpm` does not resolve.
 */
export function repositoryPnpm(): { command: string, args: string[], env: Record<string, string> } {
  const found = (require.resolve.paths('pnpm') ?? []).map((base) => join(base, 'pnpm')).find((path) => existsSync(join(path, 'bin', 'pnpm.mjs')))
  if (found === undefined) throw new Error('the package pnpm of the repository does not resolve from @deepwidgets/kit')
  // In Electron, process.execPath is the app; the variable makes it run as Node.
  return { command: process.execPath, args: [join(realpathSync(found), 'bin', 'pnpm.mjs')], env: { ELECTRON_RUN_AS_NODE: '1' } }
}

/** The `package.json` of version 1: the core links only. pnpm writes each later version. */
export function firstManifestText(): string {
  const dependencies = Object.fromEntries(CORE.map((name) => [name, coreSpec(name)]))
  return `${JSON.stringify({ name: 'deepwidgets-kit', version: '1.0.0', private: true, dependencies }, null, 2)}\n`
}

/**
 * The `pnpm-workspace.yaml` of a kit version: the store and the cache of the kit, the release hold of
 * `kit.release_hold`, the build policy of `kit.build_scripts`, and the core links again as overrides. Without the
 * overrides, pnpm can put a copy of React from npm in place of the core. The overrides also link `react-is`
 * (`kit.folder`).
 */
export function workspaceText(): string {
  return [
    '# Written by @deepwidgets/kit (kit.folder). Do not edit: the next change of the kit writes it again.',
    'storeDir: ../../store',
    'cacheDir: ../../cache',
    'minimumReleaseAge: 1440',
    'dangerouslyAllowAllBuilds: true',
    'overrides:',
    ...LINKED.map((name) => `  ${JSON.stringify(name)}: ${JSON.stringify(coreSpec(name))}`),
    '',
  ].join('\n')
}

/** The error code that the pnpmfile gives to a refused package. pnpm prints it as `[ERR_DEEPWIDGETS_KIT_REFUSED]`. */
export const REFUSED_CODE = 'ERR_DEEPWIDGETS_KIT_REFUSED'

/**
 * The `.pnpmfile.cjs` of a kit version (`kit.settings`). Its `readPackage` hook throws for each name of
 * `kit.refuseBuilds`, also for a package that another package needs, so the kit refuses the whole package. The list is
 * sorted, so the same list gives the same file and the same lockfile checksum.
 */
export function pnpmfileText(refused: readonly string[]): string {
  const names = JSON.stringify([...new Set(refused)].sort())
  return [
    '// Written by @deepwidgets/kit (kit.settings) from kit.refuseBuilds of the settings file. Do not edit.',
    `const REFUSED = new Set(${names})`,
    'module.exports = {',
    '  hooks: {',
    '    readPackage(pkg) {',
    `      if (REFUSED.has(pkg.name)) throw Object.assign(new Error(\`deepwidgets-kit: the package \${pkg.name}@\${pkg.version} is refused by kit.refuseBuilds\`), { code: '${REFUSED_CODE}' })`,
    '      return pkg',
    '    },',
    '  },',
    '}',
    '',
  ].join('\n')
}
