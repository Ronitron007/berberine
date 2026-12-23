import { execFile, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { cp, mkdir, mkdtemp, readdir, readFile, realpath, rename, rm, rmdir, stat, symlink, utimes, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join, relative } from 'node:path'
import { physicalPath, type GateReport } from './creation.ts'
import type { PageBuildJob, PageBuildReport } from './page-build-child.ts'
import { appKitFolder, appShellFolder, recordPageBuild, shellHash } from './shell-hash.ts'

const require = createRequire(import.meta.url)

export type PageGateName = 'page-files' | 'page-types' | 'page-build' | 'page-render'

const FIXED_FILES = ['index.html', 'main.tsx'] as const
const CORE_BEGIN = '/* brne-core:begin'
const CORE_END = '/* brne-core:end */'

const ALLOWED = [
  'react',
  'react/jsx-runtime',
  'react/jsx-dev-runtime',
  'react-dom',
  'react-dom/client',
  '@openuidev/react-lang',
  '@berberine/widget-kit',
  '@berberine/shell/library', '@berberine/shell/slot',
  'zod',
  'vite/modulepreload-polyfill',
  '@quickdrawjs/core',
  '@quickdrawjs/react',
]
const ALLOWED_PREFIXES = ['@berberine/shell/ui/', '@berberine/shell/components/', '@quickdrawjs/core/', '@quickdrawjs/react/']
export const PAGE_BUILD = /^page-[0-9a-f]{16}$/
export const PAGE_BUILD_TMP = /^page-[0-9a-f]{16}\.tmp$/

const LINT_LIMIT_MS = 60_000
const BUILD_LIMIT_MS = 90_000
const MAX_DIAGNOSTICS = 20

export const ALLOWED_TEXT = `${ALLOWED.filter((name) => !name.startsWith('vite/')).join(', ')}, ${ALLOWED_PREFIXES.map((prefix) => `${prefix}*`).join(', ')}, each extra of the widget kit with its subpaths`

export interface PageKit {
  version: number
  core: Record<string, string>
  extras: Record<string, string>
  reactIs: string
}

export interface RenderCheckRequest {
  slug: string
  pageDir: string
  program: string
  catalog: string
  answers: Record<string, RenderAnswer>
  coreCss: string
}

export type RenderAnswer = { ok: true, result: unknown } | { ok: false, message: string }

export interface RenderCheckResult {
  ok: boolean
  diagnostics: string[]
  warnings: string[]
}

export type RenderCheck = (request: RenderCheckRequest) => Promise<RenderCheckResult>

export interface PageInput {
  slug: string
  program: string
  catalog: string
  answers: Record<string, RenderAnswer>
}

export interface PageTools {
  oxlint: string
  tsgolint: string
}

export interface PageFolders {
  slugDir: string
  stagingRoot: string
}

export interface PageOutcome {
  gates: GateReport[]
  build?: { name: string, reused: boolean }
}

const PAGE_NEXT_STEP: Record<PageGateName, string> = {
  'page-files': 'Restore page/index.html, page/main.tsx, and the brne-core block of page/styles.css from the template, and replace each symbolic link in page/ with a file. Write your styles below the block. Then call widget_install again. Nothing was installed.',
  'page-types': `Fix the type error at each diagnostic, then call widget_install again. A page may import only: ${ALLOWED_TEXT}, and files in page/. Nothing was installed.`,
  'page-build': `Fix the build error at each diagnostic, then call widget_install again. A page may have no PostCSS or Tailwind config file, and no @plugin or @config in a stylesheet. A page may import only: ${ALLOWED_TEXT}, and files in page/; another import or a file outside page/ installs with a warning. Nothing was installed.`,
  'page-render': 'The page failed in the render check with the program and the query answers of the test run. Fix the component or the styles at each diagnostic, then call widget_install again. Nothing was installed.',
}

const WRONG_CATALOG_NEXT_STEP = 'The page refused the program: the catalog of the widget is not the CATALOG_ID of page/child.tsx. Set catalog in the widget definition in src/index.ts to the CATALOG_ID of page/child.tsx, then call widget_install again. Nothing was installed.'

export function pageNextStep(gate: PageGateName, diagnostics: readonly string[]): string {
  if (gate === 'page-render' && diagnostics.some((line) => line.startsWith('wrong-catalog:'))) return WRONG_CATALOG_NEXT_STEP
  return PAGE_NEXT_STEP[gate]
}

const elapsed = (started: number): number => Math.round(performance.now() - started)
const hashText = (text: string): string => createHash('sha256').update(text).digest('hex')
const errorText = (error: unknown): string => error instanceof Error ? error.message : String(error)

function packageRoot(): string {
  return physicalPath(dirname(require.resolve('@berberine/mcp/package.json')))
}

export async function hasPage(dir: string): Promise<boolean> {
  return (await stat(join(dir, 'page')).catch(() => undefined))?.isDirectory() === true
}

export function coreBlock(text: string): string | undefined {
  const begin = text.indexOf(CORE_BEGIN)
  const end = text.indexOf(CORE_END)
  if (begin === -1 || end === -1 || end < begin || text.indexOf(CORE_BEGIN, begin + 1) !== -1) return undefined
  return text.slice(begin, end + CORE_END.length)
}

async function templateCore(): Promise<string> {
  const block = coreBlock(await readFile(join(packageRoot(), 'widget', 'template', 'page', 'styles.css'), 'utf8'))
  if (block === undefined) throw new Error('the template page/styles.css has no brne-core block')
  return block
}

async function pageLinks(dir: string): Promise<string[]> {
  const links: string[] = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isSymbolicLink()) links.push(path)
    else if (entry.isDirectory() && entry.name !== 'node_modules') links.push(...await pageLinks(path))
  }
  return links
}

async function packageVersion(folder: string): Promise<string> {
  const version = (JSON.parse(await readFile(join(folder, 'package.json'), 'utf8')) as { version?: unknown }).version
  if (typeof version !== 'string') throw new Error(`the package in ${folder} has no version`)
  return version
}

async function buildHash(page: string, kit: PageKit, shell: string): Promise<string> {
  const files: string[] = []
  const walk = async (dir: string): Promise<void> => {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name)
      if (entry.isDirectory()) await walk(path)
      else if (entry.isFile()) files.push(path)
    }
  }
  await walk(page)
  const hash = createHash('sha256').update(`kit ${String(kit.version)}`).update('\0').update(`shell ${shell}`).update('\0')
  const linked = [...Object.entries(kit.core), ['react-is', kit.reactIs] as const].sort(([a], [b]) => a.localeCompare(b))
  for (const [name, folder] of linked) hash.update(`${name}@${await packageVersion(folder)}`).update('\0')
  for (const file of files.sort()) hash.update(relative(page, file)).update('\0').update(await readFile(file)).update('\0')
  return hash.digest('hex').slice(0, 16)
}

async function filesGate(page: string): Promise<GateReport> {
  const started = performance.now()
  const template = join(packageRoot(), 'widget', 'template', 'page')
  const diagnostics: string[] = []
  const read = (file: string): Promise<string | undefined> => readFile(file, 'utf8').catch(() => undefined)
  for (const name of FIXED_FILES) {
    const want = await read(join(template, name))
    if (want === undefined) throw new Error(`the template has no page/${name}`)
    const have = await read(join(page, name))
    if (have === undefined) diagnostics.push(`page/${name}: the file is missing. Copy it from the template.`)
    else if (hashText(have) !== hashText(want)) diagnostics.push(`page/${name}: the file differs from the template. It is fixed: restore it from the template.`)
  }
  for (const link of await pageLinks(page)) diagnostics.push(`page/${relative(page, link)}: a page may not have a symbolic link. Copy the file into page/.`)
  const styles = await read(join(page, 'styles.css'))
  if (styles === undefined) diagnostics.push('page/styles.css: the file is missing. Copy it from the template.')
  else {
    const have = coreBlock(styles)
    if (have === undefined) diagnostics.push('page/styles.css: the file has no single brne-core block. Copy the block from the template.')
    else if (hashText(have) !== hashText(await templateCore())) diagnostics.push('page/styles.css: the brne-core block differs from the template. It is fixed: restore it, and write your styles below it.')
  }
  return { gate: 'page-files', ok: diagnostics.length === 0, ms: elapsed(started), diagnostics, warnings: [] }
}

async function stagePage(dir: string, stagingRoot: string, kit: PageKit): Promise<{ staging: string, page: string }> {
  await mkdir(stagingRoot, { recursive: true })
  const staging = await realpath(await mkdtemp(join(stagingRoot, 'stage-')))
  const page = join(staging, 'page')
  await cp(join(dir, 'page'), page, { recursive: true, filter: (source) => !relative(dir, source).split(/[\\/]/).includes('node_modules') })
  for (const [name, target] of Object.entries({ ...kit.extras, ...kit.core })) {
    const link = join(staging, 'node_modules', name)
    await mkdir(dirname(link), { recursive: true })
    await symlink(await realpath(target), link, 'dir')
  }
  await writeFile(join(staging, 'page-env.d.ts'), "// A stylesheet import has no value.\ndeclare module '*.css' {}\n")
  await writeFile(join(staging, 'tsconfig.json'), JSON.stringify({
    compilerOptions: {
      target: 'es2024',
      module: 'esnext',
      moduleResolution: 'bundler',
      jsx: 'react-jsx',
      strict: true,
      noEmit: true,
      skipLibCheck: true,
      allowImportingTsExtensions: true,
      types: [],
      lib: ['es2024', 'dom', 'dom.iterable'],
      paths: {
        'react': ['./node_modules/@types/react'],
        'react/jsx-runtime': ['./node_modules/@types/react/jsx-runtime'],
        'react/jsx-dev-runtime': ['./node_modules/@types/react/jsx-dev-runtime'],
        'react-dom': ['./node_modules/@types/react-dom'],
        'react-dom/client': ['./node_modules/@types/react-dom/client'],
      },
    },
    files: [join(staging, 'page-env.d.ts')],
    include: ['page/**/*'],
  }, null, 2))
  await writeFile(join(staging, 'oxlintrc.json'), JSON.stringify({
    plugins: ['typescript'],
    categories: { correctness: 'off' },
    options: { typeAware: true },
    rules: { 'typescript/no-floating-promises': 'error' },
  }, null, 2))
  return { staging, page }
}

async function typesGate(staging: string, tools: PageTools): Promise<GateReport> {
  const started = performance.now()
  const args = [tools.oxlint, '-c', join(staging, 'oxlintrc.json'), '--type-aware', '--type-check', '--tsconfig', join(staging, 'tsconfig.json'), '--format', 'unix', 'page']
  const { code, output } = await new Promise<{ code: number, output: string }>((resolve) => {
    execFile(process.execPath, args, {
      cwd: staging,
      encoding: 'utf8',
      timeout: LINT_LIMIT_MS,
      maxBuffer: 1 << 24,
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', OXLINT_TSGOLINT_PATH: tools.tsgolint },
    }, (error, stdout, stderr) => {
      const exit = error === null ? 0 : typeof error.code === 'number' ? error.code : 1
      const reason = error !== null && typeof error.code !== 'number' ? `${error.message}\n` : ''
      resolve({ code: exit, output: `${reason}${stdout}${stderr}` })
    })
  })
  if (code === 0) return { gate: 'page-types', ok: true, ms: elapsed(started), diagnostics: [], warnings: [] }
  const strip = (line: string): string => line.replaceAll(`${staging}/`, '')
  const diagnostics = output.split('\n').map((line) => strip(line.trim())).filter((line) => /^[^\s:]+:\d+:\d+: /.test(line))
  if (diagnostics.length === 0) diagnostics.push(`oxlint exited with ${String(code)}: ${strip(output.trim()).slice(-600)}`)
  return { gate: 'page-types', ok: false, ms: elapsed(started), diagnostics: diagnostics.slice(0, MAX_DIAGNOSTICS), warnings: [] }
}

function summaryCount(line: string): number | undefined {
  const count = /^(?:the page uses )?(\d+) more /.exec(line)?.[1]
  return count === undefined ? undefined : Number(count)
}

export const fenceFindings = (warnings: string[]): string[] => warnings.filter((line) => summaryCount(line) === undefined)

export const fenceCount = (warnings: string[]): number => warnings.reduce((sum, line) => sum + (summaryCount(line) ?? 1), 0)

async function buildGate(staging: string, slug: string, outDir: string, extras: readonly string[]): Promise<{ report: GateReport, built?: string }> {
  const started = performance.now()
  const emptyDir = join(staging, 'env')
  await mkdir(emptyDir, { recursive: true })
  const job: PageBuildJob = {
    root: join(staging, 'page'),
    modules: join(staging, 'node_modules'),
    outDir,
    base: `/widget/${slug}/`,
    emptyDir,
    cacheDir: join(staging, 'vite-cache'),
    allowed: [...ALLOWED, ...extras],
    allowedPrefixes: [...ALLOWED_PREFIXES, ...extras.map((name) => `${name}/`)],
  }
  const jobFile = join(staging, 'build-job.json')
  await writeFile(jobFile, JSON.stringify(job))
  const child = spawn(process.execPath, [join(packageRoot(), 'lib', 'page-build-child.js'), jobFile], {
    cwd: staging,
    env: { PATH: process.env.PATH ?? '', ELECTRON_RUN_AS_NODE: '1', NODE_ENV: 'production' },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let stdout = ''
  let stderr = ''
  child.stdout.setEncoding('utf8')
  child.stderr.setEncoding('utf8')
  child.stdout.on('data', (chunk: string) => { stdout += chunk })
  child.stderr.on('data', (chunk: string) => { stderr = (stderr + chunk).slice(-4_000) })
  let killed = false as boolean
  const timer = setTimeout(() => { killed = true; child.kill('SIGKILL') }, BUILD_LIMIT_MS)
  const code = await new Promise<number | null>((resolve) => { child.once('close', (exit) => { resolve(exit) }) })
  clearTimeout(timer)
  const line = stdout.split('\n').find((item) => item.startsWith('RESULT '))
  let result: PageBuildReport | undefined
  try {
    result = line === undefined ? undefined : JSON.parse(line.slice(7)) as PageBuildReport
  } catch {
    result = undefined
  }
  const found = result?.warnings ?? []
  const warnings = found.length > MAX_DIAGNOSTICS ? [...found.slice(0, MAX_DIAGNOSTICS), `${String(fenceCount(found.slice(MAX_DIAGNOSTICS)))} more fence warning(s)`] : found
  const report = (ok: boolean, diagnostics: string[]): GateReport => ({ gate: 'page-build', ok, ms: elapsed(started), diagnostics: diagnostics.slice(0, MAX_DIAGNOSTICS), warnings })
  if (killed) return { report: report(false, [`the build took longer than ${String(BUILD_LIMIT_MS)} ms`]) }
  if (result === undefined) return { report: report(false, [`the build process ended with ${String(code)}: ${stderr.trim().split('\n').slice(0, 3).join(' | ').slice(0, 400)}`]) }
  if (!result.ok) return { report: report(false, result.diagnostics) }
  if ((await stat(join(outDir, 'index.html')).catch(() => undefined))?.isFile() !== true) return { report: report(false, ['the build wrote no index.html']) }
  return { report: report(true, []), built: outDir }
}

async function renderGate(built: string, input: PageInput, renderCheck: RenderCheck | undefined): Promise<GateReport> {
  const started = performance.now()
  if (renderCheck === undefined) {
    return { gate: 'page-render', ok: true, ms: elapsed(started), diagnostics: [], warnings: ['the render check of the page was skipped: this host has no Electron main (a CLI host)'] }
  }
  try {
    const result = await renderCheck({ slug: input.slug, pageDir: built, program: input.program, catalog: input.catalog, answers: input.answers, coreCss: await templateCore() })
    return { gate: 'page-render', ok: result.ok, ms: elapsed(started), diagnostics: result.diagnostics.slice(0, MAX_DIAGNOSTICS), warnings: result.warnings }
  } catch (error) {
    return { gate: 'page-render', ok: false, ms: elapsed(started), diagnostics: [`load-failed: the render check did not run: ${errorText(error)}`], warnings: [] }
  }
}

export async function runPageGates(dir: string, input: PageInput, tools: PageTools, renderCheck: RenderCheck | undefined, folders: PageFolders, kit: PageKit): Promise<PageOutcome> {
  const gates: GateReport[] = []
  const files = await filesGate(join(dir, 'page'))
  gates.push(files)
  if (!files.ok) return { gates }
  const { staging, page } = await stagePage(dir, folders.stagingRoot, kit)
  const shell = await shellHash(kit.core['@berberine/shell'] ?? appShellFolder(), kit.core['@berberine/widget-kit'] ?? appKitFolder())
  const name = `page-${await buildHash(page, kit, shell)}`
  const made = !existsSync(folders.slugDir)
  await mkdir(folders.slugDir, { recursive: true })
  const slugDir = await realpath(folders.slugDir)
  const tmp = join(slugDir, `${name}.tmp`)
  const final = join(slugDir, name)
  let build: PageOutcome['build']
  try {
    await rm(tmp, { recursive: true, force: true })
    const types = await typesGate(staging, tools)
    gates.push(types)
    if (!types.ok) return { gates }
    const { report, built } = await buildGate(staging, input.slug, tmp, Object.keys(kit.extras))
    gates.push(report)
    if (built === undefined) return { gates }
    const render = await renderGate(built, input, renderCheck)
    gates.push(render)
    if (!render.ok) return { gates }
    const reused = existsSync(final)
    if (reused) await utimes(final, new Date(), new Date())
    else await rename(tmp, final)
    await recordPageBuild(slugDir, name, shell)
    build = { name, reused }
    return { gates, build }
  } finally {
    await rm(tmp, { recursive: true, force: true })
    await rm(staging, { recursive: true, force: true })
    if (build === undefined && made) await rmdir(slugDir).catch(() => undefined)
  }
}
