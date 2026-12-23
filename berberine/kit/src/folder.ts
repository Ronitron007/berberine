import { existsSync, realpathSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

const require = createRequire(import.meta.url)

export const CORE = [
  'react',
  'react-dom',
  '@types/react',
  '@types/react-dom',
  '@openuidev/react-lang',
  'zod',
  '@berberine/widget-kit',
  '@berberine/shell',
  '@quickdrawjs/core',
  '@quickdrawjs/react',
] as const

export type CoreName = (typeof CORE)[number]

const CORE_NAMES: ReadonlySet<string> = new Set(CORE)

export const isCore = (name: string): boolean => CORE_NAMES.has(name)

export const REACT_IS = 'react-is'

const LINKED = [...CORE, REACT_IS] as const

export const isLinked = (name: string): boolean => isCore(name) || name === REACT_IS

export const coreSpec = (name: (typeof LINKED)[number]): string => `link:./core/${name}`

function physicalFolder(path: string): string {
  const unpacked = path.replace(/([\\/])app\.asar(?=[\\/])/u, '$1app.asar.unpacked')
  if (unpacked !== path && !existsSync(unpacked)) {
    throw new Error(`the core package folder ${path} is missing from app.asar.unpacked at ${unpacked}`)
  }
  return realpathSync(unpacked)
}

function resolvedFolder(from: NodeJS.Require, name: string): string {
  const found = (from.resolve.paths(name) ?? []).map((base) => join(base, name)).find((path) => existsSync(join(path, 'package.json')))
  if (found === undefined) throw new Error(`the package ${name} of the kit does not resolve from the app`)
  return physicalFolder(found)
}

export function appReactIsFolder(): string {
  const shell = physicalFolder(dirname(require.resolve('@berberine/shell/package.json')))
  return resolvedFolder(createRequire(join(shell, 'package.json')), REACT_IS)
}

export function appCoreFolders(): Record<CoreName, string> {
  const kit = physicalFolder(dirname(require.resolve('@berberine/widget-kit/package.json')))
  const kitRequire = createRequire(join(kit, 'package.json'))
  const lang = resolvedFolder(kitRequire, '@openuidev/react-lang')
  return {
    'react': resolvedFolder(kitRequire, 'react'),
    'react-dom': resolvedFolder(kitRequire, 'react-dom'),
    '@types/react': resolvedFolder(kitRequire, '@types/react'),
    '@types/react-dom': resolvedFolder(kitRequire, '@types/react-dom'),
    '@openuidev/react-lang': lang,
    'zod': resolvedFolder(createRequire(join(lang, 'package.json')), 'zod'),
    '@berberine/widget-kit': kit,
    '@berberine/shell': physicalFolder(dirname(require.resolve('@berberine/shell/package.json'))),
    '@quickdrawjs/core': resolvedFolder(kitRequire, '@quickdrawjs/core'),
    '@quickdrawjs/react': resolvedFolder(kitRequire, '@quickdrawjs/react'),
  }
}

export function repositoryPnpm(): { command: string, args: string[], env: Record<string, string> } {
  const found = (require.resolve.paths('pnpm') ?? []).map((base) => join(base, 'pnpm')).find((path) => existsSync(join(path, 'bin', 'pnpm.mjs')))
  if (found === undefined) throw new Error('the package pnpm of the repository does not resolve from @berberine/kit')
  return { command: process.execPath, args: [join(realpathSync(found), 'bin', 'pnpm.mjs')], env: { ELECTRON_RUN_AS_NODE: '1' } }
}

export function firstManifestText(): string {
  const dependencies = Object.fromEntries(CORE.map((name) => [name, coreSpec(name)]))
  return `${JSON.stringify({ name: 'berberine-kit', version: '1.0.0', private: true, dependencies }, null, 2)}\n`
}

export function workspaceText(): string {
  return [
    '# Written by @berberine/kit (kit.folder). Do not edit: the next change of the kit writes it again.',
    'storeDir: ../../store',
    'cacheDir: ../../cache',
    'minimumReleaseAge: 1440',
    'dangerouslyAllowAllBuilds: true',
    'overrides:',
    ...LINKED.map((name) => `  ${JSON.stringify(name)}: ${JSON.stringify(coreSpec(name))}`),
    '',
  ].join('\n')
}

export const REFUSED_CODE = 'ERR_BERBERINE_KIT_REFUSED'

export function pnpmfileText(refused: readonly string[]): string {
  const names = JSON.stringify([...new Set(refused)].sort())
  return [
    '// Written by @berberine/kit (kit.settings) from kit.refuseBuilds of the settings file. Do not edit.',
    `const REFUSED = new Set(${names})`,
    'module.exports = {',
    '  hooks: {',
    '    readPackage(pkg) {',
    `      if (REFUSED.has(pkg.name)) throw Object.assign(new Error(\`berberine-kit: the package \${pkg.name}@\${pkg.version} is refused by kit.refuseBuilds\`), { code: '${REFUSED_CODE}' })`,
    '      return pkg',
    '    },',
    '  },',
    '}',
    '',
  ].join('\n')
}
