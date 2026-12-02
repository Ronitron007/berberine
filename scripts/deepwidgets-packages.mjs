/**
 * Locate the installed deepWidgets toolchain and widget-kit core package closure
 * that must be unpacked to `app.asar.unpacked` and retain `.d.ts` files for OS-level
 * child processes (`esbuild`, `oxlint`, `tsgolint`, `vite`, and `pnpm` kit links).
 */
import { existsSync, realpathSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'

/** Direct dependencies of `@deepwidgets/mcp` that run only inside the Host JS VM from `app.asar`. */
const HOST_ONLY_MCP_DEPS = new Set([
  'typescript',
  '@modelcontextprotocol/node',
  '@modelcontextprotocol/server',
  'validate-npm-package-name',
])

/** Root packages whose runtime and type closure external gate processes and kit symlinks read from disk. */
const CLOSURE_ROOTS = [
  '@deepwidgets/mcp',
  '@deepwidgets/widget-kit',
  '@deepwidgets/shell',
  'react',
  'react-dom',
  '@types/react',
  '@types/react-dom',
  '@openuidev/react-lang',
  'zod',
  '@quickdrawjs/core',
  '@quickdrawjs/react',
  // The kit links `react-is` to this copy through `core/react-is` (kit.folder), so it must be a real folder on disk.
  'react-is',
]

/**
 * @param {string} root - Root staging directory.
 * @param {string} candidate - Candidate path to test.
 * @returns {boolean} True when `candidate` is `root` or nested inside `root`.
 */
function isWithinStaging(root, candidate) {
  const rel = relative(root, candidate)
  return rel === '' || (!isAbsolute(rel) && rel !== '..' && !rel.startsWith(`..${sep}`))
}

/**
 * Find every required package directory in `staging/node_modules` for the widget gates and widget kit.
 * @param {string} staging - Installed Node project (`BUILD_ROOT` or `buildPaths.dsh`).
 * @param {{ platform: string, arch: string }} target - Distribution platform and CPU.
 * @returns {Promise<{ directories: string[], names: Set<string> }>} Sorted package directories and package names.
 */
async function collectDeepwidgetsClosure(staging, target) {
  const canonicalStaging = existsSync(staging) ? realpathSync(staging) : resolve(staging)
  const visited = new Set()
  const packages = new Set()
  const names = new Set()

  /**
   * @param {string} rawDirectory - Installed package directory.
   * @param {boolean} isMcpRoot - Whether this is the top-level `@deepwidgets/mcp` package.
   */
  async function visit(rawDirectory, isMcpRoot = false) {
    const packageDirectory = existsSync(rawDirectory) ? realpathSync(rawDirectory) : resolve(rawDirectory)
    if (visited.has(packageDirectory)) return
    if (!isWithinStaging(canonicalStaging, packageDirectory)) {
      throw new Error(`deepWidgets dependency is outside the deployed closure: ${packageDirectory}`)
    }
    visited.add(packageDirectory)
    const manifestPath = join(packageDirectory, 'package.json')
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
    // Re-anchor to the caller's `staging` prefix so macOS `/var` -> `/private/var` tmpdirs produce clean `relative(staging, ...)` paths.
    packages.add(join(staging, relative(canonicalStaging, packageDirectory)))
    if (typeof manifest.name === 'string') names.add(manifest.name)
    const require = createRequire(manifestPath)
    const dependencies = new Set([
      ...Object.keys(manifest.dependencies ?? {}),
      ...Object.keys(manifest.optionalDependencies ?? {}),
      ...Object.keys(manifest.peerDependencies ?? {}),
    ])
    for (const name of dependencies) {
      if (name.startsWith('@deepseek-ai/')) continue
      if (isMcpRoot && HOST_ONLY_MCP_DEPS.has(name)) continue
      const optional = manifest.optionalDependencies?.[name] !== undefined
        || manifest.peerDependenciesMeta?.[name]?.optional === true
      // Bound lookup paths to `staging` so pnpm's ambient `NODE_PATH` or parent monorepo `node_modules` never leak in.
      const dependencyDirectory = (require.resolve.paths(name) ?? [])
        .filter(base => isWithinStaging(canonicalStaging, base) || isWithinStaging(resolve(staging), base))
        .map(directory => join(directory, name))
        .find(directory => existsSync(join(directory, 'package.json')))
      if (dependencyDirectory === undefined) {
        if (optional) continue
        throw new Error(`deepWidgets dependency ${name} required by ${manifest.name} is missing.`)
      }
      const dependency = JSON.parse(await readFile(join(dependencyDirectory, 'package.json'), 'utf8'))
      if (optional && (!supports(dependency.os, target.platform) || !supports(dependency.cpu, target.arch))) {
        continue
      }
      await visit(dependencyDirectory, false)
    }
  }

  const rootRequire = createRequire(join(staging, 'node_modules', '@deepwidgets', 'mcp', 'package.json'))
  for (const rootName of CLOSURE_ROOTS) {
    const direct = join(staging, 'node_modules', ...rootName.split('/'))
    const directory = existsSync(join(direct, 'package.json'))
      ? direct
      : (rootRequire.resolve.paths(rootName) ?? [])
          .filter(base => isWithinStaging(canonicalStaging, base) || isWithinStaging(resolve(staging), base))
          .map(base => join(base, rootName))
          .find(candidate => existsSync(join(candidate, 'package.json')))
    if (directory === undefined) {
      throw new Error(`deepWidgets root package ${rootName} is missing from ${staging}.`)
    }
    await visit(directory, rootName === '@deepwidgets/mcp')
  }
  return { directories: [...packages].sort(), names }
}

/**
 * Find every package directory that `electron-builder` must unpack into `app.asar.unpacked`.
 * @param {string} staging - Materialized `dsh` runtime directory.
 * @param {{ platform: string, arch: string }} target - Distribution platform and CPU.
 * @returns {Promise<string[]>} Sorted absolute package directories inside `staging`.
 */
export async function deepwidgetsPackageDirectories(staging, target) {
  return (await collectDeepwidgetsClosure(staging, target)).directories
}

/**
 * Find every package name whose `.d.[cm]?ts` files must be retained in the Desktop runtime.
 * @param {string} staging - Installed production Node project (`BUILD_ROOT`).
 * @param {{ platform: string, arch: string }} target - Distribution platform and CPU.
 * @returns {Promise<Set<string>>} Package names whose TypeScript declarations are required at runtime.
 */
export async function deepwidgetsTypePackageNames(staging, target) {
  return (await collectDeepwidgetsClosure(staging, target)).names
}

/**
 * @param {string[] | undefined} values - npm platform or CPU selectors.
 * @param {string} value - Target platform or CPU.
 * @returns {boolean} Whether the optional package supports the target.
 */
function supports(values, value) {
  return values === undefined || (!values.includes(`!${value}`)
    && (values.every(item => item.startsWith('!')) || values.includes(value) || values.includes('any')))
}
