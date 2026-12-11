/**
 * One request of the host to Electron main over the IPC channel of the host process, and its answer with the same
 * `callId`. The login item, the quit, and the shortcuts of `main` use it. A host with no IPC channel, such as a CLI
 * host, has no Electron main.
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
