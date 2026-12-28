import { randomBytes } from 'node:crypto'
import { chmod, mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { Service } from '@deepseek-ai/cordis'
import type { Context } from '@deepseek-ai/cordis'
import validatePackageName from 'validate-npm-package-name'
import { z } from 'zod'
import { readDockHide, writeDockHide } from './dock-setting.ts'
import type { DockHideResult, SetDockHideResult } from './dock-setting.ts'
import { loadKitMatching, readKitMatching, resolveNextKitMatching } from './kit-matching-settings.ts'
import type { KitMatchingChange, KitMatchingSetting, SetKitMatchingResult } from './kit-matching-settings.ts'
import { readSkin, writeSkin } from './skin-setting.ts'
import type { SetSkinResult, SkinResult } from './skin-setting.ts'
import { readTraceCalls, writeTraceCalls } from './trace-setting.ts'
import type { SetTraceCallsResult, TraceCallsResult } from './trace-setting.ts'

interface ModeSpec {
  readonly name: string
  readonly goal: string
  readonly setting: string | null
  readonly tools: readonly string[]
}

export const MODES = [
  { name: 'interact', goal: 'Use widgets that exist: read them, call their actions, draw in their Slot, and listen for input', setting: null, tools: ['widget_describe', 'widget_call', 'widget_changes', 'widget_await', 'widget_screenshot'] },
  { name: 'create', goal: 'Make a widget, or change its code, for example to add a Slot, a shared query, or a subscription', setting: 'modes.create', tools: ['widget_template', 'widget_install', 'widget_reload', 'widget_remove'] },
  { name: 'window', goal: 'Read and change the window of a widget: its layer, lock, position, size, and minimised state. Turn a widget on or off', setting: 'modes.window', tools: ['window_get', 'window_set', 'widget_turn_on', 'widget_turn_off'] },
  { name: 'memory', goal: 'Save in a widget how to use it, or when the user wants it used, for each next agent: add, edit, and remove these texts', setting: 'modes.memory', tools: ['widget_memory'] },
] as const satisfies readonly ModeSpec[]
type Mode = (typeof MODES)[number]
type ModeName = Mode['name']
type GatedSpec = Extract<Mode, { setting: string }>
export type GatedMode = GatedSpec['name']
export const MODE_NAMES = MODES.map((mode) => mode.name) as [ModeName, ...ModeName[]]
export const SETTING_OF = Object.fromEntries(MODES.filter((mode): mode is GatedSpec => mode.setting !== null).map((mode) => [mode.name, mode.setting])) as Record<GatedMode, string>

const settingsSchema = z.object({ modes: z.object({ create: z.boolean().optional(), window: z.boolean().optional(), memory: z.boolean().optional() }).optional() })

interface Settings {
  on: Record<GatedMode, boolean>
  error?: string
}

type SettingsFile = { raw: Record<string, unknown>, settings: z.infer<typeof settingsSchema> } | { error: string }

export async function loadSettingsFile(file: string): Promise<SettingsFile> {
  let text: string
  try {
    text = await readFile(file, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { raw: {}, settings: {} }
    return { error: `the settings file could not be read: ${error instanceof Error ? error.message : String(error)}` }
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch (error) {
    return { error: `the settings file is not JSON: ${error instanceof Error ? error.message : String(error)}` }
  }
  const checked = settingsSchema.safeParse(parsed)
  if (!checked.success) return { error: `the settings file does not match { "modes": { "create": true, "window": true, "memory": true } }: ${z.prettifyError(checked.error)}` }
  return { raw: parsed as Record<string, unknown>, settings: checked.data }
}

const kitSettingsSchema = z.object({ kit: z.object({ refuseBuilds: z.array(z.string()).optional() }).optional() })

function badPackageName(name: string): string | undefined {
  const checked = validatePackageName(name)
  if (checked.validForNewPackages || checked.validForOldPackages) return undefined
  return checked.errors.join(', ')
}

async function loadRefuseBuilds(file: string): Promise<{ raw: Record<string, unknown>, names: string[] } | { error: string }> {
  const loaded = await loadSettingsFile(file)
  if ('error' in loaded) return loaded
  const checked = kitSettingsSchema.safeParse(loaded.raw)
  if (!checked.success) return { error: `the settings file does not match { "kit": { "refuseBuilds": ["<package name>"] } }: ${z.prettifyError(checked.error)}` }
  return { raw: loaded.raw, names: checked.data.kit?.refuseBuilds ?? [] }
}

export async function readSettings(file: string): Promise<Settings> {
  const allOn: Settings['on'] = { create: true, window: true, memory: true }
  const loaded = await loadSettingsFile(file)
  if ('error' in loaded) return { on: allOn, error: loaded.error }
  const modes = loaded.settings.modes
  return { on: { create: modes?.create ?? true, window: modes?.window ?? true, memory: modes?.memory ?? true } }
}

export interface PortFile {
  port: number
  nonce: string
  pid: number
  started: number
}

export async function writeFileAtomic(path: string, text: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 })
  const temp = `${path}.${randomBytes(4).toString('hex')}.tmp`
  await writeFile(temp, text, { mode: 0o600 })
  await chmod(temp, 0o600)
  await rename(temp, path)
}

export interface ModeSetting {
  name: string
  goal: string
  setting: string | null
  on: boolean
}

export interface ModeSettings {
  file: string
  modes: ModeSetting[]
  error?: string
}

export interface PortSetting {
  file: string
  port?: number
  error?: string
}

export type SetModeRefusal = 'unknown-mode' | 'settings-unreadable' | 'write-failed'

export type SetModeResult = { ok: true, settings: ModeSettings } | { ok: false, code: SetModeRefusal, message: string }

export interface RefuseBuildsSetting {
  file: string
  names: string[]
}

export type RefuseBuildsResult = { ok: true, setting: RefuseBuildsSetting } | { ok: false, code: 'settings-unreadable', message: string }

export type SetRefuseBuildsRefusal = 'bad-name' | 'settings-unreadable' | 'write-failed'

export type SetRefuseBuildsResult = { ok: true, setting: RefuseBuildsSetting } | { ok: false, code: SetRefuseBuildsRefusal, message: string }

export class McpSettingsService extends Service {
  private readonly settingsFile: string
  private readonly portFile: string
  private writes: Promise<unknown> = Promise.resolve()

  private readonly lastRequestAt: ReadonlyMap<string, number>

  constructor(ctx: Context, settingsFile: string, portFile: string, lastRequestAt: ReadonlyMap<string, number> = new Map()) {
    super(ctx, 'mcpSettings')
    this.settingsFile = settingsFile
    this.portFile = portFile
    this.lastRequestAt = lastRequestAt
  }

  lastRequests(): Record<string, number> {
    return Object.fromEntries(this.lastRequestAt)
  }

  async modes(): Promise<ModeSettings> {
    const settings = await readSettings(this.settingsFile)
    const modes = MODES.map((mode) => ({ name: mode.name, goal: mode.goal, setting: mode.setting, on: mode.setting === null ? true : settings.on[mode.name] }))
    return settings.error === undefined ? { file: this.settingsFile, modes } : { file: this.settingsFile, modes, error: settings.error }
  }

  setMode(mode: string, on: boolean): Promise<SetModeResult> {
    const run = async (): Promise<SetModeResult> => {
      if (!Object.hasOwn(SETTING_OF, mode)) return { ok: false, code: 'unknown-mode', message: `no setting turns the mode ${JSON.stringify(mode)} off; the gated modes are ${Object.keys(SETTING_OF).join(', ')}` }
      const loaded = await loadSettingsFile(this.settingsFile)
      if ('error' in loaded) return { ok: false, code: 'settings-unreadable', message: `${loaded.error}. The switch did not change the file. Fix or remove ${this.settingsFile}.` }
      const modes = (loaded.raw.modes ?? {}) as Record<string, unknown>
      const next = { ...loaded.raw, modes: { ...modes, [mode]: on } }
      try {
        await writeFileAtomic(this.settingsFile, `${JSON.stringify(next, null, 2)}\n`)
      } catch (error) {
        return { ok: false, code: 'write-failed', message: `the settings file ${this.settingsFile} was not written, so it is as it was: ${error instanceof Error ? error.message : String(error)}` }
      }
      return { ok: true, settings: await this.modes() }
    }
    return this.queued(run)
  }

  async refuseBuilds(): Promise<RefuseBuildsResult> {
    const loaded = await loadRefuseBuilds(this.settingsFile)
    if ('error' in loaded) return { ok: false, code: 'settings-unreadable', message: `${loaded.error}. The refuse list can not change until you fix or remove ${this.settingsFile}.` }
    return { ok: true, setting: { file: this.settingsFile, names: loaded.names } }
  }

  setRefuseBuilds(names: readonly string[]): Promise<SetRefuseBuildsResult> {
    const run = async (): Promise<SetRefuseBuildsResult> => {
      const bad = names.flatMap((name) => {
        const reason = badPackageName(name)
        return reason === undefined ? [] : [`${JSON.stringify(name)} (${reason})`]
      })
      if (bad.length > 0) {
        return { ok: false, code: 'bad-name', message: `the refuse list takes only names that npm accepts, and npm does not accept ${bad.join(', ')}. The list did not change.` }
      }
      const loaded = await loadRefuseBuilds(this.settingsFile)
      if ('error' in loaded) return { ok: false, code: 'settings-unreadable', message: `${loaded.error}. The refuse list did not change. Fix or remove ${this.settingsFile}.` }
      const unique = [...new Set(names)]
      const kit = (loaded.raw.kit ?? {}) as Record<string, unknown>
      const next = { ...loaded.raw, kit: { ...kit, refuseBuilds: unique } }
      try {
        await writeFileAtomic(this.settingsFile, `${JSON.stringify(next, null, 2)}\n`)
      } catch (error) {
        return { ok: false, code: 'write-failed', message: `the settings file ${this.settingsFile} was not written, so it is as it was: ${error instanceof Error ? error.message : String(error)}` }
      }
      return { ok: true, setting: { file: this.settingsFile, names: unique } }
    }
    return this.queued(run)
  }

  kitMatching(): Promise<KitMatchingSetting> {
    return readKitMatching(this.settingsFile)
  }

  setKitMatching(change: KitMatchingChange): Promise<SetKitMatchingResult> {
    const run = async (): Promise<SetKitMatchingResult> => {
      const loaded = await loadKitMatching(this.settingsFile)
      if ('error' in loaded) return { ok: false, code: 'settings-unreadable', message: `${loaded.error}. The switch did not change the file. Fix or remove ${this.settingsFile}.` }
      const next = resolveNextKitMatching(loaded.setting, change)
      const kitMatching = (loaded.raw.kitMatching ?? {}) as Record<string, unknown>
      try {
        await writeFileAtomic(this.settingsFile, `${JSON.stringify({ ...loaded.raw, kitMatching: { ...kitMatching, ...next } }, null, 2)}\n`)
      } catch (error) {
        return { ok: false, code: 'write-failed', message: `the settings file ${this.settingsFile} was not written, so it is as it was: ${error instanceof Error ? error.message : String(error)}` }
      }
      return { ok: true, setting: { file: this.settingsFile, set: true, ...next } }
    }
    return this.queued(run)
  }

  skin(): Promise<SkinResult> { return readSkin(() => loadSettingsFile(this.settingsFile), this.settingsFile) }

  setSkin(mode: string): Promise<SetSkinResult> {
    return this.queued(() => writeSkin(() => loadSettingsFile(this.settingsFile), this.settingsFile, mode, (next) => this.replaceSettings(next)))
  }

  dockHide(): Promise<DockHideResult> { return readDockHide(() => loadSettingsFile(this.settingsFile), this.settingsFile) }

  setDockHide(hide: boolean): Promise<SetDockHideResult> {
    return this.queued(() => writeDockHide(() => loadSettingsFile(this.settingsFile), this.settingsFile, hide, (next) => this.replaceSettings(next)))
  }

  traceCalls(): Promise<TraceCallsResult> { return readTraceCalls(() => loadSettingsFile(this.settingsFile), this.settingsFile) }

  setTraceCalls(on: boolean): Promise<SetTraceCallsResult> {
    return this.queued(() => writeTraceCalls(() => loadSettingsFile(this.settingsFile), this.settingsFile, on, (next) => this.replaceSettings(next)))
  }

  private async replaceSettings(next: Record<string, unknown>): Promise<{ ok: false, code: 'write-failed', message: string } | undefined> {
    try {
      await writeFileAtomic(this.settingsFile, `${JSON.stringify(next, null, 2)}\n`)
      return undefined
    } catch (error) {
      return { ok: false, code: 'write-failed', message: `the settings file ${this.settingsFile} was not written, so it is as it was: ${error instanceof Error ? error.message : String(error)}` }
    }
  }

  private queued<T>(run: () => Promise<T>): Promise<T> {
    const result = this.writes.then(run)
    this.writes = result.catch(() => undefined) // ignore-error: the caller of run gets the error; the queue only waits for it
    return result
  }

  async port(): Promise<PortSetting> {
    let text: string
    try {
      text = await readFile(this.portFile, 'utf8')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { file: this.portFile, error: 'the port file does not exist yet: the MCP port is not open' }
      return { file: this.portFile, error: `the port file could not be read: ${error instanceof Error ? error.message : String(error)}` }
    }
    let port: unknown
    try {
      port = (JSON.parse(text) as Partial<PortFile> | null)?.port
    } catch (error) {
      return { file: this.portFile, error: `the port file is not JSON: ${error instanceof Error ? error.message : String(error)}` }
    }
    if (typeof port !== 'number' || !Number.isSafeInteger(port) || port <= 0 || port > 65535) return { file: this.portFile, error: 'the port file holds no port' }
    return { file: this.portFile, port }
  }
}
