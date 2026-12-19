/**
 * berberine: the skin setting of Electron main (`skins.switch`). The operator picks System, Light, or Dark in the
 * Settings tab. The host writes `skin.mode` of `settings.json` and sends the message `berberine-skin`. Electron main
 * reads the key at its start, before the first window, and is the only writer of `nativeTheme.themeSource`. Each page
 * follows through `prefers-color-scheme`.
 * @module berberine-skin-setting
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/** The IPC message of a change of the skin setting, from the host to Electron main. The answer has the same type and id. */
export const SKIN_MESSAGE = 'berberine-skin'

/** The values of `skin.mode`. `system` follows the appearance of the Mac. */
export const SKIN_MODES = ['system', 'light', 'dark'] as const

/** One value of `skin.mode`. */
export type SkinMode = (typeof SKIN_MODES)[number]

/** The value, when it is a skin mode, else undefined. */
export function parseSkinMode(value: unknown): SkinMode | undefined {
  return SKIN_MODES.find(mode => mode === value)
}

/** The settings file of the MCP server, where the host writes `skin.mode`. */
export function settingsFile(home: string): string {
  return join(home, 'berberine', 'settings.json')
}

/**
 * The skin setting in the settings file. A missing file, a file that does not parse, a missing key, and a value that
 * is not a skin mode each give `system`. Electron main only reads the file.
 */
export function readSkinMode(file: string): SkinMode {
  try {
    const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'))
    if (typeof parsed !== 'object' || parsed === null) return 'system'
    const skin = (parsed as Record<string, unknown>).skin
    if (typeof skin !== 'object' || skin === null) return 'system'
    return parseSkinMode((skin as Record<string, unknown>).mode) ?? 'system'
  } catch {
    return 'system'
  }
}

/** The request of the host, parsed at the IPC boundary, or undefined for a message that is not one. */
export function parseSkinRequest(message: unknown): { callId: number, mode: SkinMode } | undefined {
  if (typeof message !== 'object' || message === null) return undefined
  const { type, callId, mode } = message as Record<string, unknown>
  const skin = parseSkinMode(mode)
  if (type !== SKIN_MESSAGE || typeof callId !== 'number' || !Number.isSafeInteger(callId) || skin === undefined) return undefined
  return { callId, mode: skin }
}
