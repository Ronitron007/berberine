/**
 * rename.migration: berberine has its own Electron user data folder, so the app before the rename never holds its
 * single-instance lock. The first start copies the desktop settings of the shared folder.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { useBerberineUserData, type UserDataApp } from '../src/berberine-user-data.ts'

const folders: string[] = []
afterEach(() => { for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true }) })

/** An app with the shared user data folder of the package name in a temporary app data folder. */
function fakeApp(switches: string[] = []): UserDataApp & { appData: string; paths: Map<string, string> } {
  const appData = realpathSync(mkdtempSync(join(tmpdir(), 'brne-user-data-')))
  folders.push(appData)
  const paths = new Map([['appData', appData], ['userData', join(appData, '@deepseek-ai', 'dsh-desktop')]])
  return {
    appData,
    paths,
    commandLine: { hasSwitch: name => switches.includes(name) },
    getPath: name => paths.get(name) ?? '',
    setPath: (name, path) => { paths.set(name, path) },
  }
}

describe('rename.migration: the user data folder', () => {
  it('moves to <appData>/berberine, and the first start copies the desktop settings of the shared folder', () => {
    const app = fakeApp()
    const shared = app.getPath('userData')
    mkdirSync(join(shared, 'desktop'), { recursive: true })
    writeFileSync(join(shared, 'desktop', 'settings.json'), '{"version":1}')
    writeFileSync(join(shared, 'desktop', 'locale-cache'), 'zh-CN\n')
    writeFileSync(join(shared, 'background-close-confirmed'), '')
    writeFileSync(join(shared, 'keybindings.json'), '{"keys":[]}')
    writeFileSync(join(shared, 'SingletonLock'), '')

    const own = join(app.appData, 'berberine')
    expect(useBerberineUserData(app)).toEqual({ own, shared })
    expect(app.getPath('userData')).toBe(own)
    expect(readFileSync(join(own, 'desktop', 'settings.json'), 'utf8')).toBe('{"version":1}')
    expect(readFileSync(join(own, 'desktop', 'locale-cache'), 'utf8')).toBe('zh-CN\n')
    expect(existsSync(join(own, 'background-close-confirmed'))).toBe(true)
    expect(readFileSync(join(own, 'keybindings.json'), 'utf8')).toBe('{"keys":[]}')
    expect(existsSync(join(own, 'SingletonLock'))).toBe(false)

    // A later start keeps the settings of berberine.
    writeFileSync(join(own, 'desktop', 'settings.json'), '{"version":2}')
    const next = fakeApp()
    next.paths.set('appData', app.appData)
    next.paths.set('userData', shared)
    useBerberineUserData(next)
    expect(readFileSync(join(own, 'desktop', 'settings.json'), 'utf8')).toBe('{"version":2}')
  })

  it('keeps the folder that --user-data-dir names', () => {
    const app = fakeApp(['user-data-dir'])
    const named = app.getPath('userData')
    expect(useBerberineUserData(app)).toBeUndefined()
    expect(app.getPath('userData')).toBe(named)
    expect(existsSync(join(app.appData, 'berberine'))).toBe(false)
  })
})
