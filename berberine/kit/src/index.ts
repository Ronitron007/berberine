import { lstat, mkdir, readdir, readFile, readlink, realpath, rename, rm, symlink, writeFile, appendFile, copyFile } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import { dirname, join } from 'node:path'
import { Service } from '@deepseek-ai/cordis'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-app-boot'
import { withFileLock } from '@deepseek-ai/dsh-atomic-write'
import { dshHomePath } from '@deepseek-ai/dsh-home-paths'
import { z } from 'zod'
import { appCoreFolders, appReactIsFolder, CORE, firstManifestText, isCore, isLinked, pnpmfileText, REACT_IS, repositoryPnpm, workspaceText } from './folder.ts'
import type { CoreName } from './folder.ts'
import { immaturePackage, logBlock, NOT_FOUND_CODES, outputTail, passed, pnpmCode, refusedPackage, runPnpm, wasRefused } from './pnpm.ts'
import type { PnpmCommand, PnpmRun } from './pnpm.ts'
const startupMark = (name: string, fields: Readonly<Record<string, string | number | boolean>> = {}): void => { if (process.connected) process.send?.({ type: 'berberine-startup', mark: { ...fields, name, at: Date.now() } }, () => {}) }

export { CORE } from './folder.ts'
export type { CoreName } from './folder.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    kit: KitService
  }
}

export const name = 'berberine-kit'

export interface Config {
  dir?: string
  settingsFile?: string
}

const KEPT_VERSIONS = 3
const OFFLINE_LIMIT_MS = 120_000
const CHANGE_LIMIT_MS = 600_000
const LOCK_WAIT_MS = 2 * CHANGE_LIMIT_MS + 60_000
const NAME = /^(?:@[a-z0-9][a-z0-9._~-]*\/)?[a-z0-9][a-z0-9._~-]*$/
const SPEC = /^((?:@[a-z0-9][a-z0-9._~-]*\/)?[a-z0-9][a-z0-9._~-]*)(?:@([0-9A-Za-z.^~<>=|*+ -]+))?$/
const EXACT = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/
const VERSION_LIMIT_MS = 30_000
const PNPM_MAJOR = 11
const VERSION_DIR = /^[1-9]\d{0,8}$/
const WHOLE_MARK = '.berberine-kit-whole'

export type KitErrorCode = 'in-core' | 'not-found' | 'install-failed' | 'kit-unavailable'

export class KitError extends Error {
  readonly code: KitErrorCode
  readonly pnpmCode: string | undefined
  readonly package: string | undefined

  constructor(code: KitErrorCode, message: string, options: { pnpmCode?: string | undefined, package?: string | undefined } = {}) {
    super(message)
    this.name = 'KitError'
    this.code = code
    this.pnpmCode = options.pnpmCode
    this.package = options.package
  }
}

export interface KitPackage {
  name: string
  version: string
}

export type KitStatus = 'starting' | 'ready' | 'changing' | 'unavailable'

export type KitChangeTarget = { kind: 'add', spec: string } | { kind: 'remove', name: string }

export type KitChange = KitChangeTarget & { startedAt: number }

export interface KitChangeError {
  code: KitErrorCode
  message: string
  pnpmCode?: string
  package?: string
}

export type KitLastChange = KitChangeTarget & { endedAt: number } & ({ version: number } | { error: KitChangeError })

export interface KitState {
  version: number | undefined
  available: boolean
  reason?: string
  status: KitStatus
  change?: KitChange
  last?: KitLastChange
  core: KitPackage[]
  extras: KitPackage[]
}

export interface KitFolders {
  version: number
  core: Record<string, string>
  extras: Record<string, string>
  reactIs: string
}

type Availability = { available: true } | { available: false, reason: string }

const settingsSchema = z.object({ kit: z.object({ refuseBuilds: z.array(z.string()).optional() }).optional() })

const errorText = (error: unknown): string => error instanceof Error ? error.message : String(error)

function changeErrorOf(error: unknown): KitChangeError {
  if (!(error instanceof KitError)) return { code: 'install-failed', message: errorText(error) }
  return {
    code: error.code,
    message: error.message,
    ...(error.pnpmCode === undefined ? {} : { pnpmCode: error.pnpmCode }),
    ...(error.package === undefined ? {} : { package: error.package }),
  }
}

function linkedError(name: string): KitError {
  const what = isCore(name) ? 'is in the core of the kit' : 'is linked to the copy of the app and is not an allowed page import'
  return new KitError('in-core', `${name} ${what}, which only an app update changes`, { package: name })
}

const targetText = (target: KitChangeTarget): string => target.kind === 'add' ? `add ${target.spec}` : `remove ${target.name}`

async function manifestDependencies(dir: string): Promise<Record<string, string>> {
  const manifest = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8')) as { dependencies?: Record<string, string> }
  return manifest.dependencies ?? {}
}

export class KitService extends Service {
  private readonly dir: string
  private readonly settingsFile: string
  private readonly pnpm: PnpmCommand | Error
  private pnpmVersion: string | undefined
  private readonly abort = new AbortController()
  private availability: Availability = { available: false, reason: 'the kit has not started' }
  private core: Record<CoreName, string> | undefined
  private reactIs: string | undefined
  private readonly started: Promise<void>
  private startDone = false
  private queue: Promise<unknown> = Promise.resolve()
  private readonly taken: { target: KitChangeTarget, startedAt: number }[] = []
  private lastChange: KitLastChange | undefined

  constructor(ctx: Context, options: { dir: string, settingsFile: string, pnpm: PnpmCommand | Error }) {
    super(ctx, 'kit')
    this.dir = options.dir
    this.settingsFile = options.settingsFile
    this.pnpm = options.pnpm
    this.started = this.start()
  }

  private versionDir(n: number): string {
    return join(this.dir, 'versions', String(n))
  }

  private locked<T>(work: () => Promise<T>): Promise<T> {
    return withFileLock(join(this.dir, 'current'), work, { waitMs: LOCK_WAIT_MS, signal: this.abort.signal })
  }

  private async start(): Promise<void> {
    startupMark('kit-start')
    try {
      [this.core, this.reactIs] = [appCoreFolders(), appReactIsFolder()]
      await mkdir(join(this.dir, 'versions'), { recursive: true })
      this.pnpmVersion = await this.checkPnpm()
      const message = await this.locked(() => this.startLocked())
      this.availability = { available: true }
      this.ctx.logger.info(`${message} (pnpm ${this.pnpmVersion})`)
    } catch (error) {
      this.availability = { available: false, reason: errorText(error) }
      this.ctx.logger.warn(`kit: the widget kit is unavailable, so a widget with page/ does not install: ${errorText(error)}`)
    } finally {
      this.startDone = true
      startupMark('kit-end', { available: this.availability.available })
    }
  }

  private async otherLockHolder(): Promise<number | undefined> {
    const text = await readFile(join(this.dir, 'current.lock'), 'utf8').catch(() => undefined)
    const pid = text === undefined ? Number.NaN : Number.parseInt(text, 10)
    if (!Number.isSafeInteger(pid) || pid <= 0 || pid === process.pid) return undefined
    try {
      process.kill(pid, 0)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ESRCH') return undefined
    }
    return pid
  }

  private async checkPnpm(): Promise<string> {
    const run = await this.pnpmIn(undefined, ['--version'], VERSION_LIMIT_MS)
    const version = run.output.split('\n').map((line) => line.trim()).find((line) => /^\d+\.\d+\.\d+/.test(line))
    if (!passed(run) || version === undefined) throw new Error(`pnpm gave no version${this.codeText(run)}: ${outputTail(run, 300)}`)
    if (Number(version.split('.')[0]) !== PNPM_MAJOR) throw new Error(`the kit runs only pnpm ${String(PNPM_MAJOR)}, and the pnpm of this host is ${version}`)
    return version
  }

  private async startLocked(): Promise<string> {
    for (const entry of await readdir(this.dir)) if (entry.startsWith('.current-')) await rm(join(this.dir, entry), { force: true })
    const current = await this.currentVersion()
    if (current === undefined) {
      await this.makeFirst()
      return 'kit: made kit version 1 with the core only'
    }
    await this.dropNewer(current)
    const dir = this.versionDir(current)
    await this.linkCore(dir)
    if (!await this.whole(dir)) {
      const run = await this.pnpmIn(dir, ['install', '--offline', '--frozen-lockfile', '--config.trust-lockfile=true'], OFFLINE_LIMIT_MS)
      if (!passed(run)) throw new Error(`the offline install of kit version ${String(current)} failed${this.codeText(run)}: ${outputTail(run, 600)}`)
      await this.markWhole(dir)
    }
    return `kit: kit version ${String(current)} is ready`
  }

  private codeText(run: PnpmRun): string {
    const code = pnpmCode(run.output)
    if (code !== undefined) return ` with ${code}`
    if (run.spawnError !== undefined) return `: pnpm did not start (${run.spawnError})`
    return run.timedOut ? ': the time limit stopped pnpm' : ` with exit code ${String(run.exitCode)}`
  }

  private async pnpmIn(dir: string | undefined, args: readonly string[], timeoutMs: number): Promise<PnpmRun> {
    if (this.pnpm instanceof Error) throw this.pnpm
    const run = await runPnpm(this.pnpm, dir ?? this.dir, args, timeoutMs, this.abort.signal)
    if (dir === undefined) return run
    await appendFile(join(dir, 'pnpm.log'), logBlock(run)).catch((error: unknown) => {
      this.ctx.logger.warn(`kit: the log of the pnpm run in ${dir} was not written`, error)
    })
    return run
  }

  private async whole(dir: string): Promise<boolean> {
    return (await lstat(join(dir, 'node_modules', WHOLE_MARK)).catch(() => undefined))?.isFile() === true
  }

  private async markWhole(dir: string): Promise<void> {
    await mkdir(join(dir, 'node_modules'), { recursive: true })
    await writeFile(join(dir, 'node_modules', WHOLE_MARK), '')
  }

  private async currentVersion(): Promise<number | undefined> {
    const link = join(this.dir, 'current')
    let target: string
    try {
      target = await readlink(link)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
      throw error
    }
    const match = /^versions\/([1-9]\d{0,8})$/.exec(target)
    if (match?.[1] === undefined || (await lstat(join(this.dir, target, 'package.json')).catch(() => undefined)) === undefined) {
      throw new Error(`the link ${link} names ${JSON.stringify(target)}, which is not a kit version. Remove the link to make kit version 1 again`)
    }
    return Number(match[1])
  }

  private async makeFirst(): Promise<void> {
    const dir = this.versionDir(1)
    await rm(dir, { recursive: true, force: true })
    await mkdir(dir, { recursive: true })
    try {
      await writeFile(join(dir, 'package.json'), firstManifestText())
      await writeFile(join(dir, 'pnpm-workspace.yaml'), workspaceText())
      await writeFile(join(dir, '.pnpmfile.cjs'), pnpmfileText([]))
      await this.linkCore(dir)
      const run = await this.pnpmIn(dir, ['install', '--offline'], OFFLINE_LIMIT_MS)
      if (!passed(run)) throw new Error(`the install of kit version 1 failed${this.codeText(run)}: ${outputTail(run, 600)}`)
      await this.markWhole(dir)
      await this.pointCurrent(1)
    } catch (error) {
      await rm(dir, { recursive: true, force: true })
      throw error
    }
  }

  private async dropNewer(current: number): Promise<void> {
    for (const entry of await readdir(join(this.dir, 'versions'))) {
      if (VERSION_DIR.test(entry) && Number(entry) > current) await rm(join(this.dir, 'versions', entry), { recursive: true, force: true })
    }
  }

  private async linkCore(dir: string): Promise<void> {
    const core = this.core
    const reactIs = this.reactIs
    if (core === undefined || reactIs === undefined) throw new Error('the core folders of the app are not known')
    const targets: [string, string][] = [...CORE.map((name): [string, string] => [name, core[name]]), [REACT_IS, reactIs]]
    for (const [name, target] of targets) {
      const link = join(dir, 'core', name)
      if (await readlink(link).catch(() => undefined) === target) continue
      await mkdir(dirname(link), { recursive: true })
      const temp = `${link}.${randomBytes(6).toString('hex')}.tmp`
      await symlink(target, temp, 'dir')
      await rename(temp, link)
    }
  }

  private async pointCurrent(n: number): Promise<void> {
    const temp = join(this.dir, `.current-${randomBytes(6).toString('hex')}`)
    await symlink(`versions/${String(n)}`, temp, 'dir')
    await rename(temp, join(this.dir, 'current'))
  }

  private async prune(): Promise<void> {
    const versions = (await readdir(join(this.dir, 'versions'))).filter((entry) => VERSION_DIR.test(entry)).map(Number).sort((a, b) => b - a)
    for (const n of versions.slice(KEPT_VERSIONS)) {
      await rm(this.versionDir(n), { recursive: true, force: true }).catch((error: unknown) => {
        this.ctx.logger.warn(`kit: the old kit version ${String(n)} was not removed`, error)
      })
    }
  }

  private async refusedBuilds(): Promise<string[]> {
    let text: string
    try {
      text = await readFile(this.settingsFile, 'utf8')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
      throw new KitError('install-failed', `the settings file ${this.settingsFile} could not be read, so the refused packages are not known and the kit did not change: ${errorText(error)}`)
    }
    let parsed: unknown
    try {
      parsed = JSON.parse(text)
    } catch (error) {
      throw new KitError('install-failed', `the settings file ${this.settingsFile} is not JSON, so the refused packages are not known and the kit did not change: ${errorText(error)}`)
    }
    const checked = settingsSchema.safeParse(parsed)
    if (!checked.success) {
      throw new KitError('install-failed', `the settings file ${this.settingsFile} does not match { "kit": { "refuseBuilds": ["<package name>"] } }, so the kit did not change: ${z.prettifyError(checked.error)}`)
    }
    return checked.data.kit?.refuseBuilds ?? []
  }

  private serial<T>(work: () => Promise<T>): Promise<T> {
    const next = this.queue.then(work, work)
    this.queue = next.catch(() => undefined)
    return next
  }

  private changeError(run: PnpmRun, name: string): KitError {
    const code = pnpmCode(run.output)
    const tail = outputTail(run)
    if (code !== undefined && NOT_FOUND_CODES.has(code)) return new KitError('not-found', `npm has no package or version for ${name}: ${tail}`, { pnpmCode: code, package: name })
    if (wasRefused(run.output)) {
      const refused = refusedPackage(run.output)
      return new KitError('install-failed', `kit.refuseBuilds refuses ${refused ?? 'a package'}, which the change needs, so the kit did not change: ${tail}`, { pnpmCode: code, package: refused })
    }
    if (code === 'ERR_PNPM_NO_MATURE_MATCHING_VERSION') {
      const young = immaturePackage(run.output)
      return new KitError('install-failed', `the version of ${young ?? name} is newer than 24 hours (minimumReleaseAge), so the kit did not change: ${tail}`, { pnpmCode: code, package: young ?? name })
    }
    return new KitError('install-failed', `pnpm failed for ${name}${this.codeText(run)}, so the kit did not change: ${tail}`, { pnpmCode: code, package: name })
  }

  private change(target: KitChangeTarget, edit: (dir: string) => Promise<string>): Promise<KitState> {
    const item = { target, startedAt: Date.now() }
    this.taken.push(item)
    return this.serial(async () => {
      let ended = false
      const end = (result: { version: number } | { error: unknown }): void => {
        if (ended) return
        ended = true
        this.endChange(item, result)
      }
      try {
        await this.started
        if (this.core === undefined || this.pnpmVersion === undefined) throw new KitError('kit-unavailable', `the widget kit is unavailable: ${this.unavailableReason()}`)
        return await this.locked(async () => {
          end({ version: await this.changeLocked(edit) })
          return this.readNow()
        })
      } catch (error) {
        end({ error })
        throw error
      }
    })
  }

  private endChange(item: { target: KitChangeTarget, startedAt: number }, result: { version: number } | { error: unknown }): void {
    const index = this.taken.indexOf(item)
    if (index >= 0) this.taken.splice(index, 1)
    const next = this.taken[0]
    if (index === 0 && next !== undefined) next.startedAt = Date.now()
    if ('version' in result) {
      this.lastChange = { ...item.target, endedAt: Date.now(), version: result.version }
      return
    }
    const error = changeErrorOf(result.error)
    this.lastChange = { ...item.target, endedAt: Date.now(), error }
    this.ctx.logger.warn(`kit: the change ${targetText(item.target)} failed with ${error.code}, so the kit did not change: ${error.message}`)
  }

  private async changeLocked(edit: (dir: string) => Promise<string>): Promise<number> {
    const current = await this.currentVersion().catch(() => undefined)
    if (current === undefined) throw new KitError('kit-unavailable', `the widget kit has no version: ${this.unavailableReason()}`)
    const refused = await this.refusedBuilds()
    const next = current + 1
    const from = this.versionDir(current)
    const dir = this.versionDir(next)
    await rm(dir, { recursive: true, force: true })
    await mkdir(dir, { recursive: true })
    let done: string
    try {
      await copyFile(join(from, 'package.json'), join(dir, 'package.json'))
      await copyFile(join(from, 'pnpm-lock.yaml'), join(dir, 'pnpm-lock.yaml'))
      await writeFile(join(dir, 'pnpm-workspace.yaml'), workspaceText())
      await writeFile(join(dir, '.pnpmfile.cjs'), pnpmfileText(refused))
      await this.linkCore(dir)
      done = await edit(dir)
      await this.markWhole(dir)
      await this.pointCurrent(next)
    } catch (error) {
      await rm(dir, { recursive: true, force: true })
      throw error
    }
    this.availability = { available: true }
    this.ctx.logger.info(`kit: kit version ${String(next)} ${done}`)
    await this.prune().catch((error: unknown) => { this.ctx.logger.warn('kit: the old kit versions were not pruned', error) })
    return next
  }

  private unavailableReason(): string {
    return this.availability.available ? 'the kit has no current version' : this.availability.reason
  }

  add(spec: string): Promise<KitState> {
    const match = SPEC.exec(spec)
    const name = match?.[1]
    if (name === undefined || spec.length > 300) return Promise.reject(new KitError('not-found', `${JSON.stringify(spec)} is not an npm package name with an optional version or range`, { package: spec }))
    if (isLinked(name)) return Promise.reject(linkedError(name))
    return this.change({ kind: 'add', spec }, async (dir) => {
      const run = await this.pnpmIn(dir, ['add', '--save-exact', spec], CHANGE_LIMIT_MS)
      if (!passed(run)) throw this.changeError(run, name)
      const saved = (await manifestDependencies(dir))[name]
      if (saved !== undefined && EXACT.test(saved)) return `added ${name}@${saved}`
      const installed = (JSON.parse(await readFile(join(dir, 'node_modules', name, 'package.json'), 'utf8')) as { version?: unknown }).version
      if (typeof installed !== 'string' || !EXACT.test(installed)) throw new KitError('install-failed', `pnpm installed no exact version of ${name}, so the kit did not change`, { package: name })
      const pin = await this.pnpmIn(dir, ['add', '--save-exact', `${name}@${installed}`], CHANGE_LIMIT_MS)
      if (!passed(pin)) throw this.changeError(pin, name)
      return `added ${name}@${installed}`
    })
  }

  remove(name: string): Promise<KitState> {
    if (isLinked(name)) return Promise.reject(linkedError(name))
    if (!NAME.test(name)) return Promise.reject(new KitError('not-found', `${JSON.stringify(name)} is not an npm package name`, { package: name }))
    return this.change({ kind: 'remove', name }, async (dir) => {
      if ((await manifestDependencies(dir))[name] === undefined) throw new KitError('not-found', `the kit has no extra ${name}`, { package: name })
      const run = await this.pnpmIn(dir, ['remove', name], CHANGE_LIMIT_MS)
      if (!passed(run)) throw this.changeError(run, name)
      return `removed ${name}`
    })
  }

  async read(): Promise<KitState> {
    await this.started
    return this.readNow()
  }

  snapshot(): Promise<KitState> {
    return this.readNow()
  }

  private async readNow(): Promise<KitState> {
    const head = this.taken[0]
    const status: KitStatus = !this.startDone ? 'starting' : head !== undefined ? 'changing' : this.availability.available ? 'ready' : 'unavailable'
    const memory = {
      ...(this.availability.available ? { available: true } : { available: false, reason: this.availability.reason }),
      status,
      ...(head === undefined ? {} : { change: { ...head.target, startedAt: head.startedAt } }),
      ...(this.lastChange === undefined ? {} : { last: this.lastChange }),
    }
    const version = await this.currentVersion().catch(() => undefined)
    const core: KitPackage[] = []
    for (const name of CORE) {
      const folder = this.core?.[name]
      const found = folder === undefined ? undefined : await readFile(join(folder, 'package.json'), 'utf8').then((text) => (JSON.parse(text) as { version?: unknown }).version, () => undefined)
      core.push({ name, version: typeof found === 'string' ? found : 'unknown' })
    }
    const extras: KitPackage[] = []
    if (version !== undefined) {
      for (const [name, spec] of Object.entries(await manifestDependencies(this.versionDir(version)))) {
        if (!isCore(name)) extras.push({ name, version: spec })
      }
    }
    return { version, ...memory, core, extras }
  }

  async folders(): Promise<KitFolders> {
    if (!this.startDone) throw new KitError('kit-unavailable', 'the widget kit is not ready: its start runs, and the start can wait for a change of another process')
    if (!this.availability.available) throw new KitError('kit-unavailable', `the widget kit is unavailable: ${this.availability.reason}`)
    const holder = await this.otherLockHolder()
    if (holder !== undefined) throw new KitError('kit-unavailable', `the widget kit is not ready: the process ${String(holder)} holds its lock and changes it now`)
    const version = await this.currentVersion()
    if (version === undefined || this.core === undefined || this.reactIs === undefined) throw new KitError('kit-unavailable', 'the widget kit has no version')
    const dir = this.versionDir(version)
    const extras: Record<string, string> = {}
    for (const name of Object.keys(await manifestDependencies(dir))) {
      if (!isCore(name)) extras[name] = await realpath(join(dir, 'node_modules', name))
    }
    return { version, core: { ...this.core }, extras, reactIs: this.reactIs }
  }

  async stop(): Promise<void> {
    this.abort.abort()
    await this.started
    await this.queue
  }
}

export function apply(ctx: Context, config: Config = {}): void {
  let pnpm: PnpmCommand | Error
  try {
    pnpm = ctx.get('profileContext')?.packageManager ?? repositoryPnpm()
  } catch (error) {
    pnpm = error instanceof Error ? error : new Error(String(error))
  }
  const kit = new KitService(ctx, {
    dir: config.dir ?? dshHomePath('berberine', 'kit'),
    settingsFile: config.settingsFile ?? dshHomePath('berberine', 'settings.json'),
    pnpm,
  })
  ctx.effect(() => () => kit.stop(), 'kit: the pnpm runs of the widget kit')
}
