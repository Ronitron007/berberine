/**
 * The two switches of kit matching (spec `kit_matching`, S10): `kitMatching.askFirst` and `kitMatching.scanAtInstall`
 * of the settings file. They are not MCP modes, so `berberine_modes` never lists them. The tools read them at each
 * call, and only `McpSettingsService.setKitMatching` writes them.
 * @module @berberine/mcp/kit-matching-settings
 */

import { z } from 'zod'
import { loadSettingsFile } from './settings-service.ts'

/** The key `kitMatching` of the settings file. Other keys belong to other readers, so the schema is not strict. */
const kitMatchingSchema = z.object({ kitMatching: z.object({ askFirst: z.boolean().optional(), scanAtInstall: z.boolean().optional() }).optional() })

/**
 * The switches as the next tool call reads them. A key that is absent is `undefined`: the tools then keep the behavior
 * from before kit matching. `set` is true when the file gives at least one of the two keys.
 */
export interface KitMatchingSetting {
  file: string
  set: boolean
  askFirst: boolean | undefined
  scanAtInstall: boolean | undefined
  /** The file exists and does not parse, also when only its key `kitMatching` does not match. Each switch is then absent. */
  error?: string
}

/** The answer of `McpSettingsService.setKitMatching`. A refusal leaves the settings file as it was. */
export type SetKitMatchingResult =
  | { ok: true, setting: KitMatchingSetting }
  | { ok: false, code: 'settings-unreadable' | 'write-failed', message: string }

/** A change of the switches: each key that it gives replaces the key in the file. */
export interface KitMatchingChange {
  askFirst?: boolean
  scanAtInstall?: boolean
}

/** The settings file with its switches, or the reason that it can not be used. */
export type KitMatchingFile = { raw: Record<string, unknown>, setting: KitMatchingSetting } | { error: string }

/** Read the settings file and its key `kitMatching`, with the parse of the MCP tools. */
export async function loadKitMatching(file: string): Promise<KitMatchingFile> {
  const loaded = await loadSettingsFile(file)
  if ('error' in loaded) return loaded
  const checked = kitMatchingSchema.safeParse(loaded.raw)
  if (!checked.success) return { error: `the settings file does not match { "kitMatching": { "askFirst": true, "scanAtInstall": true } }: ${z.prettifyError(checked.error)}` }
  const askFirst = checked.data.kitMatching?.askFirst
  const scanAtInstall = checked.data.kitMatching?.scanAtInstall
  return { raw: loaded.raw, setting: { file, set: askFirst !== undefined || scanAtInstall !== undefined, askFirst, scanAtInstall } }
}

/**
 * The switches at this moment. A missing file or key gives `set` false. A file that does not parse also gives each
 * switch absent, with `error`, so a broken file never changes what the agent sees.
 */
export async function readKitMatching(file: string): Promise<KitMatchingSetting> {
  const loaded = await loadKitMatching(file)
  if ('error' in loaded) return { file, set: false, askFirst: undefined, scanAtInstall: undefined, error: loaded.error }
  return loaded.setting
}

/**
 * The switches after `change`. Both keys are explicit booleans: the first change writes the untouched switch as false,
 * so turning on only `scanAtInstall` gives Version B, `{ askFirst: false, scanAtInstall: true }`.
 */
export function resolveNextKitMatching(current: KitMatchingSetting, change: KitMatchingChange): { askFirst: boolean, scanAtInstall: boolean } {
  return {
    askFirst: change.askFirst ?? current.askFirst ?? false,
    scanAtInstall: change.scanAtInstall ?? current.scanAtInstall ?? false,
  }
}
