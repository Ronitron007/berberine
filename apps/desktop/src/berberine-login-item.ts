import type { App } from 'electron'

export const LOGIN_ITEM_MESSAGE = 'berberine-login-item'

export type LoginItemStatus = 'enabled' | 'requires-approval' | 'not-registered' | 'not-found'
const STATUSES: readonly string[] = ['enabled', 'requires-approval', 'not-registered', 'not-found'] satisfies LoginItemStatus[]

export interface LoginItemSetting {
  readonly settable: boolean
  readonly blocked?: 'dev-run' | 'platform'
  readonly openAtLogin: boolean
  readonly status?: LoginItemStatus
}

export type LoginItemAnswer =
  | { readonly ok: true; readonly item: LoginItemSetting }
  | { readonly ok: false; readonly code: 'dev-run' | 'platform' | 'login-item-failed'; readonly message: string }

export interface LoginItemRequest {
  readonly callId: number
  readonly open: boolean | null
}

export function parseLoginItemRequest(message: unknown): LoginItemRequest | undefined {
  if (typeof message !== 'object' || message === null) return undefined
  const { type, callId, open } = message as Record<string, unknown>
  if (type !== LOGIN_ITEM_MESSAGE || typeof callId !== 'number' || !Number.isSafeInteger(callId)) return undefined
  if (open !== null && typeof open !== 'boolean') return undefined
  return { callId, open }
}

export type LoginItemApp = Pick<App, 'isPackaged' | 'getLoginItemSettings' | 'setLoginItemSettings'>

export class DesktopLoginItem {
  constructor(private readonly app: LoginItemApp, private readonly platform: NodeJS.Platform) {}

  answer(open: boolean | null): LoginItemAnswer {
    const blocked = this.blocked()
    if (open !== null && blocked === 'dev-run') return { ok: false, code: 'dev-run', message: 'launch at login needs a packaged app; a dev run registers no login item' }
    if (open !== null && blocked === 'platform') return { ok: false, code: 'platform', message: `launch at login works only on macOS, not on ${this.platform}` }
    try {
      if (open !== null) this.app.setLoginItemSettings({ openAtLogin: open, type: 'mainAppService' })
      return { ok: true, item: this.read(blocked) }
    } catch (error) {
      const done = open === null ? 'Electron main could not read the login item' : `Electron main could not set the login item to ${open ? 'on' : 'off'}, so it is unknown`
      return { ok: false, code: 'login-item-failed', message: `${done}: ${error instanceof Error ? error.message : String(error)}` }
    }
  }

  private blocked(): 'dev-run' | 'platform' | undefined {
    if (this.platform !== 'darwin') return 'platform'
    return this.app.isPackaged ? undefined : 'dev-run'
  }

  private read(blocked: 'dev-run' | 'platform' | undefined): LoginItemSetting {
    if (blocked === 'platform') return { settable: false, blocked, openAtLogin: false }
    const settings = this.app.getLoginItemSettings({ type: 'mainAppService' })
    const known = STATUSES.includes(settings.status)
    const status = known ? { status: settings.status } : {}
    if (blocked === 'dev-run') return { settable: false, blocked, openAtLogin: false, ...status }
    const registered = known ? settings.status === 'enabled' || settings.status === 'requires-approval' : settings.openAtLogin
    return { settable: true, openAtLogin: registered, ...status }
  }
}
