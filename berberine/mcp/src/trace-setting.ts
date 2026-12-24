type Load = () => Promise<{ raw: Record<string, unknown> } | { error: string }>
type WriteFailed = { ok: false, code: 'write-failed', message: string }
type Unreadable = { ok: false, code: 'settings-unreadable', message: string }

export type TraceCallsResult = { ok: true, on: boolean } | Unreadable
export type SetTraceCallsResult = TraceCallsResult | WriteFailed

function traceKey(raw: Record<string, unknown>): Record<string, unknown> {
  return typeof raw.trace === 'object' && raw.trace !== null ? raw.trace as Record<string, unknown> : {}
}

export async function readTraceCalls(load: Load, file: string): Promise<TraceCallsResult> {
  const loaded = await load()
  if ('error' in loaded) return { ok: false, code: 'settings-unreadable', message: `${loaded.error}. The call trace is off until you fix or remove ${file}.` }
  const { calls } = traceKey(loaded.raw)
  return { ok: true, on: calls === undefined || calls === true }
}

export async function writeTraceCalls(load: Load, file: string, on: boolean, write: (next: Record<string, unknown>) => Promise<WriteFailed | undefined>): Promise<SetTraceCallsResult> {
  const loaded = await load()
  if ('error' in loaded) return { ok: false, code: 'settings-unreadable', message: `${loaded.error}. The switch did not change the file. Fix or remove ${file}.` }
  return await write({ ...loaded.raw, trace: { ...traceKey(loaded.raw), calls: on } }) ?? { ok: true, on }
}

export function traceSwitch(load: Load, file: string, logger: { warn: (message: string) => void }): () => Promise<boolean> {
  let warned = false
  return async () => {
    const setting = await readTraceCalls(load, file)
    if (!setting.ok && !warned) logger.warn(`mcp: ${setting.message}`)
    warned = !setting.ok
    return setting.ok && setting.on
  }
}
