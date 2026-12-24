export const SKIN_MODES = ['system', 'light', 'dark'] as const

export type SkinMode = (typeof SKIN_MODES)[number]

export type SkinResult = { ok: true, mode: SkinMode } | { ok: false, code: 'settings-unreadable', message: string }

export type SetSkinResult = { ok: true, mode: SkinMode } | { ok: false, code: 'bad-skin' | 'settings-unreadable' | 'write-failed', message: string }

type Load = () => Promise<{ raw: Record<string, unknown> } | { error: string }>

function modeOf(raw: Record<string, unknown>): SkinMode {
  const skin = raw.skin
  const mode = typeof skin === 'object' && skin !== null ? (skin as Record<string, unknown>).mode : undefined
  return SKIN_MODES.find((value) => value === mode) ?? 'system'
}

export async function readSkin(load: Load, file: string): Promise<SkinResult> {
  const loaded = await load()
  if ('error' in loaded) return { ok: false, code: 'settings-unreadable', message: `${loaded.error}. The skin can not change until you fix or remove ${file}.` }
  return { ok: true, mode: modeOf(loaded.raw) }
}

export async function writeSkin(load: Load, file: string, mode: string, write: (next: Record<string, unknown>) => Promise<{ ok: false, code: 'write-failed', message: string } | undefined>): Promise<SetSkinResult> {
  const skinMode = SKIN_MODES.find((value) => value === mode)
  if (skinMode === undefined) return { ok: false, code: 'bad-skin', message: `the skin is one of ${SKIN_MODES.join(', ')}, not ${JSON.stringify(mode)}. The skin did not change.` }
  const loaded = await load()
  if ('error' in loaded) return { ok: false, code: 'settings-unreadable', message: `${loaded.error}. The skin did not change. Fix or remove ${file}.` }
  const skin = typeof loaded.raw.skin === 'object' && loaded.raw.skin !== null ? loaded.raw.skin as Record<string, unknown> : {}
  return await write({ ...loaded.raw, skin: { ...skin, mode: skinMode } }) ?? { ok: true, mode: skinMode }
}
