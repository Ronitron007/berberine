/**
 * berberine: the Electron user data folder of the app (`rename.migration` in `docs/specs/rename.md`).
 *
 * The app before the rename and DSH use the folder of the package name, `<appData>/@deepseek-ai/dsh-desktop`. Electron
 * keeps the single-instance lock in the user data folder. Thus, with a shared folder, the old app at a login item start
 * takes the lock, and berberine quits as a second instance. berberine uses `<appData>/berberine`, so the two apps never
 * share the lock. The first start copies the desktop settings of the shared folder.
 * @module berberine-user-data
 */
import { cpSync, existsSync } from 'node:fs'
import { join } from 'node:path'

/** The name of the user data folder of berberine in the app data folder. */
export const USER_DATA_NAME = 'berberine'

/**
 * The files of the shared folder that the first start copies: the desktop settings and the locale (`desktop/`), the
 * shortcut keys, and the mark of the close notice. The web storage of the shared folder stays: no widget page uses it.
 */
const COPIED = ['desktop', 'keybindings.json', 'background-close-confirmed']

/** The parts of the Electron app that the choice needs. */
export interface UserDataApp {
  commandLine: { hasSwitch: (name: string) => boolean }
  getPath: (name: 'appData' | 'userData') => string
  setPath: (name: 'userData', path: string) => void
}

/** The user data folder of berberine, and the shared folder of the package name that the old app uses. */
export interface UserDataFolders { own: string; shared: string }

/**
 * Use `<appData>/berberine` as the user data folder, unless the command line names a folder (`--user-data-dir`, as a dev
 * or smoke run does). Call it before the first read of the user data folder and before the single-instance lock.
 * @returns the two folders, or undefined when the command line names the folder.
 */
export function useBerberineUserData(app: UserDataApp): UserDataFolders | undefined {
  if (app.commandLine.hasSwitch('user-data-dir')) return undefined
  const shared = app.getPath('userData')
  const own = join(app.getPath('appData'), USER_DATA_NAME)
  if (shared === own) return { own, shared }
  // The copy comes first: Electron makes the folder at the lock, and a folder with no settings is a first start.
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
