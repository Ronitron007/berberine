export type MainReply = Readonly<Record<string, unknown>>

export interface MainAsk<T> {
  readonly unavailable: T
  readonly failed: (message: string) => T
  readonly read: (reply: MainReply) => T
}

export function askMain<T>(next: { id: number }, request: { readonly type: string } & MainReply, limitMs: number, ask: MainAsk<T>): Promise<T> {
  return new Promise((resolve) => {
    if (!process.connected || process.send === undefined) {
      resolve(ask.unavailable)
      return
    }
    const callId = next.id++
    const listen = (message: unknown): void => {
      if (typeof message !== 'object' || message === null) return
      const reply = message as MainReply
      if (reply.type !== request.type || reply.callId !== callId) return
      done()
      resolve(ask.read(reply))
    }
    const timer = setTimeout(() => {
      done()
      resolve(ask.failed(`Electron main did not answer in ${String(limitMs)} ms`))
    }, limitMs)
    function done(): void {
      clearTimeout(timer)
      process.off('message', listen)
    }
    process.on('message', listen)
    process.send({ ...request, callId }, (error: Error | null) => {
      if (error === null) return
      done()
      resolve(ask.failed(`the host could not ask Electron main: ${error.message}`))
    })
  })
}

const QUIT_MESSAGE = 'berberine-quit'
const QUIT_LIMIT_MS = 2_000

export type QuitAnswer = { ok: true } | { ok: false, code: 'unavailable', message: string }

export function askQuit(next: { id: number }): Promise<QuitAnswer> {
  const failed = (message: string): QuitAnswer => ({ ok: false, code: 'unavailable', message })
  return askMain(next, { type: QUIT_MESSAGE }, QUIT_LIMIT_MS, {
    unavailable: failed('this host has no Electron main, so it can not quit the app'),
    failed,
    read: reply => reply.ok === true ? { ok: true } : failed(typeof reply.message === 'string' ? reply.message : 'Electron main did not quit'),
  })
}

const FRONT_MESSAGE = 'berberine-window-front'
const FRONT_LIMIT_MS = 2_000

export function askFront(next: { id: number }, slug: string): Promise<boolean> {
  return askMain(next, { type: FRONT_MESSAGE, slug }, FRONT_LIMIT_MS, { unavailable: false, failed: () => false, read: reply => reply.front === true })
}

const SKIN_MESSAGE = 'berberine-skin'
const DOCK_HIDE_MESSAGE = 'berberine-dock-hide'
const APPLY_LIMIT_MS = 2_000

function askApply(next: { id: number }, request: { readonly type: string } & MainReply): Promise<boolean> {
  return askMain(next, request, APPLY_LIMIT_MS, { unavailable: false, failed: () => false, read: reply => reply.ok === true })
}

export function askSkin(next: { id: number }, mode: string): Promise<boolean> {
  return askApply(next, { type: SKIN_MESSAGE, mode })
}

export function askDockHide(next: { id: number }, hide: boolean): Promise<boolean> {
  return askApply(next, { type: DOCK_HIDE_MESSAGE, hide })
}
