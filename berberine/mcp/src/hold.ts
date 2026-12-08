/**
 * The held-call helper (`turn_delivery.hold`): one round of a tool call that holds until an event. The tools
 * `widget_await` and `kit_request` use it. It does not use the service `widgets`.
 */

/** The event that ended a round without the stop: the end function, the time limit, or an abort of the request. */
export type HoldEvent = 'end' | 'timeout' | 'abort'

/**
 * The stop of the MCP plugin ended a round (`turn_delivery.ends`). The tool answer is the tool error `server-stopped`
 * with {@link ServerStoppedError.nextStep}, else the entry `server-stopped` of `NEXT_STEP`.
 */
export class ServerStoppedError extends Error {
  readonly event = 'stop'

  constructor(readonly nextStep: string | undefined) {
    super('the MCP server stopped or reloaded while it held the call')
    this.name = 'ServerStoppedError'
  }
}

export interface HoldInput {
  /** The abort signal of the request: `ctx.mcpReq.signal`, the second input of a handler of `tool()`. */
  request: AbortSignal
  /** The stop signal of the plugin scope. */
  stop: AbortSignal
  /** The time limit of the round, in milliseconds. */
  timeoutMs: number
  /** The next step of the error `server-stopped`, for a tool that a call with the same input does not suit. */
  nextStep?: string | undefined
  /**
   * Starts what ends the round, such as a listener that calls `end`. `signal` aborts at an abort of the request or at
   * the stop. The function that `watch` gives runs once at each end of the round.
   */
  watch: (end: () => void, signal: AbortSignal) => (() => void) | undefined
}

/**
 * Hold one round until the first of four events: a call of the end function, the time limit, an abort of the request,
 * or the stop. At each end, the helper removes its abort listener, clears its timer, and runs the disposer of `watch`.
 * @returns the event that ended the round.
 * @throws {ServerStoppedError} at the stop, also when the stop came before the round.
 */
export function hold({ request, stop, timeoutMs, nextStep, watch }: HoldInput): Promise<HoldEvent> {
  if (stop.aborted) return Promise.reject(new ServerStoppedError(nextStep))
  if (request.aborted) return Promise.resolve('abort')
  const { promise, resolve, reject } = Promise.withResolvers<HoldEvent>()
  const signal = AbortSignal.any([request, stop])
  // An object, so that the check after `watch` reads the state that the end function set inside `watch`.
  const round: { done: boolean, dispose: (() => void) | undefined } = { done: false, dispose: undefined }
  function onAbort(): void {
    finish(stop.aborted ? 'stop' : 'abort')
  }
  /** Remove the abort listener and clear the timer, once. False when the round already ended. */
  function release(): boolean {
    if (round.done) return false
    round.done = true
    signal.removeEventListener('abort', onAbort)
    clearTimeout(timer)
    return true
  }
  function finish(event: HoldEvent | 'stop'): void {
    if (!release()) return
    try {
      round.dispose?.()
    } catch (error) {
      reject(error)
      return
    }
    if (event === 'stop') reject(new ServerStoppedError(nextStep))
    else resolve(event)
  }
  const timer = setTimeout(() => {
    finish('timeout')
  }, timeoutMs)
  signal.addEventListener('abort', onAbort, { once: true })
  try {
    round.dispose = watch(() => {
      finish('end')
    }, signal)
  } catch (error) {
    release()
    reject(error)
    return promise
  }
  // The end function ran inside `watch`: the round ended before `watch` gave its disposer.
  if (round.done) round.dispose?.()
  return promise
}
