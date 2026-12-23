import { cpSync, existsSync } from 'node:fs'
import { join } from 'node:path'

export const USER_DATA_NAME = 'berberine'

const COPIED = ['desktop', 'keybindings.json', 'background-close-confirmed']

export interface UserDataApp {
  commandLine: { hasSwitch: (name: string) => boolean }
  getPath: (name: 'appData' | 'userData') => string
  setPath: (name: 'userData', path: string) => void
}

export interface UserDataFolders { own: string; shared: string }

export function useBerberineUserData(app: UserDataApp): UserDataFolders | undefined {
  if (app.commandLine.hasSwitch('user-data-dir')) return undefined
  const shared = app.getPath('userData')
  const own = join(app.getPath('appData'), USER_DATA_NAME)
  if (shared === own) return { own, shared }
  if (!existsSync(own)) {
    for (const name of COPIED) {
      try {
        const from = join(shared, name)
        if (existsSync(from)) cpSync(from, join(own, name), { recursive: true, force: false, errorOnExist: false })
      } catch (error) {
        console.warn(`berberine: ${name} of ${shared} was not copied: ${error instanceof Error ? error.message : String(error)}`)
      }
    }
  }
  app.setPath('userData', own)
  return { own, shared }
}
