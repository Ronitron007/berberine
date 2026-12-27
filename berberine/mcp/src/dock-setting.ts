type Load = () => Promise<{ raw: Record<string, unknown> } | { error: string }>
type Refused<Code extends string> = { ok: false, code: Code, message: string }

export type DockHideResult = { ok: true, hide: boolean } | Refused<'settings-unreadable'>
export type SetDockHideResult = DockHideResult | Refused<'write-failed'>

const dockOf = ({ dock }: Record<string, unknown>): Record<string, unknown> => ({ ...(typeof dock === 'object' ? dock : {}) })

export async function readDockHide(load: Load, file: string): Promise<DockHideResult> {
  const loaded = await load()
  if ('error' in loaded) return { ok: false, code: 'settings-unreadable', message: `${loaded.error}. The dock stays in view until you fix or remove ${file}.` }
  return { ok: true, hide: dockOf(loaded.raw).hide === true }
}

export async function writeDockHide(load: Load, file: string, hide: boolean, write: (next: Record<string, unknown>) => Promise<Refused<'write-failed'> | undefined>): Promise<SetDockHideResult> {
  const loaded = await load()
  if ('error' in loaded) return { ok: false, code: 'settings-unreadable', message: `${loaded.error}. The dock did not change. Fix or remove ${file}.` }
  return await write({ ...loaded.raw, dock: { ...dockOf(loaded.raw), hide } }) ?? { ok: true, hide }
}
