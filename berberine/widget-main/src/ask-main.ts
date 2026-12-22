/**
 * One request of the host to Electron main over the IPC channel of the host process, and its answer with the same
 * `callId`. The login item, the quit, the shortcuts, and Open of a window on screen (`main_widget.widgets.list`) of
 * `main` use it. A host with no IPC channel, such as a CLI host, has no Electron main.
 * @module ask-main
 */

/** The fields of an answer message of Electron main. `read` checks the fields that its message has. */
export type MainReply = Readonly<Record<string, unknown>>

/** How one kind of request reads its answer, and the answer when Electron main does not give one. */
export interface MainAsk<T> {
  /** The answer of a host with no IPC channel. */
  readonly unavailable: T
  /** The answer when Electron main does not answer in time, or the host can not send the request. */
  readonly failed: (message: string) => T
  /** Read the answer message of Electron main. */
  readonly read: (reply: MainReply) => T
}

/**
 * Send `request` to Electron main and wait at most `limitMs` for the answer with the same `callId`. Each call takes
 * the next id of `next`.
 * @param next - the id counter of this kind of request.
 * @param request - the message, with its `type`. The call adds `callId`.
 */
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

/** The IPC message of a quit, from the host to Electron main. It is `QUIT_MESSAGE` of `apps/desktop/src/berberine-quit.ts`. */
const QUIT_MESSAGE = 'berberine-quit'
/** Electron main calls `app.quit()` and answers at once. The confirmation of `before-quit` stays in Electron main. */
const QUIT_LIMIT_MS = 2_000

/** The answer of Electron main to a quit, or the refusal of a host that can not ask it. */
export type QuitAnswer = { ok: true } | { ok: false, code: 'unavailable', message: string }

/**
 * main_widget.panel: ask Electron main to quit. It calls the same function as the menu item Quit of the menu bar icon. A
 * host with no IPC channel, such as a CLI host, has no Electron main and can not quit the app.
 */
export function askQuit(next: { id: number }): Promise<QuitAnswer> {
  const failed = (message: string): QuitAnswer => ({ ok: false, code: 'unavailable', message })
  return askMain(next, { type: QUIT_MESSAGE }, QUIT_LIMIT_MS, {
    unavailable: failed('this host has no Electron main, so it can not quit the app'),
    failed,
    read: reply => reply.ok === true ? { ok: true } : failed(typeof reply.message === 'string' ? reply.message : 'Electron main did not quit'),
  })
}

/** The IPC message of a front request. It is `FRONT_MESSAGE` of `apps/desktop/src/berberine-window-front-protocol.ts`. */
const FRONT_MESSAGE = 'berberine-window-front'
/** Electron main shows and focuses the window and answers at once. */
const FRONT_LIMIT_MS = 2_000

/**
 * main_widget.widgets.list: ask Electron main to bring the widget window of `slug` to the front with focus. Electron
 * main does it only while the window is open on screen. It writes no window data.
 * @returns true when the window came to the front; false with no Electron main, no answer, or no open window.
 */
export function askFront(next: { id: number }, slug: string): Promise<boolean> {
  return askMain(next, { type: FRONT_MESSAGE, slug }, FRONT_LIMIT_MS, { unavailable: false, failed: () => false, read: reply => reply.front === true })
}

/** The IPC message of a change of the skin setting. It is `SKIN_MESSAGE` of `apps/desktop/src/berberine-skin-setting.ts`. */
const SKIN_MESSAGE = 'berberine-skin'
/** Electron main sets the theme source and answers at once. */
const SKIN_LIMIT_MS = 2_000

/**
 * skins.switch: tell Electron main the new skin setting, which it sets as the theme source. A host with no IPC channel,
 * such as a CLI host, has no Electron main: the setting stays in the settings file only.
 * @returns true when Electron main set the theme source; false with no Electron main or no answer.
 */
export function askSkin(next: { id: number }, mode: string): Promise<boolean> {
  return askMain(next, { type: SKIN_MESSAGE, mode }, SKIN_LIMIT_MS, { unavailable: false, failed: () => false, read: reply => reply.ok === true })
}
