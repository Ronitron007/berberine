import type { EventEmitter } from 'node:events'
import { z } from 'zod'

const windowUse = z.object({ type: z.literal('berberine-window-use'), slug: z.string().min(1).max(63), did: z.enum(['shown', 'used']) })

export type WindowUse = Pick<z.output<typeof windowUse>, 'slug' | 'did'>

export function listenWindowUse(main: Pick<EventEmitter, 'on' | 'off'>, record: (use: WindowUse) => void): () => void {
  const listen = (message: unknown): void => {
    const use = windowUse.safeParse(message)
    if (use.success) record(use.data)
  }
  main.on('message', listen)
  return () => { main.off('message', listen) }
}
