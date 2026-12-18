/**
 * skins.switch: the skin setting `skin.mode` of the settings file. The service `mcpSettings` is the only writer of the
 * file; these functions give it the read and the write of the key `skin`, and keep each other key.
 * @module skin-setting
 */

/** The values of `skin.mode`. `system` follows the appearance of the Mac. A missing key means `system`. */
export const SKIN_MODES = ['system', 'light', 'dark'] as const

/** One value of `skin.mode`. */
export type SkinMode = (typeof SKIN_MODES)[number]

/** The answer of a read of the skin setting, or `settings-unreadable` for a file that does not parse. */
export type SkinResult = { ok: true, mode: SkinMode } | { ok: false, code: 'settings-unreadable', message: string }

/** The answer of a write of the skin setting. A refusal leaves the settings file as it was. */
export type SetSkinResult = { ok: true, mode: SkinMode } | { ok: false, code: 'bad-skin' | 'settings-unreadable' | 'write-failed', message: string }

/** The settings file as JSON, or the reason that it can not be used. */
type Load = () => Promise<{ raw: Record<string, unknown> } | { error: string }>

/** The skin mode in the parsed file. A missing key and a value that is not a skin mode give `system`. */
function modeOf(raw: Record<string, unknown>): SkinMode {
  const skin = raw.skin
  const mode = typeof skin === 'object' && skin !== null ? (skin as Record<string, unknown>).mode : undefined
  return SKIN_MODES.find((value) => value === mode) ?? 'system'
}

/** Read the skin setting. */
export async function readSkin(load: Load, file: string): Promise<SkinResult> {
  const loaded = await load()
  if ('error' in loaded) return { ok: false, code: 'settings-unreadable', message: `${loaded.error}. The skin can not change until you fix or remove ${file}.` }
  return { ok: true, mode: modeOf(loaded.raw) }
}

/**
 * Write `skin.mode` with `write`, and keep each other key.
 * @returns the mode, or `bad-skin` for a value that is not a skin mode, `settings-unreadable`, or the refusal of `write`.
 */
export async function writeSkin(load: Load, file: string, mode: string, write: (next: Record<string, unknown>) => Promise<{ ok: false, code: 'write-failed', message: string } | undefined>): Promise<SetSkinResult> {
  const skinMode = SKIN_MODES.find((value) => value === mode)
  if (skinMode === undefined) return { ok: false, code: 'bad-skin', message: `the skin is one of ${SKIN_MODES.join(', ')}, not ${JSON.stringify(mode)}. The skin did not change.` }
  const loaded = await load()
  if ('error' in loaded) return { ok: false, code: 'settings-unreadable', message: `${loaded.error}. The skin did not change. Fix or remove ${file}.` }
  const skin = typeof loaded.raw.skin === 'object' && loaded.raw.skin !== null ? loaded.raw.skin as Record<string, unknown> : {}
  return await write({ ...loaded.raw, skin: { ...skin, mode: skinMode } }) ?? { ok: true, mode: skinMode }
}
