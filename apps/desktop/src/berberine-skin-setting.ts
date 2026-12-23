import { readFileSync } from 'node:fs'
import { join } from 'node:path'

export const SKIN_MESSAGE = 'berberine-skin'

export const SKIN_MODES = ['system', 'light', 'dark'] as const

export type SkinMode = (typeof SKIN_MODES)[number]

export function parseSkinMode(value: unknown): SkinMode | undefined {
  return SKIN_MODES.find(mode => mode === value)
}

export function settingsFile(home: string): string {
  return join(home, 'berberine', 'settings.json')
}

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

export function parseSkinRequest(message: unknown): { callId: number, mode: SkinMode } | undefined {
  if (typeof message !== 'object' || message === null) return undefined
  const { type, callId, mode } = message as Record<string, unknown>
  const skin = parseSkinMode(mode)
  if (type !== SKIN_MESSAGE || typeof callId !== 'number' || !Number.isSafeInteger(callId) || skin === undefined) return undefined
  return { callId, mode: skin }
}
