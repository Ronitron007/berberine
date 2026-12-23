/**
 * The settings file of the MCP server, `$DSH_HOME/berberine/settings.json` (`modes.settings`): the modes, their parse,
 * and the service `mcpSettings` (`main_widget.settings`, `kit.pane`), the only writer of the file. The MCP tools in
 * `index.ts` and the Settings tab of the main widget read the file through the same parse here.
 * @module @berberine/mcp/settings-service
 */

import { randomBytes } from 'node:crypto'
import { chmod, mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { Service } from '@deepseek-ai/cordis'
import type { Context } from '@deepseek-ai/cordis'
import validatePackageName from 'validate-npm-package-name'
import { z } from 'zod'
import { loadKitMatching, readKitMatching, resolveNextKitMatching } from './kit-matching-settings.ts'
import type { KitMatchingChange, KitMatchingSetting, SetKitMatchingResult } from './kit-matching-settings.ts'
import { readSkin, writeSkin } from './skin-setting.ts'
import type { SetSkinResult, SkinResult } from './skin-setting.ts'
import { readTraceCalls, writeTraceCalls } from './trace-setting.ts'
import type { SetTraceCallsResult, TraceCallsResult } from './trace-setting.ts'

interface ModeSpec {
  readonly name: string
  readonly goal: string
  /** The dotted key in the settings file that turns the mode off, or null when the mode is always on. */
  readonly setting: string | null
  readonly tools: readonly string[]
}

/**
 * The modes, in the order of `modes.list`. `kit` and `plugin` join this list when their stage ships.
 * `widget_list` and `widget_guide` are shared and belong to no mode. The mode `window` holds the tools of the
 * window data (`window_manager.tools`) and `widget_turn_on` (`widget_reach.turn_on`), and the mode `memory` the tool of the notes (`contract.notes`).
 */
export const MODES = [
  { name: 'interact', goal: 'Use widgets that exist: read them, call their actions, draw in their Slot, and listen for input', setting: null, tools: ['widget_describe', 'widget_call', 'widget_changes', 'widget_await', 'widget_screenshot'] },
  { name: 'create', goal: 'Make a widget, or change its code, for example to add a Slot, a shared query, or a subscription', setting: 'modes.create', tools: ['widget_template', 'widget_install', 'widget_reload', 'widget_remove'] },
  { name: 'window', goal: 'Read and change the window of a widget: its layer, lock, position, size, and minimised state. Turn on a widget that is off', setting: 'modes.window', tools: ['window_get', 'window_set', 'widget_turn_on'] },
  { name: 'memory', goal: 'Keep notes about how to use a widget, for the next agent: add, edit, and remove them', setting: 'modes.memory', tools: ['widget_memory'] },
] as const satisfies readonly ModeSpec[]
type Mode = (typeof MODES)[number]
type ModeName = Mode['name']
/** A mode that a setting can turn off (`modes.terms`). */
type GatedSpec = Extract<Mode, { setting: string }>
export type GatedMode = GatedSpec['name']
export const MODE_NAMES = MODES.map((mode) => mode.name) as [ModeName, ...ModeName[]]
/** The setting of each gated mode, from {@link MODES}. */
export const SETTING_OF = Object.fromEntries(MODES.filter((mode): mode is GatedSpec => mode.setting !== null).map((mode) => [mode.name, mode.setting])) as Record<GatedMode, string>

/** The settings file (`modes.settings`). Other keys are for later stages; this stage ignores them. */
const settingsSchema = z.object({ modes: z.object({ create: z.boolean().optional(), window: z.boolean().optional(), memory: z.boolean().optional() }).optional() })

/** The settings at one tool call. `error` is set when the file exists and does not parse; then each mode is on. */
interface Settings {
  on: Record<GatedMode, boolean>
  error?: string
}

/**
 * The settings file as it is now: the parsed JSON with each key that it has, or the reason that it can not be used.
 * A missing file is an empty object.
 */
type SettingsFile = { raw: Record<string, unknown>, settings: z.infer<typeof settingsSchema> } | { error: string }

/**
 * Read and check the settings file. The MCP tools and the Settings tab of the main widget read it here, so they can
 * not disagree about a file.
 */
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

/**
 * The key `kit` of the settings file (`kit.settings`), with the parse of `settingsSchema` in `@berberine/kit`, which
 * reads `kit.refuseBuilds` at each change of the kit. Other keys belong to other readers, so the schema is not strict.
 */
const kitSettingsSchema = z.object({ kit: z.object({ refuseBuilds: z.array(z.string()).optional() }).optional() })

/**
 * kit.pane.actions: the reason that npm does not accept `name`, or undefined for a name that npm accepts. The refuse
 * list takes the names of old packages too, such as `JSONStream`: such a package can reach the kit as a dependency of
 * an extra, and the hook of the kit compares exact names (`kit.settings`).
 */
function badPackageName(name: string): string | undefined {
  const checked = validatePackageName(name)
  if (checked.validForNewPackages || checked.validForOldPackages) return undefined
  return checked.errors.join(', ')
}

/**
 * The settings file with its refuse list: the parsed JSON with each key that it has, and the names of
 * `kit.refuseBuilds`. The reason when the file does not parse, also when only its key `kit` does not match.
 */
async function loadRefuseBuilds(file: string): Promise<{ raw: Record<string, unknown>, names: string[] } | { error: string }> {
  const loaded = await loadSettingsFile(file)
  if ('error' in loaded) return loaded
  const checked = kitSettingsSchema.safeParse(loaded.raw)
  if (!checked.success) return { error: `the settings file does not match { "kit": { "refuseBuilds": ["<package name>"] } }: ${z.prettifyError(checked.error)}` }
  return { raw: loaded.raw, names: checked.data.kit?.refuseBuilds ?? [] }
}

/**
 * Read the settings file. A missing file or key means that each mode is on. A file that can not be read or parsed
 * also turns no mode off, so a broken file never locks the agent out; `berberine_modes` reports its error.
 */
export async function readSettings(file: string): Promise<Settings> {
  const allOn: Settings['on'] = { create: true, window: true, memory: true }
  const loaded = await loadSettingsFile(file)
  if ('error' in loaded) return { on: allOn, error: loaded.error }
  const modes = loaded.settings.modes
  return { on: { create: modes?.create ?? true, window: modes?.window ?? true, memory: modes?.memory ?? true } }
}

/** The port file: the port of the host web server, the nonce of this host start, the host process id, and its start time. */
export interface PortFile {
  port: number
  nonce: string
  pid: number
  /** The start of the host process in ms since the epoch, so a reused pid does not count as the owner. */
  started: number
}

/** Replace `path` in one rename with `text`, with mode 0600 in a folder of mode 0700. */
export async function writeFileAtomic(path: string, text: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 })
  const temp = `${path}.${randomBytes(4).toString('hex')}.tmp`
  await writeFile(temp, text, { mode: 0o600 })
  await chmod(temp, 0o600)
  await rename(temp, path)
}

/** One mode in the Settings tab of the main widget (`main_widget.settings`), as the MCP tools read it now. */
export interface ModeSetting {
  name: string
  goal: string
  /** The dotted key that turns the mode off, or null for `interact`, which is always on. */
  setting: string | null
  on: boolean
}

/** The MCP modes of the Settings tab: each mode, and the settings file (`modes.settings`). */
export interface ModeSettings {
  file: string
  modes: ModeSetting[]
  /** The file exists and can not be read, is not JSON, or does not match. Each mode is then on, and no switch writes the file. */
  error?: string
}

/** The MCP port of the Settings tab: the port in `mcp.json` and the path of the file. The nonce never leaves the host. */
export interface PortSetting {
  file: string
  /** Absent when the file is missing or does not hold a port; `error` then tells why. */
  port?: number
  error?: string
}

/** The code of a switch of a mode that did not write the settings file. */
export type SetModeRefusal = 'unknown-mode' | 'settings-unreadable' | 'write-failed'

/** The answer of {@link McpSettingsService.setMode}. A refusal leaves the settings file as it was. */
export type SetModeResult = { ok: true, settings: ModeSettings } | { ok: false, code: SetModeRefusal, message: string }

/** The refused install scripts of the kit section (`kit.settings`): the names of `kit.refuseBuilds`, and the settings file. */
export interface RefuseBuildsSetting {
  file: string
  names: string[]
}

/** The answer of {@link McpSettingsService.refuseBuilds}: the list, or `settings-unreadable` for a file that does not parse. */
export type RefuseBuildsResult = { ok: true, setting: RefuseBuildsSetting } | { ok: false, code: 'settings-unreadable', message: string }

/** The code of a change of the refuse list that did not write the settings file. */
export type SetRefuseBuildsRefusal = 'bad-name' | 'settings-unreadable' | 'write-failed'

/** The answer of {@link McpSettingsService.setRefuseBuilds}. A refusal leaves the settings file as it was. */
export type SetRefuseBuildsResult = { ok: true, setting: RefuseBuildsSetting } | { ok: false, code: SetRefuseBuildsRefusal, message: string }

/**
 * The service `mcpSettings` (`main_widget.settings`): the settings of the MCP server for the Settings tab of the main
 * widget. It reads the settings file with the parse of the tools, so the tab shows what the next tool call uses. A switch
 * writes the file in one rename and keeps each other key. It never writes a file that does not parse: the operator fixes
 * that file by hand. Only the operator calls it, through the main widget, which the MCP tools do not show.
 *
 * It is the only writer of the settings file (`kit.pane.service`): it also writes `kit.refuseBuilds` for the kit
 * section, and the switches `kitMatching` of kit matching (spec `kit_matching`, S10). Each write waits for the one
 * before it, so a mode switch, a change of the refuse list, and a kit matching switch keep each other (`one_turn`).
 */
export class McpSettingsService extends Service {
  // A private field (#) does not work: the caller context reads the service through a proxy.
  private readonly settingsFile: string
  private readonly portFile: string
  /** One write at a time, so two switches do not lose a key: each write reads the file that the last one wrote. */
  private writes: Promise<unknown> = Promise.resolve()

  /** The last request time of each agent name (`connect.host`, `first_run.connect.seen`), owned by `apply`; read only. */
  private readonly lastRequestAt: ReadonlyMap<string, number>

  constructor(ctx: Context, settingsFile: string, portFile: string, lastRequestAt: ReadonlyMap<string, number> = new Map()) {
    super(ctx, 'mcpSettings')
    this.settingsFile = settingsFile
    this.portFile = portFile
    this.lastRequestAt = lastRequestAt
  }

  /**
   * The time (`Date.now()`) of the last authenticated POST on `/mcp` for each agent name, the `agent` of the token
   * handshake (`connect.host`). The times stay after a host restart (`first_run.connect.seen`). The name is the label the
   * caller sent. The adapter check `berberine-check` has no time.
   * @returns a copy, so the caller can not change the map of the server.
   */
  lastRequests(): Record<string, number> {
    return Object.fromEntries(this.lastRequestAt)
  }

  /** Each mode with its state at this moment, as `berberine_modes` gives it. */
  async modes(): Promise<ModeSettings> {
    const settings = await readSettings(this.settingsFile)
    const modes = MODES.map((mode) => ({ name: mode.name, goal: mode.goal, setting: mode.setting, on: mode.setting === null ? true : settings.on[mode.name] }))
    return settings.error === undefined ? { file: this.settingsFile, modes } : { file: this.settingsFile, modes, error: settings.error }
  }

  /**
   * Turn the gated mode `mode` on or off. The next tool call reads the new value, with no restart.
   * @returns the modes after the write, or a refusal: `unknown-mode` for a mode that no setting gates,
   *   `settings-unreadable` for a file that does not parse, or `write-failed`. A refusal writes nothing.
   */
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

  /**
   * kit.settings: the names of `kit.refuseBuilds`, as the next change of the kit reads them. A missing file or key is an
   * empty list.
   * @returns the list, or `settings-unreadable` when the file exists and does not parse, also when only its key `kit`
   *   does not match. The list then can not change until the operator fixes or removes the file.
   */
  async refuseBuilds(): Promise<RefuseBuildsResult> {
    const loaded = await loadRefuseBuilds(this.settingsFile)
    if ('error' in loaded) return { ok: false, code: 'settings-unreadable', message: `${loaded.error}. The refuse list can not change until you fix or remove ${this.settingsFile}.` }
    return { ok: true, setting: { file: this.settingsFile, names: loaded.names } }
  }

  /**
   * kit.pane.actions: set `kit.refuseBuilds` to `names`, in the order given, with each name once. The next change of the
   * kit reads the list; a change that runs now keeps the list that it read.
   * @returns the list after the write, or a refusal: `bad-name` for a name that npm does not accept, also not for an
   *   old package (`validate-npm-package-name`), `settings-unreadable` for a file that does not parse, or
   *   `write-failed`. A refusal writes nothing.
   */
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

  /** kit_matching S10: the switches `kitMatching.askFirst` and `kitMatching.scanAtInstall`, as the next tool call reads them. */
  kitMatching(): Promise<KitMatchingSetting> {
    return readKitMatching(this.settingsFile)
  }

  /**
   * kit_matching S10: change the kit matching switches. The first change writes both keys, with false for the switch
   * that `change` does not give. The next tool call reads the new value, with no restart.
   * @returns the switches after the write, or a refusal: `settings-unreadable` for a file that does not parse, or
   *   `write-failed`. A refusal writes nothing.
   */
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

  /** skins.switch: the skin setting `skin.mode`. A missing file or key, and a value that is not a skin mode, give `system`. */
  skin(): Promise<SkinResult> { return readSkin(() => loadSettingsFile(this.settingsFile), this.settingsFile) }

  /** skins.switch: write `skin.mode` and keep each other key. A refusal (`bad-skin`, `settings-unreadable`, `write-failed`) writes nothing. */
  setSkin(mode: string): Promise<SetSkinResult> {
    return this.queued(() => writeSkin(() => loadSettingsFile(this.settingsFile), this.settingsFile, mode, (next) => this.replaceSettings(next)))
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

  /** Run one write of the settings file after the write before it, so that each write reads the file that the last one wrote. */
  private queued<T>(run: () => Promise<T>): Promise<T> {
    const result = this.writes.then(run)
    this.writes = result.catch(() => undefined) // ignore-error: the caller of run gets the error; the queue only waits for it
    return result
  }

  /** The port in `mcp.json`, which Electron main writes in the desktop app (`safe_host.port`) and a CLI host writes itself. */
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
