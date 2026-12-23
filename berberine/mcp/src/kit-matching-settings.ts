import { z } from 'zod'
import { loadSettingsFile } from './settings-service.ts'

const kitMatchingSchema = z.object({ kitMatching: z.object({ askFirst: z.boolean().optional(), scanAtInstall: z.boolean().optional() }).optional() })

export interface KitMatchingSetting {
  file: string
  set: boolean
  askFirst: boolean | undefined
  scanAtInstall: boolean | undefined
  error?: string
}

export type SetKitMatchingResult =
  | { ok: true, setting: KitMatchingSetting }
  | { ok: false, code: 'settings-unreadable' | 'write-failed', message: string }

export interface KitMatchingChange {
  askFirst?: boolean
  scanAtInstall?: boolean
}

export type KitMatchingFile = { raw: Record<string, unknown>, setting: KitMatchingSetting } | { error: string }

export async function loadKitMatching(file: string): Promise<KitMatchingFile> {
  const loaded = await loadSettingsFile(file)
  if ('error' in loaded) return loaded
  const checked = kitMatchingSchema.safeParse(loaded.raw)
  if (!checked.success) return { error: `the settings file does not match { "kitMatching": { "askFirst": true, "scanAtInstall": true } }: ${z.prettifyError(checked.error)}` }
  const askFirst = checked.data.kitMatching?.askFirst
  const scanAtInstall = checked.data.kitMatching?.scanAtInstall
  return { raw: loaded.raw, setting: { file, set: askFirst !== undefined || scanAtInstall !== undefined, askFirst, scanAtInstall } }
}

export async function readKitMatching(file: string): Promise<KitMatchingSetting> {
  const loaded = await loadKitMatching(file)
  if ('error' in loaded) return { file, set: false, askFirst: undefined, scanAtInstall: undefined, error: loaded.error }
  return loaded.setting
}

export function resolveNextKitMatching(current: KitMatchingSetting, change: KitMatchingChange): { askFirst: boolean, scanAtInstall: boolean } {
  return {
    askFirst: change.askFirst ?? current.askFirst ?? true,
    scanAtInstall: change.scanAtInstall ?? current.scanAtInstall ?? true,
  }
}
