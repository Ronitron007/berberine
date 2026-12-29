import { execFile } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { lstat, mkdir, mkdtemp, readdir, readFile, readlink, realpath, rename, rm, rmdir, stat, symlink, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { homedir, tmpdir } from 'node:os'
import { basename, dirname, isAbsolute, join, resolve } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type { BundleInfo, ChangeResult, PluginEntryId, PluginInfo } from '@deepseek-ai/dsh-plugin-manager/types'
import type { ProgramRecord } from '@berberine/widgets'
import { optionalLines, type GapRule } from './contract-gaps.ts'
import { CONTRACT_GAP, gateNextStep, TYPE_ERROR } from './gate-next-step.ts'
import type { Doer, EventLog } from './event-log.ts'
import { endlessLoops } from './loop-check.ts'
import { outputGate, registeredReturns, RETURNS_FILE, type WidgetReturns } from './output-gate.ts'
import type { StoredLines } from './list-answer.ts'
import { rowsError } from './reach.ts'
import { PAGE_BUILD, PAGE_BUILD_TMP, runPageGates } from './page-gate.ts'
import type { PageGateName, PageKit, RenderCheck } from './page-gate.ts'
import { PAGE_RECORD, PAGE_RECORD_TMP, prunePageRecord, sourceHash } from './shell-hash.ts'
import { copyPart, copySource, hasPage, isInside, isWidgetSource, markLateCopy, SOURCE_COPY, sourceFolder, type SourceFolder } from './source-copy.ts'
import { storedDataWarnings } from './stored-data-check.ts'
import { testGate } from './test-gate.ts'
import type { TestRunWidget } from './testrun-child.ts'

const require = createRequire(import.meta.url)

const LINT_LIMIT_MS = 60_000
const MAX_DIAGNOSTICS = 20
const LIVE_WAIT_MS = 5_000
const META_FILE = 'berberine-widget.json'
const LEGACY_SEEDS_DIR = '.seeds'
const SOURCE_FILE = /\.(?:[cm]?[jt]s|[jt]sx)$/
const PAGE_DIR = 'page'
const PAGE_BUILDS_KEPT = 3
const PAGE_STAGING = '.page-staging'
const TURNED_OFF_FILE = '.turned-off.json'
const PAGE_LINK_TMP = /^\.page-link-/
const SLUG_DIR = /^[a-z0-9][a-z0-9-]{0,62}$/

export interface PageState {
  root: string
  pages: Record<string, string>
}

export type GateName = 'compile' | 'lint' | 'output' | 'test' | PageGateName

export interface GateReport {
  gate: GateName
  ok: boolean
  ms: number
  diagnostics: string[]
  warnings: string[]
}

export type CreationErrorCode =
  | 'bad-source'
  | 'gate-failed'
  | 'slug-taken'
  | 'slug-changed'
  | 'install-failed'
  | 'not-installed'
  | 'creation-unavailable'
  | 'kit-unavailable'
  | 'data-held'

export class CreationError extends Error {
  readonly code: CreationErrorCode
  readonly gate: GateName | undefined
  readonly diagnostics: string[]
  readonly nextStep: string | undefined

  constructor(code: CreationErrorCode, message: string, options: { gate?: GateName, diagnostics?: string[], nextStep?: string } = {}) {
    super(message)
    this.name = 'CreationError'
    this.code = code
    this.gate = options.gate
    this.diagnostics = options.diagnostics ?? []
    this.nextStep = options.nextStep
  }
}

export interface InstallOutcome {
  slug: string
  replaced: boolean
  application: ChangeResult['application']
  programUpdated: boolean
  gates: GateReport[]
  warnings: string[]
  page?: string
  turnedOff?: { code: 'turned-off', message: string }
}

type InstalledBundle = Pick<BundleInfo, 'name' | 'installed' | 'source'>

interface WidgetMeta extends StoredLines {
  slug: string
  source: string
  sourceHash?: string
  page?: string | null
  installedAt: string
}

interface BundleOrigin {
  recorded: string
  copy: string
  hash: string
  page: string | null
}

interface InstalledSource {
  meta: WidgetMeta
  bundle: string
}

export interface CreationServices {
  readonly pluginManager: {
    installBundle(spec: string): Promise<ChangeResult>
    removeBundle(name: string): Promise<ChangeResult>
    listBundles(): Promise<BundleInfo[]>
    listPlugins(): Promise<PluginInfo[]>
    setPluginEnabled(id: PluginEntryId, enabled: boolean): Promise<ChangeResult>
  }
  readonly profileDir: string
  readonly installAnchor?: string
  readonly widgets: Context['widgets']
  readonly records: Context['widgetRecords']
  readonly events: Pick<EventLog, 'record'>
  readonly logger: Pick<Context['logger'], 'warn'>
  readonly renderCheck?: RenderCheck | undefined
  readonly onPages?: ((state: PageState) => void) | undefined
  readonly kit?: (() => PageKitSource | undefined) | undefined
}

export interface PageKitSource {
  folders(): Promise<PageKit>
}

interface Toolchain {
  esbuild: typeof import('esbuild')
  oxlint: string
  tsgolint: string
  zod: string
  child: string
  outputChild: string
  widgetTypes: string
  template: string
  pageTemplate: string
}

let toolchain: Toolchain | undefined

export function physicalPath(path: string): string {
  const unpacked = path.replace(/([\\/])app\.asar(?=[\\/])/u, '$1app.asar.unpacked')
  if (unpacked !== path && !existsSync(unpacked)) {
    throw new Error(`packaged gate asset is missing from app.asar.unpacked: ${unpacked}`)
  }
  return unpacked
}

export function seedRoot(): string {
  return join(physicalPath(dirname(require.resolve('@berberine/mcp/package.json'))), 'widget', 'seed')
}

function tools(): Toolchain {
  if (toolchain !== undefined) return toolchain
  const asarRoot = dirname(require.resolve('@berberine/mcp/package.json'))
  const unpackedRoot = physicalPath(asarRoot)
  const tsgolintRequire = createRequire(require.resolve('oxlint-tsgolint/package.json'))
  const binary = `tsgolint${process.platform === 'win32' ? '.exe' : ''}`
  toolchain = {
    esbuild: require(physicalPath(require.resolve('esbuild'))) as typeof import('esbuild'),
    oxlint: physicalPath(join(dirname(require.resolve('oxlint/package.json')), 'bin', 'oxlint')),
    tsgolint: physicalPath(tsgolintRequire.resolve(`@oxlint-tsgolint/${process.platform}-${process.arch}/${binary}`)),
    zod: physicalPath(dirname(require.resolve('zod/package.json'))),
    child: join(asarRoot, 'lib', 'testrun-child.js'),
    outputChild: join(unpackedRoot, 'lib', 'output-child.js'),
    widgetTypes: join(unpackedRoot, 'widget', 'widget.d.ts'),
    template: join(unpackedRoot, 'widget', 'template', 'src', 'index.ts'),
    pageTemplate: join(unpackedRoot, 'widget', 'template', 'page'),
  }
  return toolchain
}

const elapsed = (started: number): number => Math.round(performance.now() - started)
const hashText = (text: string): string => createHash('sha256').update(text).digest('hex')
const errorText = (error: unknown): string => error instanceof Error ? error.message : String(error)

export const bundleName = (slug: string): string => `berberine-agent-${slug}`

export const secondBundleName = (slug: string): string => `berberine-agent-${slug}.b`

export const legacyBundleName = (slug: string): string => `berberine-widget-${slug}`

const bundleNamesOf = (slugs: readonly string[]): Set<string> => new Set(slugs.flatMap((slug) => [bundleName(slug), secondBundleName(slug), legacyBundleName(slug)]))

export async function templateFiles(slug: string, title: string): Promise<{ path: string, text: string }[]> {
  const text = await readFile(tools().template, 'utf8')
  const fixed = ['index.html', 'main.tsx', 'styles.css']
  const examples = ['child.tsx', 'library.tsx']
  const read = (name: string): Promise<string> => readFile(join(tools().pageTemplate, name), 'utf8')
  return [
    { path: 'src/index.ts', text: text.replaceAll('__SLUG__', slug).replaceAll("'__TITLE__'", () => JSON.stringify(title)) },
    ...await Promise.all([
      ...fixed.map(async (name) => ({ path: `page/${name}`, text: await read(name) })),
      ...examples.map(async (name) => ({ path: `page/${name}`, text: (await read(name)).replaceAll('__SLUG__', slug) })),
    ]),
  ]
}

export function widgetTypesText(): Promise<string> {
  return readFile(tools().widgetTypes, 'utf8')
}

const givenFolder = (dir: string): SourceFolder => ({ from: 'folder', folder: dir, recorded: dir })

async function requireSource(dir: string): Promise<void> {
  if (!isAbsolute(dir)) throw new CreationError('bad-source', `the folder ${JSON.stringify(dir)} is not an absolute path`)
  if (!await isWidgetSource(dir)) throw new CreationError('bad-source', `the folder ${dir} has no src/index.ts`)
}

async function stage(dir: string): Promise<string> {
  await requireSource(dir)
  const staging = await realpath(await mkdtemp(join(tmpdir(), 'berberine-gates-')))
  await copyPart(dir, 'src', staging)
  return staging
}

async function writeConfigs(staging: string, gaps: GapRule): Promise<{ tsconfig: string, oxlintrc: string }> {
  const t = tools()
  const widgetTypes = gaps === 'warn' ? join(staging, 'widget.d.ts') : t.widgetTypes
  if (gaps === 'warn') await writeFile(widgetTypes, optionalLines(await widgetTypesText()))
  const tsconfig = join(staging, 'tsconfig.json')
  await writeFile(tsconfig, JSON.stringify({
    compilerOptions: {
      target: 'es2024',
      module: 'esnext',
      moduleResolution: 'bundler',
      strict: true,
      noEmit: true,
      skipLibCheck: true,
      types: [],
      lib: ['es2024', 'dom'],
      paths: { zod: [t.zod] },
    },
    files: [widgetTypes],
    include: ['src/**/*'],
  }, null, 2))
  const oxlintrc = join(staging, 'oxlintrc.json')
  const timer = (name: string, use: string): { name: string, message: string } => ({ name, message: `a raw ${name} is not owned by the widget, so it runs on after the widget stops. Use ${use}.` })
  const timers = [
    timer('setTimeout', 'ctx.timeout(callback, ms)'),
    timer('setInterval', 'ctx.interval(callback, ms)'),
    timer('setImmediate', 'ctx.timeout(callback, 0)'),
    timer('queueMicrotask', 'ctx.timeout(callback, 0)'),
  ]
  await writeFile(oxlintrc, JSON.stringify({
    plugins: ['typescript'],
    categories: { correctness: 'off' },
    options: { typeAware: true },
    rules: {
      'typescript/no-floating-promises': 'error',
      'typescript/no-misused-promises': 'error',
      'no-restricted-globals': ['error', ...timers],
      'no-restricted-properties': ['error', ...timers.map(({ name, message }) => ({ property: name, message }))],
    },
  }, null, 2))
  return { tsconfig, oxlintrc }
}

async function compileGate(staging: string): Promise<{ report: GateReport, inputs: string[] }> {
  const started = performance.now()
  try {
    const built = await tools().esbuild.build({
      absWorkingDir: staging,
      entryPoints: [join(staging, 'src', 'index.ts')],
      outfile: join(staging, 'out', 'index.js'),
      bundle: true,
      platform: 'node',
      format: 'esm',
      target: 'node22',
      tsconfig: join(staging, 'tsconfig.json'),
      logLevel: 'silent',
      metafile: true,
    })
    const inputs = Object.keys(built.metafile.inputs).filter((file) => file.startsWith('src/') && SOURCE_FILE.test(file))
    return { report: { gate: 'compile', ok: true, ms: elapsed(started), diagnostics: [], warnings: [] }, inputs }
  } catch (error) {
    const errors = (error as { errors?: { text: string, location?: { file: string, line: number, column: number } | null }[] }).errors
    const diagnostics = errors === undefined
      ? [errorText(error)]
      : errors.map(({ text, location }) => location == null ? text : `${location.file}:${String(location.line)}:${String(location.column + 1)}: ${text}`)
    return { report: { gate: 'compile', ok: false, ms: elapsed(started), diagnostics: diagnostics.slice(0, MAX_DIAGNOSTICS), warnings: [] }, inputs: [] }
  }
}

async function lintGate(staging: string, configs: { tsconfig: string, oxlintrc: string }, inputs: string[]): Promise<GateReport> {
  const started = performance.now()
  const t = tools()
  const args = [t.oxlint, '-c', configs.oxlintrc, '--type-aware', '--type-check', '--tsconfig', configs.tsconfig, '--format', 'unix', 'src']
  const { code, output } = await new Promise<{ code: number, output: string }>((resolve) => {
    execFile(process.execPath, args, {
      cwd: staging,
      encoding: 'utf8',
      timeout: LINT_LIMIT_MS,
      maxBuffer: 1 << 24,
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', OXLINT_TSGOLINT_PATH: t.tsgolint },
    }, (error, stdout, stderr) => {
      const exit = error === null ? 0 : typeof error.code === 'number' ? error.code : 1
      const reason = error !== null && typeof error.code !== 'number' ? `${error.message}\n` : ''
      resolve({ code: exit, output: `${reason}${stdout}${stderr}` })
    })
  })
  const loops: string[] = []
  for (const file of inputs) loops.push(...endlessLoops(file, await readFile(join(staging, file), 'utf8')))
  if (code === 0 && loops.length === 0) return { gate: 'lint', ok: true, ms: elapsed(started), diagnostics: [], warnings: [] }
  const lines = output.split('\n').map((line) => line.trim()).filter((line) => /^[^\s:]+:\d+:\d+: /.test(line))
  const diagnostics = [...loops, ...lines]
  if (code !== 0 && lines.length === 0) diagnostics.push(`oxlint exited with ${String(code)}: ${output.trim().slice(-600)}`)
  return { gate: 'lint', ok: false, ms: elapsed(started), diagnostics: diagnostics.slice(0, MAX_DIAGNOSTICS), warnings: [] }
}

async function pageKit(source: (() => PageKitSource | undefined) | undefined): Promise<PageKit> {
  const kit = source?.()
  if (kit === undefined) throw new CreationError('kit-unavailable', 'the host has no widget kit, so a widget with page/ can not install; nothing was installed')
  try {
    return await kit.folders()
  } catch (error) {
    if ((error as { code?: unknown } | null)?.code === 'kit-unavailable') throw new CreationError('kit-unavailable', `${errorText(error)}; nothing was installed`)
    throw error
  }
}

function relativize(report: GateReport, staging: string): GateReport {
  const strip = (line: string): string => line.replaceAll(`${staging}/`, '')
  return { ...report, diagnostics: report.diagnostics.map(strip), warnings: report.warnings.map(strip) }
}

export interface GatesOutcome {
  gates: GateReport[]
  code?: string
  widget?: TestRunWidget
  returns?: WidgetReturns
  page?: { name: string, reused: boolean }
}

export interface PageRoots {
  slugDir: (slug: string) => string
  stagingRoot: string
}

export async function runGates(dir: string, pages: PageRoots, renderCheck?: RenderCheck, kit?: () => PageKitSource | undefined, gaps: GapRule = 'refuse'): Promise<GatesOutcome> {
  const staging = await stage(dir)
  try {
    const configs = await writeConfigs(staging, gaps)
    const t = tools()
    const gates: GateReport[] = []
    const { report: compileReport, inputs } = await compileGate(staging)
    const compiled = relativize(compileReport, staging)
    gates.push(compiled)
    if (!compiled.ok) return { gates }
    const linted = relativize(await lintGate(staging, configs, inputs), staging)
    gates.push(linted)
    if (!linted.ok) {
      const onlyGaps = gaps === 'refuse' && linted.diagnostics.some((line) => TYPE_ERROR.test(line)) && (await lintGate(staging, await writeConfigs(staging, 'warn'), inputs)).ok
      const gap = onlyGaps
        ? (await testGate(staging, t.child)).report.diagnostics.find((line) => CONTRACT_GAP.test(line))
        : undefined
      return { gates: gap === undefined ? gates : [compiled, { ...linted, diagnostics: [gap, ...linted.diagnostics] }] }
    }
    const code = await readFile(join(staging, 'out', 'index.js'), 'utf8')
    const { report: outputReport, types } = await outputGate(staging, configs.tsconfig, t.outputChild, gaps)
    gates.push(relativize(outputReport, staging))
    if (!outputReport.ok) return { gates }
    const { report, run, widget, answers } = await testGate(staging, t.child, gaps)
    gates.push(relativize(report, staging))
    if (widget === undefined) return { gates }
    const returns = registeredReturns(types, run?.actions ?? [], widget.slug)
    if (!await hasPage(dir)) return { gates, code, widget, returns }
    const packages = await pageKit(kit)
    const page = await runPageGates(dir, { slug: widget.slug, program: widget.program, catalog: widget.catalog, answers }, { oxlint: t.oxlint, tsgolint: t.tsgolint }, renderCheck,
      { slugDir: pages.slugDir(widget.slug), stagingRoot: pages.stagingRoot }, packages)
    gates.push(...page.gates)
    if (page.build === undefined) return { gates }
    return { gates, code, widget, returns, page: page.build }
  } finally {
    await rm(staging, { recursive: true, force: true })
  }
}

function patchText(name: string, disabled: boolean): string {
  return ['- insert:', `    - id: ${name}`, `      name: ${name}`, ...(disabled ? ['      disabled: true'] : []), ''].join('\n')
}

const isPageEntry = (entry: string): boolean => entry === PAGE_DIR || entry === PAGE_RECORD || PAGE_BUILD.test(entry)

async function clearFolder(folder: string, keepPage: boolean): Promise<void> {
  if (!keepPage) {
    await rm(folder, { recursive: true, force: true })
    return
  }
  const entries = await readdir(folder).catch((): string[] => [])
  for (const entry of entries) if (!isPageEntry(entry)) await rm(join(folder, entry), { recursive: true, force: true })
  if (!entries.some(isPageEntry)) await rmdir(folder).catch(() => undefined)
}

async function writeBundle(folder: string, name: string, widget: TestRunWidget, code: string, returns: WidgetReturns, origin: BundleOrigin, keepPage: boolean, disabled: boolean): Promise<void> {
  await clearFolder(folder, keepPage)
  await mkdir(folder, { recursive: true })
  await writeFile(join(folder, 'package.json'), `${JSON.stringify({
    name,
    version: '1.0.0',
    private: true,
    description: `berberine widget ${widget.title}`,
    type: 'module',
    exports: './index.js',
    dsh: { bundle: { patch: './cordis.patch.yml' } },
  }, null, 2)}\n`)
  await writeFile(join(folder, 'index.js'), code)
  await writeFile(join(folder, RETURNS_FILE), JSON.stringify(returns))
  await writeFile(join(folder, 'cordis.patch.yml'), patchText(name, disabled))
  const meta: WidgetMeta = { slug: widget.slug, source: origin.recorded, sourceHash: origin.hash, page: origin.page, installedAt: new Date().toISOString(), title: widget.title, ...(widget.about === null ? {} : { about: widget.about }) }
  await writeFile(join(folder, META_FILE), `${JSON.stringify(meta, null, 2)}\n`)
  await rename(origin.copy, join(folder, SOURCE_COPY))
}

function resultDiagnostics(result: ChangeResult): string[] {
  const out: string[] = [`application: ${result.application} at ${result.stage}`]
  if (result.error !== undefined) out.push(`error: ${JSON.stringify(result.error).slice(0, 1_500)}`)
  if (result.restartReason !== undefined) out.push(`restartReason: ${result.restartReason}`)
  const pnpm = result.packageResult?.output
  if (result.application === 'failed' && typeof pnpm === 'string' && pnpm !== '') out.push(`pnpm: ${pnpm.trim().slice(-800)}`)
  for (const warning of result.warnings ?? []) out.push(`warning: ${warning}`)
  return out
}

export class WidgetInstaller {
  private queue: Promise<unknown> = Promise.resolve()
  readonly root: string
  private sentPages: string | undefined

  constructor(private readonly services: CreationServices) {
    this.root = join(services.profileDir, 'berberine-widgets')
    void this.serial(async () => {
      await this.sweepPages()
      await this.copyMissingSources()
      await this.matchPages()
    })
  }

  private async sweepPages(): Promise<void> {
    await rm(join(this.root, PAGE_STAGING), { recursive: true, force: true }).catch(() => undefined)
    for (const slug of await readdir(this.root).catch((): string[] => [])) {
      const folder = join(this.root, slug)
      for (const entry of await readdir(folder).catch((): string[] => [])) {
        if (PAGE_BUILD_TMP.test(entry) || PAGE_LINK_TMP.test(entry) || PAGE_RECORD_TMP.test(entry)) await rm(join(folder, entry), { recursive: true, force: true }).catch(() => undefined)
      }
    }
  }

  private async copyMissingSources(): Promise<void> {
    for (const entry of (await readdir(this.root).catch((): string[] => [])).sort()) { // ignore-error: a profile with no agent widget has no such folder
      const bundle = join(this.root, entry)
      if (!existsSync(join(bundle, META_FILE)) || existsSync(join(bundle, SOURCE_COPY))) continue
      try {
        const { source, sourceHash: installed } = JSON.parse(await readFile(join(bundle, META_FILE), 'utf8')) as WidgetMeta
        if (!await isWidgetSource(source)) continue
        const copy = await this.snapshot(source)
        try {
          if (await sourceHash(copy) !== installed) await markLateCopy(copy)
          await rename(copy, join(bundle, SOURCE_COPY))
        } finally {
          await rm(copy, { recursive: true, force: true })
        }
      } catch (error) {
        this.services.logger.warn(`mcp: the source of the widget in ${bundle} was not copied; the next host start tries again`, error)
      }
    }
  }

  private async matchPages(): Promise<void> {
    for (const slug of await readdir(this.root).catch((): string[] => [])) { // ignore-error: a profile with no agent widget has no such folder
      if (!SLUG_DIR.test(slug)) continue
      try {
        const running = await this.runningName(slug)
        if (running === undefined) continue
        const { page } = JSON.parse(await readFile(join(this.folderOfName(slug, running), META_FILE), 'utf8')) as WidgetMeta
        const linked = await readlink(join(this.folderOf(slug), PAGE_DIR)).catch(() => null) // ignore-error: a widget with no page has no link
        if (page === undefined || page === linked || (page !== null && !existsSync(join(this.folderOf(slug), page)))) continue
        await this.linkPage(slug, page ?? undefined)
      } catch (error) {
        this.services.logger.warn(`mcp: the page of ${slug} was not matched with its code; the next host start tries again`, error)
      }
    }
  }

  private async runningName(slug: string): Promise<string | undefined> {
    const installed = await this.installedNames(slug, await this.profileDependencies(bundleNamesOf([slug])))
    const names = installed.filter((name) => existsSync(join(this.folderOfName(slug, name), META_FILE)))
    const live = (): string | undefined => this.registeredName(slug, names, ['live'])
    const replaceWasCut = names.length > 1
    if (replaceWasCut) await this.waitFor(() => live() !== undefined)
    return live() ?? names.find((name) => name === this.services.records.committed(slug)) ?? (replaceWasCut ? undefined : names[0])
  }

  private async notifyPages(): Promise<void> {
    if (this.services.onPages === undefined) return
    const pages: Record<string, string> = {}
    for (const slug of (await readdir(this.root).catch((): string[] => [])).sort()) {
      if (!SLUG_DIR.test(slug)) continue
      const link = join(this.root, slug, PAGE_DIR)
      const info = await lstat(link).catch(() => undefined)
      if (info === undefined) continue
      const target = info.isSymbolicLink() ? await readlink(link).catch(() => undefined) : PAGE_DIR
      if (target !== undefined) pages[slug] = `${basename(target)}@${String(info.mtimeMs)}`
    }
    const state: PageState = { root: this.root, pages }
    const text = JSON.stringify(state)
    if (text === this.sentPages) return
    this.sentPages = text
    this.services.onPages(state)
  }

  serial<T>(work: () => Promise<T>): Promise<T> {
    const job = async (): Promise<T> => {
      try {
        return await work()
      } finally {
        await this.notifyPages()
      }
    }
    const next = this.queue.then(job, job)
    this.queue = next.catch(() => undefined)
    return next
  }

  private folderOf(slug: string): string {
    return join(this.root, slug)
  }

  private folderOfName(slug: string, name: string): string {
    return name === secondBundleName(slug) ? `${this.folderOf(slug)}.b` : this.folderOf(slug)
  }

  private clearBundle(slug: string, name: string): Promise<void> {
    const folder = this.folderOfName(slug, name)
    return clearFolder(folder, folder === this.folderOf(slug))
  }

  private async linkPage(slug: string, build: string | undefined): Promise<string | undefined> {
    const folder = this.folderOf(slug)
    const link = join(folder, PAGE_DIR)
    const current = await lstat(link).catch(() => undefined)
    if (build === undefined) {
      if (current !== undefined) await rm(link, { recursive: !current.isSymbolicLink(), force: true })
      return undefined
    }
    if (current !== undefined && !current.isSymbolicLink()) await rm(link, { recursive: true, force: true })
    const temp = join(folder, `.page-link-${randomBytes(6).toString('hex')}`)
    await symlink(build, temp, 'dir')
    await rename(temp, link)
    await this.prunePages(slug, build)
    return link
  }

  private async prunePages(slug: string, current: string): Promise<void> {
    const folder = this.folderOf(slug)
    const builds: { name: string, at: number }[] = []
    for (const name of await readdir(folder)) {
      if (!PAGE_BUILD.test(name) || name === current) continue
      const info = await stat(join(folder, name)).catch(() => undefined)
      if (info !== undefined) builds.push({ name, at: info.mtimeMs })
    }
    await Promise.all(builds.sort((a, b) => b.at - a.at).slice(PAGE_BUILDS_KEPT - 1).map(({ name }) => rm(join(folder, name), { recursive: true, force: true }))).then(() => prunePageRecord(folder))
  }

  private async dropBuild(slug: string, build: string): Promise<void> {
    const folder = this.folderOf(slug)
    const target = await readlink(join(folder, PAGE_DIR)).catch(() => undefined)
    if (target === build) return
    await rm(join(folder, build), { recursive: true, force: true }).then(() => prunePageRecord(folder))
    await rmdir(folder).catch(() => undefined)
  }

  private async installedNames(slug: string, bundles?: readonly InstalledBundle[]): Promise<string[]> {
    const installed = new Map((bundles ?? await this.services.pluginManager.listBundles()).filter((bundle) => bundle.installed).map((bundle) => [bundle.name, bundle]))
    const names = [bundleName(slug), secondBundleName(slug)].filter((name) => installed.has(name))
    const legacy = installed.get(legacyBundleName(slug))
    if (legacy !== undefined && await this.isAgentFolder(legacy.source, slug)) names.push(legacyBundleName(slug))
    return names
  }

  private async profileDependencies(names: ReadonlySet<string>): Promise<InstalledBundle[]> {
    const profileDir = this.services.profileDir
    const manifest = JSON.parse(await readFile(join(profileDir, 'package.json'), 'utf8')) as
      { dependencies?: Record<string, unknown>, dsh?: { profile?: { bundles?: unknown } } } | null
    const selected = Array.isArray(manifest?.dsh?.profile?.bundles) ? manifest.dsh.profile.bundles as unknown[] : []
    const anchor = this.services.installAnchor
    const shipped = anchor === undefined ? {} : (JSON.parse(await readFile(anchor, 'utf8')) as { dependencies?: Record<string, unknown> } | null)?.dependencies ?? {}
    const out: InstalledBundle[] = []
    for (const [name, spec] of Object.entries(manifest?.dependencies ?? {})) {
      if (!names.has(name) || typeof spec !== 'string') continue
      const packageManifest = await this.packageManifestOf(name, anchor)
      if (packageManifest !== undefined && !packageManifest.patch && !selected.includes(name)) continue
      if (Object.hasOwn(shipped, name)) {
        out.push({ name, installed: true })
        continue
      }
      const packageName = packageManifest?.patch === true ? packageManifest.name ?? name : name
      const local = /^(file|link):(.*)$/s.exec(spec)
      const path = local?.[2]?.replace(/^~(?=$|[\\/])/, () => homedir())
      const localSpec = local === null || path === undefined ? undefined : `${String(local[1])}:${resolve(profileDir, path)}`
      const source = localSpec === undefined ? `${name}@${spec}` : packageName === name ? localSpec : `${name}@${localSpec}`
      out.push({ name, installed: true, source })
    }
    return out
  }

  private async packageManifestOf(name: string, anchor: string | undefined): Promise<{ name: string | undefined, patch: boolean } | undefined> {
    for (const from of [anchor, join(this.services.profileDir, 'package.json')]) {
      if (from === undefined) continue
      for (const searchPath of createRequire(from).resolve.paths(name) ?? []) {
        const file = join(searchPath, name, 'package.json')
        if (!existsSync(file)) continue
        try {
          const parsed = JSON.parse(await readFile(file, 'utf8')) as { name?: unknown, dsh?: { bundle?: { patch?: unknown } } } | null
          return { name: typeof parsed?.name === 'string' ? parsed.name : undefined, patch: parsed?.dsh?.bundle?.patch !== undefined }
        } catch {
          return undefined
        }
      }
    }
    return undefined
  }

  private async isAgentFolder(source: string | undefined, slug: string): Promise<boolean> {
    const local = source === undefined ? null : /^(?:file|link):(.+)$/s.exec(source)
    if (local?.[1] === undefined) return false
    const real = (path: string): Promise<string> => realpath(path).catch(() => resolve(path))
    return await real(local[1]) === await real(this.folderOf(slug))
  }

  private registeredName(slug: string, names: string[], which: ('live' | 'failed' | 'standby')[]): string | undefined {
    const rows = this.services.records.rowsOf(slug)
    for (const kind of which) {
      const row = rows[kind]
      const name = row === undefined ? undefined : names.find((item) => row === item || row.endsWith(`:${item}`))
      if (name !== undefined) return name
    }
    return undefined
  }

  private async migrateSeed(slug: string): Promise<void> {
    const file = join(this.root, LEGACY_SEEDS_DIR, slug)
    let legacy: string
    try {
      legacy = (await readFile(file, 'utf8')).trim()
    } catch {
      return
    }
    if (legacy !== '') await this.services.records.adoptSeed(slug, legacy)
    await rm(file, { force: true })
    await rmdir(join(this.root, LEGACY_SEEDS_DIR)).catch(() => undefined)
  }

  private async installedSource(slug: string, names: string[]): Promise<InstalledSource | undefined> {
    const first = this.registeredName(slug, names, ['live', 'failed', 'standby'])
    for (const name of first === undefined ? names : [first, ...names]) {
      const bundle = this.folderOfName(slug, name)
      try {
        return { meta: JSON.parse(await readFile(join(bundle, META_FILE), 'utf8')) as WidgetMeta, bundle }
      } catch {
        // No folder or no record for this name.
      }
    }
    return undefined
  }

  private async waitFor(test: () => boolean): Promise<boolean> {
    const until = Date.now() + LIVE_WAIT_MS
    while (Date.now() < until) {
      if (test()) return true
      await new Promise((resolve) => { setTimeout(resolve, 100) })
    }
    return false
  }

  private async turnedOffSlugs(): Promise<Set<string>> {
    const file = join(this.root, TURNED_OFF_FILE)
    let text: string
    try {
      text = await readFile(file, 'utf8')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return new Set()
      throw error
    }
    let parsed: unknown
    try {
      parsed = JSON.parse(text)
    } catch {
      parsed = undefined
    }
    if (!Array.isArray(parsed) || !parsed.every((item) => typeof item === 'string')) {
      throw new CreationError('install-failed', `the file ${file} is not a list of slugs, so the Turn off of the operator is not known`, {
        nextStep: `Tell the user that the file ${file} is broken. It lists the widgets that are turned off. The user can delete it and turn those widgets off again.`,
      })
    }
    return new Set(parsed)
  }

  private async writeTurnedOff(slug: string, off: boolean): Promise<boolean> {
    const slugs = await this.turnedOffSlugs()
    if (slugs.has(slug) === off) return false
    if (off) slugs.add(slug)
    else slugs.delete(slug)
    await mkdir(this.root, { recursive: true })
    const file = join(this.root, TURNED_OFF_FILE)
    const temp = `${file}.${randomBytes(4).toString('hex')}.tmp`
    await writeFile(temp, `${JSON.stringify([...slugs].sort())}\n`)
    await rename(temp, file)
    return true
  }

  turn<T>(slug: string, off: boolean, change: () => Promise<T>, doer: Doer): Promise<T> {
    return this.serial(async () => {
      const cleared = !off && await this.writeTurnedOff(slug, false)
      try {
        const result = await change()
        this.services.events.record({ event: 'turned', widget: slug, on: !off }, doer)
        if (off) await this.writeTurnedOff(slug, true)
        return result
      } catch (error) {
        if (cleared && rowsError(error)?.code !== 'change-failed') await this.writeTurnedOff(slug, true)
        throw error
      }
    })
  }

  private async settleRow(name: string, enabled: boolean, diagnostics: string[]): Promise<'same' | 'changed' | false> {
    const row = await this.rowOfName(name)
    if (row === undefined) {
      diagnostics.push(`the row ${name} is not in the Loader after the install`)
      return false
    }
    if (row.enabled === enabled) return 'same'
    const change = await this.services.pluginManager.setPluginEnabled(row.entryId, enabled)
    if (change.application === 'applied') return 'changed'
    diagnostics.push(`the plugin manager did not turn the row ${name} ${enabled ? 'on' : 'off'}: ${resultDiagnostics(change).join('; ')}`)
    return false
  }

  private async rowOfName(name: string): Promise<PluginInfo | undefined> {
    return (await this.services.pluginManager.listPlugins()).find((info) => info.entryId === name || info.entryId.endsWith(`:${name}`))
  }

  private async removeBundleOf(slug: string, name: string): Promise<ChangeResult> {
    const patch = await readFile(join(this.folderOfName(slug, name), 'cordis.patch.yml'), 'utf8').catch(() => '')
    if (name !== legacyBundleName(slug) && /^\s+disabled: true$/m.test(patch)) {
      const row = await this.rowOfName(name)
      if (row?.enabled === true) {
        const change = await this.services.pluginManager.setPluginEnabled(row.entryId, false)
        if (change.application !== 'applied') return change
      }
    }
    return this.services.pluginManager.removeBundle(name)
  }

  private waitLive(slug: string): Promise<boolean> {
    return this.waitFor(() => this.services.widgets.list().some((widget) => widget.slug === slug))
  }

  install(dir: string, doer: Doer): Promise<InstallOutcome> {
    return this.serial(() => this.installRecorded(givenFolder(dir), undefined, 'refuse', doer))
  }

  installWhen(wanted: () => Promise<boolean>, dir: string, doer: Doer): Promise<InstallOutcome | undefined> {
    return this.serial(async () => await wanted() ? this.installRecorded(givenFolder(dir), undefined, 'refuse', doer) : undefined)
  }

  reload(slug: string, doer: Doer): Promise<InstallOutcome> {
    return this.serial(async () => {
      const names = await this.installedNames(slug)
      const installed = await this.installedSource(slug, names)
      if (installed === undefined || names.length === 0) throw new CreationError('not-installed', `no agent widget bundle has the slug ${JSON.stringify(slug)}`)
      const source = await sourceFolder(installed.meta.source, installed.bundle)
      return this.installRecorded(source, slug, doer.by === 'user' ? 'warn' : 'refuse', doer)
    })
  }

  remove(slug: string, doer: Doer): Promise<{ slug: string, application: ChangeResult['application'] }> {
    return this.serial(async () => {
      const installed = await this.installedNames(slug)
      const names = await this.installedSource(slug, installed) === undefined ? [] : installed
      if (names.length === 0) throw new CreationError('not-installed', `no agent widget bundle has the slug ${JSON.stringify(slug)}`)
      let application: ChangeResult['application'] = 'applied'
      const removed: string[] = []
      for (const name of names) {
        const result = await this.removeBundleOf(slug, name)
        if (result.application !== 'applied') {
          const done = removed.length === 0 ? '' : `; ${removed.join(', ')} was removed`
          throw new CreationError('install-failed', `the plugin manager did not remove ${name}${done}`, { diagnostics: resultDiagnostics(result) })
        }
        removed.push(name)
        application = result.application
      }
      await rm(this.folderOf(slug), { recursive: true, force: true })
      await rm(this.folderOfName(slug, secondBundleName(slug)), { recursive: true, force: true })
      this.services.records.clearOff(slug)
      this.services.records.commit(slug, undefined)
      this.services.events.record({ event: 'removed', widget: slug }, doer)
      const operator = doer.by === 'user'
      const [turnOn, forget, forgetNotes, forgetMemories] = await Promise.allSettled([
        operator ? this.writeTurnedOff(slug, false) : Promise.resolve(),
        operator ? this.services.records.forgetWindow(slug) : Promise.resolve(),
        operator ? this.services.records.forgetNotes(slug) : Promise.resolve(),
        operator ? this.services.records.forgetNotes(slug, 'when') : Promise.resolve(),
      ])
      const kept = [
        ...(turnOn.status === 'rejected' ? [`its Turn off stays (${errorText(turnOn.reason)})`] : []),
        ...(forget.status === 'rejected' ? [`the window data of its window stays: the minimised state, the layer, the lock, the position, and the size (${errorText(forget.reason)})`] : []),
        ...(forgetNotes.status === 'rejected' ? [`its notes stay (${errorText(forgetNotes.reason)})`] : []),
        ...(forgetMemories.status === 'rejected' ? [`its personal memories stay (${errorText(forgetMemories.reason)})`] : []),
      ]
      if (kept.length > 0) {
        throw new CreationError('install-failed', `the bundles of ${slug} were removed, but ${kept.join(', and ')}`, {
          nextStep: 'The next widget_install of this slug can come up off, minimised, or with the old window data, not the agent defaults. Turn it on or Open it in the main window.',
        })
      }
      return { slug, application }
    })
  }

  private async removeFirst(slug: string, name: string, keep: string): Promise<void> {
    const removal = await this.removeBundleOf(slug, name)
    if (removal.application !== 'applied') {
      throw new CreationError('install-failed', `the plugin manager did not remove the leftover bundle ${name}; ${keep} stays, and nothing was installed`, { diagnostics: resultDiagnostics(removal) })
    }
    if (this.folderOfName(slug, name) !== this.folderOfName(slug, keep)) await this.clearBundle(slug, name)
  }

  private async installRecorded(source: SourceFolder, expected: string | undefined, gaps: GapRule, doer: Doer): Promise<InstallOutcome> {
    const how = expected === undefined ? 'install' : 'reload'
    let widget = expected
    try {
      const outcome = await this.installNow(source, expected, gaps, doer, (slug) => { widget ??= slug })
      this.services.events.record({ event: 'changed', widget: outcome.slug, how, result: 'ok', isNew: !outcome.replaced }, doer)
      return outcome
    } catch (error) {
      const result = error instanceof CreationError ? error.code : 'internal-error'
      const isNew = widget === undefined ? undefined : await this.source(widget).then((source) => source === undefined, () => undefined)
      this.services.events.record({ event: 'changed', widget, how, result, isNew }, doer)
      throw error
    }
  }

  private async requireUsable({ from, folder, recorded }: SourceFolder, slug: string | undefined): Promise<void> {
    if (from === 'none') {
      throw new CreationError('bad-source', `the source folder ${recorded} is gone, and the app has no copy of it; the installed version stays`, {
        nextStep: `The source of ${String(slug)} is lost. To change the widget, write it again in a new folder with the same slug, and call widget_install. Its state stays.`,
      })
    }
    if (from !== 'folder' || !await isInside(this.root, folder)) return
    throw new CreationError('bad-source', `the folder ${folder} belongs to the app, and the next install deletes it; nothing was installed`, {
      nextStep: 'Copy src, and page if there is one, to a new folder of your own. Edit the files there, and call widget_install with that folder. The state stays.',
    })
  }

  private async snapshot(dir: string): Promise<string> {
    await requireSource(dir)
    const staging = join(this.root, PAGE_STAGING)
    await mkdir(staging, { recursive: true })
    const copy = await mkdtemp(join(staging, 'source-'))
    try {
      await copySource(dir, copy)
      return copy
    } catch (error) {
      await rm(copy, { recursive: true, force: true })
      throw new CreationError('install-failed', `the source folder ${dir} was not copied, so nothing was installed: ${errorText(error)}`)
    }
  }

  private async installNow(from: SourceFolder, expected: string | undefined, gaps: GapRule, doer: Doer, onSlug: (slug: string | undefined) => void): Promise<InstallOutcome> {
    const pages: PageRoots = { slugDir: (slug) => this.folderOf(slug), stagingRoot: join(this.root, PAGE_STAGING) }
    await this.requireUsable(from, expected)
    const copy = await this.snapshot(from.folder)
    try {
      const outcome = await runGates(copy, pages, this.services.renderCheck, this.services.kit, gaps)
      onSlug(outcome.widget?.slug)
      const origin: BundleOrigin = { recorded: from.recorded, copy, hash: await sourceHash(copy), page: outcome.page?.name ?? null }
      try {
        return await this.installGated(origin, expected, outcome, doer)
      } catch (error) {
        if (outcome.page !== undefined && !outcome.page.reused && outcome.widget !== undefined) await this.dropBuild(outcome.widget.slug, outcome.page.name)
        throw error
      }
    } finally {
      await rm(copy, { recursive: true, force: true })
    }
  }

  private async installGated(origin: BundleOrigin, expected: string | undefined, outcome: GatesOutcome, doer: Doer): Promise<InstallOutcome> {
    const failed = outcome.gates.find((gate) => !gate.ok)
    if (failed !== undefined || outcome.widget === undefined || outcome.code === undefined || outcome.returns === undefined) {
      const gate = failed?.gate ?? 'test'
      const nextStep = gateNextStep(gate, failed?.diagnostics ?? [])
      throw new CreationError('gate-failed', `the ${gate} gate refused the bundle; nothing was installed`, { gate, diagnostics: failed?.diagnostics ?? ['the test run found no widget'], ...(nextStep === undefined ? {} : { nextStep }) })
    }
    const { widget, code, returns } = outcome
    const { slug } = widget
    if (expected !== undefined && slug !== expected) throw new CreationError('slug-changed', `the source now registers ${JSON.stringify(slug)}, not ${JSON.stringify(expected)}`)
    const warnings = outcome.gates.flatMap((gate) => gate.warnings)
    if (await this.services.records.builtInSlug(slug)) {
      throw new CreationError('slug-taken', `the slug ${JSON.stringify(slug)} is the slug of a built-in widget`)
    }
    let previous = await this.installedNames(slug)
    const replaced = previous.length > 0
    if (!replaced && this.services.widgets.list().some((item) => item.slug === slug && item.off === undefined)) {
      throw new CreationError('slug-taken', `a widget that is not an agent bundle has the slug ${JSON.stringify(slug)}`)
    }
    const held = await this.services.records.heldReason(slug)
    if (replaced && held !== undefined) throw new CreationError('data-held', `${slug}: ${held}; nothing was installed, and the installed version stays`)
    if (held !== undefined) warnings.push(`${slug} is installed, but ${held}. Tell the user to press Start fresh in the berberine panel`)
    this.services.records.clearOff(slug)
    await this.migrateSeed(slug)
    await mkdir(this.root, { recursive: true })
    if (previous.length > 1) {
      const keep = this.registeredName(slug, previous, ['live'])
      if (keep === undefined) {
        throw new CreationError('install-failed', `the bundles ${previous.join(', ')} of ${slug} are installed, and none is live in this Host start; nothing was removed or installed`, {
          nextStep: `No installed version of ${slug} can start. Call widget_remove with the slug ${slug}: it removes both bundles and keeps the state. Then call widget_install again.`,
        })
      }
      for (const leftover of previous.filter((item) => item !== keep)) await this.removeFirst(slug, leftover, keep)
      if (this.services.records.committed(slug) !== keep) this.services.records.commit(slug, keep)
      previous = [keep]
    }
    const old = previous[0]
    const name = old === undefined || old === secondBundleName(slug) ? bundleName(slug) : secondBundleName(slug)
    const folder = this.folderOfName(slug, name)
    const off = (await this.turnedOffSlugs()).has(slug)
    await writeBundle(folder, name, widget, code, returns, origin, folder === this.folderOf(slug), off)

    const hadData = await this.services.records.stateRecord(slug) !== undefined
    const before = await this.services.records.programRecord(slug)
    this.services.records.holdLift(slug)
    try {
      const done = await this.loadNew({ slug, widget, folder, name, old, replaced, before, off, held: held !== undefined, gates: outcome.gates, warnings })
      const page = await this.linkPage(slug, outcome.page?.name).catch((error: unknown) => {
        done.warnings.push(`the page link of the built page was not written into the profile: ${errorText(error)}`)
        return undefined
      })
      if (hadData && !off && doer.by !== 'app') done.warnings.push(...await storedDataWarnings(this.services.widgets, slug, warnings))
      return page === undefined ? done : { ...done, page }
    } finally {
      this.services.records.settleLift(slug, false)
    }
  }

  private async loadNew(job: {
    slug: string
    widget: TestRunWidget
    folder: string
    name: string
    old: string | undefined
    replaced: boolean
    before: ProgramRecord | undefined
    off: boolean
    held: boolean
    gates: GateReport[]
    warnings: string[]
  }): Promise<InstallOutcome> {
    const { slug, widget, folder, name, old, replaced, before, off, held } = job
    const was = this.services.records.committed(slug)
    const result = await this.services.pluginManager.installBundle(folder)
    const diagnostics = resultDiagnostics(result)
    const warnings = [...job.warnings]
    const settled = result.application === 'applied' ? await this.settleRow(name, !off, diagnostics) : false
    let registered = settled !== false
    if (off && settled === 'changed') warnings.push(`the row ${name} started on, because the profile patch turned it on; the installer turned it off, but its code ran once`)
    if (registered && !off) {
      registered = await this.waitFor(() => this.registeredName(slug, [name], held ? ['live', 'standby', 'failed'] : ['live', 'standby']) !== undefined)
      if (!registered) diagnostics.push(`the widget ${slug} of ${name} did not register within ${String(LIVE_WAIT_MS)} ms`)
    }
    if (registered) this.services.records.commit(slug, name)
    if (registered && old !== undefined) {
      const removal = await this.removeBundleOf(slug, old)
      if (removal.application === 'applied') {
        await this.clearBundle(slug, old)
      } else if (this.registeredName(slug, [name], ['live']) !== undefined) {
        warnings.push(`the plugin manager did not remove the old bundle ${old}; the new version is live, and the next install of ${slug} removes the old bundle: ${resultDiagnostics(removal).join('; ')}`)
      } else {
        registered = false
        diagnostics.push(`the plugin manager did not remove the old bundle ${old}: ${resultDiagnostics(removal).join('; ')}`)
      }
    }
    if (registered && off) {
      this.services.records.settleLift(slug, true)
      const ran = settled === 'changed' ? ', but its code ran once at the install' : ''
      const turnedOff = { code: 'turned-off' as const, message: `${slug} is turned off, so the new version is installed off and does not run until it is turned on${ran}; its state stays` }
      return { slug, replaced, application: result.application, programUpdated: false, gates: job.gates, warnings, turnedOff }
    }
    if (registered && await this.waitLive(slug)) {
      this.services.records.settleLift(slug, true)
      const after = await this.services.records.programRecord(slug)
      if (after !== undefined && after.seed === undefined) await this.services.records.adoptSeed(slug, hashText(widget.program))
      const programUpdated = before?.seed !== undefined && after?.seed !== before.seed
      return { slug, replaced, application: result.application, programUpdated, gates: job.gates, warnings }
    }
    if (registered) diagnostics.push(`the widget ${slug} did not show in widget_list within ${String(LIVE_WAIT_MS)} ms`)
    if (this.services.records.committed(slug) !== was) this.services.records.commit(slug, was)

    if ((await this.installedNames(slug)).includes(name)) {
      const undo = await this.removeBundleOf(slug, name)
      if (undo.application !== 'applied') diagnostics.push(`the failed bundle was not removed: ${resultDiagnostics(undo).join('; ')}`)
    }
    this.services.records.clearOff(slug)
    await this.clearBundle(slug, name)
    const stillLive = this.services.widgets.list().some((item) => item.slug === slug && item.off === undefined && item.failed === undefined)
    if (!stillLive) await this.services.records.restoreProgram(slug, before, { by: 'widget_install' })
    this.services.records.settleLift(slug, false)
    if (old !== undefined) diagnostics.push(`the previous bundle ${old} was not removed, and it stays`)
    throw new CreationError('install-failed', `the plugin manager did not apply ${name}`, { diagnostics })
  }

  async source(slug: string): Promise<string | undefined> {
    return (await this.installedSources([slug])).get(slug)?.meta.source
  }

  async sourceFolder(slug: string): Promise<SourceFolder | undefined> {
    const installed = (await this.installedSources([slug])).get(slug)
    return installed === undefined ? undefined : sourceFolder(installed.meta.source, installed.bundle)
  }

  async installedHash(slug: string): Promise<string | undefined> {
    return (await this.installedSources([slug])).get(slug)?.meta.sourceHash
  }

  async stored(slugs: readonly string[]): Promise<ReadonlyMap<string, StoredLines>> {
    const installed = [...await this.installedSources(slugs)]
    return new Map(await Promise.all(installed.map(async ([slug, { meta, bundle }]) => [slug, await this.linesOf(meta, bundle)] as const)))
  }

  private async linesOf(meta: WidgetMeta, bundle: string): Promise<StoredLines> {
    try {
      return { ...meta, source: (await sourceFolder(meta.source, bundle)).folder }
    } catch (error) {
      this.services.logger.warn(`mcp: the record of the widget in ${bundle} names no source folder that reads`, error)
      return meta
    }
  }

  private async installedSources(slugs: readonly string[]): Promise<Map<string, InstalledSource>> {
    const bundles = await this.profileDependencies(bundleNamesOf(slugs))
    const out = new Map<string, InstalledSource>()
    for (const slug of slugs) {
      const names = await this.installedNames(slug, bundles)
      const installed = names.length === 0 ? undefined : await this.installedSource(slug, names)
      if (installed !== undefined) out.set(slug, installed)
    }
    return out
  }
}
