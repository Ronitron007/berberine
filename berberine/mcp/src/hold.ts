export type HoldEvent = 'end' | 'timeout' | 'abort'

export class ServerStoppedError extends Error {
  readonly event = 'stop'

  constructor(readonly nextStep: string | undefined) {
    super('the MCP server stopped or reloaded while it held the call')
    this.name = 'ServerStoppedError'
  }
}

export interface HoldInput {
  request: AbortSignal
  stop: AbortSignal
  timeoutMs: number
  nextStep?: string | undefined
  watch: (end: () => void, signal: AbortSignal) => (() => void) | undefined
}

export function hold({ request, stop, timeoutMs, nextStep, watch }: HoldInput): Promise<HoldEvent> {
  if (stop.aborted) return Promise.reject(new ServerStoppedError(nextStep))
  if (request.aborted) return Promise.resolve('abort')
  const { promise, resolve, reject } = Promise.withResolvers<HoldEvent>()
  const signal = AbortSignal.any([request, stop])
  const round: { done: boolean, dispose: (() => void) | undefined } = { done: false, dispose: undefined }
  function onAbort(): void {
    finish(stop.aborted ? 'stop' : 'abort')
  }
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
  if (round.done) round.dispose?.()
  return promise
}
